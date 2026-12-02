import { cp, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { generatedDrift, generateAx } from "./ax-generate.ts";

test("local pinned generation reproduces the committed AX contracts", async () => {
  await generateAx();
});

test("verification detects edits, extra and missing output without rewriting it", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-generation-test-"));
  const source = "packages/runtime/src/sandbox/ax-api/generated";
  const fixture = join(root, "generated");
  try {
    await cp(source, fixture, { recursive: true });
    const changed = "pkg/apis/v1alpha1/task_pb.ts";
    const missing = "pkg/apis/v1alpha1/gateway_pb.ts";
    await writeFile(join(fixture, changed), "// stale contract\n");
    await unlink(join(fixture, missing));
    await writeFile(join(fixture, "extra.ts"), "// unexpected output\n");
    expect(await generatedDrift(source, fixture)).toEqual(["extra.ts", missing, changed]);
    expect(await readFile(join(fixture, changed), "utf8")).toBe("// stale contract\n");
    expect(await generatedDrift(source, join(root, "absent"))).toContain(changed);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
