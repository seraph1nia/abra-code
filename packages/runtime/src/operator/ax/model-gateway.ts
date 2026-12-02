import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { CrewError } from "../../errors.ts";
import { axRelease } from "../../sandbox/ax-contract.ts";
import { applicationOwner } from "./enrollment-resources.ts";
import { atomicPrivate, privateDirectory } from "../../sandbox/credential-material.ts";
import { KubeOperator, nativeObject, type NativeObject } from "./operator-native.ts";
import {
  gatewayDefinitions,
  gatewayContent,
  initializeGateway,
  modelNamespace,
} from "./gateway-definition.ts";
import { gatewayJson, gatewayProbe } from "./gateway-http.ts";
import { checkGatewayTrust } from "./gateway-trust.ts";

export class ModelGateway {
  constructor(
    readonly native: KubeOperator,
    readonly state: string,
    readonly owner = "abra-local",
  ) {}
  async privateState() {
    await privateDirectory(this.state, true);
  }
  async initialize(model?: string) {
    await this.privateState();
    return initializeGateway(this.state, model);
  }
  async definitions() {
    await this.privateState();
    return gatewayDefinitions(this.state, this.owner);
  }
  async own(kind: string, name: string, namespace?: string) {
    const value = await this.native.get(kind, name, namespace);
    if (
      value &&
      (value.kind?.toLowerCase() !== kind.toLowerCase() ||
        value.metadata.name !== name ||
        (namespace && value.metadata.namespace !== namespace) ||
        value.metadata.labels?.[applicationOwner] !== this.owner)
    )
      throw new CrewError(
        "AX_GATEWAY_OWNERSHIP",
        "Gateway resource ownership conflict: " + kind + "/" + name,
      );
    return value;
  }
  async defaulted(value: NativeObject) {
    // A distinct dry-run name avoids AlreadyExists without publishing a probe object.
    const input = {
      ...value,
      metadata: { ...value.metadata, name: "abra-dryrun-" + randomUUID().slice(0, 8) },
    };
    const result = nativeObject(
      JSON.parse(
        (
          await this.native.k(
            ["create", "--dry-run=server", "-f", "-", "-o", "json"],
            JSON.stringify(input),
          )
        ).toString(),
      ),
    );
    return {
      ...result,
      metadata: {
        ...result.metadata,
        name: value.metadata.name,
        ...(value.kind === "Namespace" &&
          result.metadata.labels?.["kubernetes.io/metadata.name"] && {
            labels: {
              ...result.metadata.labels,
              "kubernetes.io/metadata.name": value.metadata.name,
            },
          }),
      },
    };
  }
  async validate(value: NativeObject, existing?: NativeObject) {
    const old =
      existing ?? (await this.own(value.kind!, value.metadata.name, value.metadata.namespace));
    if (!old) return;
    for (const [key, expected] of Object.entries(value.metadata.labels ?? {}))
      if (old.metadata.labels?.[key] !== expected)
        throw new CrewError(
          "AX_GATEWAY_CONFIGURATION",
          "Gateway relied-upon labels differ: " + value.metadata.name,
        );
    if (gatewayContent(old) !== gatewayContent(await this.defaulted(value)))
      throw new CrewError(
        "AX_GATEWAY_CONFIGURATION",
        "Existing gateway operative configuration differs: " +
          value.kind +
          "/" +
          value.metadata.name,
      );
    return old;
  }
  async preflight() {
    const resources = await this.definitions();
    const found = new Map<string, NativeObject>();
    for (const value of resources) {
      const old = await this.validate(value);
      if (old) found.set(value.kind + "/" + value.metadata.name, old);
    }
    const statePod = this.stateDefinition();
    await this.validate(statePod);
    const key = await this.readScopedKey(),
      existingKey = await this.own("Secret", "abra-chatgpt", "ax-system");
    if (existingKey && !key)
      throw Error("Existing scoped key lacks its private receipt; do not generate a replacement");
    if (existingKey && key) await this.validate(this.scopedDefinition(key), existingKey);
    await checkGatewayTrust(this);
    return { resources, found };
  }
  async prepare() {
    const { resources, found } = await this.preflight();
    for (const value of resources)
      if (!found.has(value.kind + "/" + value.metadata.name)) {
        try {
          await this.native.k(["create", "-f", "-"], JSON.stringify(value));
        } catch (error) {
          if (!(await this.validate(value))) throw error;
        }
      }
    await this.native.k(
      ["-n", modelNamespace, "rollout", "status", "statefulset/litellm-db", "--timeout=180s"],
      undefined,
      190000,
    );
  }
  private async scale(replicas: 0 | 1) {
    const old = await this.own("Deployment", "litellm", modelNamespace);
    if (!old?.metadata.uid) throw Error("Prepare the owned gateway before starting it");
    await this.native.k([
      "-n",
      modelNamespace,
      "patch",
      "deployment/litellm",
      "--type=json",
      "--patch",
      JSON.stringify([
        { op: "test", path: "/metadata/uid", value: old.metadata.uid },
        { op: "test", path: "/metadata/resourceVersion", value: old.metadata.resourceVersion },
        { op: "replace", path: "/spec/replicas", value: replicas },
      ]),
    ]);
  }
  async quiesce() {
    await this.preflight();
    if (!(await this.own("Deployment", "litellm", modelNamespace))) return;
    await this.scale(0);
    await this.native.k(
      ["-n", modelNamespace, "wait", "--for=delete", "pod", "-l", "app=litellm", "--timeout=90s"],
      undefined,
      100000,
    );
  }
  stateDefinition() {
    return nativeObject({
      apiVersion: "v1",
      kind: "Pod",
      metadata: {
        name: "litellm-state",
        namespace: modelNamespace,
        labels: { [applicationOwner]: this.owner },
      },
      spec: {
        automountServiceAccountToken: false,
        restartPolicy: "Never",
        initContainers: [
          {
            name: "permissions",
            image: axRelease.litellm_image,
            command: ["/bin/sh", "-ec", "chown 65532:65532 /login; chmod 700 /login"],
            securityContext: { runAsUser: 0 },
            volumeMounts: [{ name: "login", mountPath: "/login" }],
          },
        ],
        securityContext: { runAsUser: 65532, runAsGroup: 65532, fsGroup: 65532 },
        containers: [
          {
            name: "state",
            image: axRelease.litellm_image,
            command: ["/bin/sh", "-ec", "sleep infinity"],
            volumeMounts: [{ name: "login", mountPath: "/login" }],
          },
        ],
        volumes: [{ name: "login", persistentVolumeClaim: { claimName: "chatgpt-login" } }],
      },
    });
  }
  async statePod() {
    const proxy = await this.own("Deployment", "litellm", modelNamespace);
    const spec = Schema.decodeUnknownSync(Schema.Struct({ replicas: Schema.Int }))(proxy?.spec);
    if (spec.replicas !== 0) throw Error("Quiesce the token writer before accessing login state");
    const definition = this.stateDefinition();
    if (!(await this.validate(definition)))
      await this.native.k(["create", "-f", "-"], JSON.stringify(definition));
    await this.native.k(
      [
        "-n",
        modelNamespace,
        "wait",
        "--for=condition=Ready",
        "pod/litellm-state",
        "--timeout=120s",
      ],
      undefined,
      130000,
    );
  }
  async stopStatePod() {
    const old = await this.validate(this.stateDefinition());
    if (!old) return;
    if (!old.metadata.uid) throw Error("State Pod identity unavailable");
    await this.native.k(
      ["delete", "--raw", "/api/v1/namespaces/abra-model/pods/litellm-state", "-f", "-"],
      JSON.stringify({
        apiVersion: "v1",
        kind: "DeleteOptions",
        preconditions: { uid: old.metadata.uid },
      }),
    );
    await this.native.k(
      ["-n", modelNamespace, "wait", "--for=delete", "pod/litellm-state", "--timeout=90s"],
      undefined,
      100000,
    );
  }
  async start() {
    await this.preflight();
    await this.stopStatePod();
    await this.scale(1);
    await this.native.k(
      ["-n", modelNamespace, "rollout", "status", "deployment/litellm", "--timeout=240s"],
      undefined,
      250000,
    );
  }
  request(path: string, key: string, body?: unknown) {
    return gatewayJson(this.native, this.state, path, key, body);
  }
  async probe() {
    await this.preflight();
    const key = await this.readScopedKey();
    if (!key) throw Error("Publish the model-scoped key before probing");
    return {
      ...(await gatewayProbe(this.native, this.state, key)),
      selected_model: (await this.initialize()).model,
    };
  }
  async key() {
    await this.preflight();
    const path = join(this.state, "scoped.key");
    let key = await this.readScopedKey();
    const old = await this.own("Secret", "abra-chatgpt", "ax-system");
    if (!key) {
      key = Schema.decodeUnknownSync(Schema.Struct({ key: Schema.String }))(
        await this.request("/key/generate", (await this.initialize()).master_key, {
          models: ["abra-apply"],
          key_alias: "abra-native-worker",
          metadata: { owner: this.owner },
        }),
      ).key;
      await atomicPrivate(path, key);
    }
    const models = Schema.decodeUnknownSync(
      Schema.Struct({ data: Schema.Array(Schema.Struct({ id: Schema.String })) }),
    )(await this.request("/v1/models", key));
    if (models.data.length !== 1 || models.data[0].id !== "abra-apply")
      throw Error("Proxy key is not scoped to the intended worker model");
    if (!old)
      await this.native.k(["create", "-f", "-"], JSON.stringify(this.scopedDefinition(key)));
  }
  private readScopedKey() {
    return readFile(join(this.state, "scoped.key"), "utf8").then(
      (v) => v.trim(),
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw Error("Cannot read the existing scoped key");
      },
    );
  }
  private scopedDefinition(value: string) {
    return nativeObject({
      apiVersion: "v1",
      kind: "Secret",
      metadata: {
        name: "abra-chatgpt",
        namespace: "ax-system",
        labels: { [applicationOwner]: this.owner, "ax.io/credential": "true" },
      },
      stringData: { key: value },
    });
  }
}
