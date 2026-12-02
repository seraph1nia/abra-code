import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { axRelease } from "../../src/sandbox/ax-contract.ts";
import { localEnrollment } from "../../src/sandbox/ax-local.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
test("native enrollment refuses missing, incompatible and recreated installation provenance", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-local-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const env = { ...axFixtureEnvironment, state_directory: AbsolutePath.make(root) };
  await assert.rejects(localEnrollment(env), /enrollment/);
  await mkdir(join(root, "client"));
  const path = join(root, "client/local-installation.json");
  const value = {
    version: 1,
    installation_uid: env.installation_uid,
    cluster: "ax-local",
    context: "ax-local",
    runtime: "docker",
    node: "ax-local-control-plane",
    node_id: "captured",
    ax_tag: axRelease.ax_tag,
    substrate_tag: axRelease.substrate_tag,
    studio_tag: axRelease.studio_tag,
  };
  await writeFile(path, JSON.stringify(value));
  assert.equal((await localEnrollment(env)).node_id, "captured");
  for (const field of ["installation_uid", "ax_tag", "substrate_tag", "studio_tag"]) {
    await writeFile(path, JSON.stringify({ ...value, [field]: "another" }));
    await assert.rejects(localEnrollment(env));
  }
});
