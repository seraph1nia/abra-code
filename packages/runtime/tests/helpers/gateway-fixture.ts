import {
  KubeOperator,
  nativeObject,
  type NativeObject,
} from "../../src/operator/ax/operator-native.ts";

export const gatewayKey = (v: NativeObject) =>
  `${v.kind!.toLowerCase()}/${v.metadata.namespace ?? ""}/${v.metadata.name}`;
export function gatewayDefault(value: NativeObject) {
  const result = JSON.parse(JSON.stringify(value));
  result.metadata.uid = "captured";
  result.metadata.resourceVersion = "1";
  if (result.kind === "Namespace")
    result.metadata.labels["kubernetes.io/metadata.name"] = result.metadata.name;
  if (result.kind === "Secret") {
    result.type ??= "Opaque";
    if (result.stringData) {
      result.data = Object.fromEntries(
        Object.entries(result.stringData).map(([k, v]) => [
          k,
          Buffer.from(String(v)).toString("base64"),
        ]),
      );
      delete result.stringData;
    }
  }
  if (result.kind === "Service") {
    result.spec.type ??= "ClusterIP";
    for (const port of result.spec.ports) port.protocol ??= "TCP";
  }
  if (result.kind === "Deployment") result.spec.revisionHistoryLimit ??= 10;
  return nativeObject(result);
}
export class GatewayFixtureNative extends KubeOperator {
  objects = new Map<string, NativeObject>();
  writes: string[] = [];
  override async get(kind: string, name: string, namespace?: string) {
    return structuredClone(this.objects.get(`${kind.toLowerCase()}/${namespace ?? ""}/${name}`));
  }
  override async k(args: string[], input?: string | Buffer): Promise<Buffer> {
    if (args[0] === "create") {
      const value = gatewayDefault(nativeObject(JSON.parse(String(input))));
      if (!args.includes("--dry-run=server")) {
        this.objects.set(gatewayKey(value), value);
        this.writes.push(gatewayKey(value));
      }
      return Buffer.from(JSON.stringify(value));
    }
    if (args.includes("rollout")) return Buffer.from("");
    throw Error("Unexpected fake gateway mutation: " + args.join(" "));
  }
}
