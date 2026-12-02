import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const protocol = join(root, "packages/runtime/src/sandbox/ax-api");
const committed = join(protocol, "generated");

async function files(directory: string, prefix = ""): Promise<string[]> {
  try {
    const entries = await readdir(join(directory, prefix), { withFileTypes: true });
    const result: string[] = [];
    for (const entry of entries) {
      const path = join(prefix, entry.name);
      if (entry.isSymbolicLink()) throw Error("Generated contracts contain a symlink: " + path);
      if (entry.isDirectory()) result.push(...(await files(directory, path)));
      else result.push(path);
    }
    return result.sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function generatedDrift(expected: string, actual: string): Promise<string[]> {
  const expectedFiles = await files(expected);
  const actualFiles = await files(actual);
  const changed: string[] = [];
  for (const path of new Set([...expectedFiles, ...actualFiles])) {
    if (
      !expectedFiles.includes(path) ||
      !actualFiles.includes(path) ||
      !(await readFile(join(expected, path))).equals(await readFile(join(actual, path)))
    )
      changed.push(path);
  }
  return changed.sort();
}

export async function generateAx(write = false) {
  const pin = JSON.parse(await readFile(join(protocol, "../ax-release.json"), "utf8"));
  const descriptor = await readFile(join(protocol, "ax.pb"));
  if (createHash("sha256").update(descriptor).digest("hex") !== pin.descriptor_sha256)
    throw Error("AX descriptor checksum differs from the pinned release");
  const temporary = await mkdtemp(join(tmpdir(), "abra-ax-codegen-"));
  try {
    await promisify(execFile)(
      join(root, "node_modules/.bin/buf"),
      ["generate", "--template", join(root, "buf.gen.yaml"), "--output", temporary],
      {
        cwd: root,
        env: { ...process.env, PATH: join(root, "node_modules/.bin") + ":" + process.env.PATH },
        timeout: 30000,
      },
    );
    if (write) {
      await rm(committed, { recursive: true, force: true });
      await cp(temporary, committed, { recursive: true });
    } else {
      const drift = await generatedDrift(temporary, committed);
      if (drift.length) throw Error("AX generated contracts differ:\n" + drift.join("\n"));
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--write")) throw Error("Usage: ax-generate.ts [--write]");
  await generateAx(args.includes("--write"));
  console.log(
    args.includes("--write")
      ? "Generated AX contracts"
      : "AX generated contracts match pinned inputs",
  );
}
