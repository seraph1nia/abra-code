import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, vi } from "vite-plus/test";
import { publishEnrollmentClient } from "../../src/operator/ax/enrollment-client.ts";
import { EnrollmentOperation } from "../../src/operator/ax/enrollment-operation.ts";
import { NativeCredentialIssuer } from "../../src/sandbox/credential-renewal.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";
import {
  enrollmentPlan,
  EnrollmentFixtureNative,
  fixtureUid,
} from "../helpers/enrollment-fixture.ts";
import { fixtureToken } from "../helpers/credential-renewal-fixture.ts";
import { controllerPrincipal } from "../../src/operator/ax/enrollment-resources.ts";

test("interrupted private publication reuses staged material at each credential/config boundary", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-private-enrollment-"));
  const verify = vi.spyOn(NativeCredentialIssuer.prototype, "verify").mockResolvedValue();
  try {
    await promisify(execFile)("openssl", [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-keyout",
      join(root, "key"),
      "-out",
      join(root, "ca.pem"),
      "-subj",
      "/CN=enrollment-test",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-addext",
      "subjectAltName=URI:spiffe://cluster.local/ns/abra-client/sa/controller",
    ]);
    const ca = await readFile(join(root, "ca.pem"));
    const cert = Buffer.concat([await readFile(join(root, "key")), ca]);
    const ate = join(root, "native-ate");
    await writeFile(ate, "upstream-native-binary-fixture", { mode: 0o700 });
    class ClientNative extends EnrollmentFixtureNative {
      tokens = 0;
      override async get() {
        return nativeObject({ metadata: { name: "controller", uid: fixtureUid(2) } });
      }
      override async k(args: string[]) {
        if (args.includes("token")) {
          this.tokens++;
          return fixtureToken(
            controllerPrincipal,
            args.includes("--audience=api.ate-system.svc") ? "api.ate-system.svc" : "kube",
            Date.now() / 1000,
          );
        }
        if (args[0] === "config")
          return Buffer.from(
            JSON.stringify({
              clusters: [
                {
                  cluster: {
                    server: "https://127.0.0.1:12345",
                    "certificate-authority-data": "fixture",
                    "proxy-url": "private-admin-secret",
                  },
                },
              ],
              users: [{ user: { token: "private-admin-secret" } }],
            }),
          );
        return args.at(-1) === "/identity/ca.pem" ? ca : cert;
      }
    }
    const local = {
      version: 1,
      installation_uid: fixtureUid(1),
      cluster: "fixture",
      context: "kind-fixture",
      runtime: "docker" as const,
      node: "fixture-node",
      node_id: "node-id",
      ax_tag: "v0.4.0-rc.2",
      substrate_tag: "v1.0.0",
      studio_tag: "v0.4.0-rc.2",
    };
    for (const [index, boundary] of [
      "client/kube.token",
      "client/api.token",
      "client/client.pem",
      "client/ca.pem",
      "client/kubeconfig",
      "client/metadata.json",
      "client/credential-enrollment.json",
      "client/ax-enrollment.json",
      "client/local-installation.json",
      "client/credential-health.json",
      "bin/kubectl-ate",
      "providers.json",
      "coding-execution.json",
    ].entries()) {
      const state = join(root, "state-" + index);
      await mkdir(join(state, boundary), { recursive: true, mode: 0o700 });
      await writeFile(join(state, "model-key-sentinel"), "keep-current-key");
      const plan = await enrollmentPlan();
      plan.ate_cli = ate;
      const native = new ClientNative(plan);
      const open = () =>
        EnrollmentOperation.open(state, native.plan.owner, local.installation_uid, "recipe");
      await expect(
        publishEnrollmentClient(native, await open(), local),
        boundary,
      ).rejects.toThrow();
      expect(native.tokens, boundary).toBe(2);
      const before = (await readdir(join(state, "client"))).find((file) =>
        file.startsWith("enrollment-material-"),
      )!;
      const staged = JSON.parse(await readFile(join(state, "client", before), "utf8"));
      await rm(join(state, boundary), { recursive: true });
      const environment = await publishEnrollmentClient(native, await open(), local);
      expect(environment.installation_uid).toBe(local.installation_uid);
      expect(native.tokens, boundary).toBe(2);
      const metadata = JSON.parse(await readFile(join(state, "client/metadata.json"), "utf8"));
      expect(metadata.generation, boundary).toBe(staged.metadata.generation);
      expect(await readFile(join(state, "model-key-sentinel"), "utf8")).toBe("keep-current-key");
      const enrollment = JSON.parse(
        await readFile(join(state, "client/ax-enrollment.json"), "utf8"),
      );
      expect(enrollment.version).toBe(2);
      expect(enrollment.declarations).toHaveLength(35);
      for (const file of await readdir(join(state, "client")))
        expect(await readFile(join(state, "client", file), "utf8")).not.toContain(
          "private-admin-secret",
        );
      expect(await readdir(join(state, "bin"))).toEqual(["kubectl-ate"]);
    }
  } finally {
    verify.mockRestore();
    await rm(root, { force: true, recursive: true });
  }
});
