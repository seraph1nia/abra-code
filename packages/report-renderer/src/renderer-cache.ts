import { constants } from "node:fs";
import { lstat, open, realpath, readdir } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isUtf8 } from "node:buffer";
import { Schema } from "effect";
import { ContentHash } from "@abracode/contracts/identities";
import { canonicalJson } from "@abracode/contracts/canonical-json";
import {
  maximumPortableHTMLBytes,
  portableRendererABI,
} from "@abracode/contracts/presentation/report-export-contract";

const refuse = (code: string, message: string) => Object.assign(new Error(message), { code });

/** Use one descriptor for inspection and capture, including an extra byte to detect growth. */
export async function captureRegularFile(path: string, maximum: number) {
  const expected = await lstat(path);
  if (!expected.isFile() || expected.size > maximum || (await realpath(path)) !== path)
    throw refuse("REPORT_PATH", "Expected a bounded owned regular file");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await file.stat();
    if (
      !before.isFile() ||
      before.ino !== expected.ino ||
      before.dev !== expected.dev ||
      before.size > maximum
    )
      throw refuse("REPORT_PATH", "File ownership or size changed before capture");
    const bytes = Buffer.alloc(before.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    const after = await file.stat();
    if (
      offset !== before.size ||
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    )
      throw refuse("REPORT_TAMPERED", "File bytes changed during bounded read");
    return { buffer: bytes.subarray(0, offset), dev: before.dev, ino: before.ino };
  } finally {
    await file.close();
  }
}

export const diagramFileLimit = 16 * 1024 * 1024;
export const rendererSegments = [".abracode", "reports", "renderers", "v5"] as const;
const Manifest = Schema.Struct({
  version: Schema.Literal(1),
  abi: Schema.Literal(portableRendererABI),
  fingerprint: ContentHash,
  html_hash: ContentHash,
  engine_hash: ContentHash,
  host_hash: ContentHash,
  bytes: Schema.Int.check(
    Schema.isGreaterThan(0),
    Schema.isLessThanOrEqualTo(maximumPortableHTMLBytes),
  ),
});
export const PointerJSON = Schema.fromJsonString(Schema.Struct({ fingerprint: ContentHash }));
const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(Manifest), {
  reportInput: false,
});
const hash = (text: string) => ContentHash.make(createHash("sha256").update(text).digest("hex"));
export type RendererAssets = { html: string; engine: string; host: string };

export function evidence({ html, engine, host }: RendererAssets) {
  const assets = {
    abi: portableRendererABI,
    version: 1 as const,
    html_hash: hash(html),
    engine_hash: hash(engine),
    host_hash: hash(host),
    bytes: Buffer.byteLength(html),
  };
  return { ...assets, fingerprint: hash(canonicalJson(assets)) };
}

export async function captureText(path: string, maximum: number) {
  return (await captureTextFile(path, maximum)).text;
}

export async function captureTextFile(path: string, maximum: number) {
  const { buffer, dev, ino } = await captureRegularFile(path, maximum);
  if (!isUtf8(buffer)) throw refuse("REPORT_TAMPERED", "Captured file contains invalid UTF-8");
  return { text: buffer.toString("utf8"), bytes: buffer.length, dev, ino };
}

export async function readPreparedBundle(directory: string, required?: ContentHash) {
  if ((await realpath(directory)) !== directory || !(await lstat(directory)).isDirectory())
    throw refuse("REPORT_SHELL", "Renderer bundle directory changed ownership");
  if (
    (await readdir(directory)).sort().join("/") !==
    "diagram-engine.js/diagram-host.cjs/index.html/manifest.json"
  )
    throw refuse("REPORT_SHELL", "Renderer bundle is incomplete or contains unexpected files");
  const [html, engine, host, raw] = await Promise.all([
    captureText(join(directory, "index.html"), maximumPortableHTMLBytes),
    captureText(join(directory, "diagram-engine.js"), diagramFileLimit),
    captureText(join(directory, "diagram-host.cjs"), diagramFileLimit),
    captureText(join(directory, "manifest.json"), 4096),
  ]);
  let manifest: typeof Manifest.Type;
  try {
    manifest = decodeManifest(raw);
  } catch {
    throw refuse(
      "REPORT_SHELL",
      "Invalid portable renderer manifest. Install or rebuild the bundle.",
    );
  }
  const expected = evidence({ html, engine, host });
  if (
    (required && required !== expected.fingerprint) ||
    canonicalJson(manifest) !== canonicalJson(expected)
  )
    throw refuse("REPORT_SHELL", "Renderer bundle digest does not match its manifest");
  return { fingerprint: expected.fingerprint, html, engine, host };
}
