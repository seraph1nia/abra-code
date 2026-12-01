import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { axObservationKeys, observeAxInputs } from "../../src/sandbox/ax-observations.ts";
import { axRelease } from "../../src/sandbox/ax-contract.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";

test("qualification observes finite nonsecret declarations, principal identity and content while ignoring API bookkeeping", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-observations-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, "client"));
  const environment = { ...axFixtureEnvironment, state_directory: AbsolutePath.make(root) };
  const declarations = axObservationKeys.map((key) => ({
    key,
    kind:
      key === "principal"
        ? "serviceaccount"
        : key === "profile"
          ? "actor-template"
          : key === "viewer"
            ? "access-policy"
            : "role",
    name: key === "viewer" ? "default" : key,
  }));
  const enrollment = {
    version: 1,
    ax_revision: axRelease.ax_revision,
    substrate_revision: axRelease.substrate_revision,
    installation_uid: environment.installation_uid,
    atespace: environment.atespace,
    principal: "controller",
    declarations,
  };
  const save = (value: unknown) =>
    writeFile(join(root, "client/ax-enrollment.json"), JSON.stringify(value));
  await save(enrollment);
  let secret = "first",
    principal = "controller",
    uid = "sa-uid",
    hash = "rules",
    resourceVersion = "1",
    denied = false;
  const seen: string[][] = [];
  const read = async (args: string[]) => {
    seen.push(args);
    if (args[0] === "auth")
      return JSON.stringify({ status: { userInfo: { username: principal, uid: "sa-uid" } } });
    if (denied) throw Error(secret);
    assert.notEqual(args[1], "secret");
    return JSON.stringify({
      kind: args[1] === "serviceaccount" ? "ServiceAccount" : "Role",
      metadata: { name: args[1] === "access-policy" ? "default" : args[2], uid, resourceVersion },
      rules: hash,
    });
  };
  const first = await observeAxInputs(environment, read, read);
  secret = "rotated";
  resourceVersion = "2";
  assert.deepEqual(await observeAxInputs(environment, read, read), first);
  hash = "changed";
  assert.notDeepEqual(await observeAxInputs(environment, read, read), first);
  uid = "replacement";
  await assert.rejects(observeAxInputs(environment, read, read), /unverified|inconsistent/);
  uid = "sa-uid";
  principal = "different";
  await assert.rejects(observeAxInputs(environment, read, read));
  principal = "controller";
  denied = true;
  await assert.rejects(
    observeAxInputs(environment, read, read),
    (e) => e instanceof Error && !e.message.includes(secret),
  );
  denied = false;
  await save({ ...enrollment, declarations: declarations.slice(1) });
  await assert.rejects(observeAxInputs(environment, read, read));
  assert.ok(seen.every((args) => args[0] === "get" || args[0] === "auth"));
});
