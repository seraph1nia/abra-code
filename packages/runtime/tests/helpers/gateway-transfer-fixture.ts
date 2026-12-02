import jsonpatch from "fast-json-patch";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";
import { GatewayFixtureNative, gatewayDefault } from "./gateway-fixture.ts";

/** Fake Kubernetes owns persistent bytes independently of the operator's backup files. */
export class GatewayTransferFixture extends GatewayFixtureNative {
  login: Buffer = Buffer.alloc(0);
  database = Buffer.from("database with stable scoped keys");
  constructor() {
    super("/private/admin");
    const egress = gatewayDefault(
      nativeObject({
        apiVersion: "apps/v1",
        kind: "Deployment",
        metadata: {
          name: "atenet-egress",
          namespace: "ate-system",
          uid: "native-egress",
          resourceVersion: "1",
        },
        spec: {
          replicas: 1,
          template: {
            metadata: { labels: { app: "envoy" } },
            spec: {
              containers: [{ name: "envoy", image: "native-envoy", volumeMounts: [] }],
              volumes: [],
              initContainers: [],
            },
          },
        },
      }),
    );
    this.objects.set("deployment/ate-system/atenet-egress", egress);
  }
  override async get(kind: string, name: string, namespace?: string) {
    if (kind.toLowerCase() === "namespace" && name === "ax-system")
      return nativeObject({ kind: "Namespace", metadata: { name, uid: "same-installation" } });
    return super.get(kind, name, namespace);
  }
  override async k(args: string[], input?: string | Buffer) {
    if (args.includes("wait")) return Buffer.from("");
    if (args[0] === "delete") {
      const key = "pod/abra-model/litellm-state",
        value = this.objects.get(key)!;
      if (JSON.parse(String(input)).preconditions.uid !== value.metadata.uid)
        throw Error("UID precondition");
      this.objects.delete(key);
      this.writes.push("delete-state-pod");
      return Buffer.from("");
    }
    if (args.includes("patch")) {
      const egress = args.includes("deployment/atenet-egress"),
        key = egress ? "deployment/ate-system/atenet-egress" : "deployment/abra-model/litellm";
      const old = this.objects.get(key)!;
      if (egress) {
        const patch = JSON.parse(args.at(-1)!);
        if (patch.metadata.uid !== old.metadata.uid) throw Error("UID precondition");
        const value = JSON.parse(JSON.stringify(old));
        value.spec.template.spec = patch.spec.template.spec;
        this.objects.set(key, nativeObject(value));
      } else
        this.objects.set(
          key,
          nativeObject(
            jsonpatch.applyPatch(structuredClone(old), JSON.parse(args.at(-1)!)).newDocument,
          ),
        );
      this.writes.push(egress ? "trust" : "scale");
      return Buffer.from("");
    }
    if (args.includes("exec")) {
      if (args.includes("pg_dump")) return this.database;
      if (args.includes("pg_restore")) {
        this.database = Buffer.from(input!);
        this.writes.push("restore-database");
        return Buffer.from("");
      }
      if (args.includes("-cf")) return this.login;
      if (args.includes("-xf")) {
        this.login = Buffer.from(input!);
        this.writes.push("restore-login");
        return Buffer.from("");
      }
      if (args.includes("test -s /login/auth.json")) {
        if (!this.login.length) throw Error("login missing");
        return Buffer.from("");
      }
    }
    return super.k(args, input);
  }
}
