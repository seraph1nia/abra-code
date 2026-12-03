import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { axObservationKeys, observeAxInputs } from "../../src/sandbox/ax-observations.ts";
import { axRelease } from "../../src/sandbox/ax-contract.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import { axBackendIngress } from "../../src/sandbox/ax-boundary.ts";

test("qualification observes finite nonsecret declarations, principal identity and content while ignoring API bookkeeping", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-observations-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, "client"));
  const environment = { ...axFixtureEnvironment, state_directory: AbsolutePath.make(root) };
  const declarations = axObservationKeys.map((key) => ({
    key,
    kind:
      key === "isolation"
        ? "networkpolicy"
        : key === "principal"
          ? "serviceaccount"
          : key === "profile"
            ? "actor-template"
            : key === "viewer"
              ? "access-policy"
              : key === "release-platform"
                ? "namespace"
                : ["release-server", "release-api"].includes(key)
                  ? "deployment"
                  : key === "native-pool"
                    ? "workerpool"
                    : "role",
    name: key === "viewer" ? "default" : key,
  }));
  const enrollment = {
    version: 2,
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
  let isolationOpen = false;
  let apiImage = axRelease.api_server_image;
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
      kind:
        args[2] === "isolation"
          ? "NetworkPolicy"
          : args[1] === "serviceaccount"
            ? "ServiceAccount"
            : "Role",
      metadata: { name: args[1] === "access-policy" ? "default" : args[2], uid, resourceVersion },
      rules: hash,
      ...(args[2] === "isolation" && {
        spec: {
          ...axBackendIngress,
          ingress: isolationOpen ? [{}] : axBackendIngress.ingress,
        },
      }),
      ...(args[2] === "release-platform" && {
        metadata: {
          name: args[2],
          uid,
          resourceVersion,
          annotations: { "ax.io/substrate-version": axRelease.substrate_tag },
        },
      }),
      ...(args[2] === "release-server" && {
        spec: { template: { spec: { containers: [{ image: axRelease.ax_server_image }] } } },
      }),
      ...(args[2] === "release-api" && {
        spec: { template: { spec: { containers: [{ image: apiImage }] } } },
      }),
      ...(args[2] === "native-pool" && { spec: { workerImage: axRelease.worker_image } }),
    });
  };
  const first = await observeAxInputs(environment, read, read);
  const nativeApi = async (args: string[]) => {
    const value = JSON.parse(await read(args));
    if (["actor-template", "access-policy"].includes(args[1])) delete value.kind;
    return JSON.stringify(value);
  };
  assert.deepEqual(await observeAxInputs(environment, read, nativeApi), first);
  for (const malformed of [
    { status: { userInfo: { username: "controller", uid: 3 } } },
    { status: { userInfo: { username: ["controller"], uid: "sa-uid" } } },
  ]) {
    const invalidWho = (args: string[]) =>
      args[0] === "auth" ? Promise.resolve(JSON.stringify(malformed)) : read(args);
    await assert.rejects(observeAxInputs(environment, invalidWho, invalidWho), {
      code: "AX_INPUTS_UNVERIFIED",
    });
  }
  const invalidDeclaration = async (args: string[]) => {
    const value = JSON.parse(await read(args));
    if (args[2] === "release-server") value.spec.template.spec.containers[0].image = [];
    return JSON.stringify(value);
  };
  await assert.rejects(observeAxInputs(environment, invalidDeclaration, invalidDeclaration), {
    code: "AX_INPUTS_UNVERIFIED",
  });
  apiImage = "unsupported@sha256:" + "a".repeat(64);
  await assert.rejects(
    observeAxInputs(environment, read, read),
    (error) => error instanceof Error && "code" in error && error.code === "AX_RELEASE_MISMATCH",
  );
  apiImage = axRelease.api_server_image;
  isolationOpen = true;
  await assert.rejects(
    observeAxInputs(environment, read, read),
    (error) => error instanceof Error && "code" in error && error.code === "AX_ISOLATION_REQUIRED",
  );
  isolationOpen = false;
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
  await save({ ...enrollment, version: 1 });
  const before = await readFile(join(root, "client/ax-enrollment.json"), "utf8"),
    count = seen.length;
  await assert.rejects(observeAxInputs(environment, read, read), /enrollment v1.*historical/);
  assert.equal(await readFile(join(root, "client/ax-enrollment.json"), "utf8"), before);
  assert.equal(seen.length, count);
});
