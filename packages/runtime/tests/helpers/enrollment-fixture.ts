import { axFixtureEnvironment } from "./ax-fixture.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseAxEnrollmentPlan } from "../../src/operator/ax/ax-enrollment-contract.ts";
import { Enrollment } from "../../src/operator/ax/enrollment.ts";
import {
  EnrollmentNative,
  nativeObject,
  documentKey,
  type NativeObject,
} from "../../src/operator/ax/operator-native.ts";
import { applicationOwner } from "../../src/operator/ax/enrollment-resources.ts";
import type { EnrollmentOperation } from "../../src/operator/ax/enrollment-operation.ts";

export const fixtureUid = (n: number) =>
  "00000000-0000-4000-8000-" + n.toString().padStart(12, "0");
export async function enrollmentPlan() {
  return {
    ...JSON.parse(await readFile("scripts/sandbox/ax/plan.example.json", "utf8")),
    endpoint_host: "127.0.0.1",
  };
}
export class EnrollmentFixtureNative extends EnrollmentNative {
  objects = new Map<string, NativeObject>();
  profiles: NativeObject[] = [];
  shared = new Map<string, NativeObject>();
  writes: string[] = [];
  lost = new Set<string>();
  constructor(value: unknown) {
    super(parseAxEnrollmentPlan(value));
  }
  override async get(kind: string, name: string, namespace?: string) {
    return structuredClone(this.objects.get(`${kind.toLowerCase()}/${namespace ?? ""}/${name}`));
  }
  override async k(args: string[], input?: string | Buffer) {
    if (args[0] === "replace" && args.includes("-f")) {
      const value = nativeObject(JSON.parse(String(input)));
      const key = `${value.kind!.toLowerCase()}/${value.metadata.namespace ?? ""}/${value.metadata.name}`;
      const old = this.objects.get(key);
      if (!old || old.metadata.uid !== value.metadata.uid) throw Error("Replacement UID differs");
      this.objects.set(key, value);
      this.writes.push(key);
      return Buffer.from(JSON.stringify(value));
    }
    if (args[0] === "create" && args.includes("-f")) {
      const value = nativeObject(JSON.parse(String(input)));
      const observed = {
        ...value,
        metadata: { ...value.metadata, uid: fixtureUid(this.objects.size + 10) },
      };
      if (args.includes("--dry-run=server")) return Buffer.from(JSON.stringify(value));
      this.objects.set(
        `${value.kind!.toLowerCase()}/${value.metadata.namespace ?? ""}/${value.metadata.name}`,
        observed,
      );
      this.writes.push(documentKey(value));
      if (this.lost.delete("kubernetes")) throw Error("lost Kubernetes create reply");
      return Buffer.from(JSON.stringify(observed));
    }
    if (args.includes("wait")) return Buffer.from("");
    throw Error("Unexpected fake Kubernetes operation: " + args.join(" "));
  }
  override async ate(args: string[]) {
    if (args[0] === "get" && args[1] === "atespaces")
      return Buffer.from(
        JSON.stringify({ atespaces: [{ metadata: { name: "default", uid: fixtureUid(2) } }] }),
      );
    if (args[0] === "get" && args[1] === "actor-templates")
      return Buffer.from(JSON.stringify({ actorTemplates: this.profiles }));
    if (args[0] === "create") {
      const value = nativeObject(JSON.parse(await readFile(args.at(-1)!, "utf8")));
      this.profiles.push({ ...value, metadata: { ...value.metadata, uid: fixtureUid(3) } });
      this.writes.push("profile");
      if (this.lost.delete("profile")) throw Error("lost profile reply");
      return Buffer.from("");
    }
    return Buffer.from(JSON.stringify(this.profiles.find((p) => p.metadata.name === args[2])));
  }
  override async ax(args: string[]) {
    if (args[0] === "get" && ["workspaces", "gateways"].includes(args[1]))
      return Buffer.from(
        "NAME\n" +
          [...this.shared.values()]
            .filter((v) => v.kind!.toLowerCase() + "s" === args[1])
            .map((v) => v.metadata.name)
            .join("\n"),
      );
    if (args[0] === "get") return Buffer.from(JSON.stringify(this.shared.get(args[2])));
    const value = nativeObject(JSON.parse(await readFile(args.at(-1)!, "utf8")));
    this.shared.set(value.metadata.name, {
      ...value,
      metadata: { ...value.metadata, uid: fixtureUid(this.shared.size + 4) },
    });
    this.writes.push(value.kind!);
    if (this.lost.delete("shared")) throw Error("lost AX apply reply");
    return Buffer.from("");
  }
  override async close() {}
}

export class EnrollmentFixture extends Enrollment {
  declare readonly native: EnrollmentFixtureNative;
  constructor(value: unknown, native = new EnrollmentFixtureNative(value)) {
    super(value, native);
  }
  override async validatePlatform() {
    return {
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
  }
  override async resources() {
    return [
      nativeObject({
        apiVersion: "v1",
        kind: "Namespace",
        metadata: { name: "abra-client", labels: { [applicationOwner]: this.native.plan.owner } },
      }),
    ];
  }
  override async grants() {
    return async () => {};
  }
  override async publishClient(operation: EnrollmentOperation) {
    return {
      endpoints: axFixtureEnvironment.endpoints,
      mode: "ax",
      state_directory: operation.state,
      installation_uid: fixtureUid(1),
      atespace: "default",
      workspace: this.native.plan.workspace.metadata!.name,
      gateway: this.native.plan.gateway.metadata!.name,
      access_boundary: "isolated-installation",
      preview_port: this.native.plan.preview_port,
    };
  }
  enrollFixture(root: string) {
    return this.enroll(join(root, "state"), join(root, "locks"));
  }
}
