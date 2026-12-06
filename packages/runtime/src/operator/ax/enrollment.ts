import { endpointResources } from "./enrollment-endpoints.ts";
import { fromJsonString, toJson } from "@bufbuild/protobuf";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { Effect, Schema } from "effect";
import { parseDocument } from "yaml";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../../storage/lock.ts";
import { CrewError } from "../../errors.ts";
import { sha256Json } from "../../digest.ts";
import {
  parseAxEnrollmentPlan,
  enrollmentDefinitions,
  enrollmentDeclarations,
} from "./ax-enrollment-contract.ts";
import {
  privateDirectory,
  privateJson,
  readPrivateJson,
} from "../../sandbox/credential-material.ts";
import { EnrollmentOperation, enrollmentContent } from "./enrollment-operation.ts";
import {
  enrollmentResources,
  applicationOwner,
  enrollmentOperationLabel,
} from "./enrollment-resources.ts";
import { validateEnrollmentPlatform } from "./enrollment-platform.ts";
import { enrollmentGrants } from "./enrollment-grants.ts";
import { publishEnrollmentClient } from "./enrollment-client.ts";
import {
  EnrollmentNative,
  nativeObject,
  documentKey,
  type NativeObject,
} from "./operator-native.ts";
import {
  ActorTemplateSchema,
  ListActorTemplatesResponseSchema,
  ListAtespacesResponseSchema,
} from "@abracode/ax/protocol/api/ateapi/v1/ateapi_pb";
import { WorkspaceSchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/workspace_pb";
import { GatewaySchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/gateway_pb";

async function privateState(path: string) {
  for (const directory of [path, join(path, "client"), join(path, "bin")])
    await privateDirectory(directory);
}

/** Application enrollment only. AX owns the installation and its native worker pool. */
export class Enrollment {
  readonly native: EnrollmentNative;
  stage = "public input validation";
  constructor(value: unknown, native?: EnrollmentNative) {
    const plan = parseAxEnrollmentPlan(value);
    this.native = native ?? new EnrollmentNative(plan);
  }
  validatePlatform() {
    return validateEnrollmentPlatform(this.native);
  }
  async resources(state: string): Promise<NativeObject[]> {
    return [
      ...(await enrollmentResources(this.native.plan)),
      ...(await endpointResources(this.native.plan, state)),
    ];
  }
  grants(operation: EnrollmentOperation) {
    return enrollmentGrants(this.native, operation);
  }
  publishClient(
    operation: EnrollmentOperation,
    local: Awaited<ReturnType<Enrollment["validatePlatform"]>>,
  ) {
    return publishEnrollmentClient(this.native, operation, local);
  }
  private async shared(kind: "Workspace" | "Gateway", name: string) {
    const rows = (await this.native.ax(["get", kind.toLowerCase() + "s"]))
      .toString()
      .split("\n")
      .slice(1);
    if (!rows.some((row) => row.trim().split(/\s+/)[0] === name)) return undefined;
    const value = JSON.stringify(
      parseDocument((await this.native.ax(["get", kind.toLowerCase(), name])).toString()).toJSON(),
    );
    return nativeObject(
      kind === "Workspace"
        ? toJson(WorkspaceSchema, fromJsonString(WorkspaceSchema, value))
        : toJson(GatewaySchema, fromJsonString(GatewaySchema, value)),
    );
  }
  async enroll(requested: string, lockRoot?: string) {
    const state = resolve(requested);
    await privateState(state);
    this.stage = "native installation validation";
    const local = await this.validatePlatform();
    const installation = Schema.decodeSync(Schema.String.check(Schema.isUUID()))(
      local.installation_uid,
    );
    const old = await readPrivateJson(join(state, "client/ax-enrollment.json"));
    if (old && typeof old === "object" && "version" in old && old.version !== 2)
      throw new CrewError(
        "AX_ENROLLMENT_UNSUPPORTED",
        "Unsupported application enrollment v1; preserve its bytes, explicitly clean selected owned work and enroll fresh state",
      );
    const locks = new FileLocks(
      AbsolutePath.make(
        lockRoot ?? join(homedir(), ".local/state/abracode/ax-enrollment", installation),
      ),
    );
    return Effect.runPromise(
      locks.with(
        LockKey.make("enrollment"),
        () => Effect.tryPromise({ try: () => this.publish(state, local), catch: CrewError.from }),
        { waitSeconds: 30 },
      ),
    );
  }
  private async publish(state: string, local: Awaited<ReturnType<Enrollment["validatePlatform"]>>) {
    const native = this.native,
      plan = native.plan;
    const definitions = enrollmentDefinitions(plan);
    const recipe = sha256Json({
      definitions,
      providers: plan.providers,
      preview_port: plan.preview_port,
      endpoint_ports: plan.endpoint_ports,
      endpoint_host: plan.endpoint_host,
      endpoints_version: 1,
      declarations: enrollmentDeclarations(plan),
      owner: plan.owner,
      release: plan.release,
    });
    const operation = await EnrollmentOperation.open(
      state,
      plan.owner,
      local.installation_uid,
      recipe,
    );
    this.stage = "application resource preflight";
    const resources: NativeObject[] = (await this.resources(state)).map((value) => ({
      ...value,
      metadata: {
        ...value.metadata,
        labels: { ...value.metadata.labels, [enrollmentOperationLabel]: operation.value.id },
      },
    }));
    const existing = new Map<string, NativeObject>();
    const verify = (
      key: string,
      desired: NativeObject,
      observed: NativeObject | undefined,
      labelled: boolean,
    ) => {
      const step = operation.step(key);
      if (step && step.desired !== enrollmentContent(desired))
        throw Error("Conflicting enrollment recipe: " + key);
      if (observed) {
        if (
          !step ||
          !observed.metadata.uid ||
          (step.uid && step.uid !== observed.metadata.uid) ||
          !step.expected ||
          (enrollmentContent(observed) !== step.expected &&
            !(!step.complete && enrollmentContent(observed) === step.before)) ||
          (labelled &&
            (observed.metadata.labels?.[applicationOwner] !== plan.owner ||
              (!step.uid &&
                observed.metadata.labels?.[enrollmentOperationLabel] !== operation.value.id))) ||
          (!labelled && !step.uid && step.before !== null)
        )
          throw Error("Application resource identity/definition conflict: " + key);
      } else if (step?.uid) throw Error("Captured enrollment resource is missing: " + key);
    };
    for (const value of resources) {
      const key = documentKey(value),
        m = value.metadata;
      const old = await native.get(value.kind!, m.name, m.namespace);
      const retained = operation.step(key);
      if (old && retained && retained.desired !== enrollmentContent(value)) {
        const previousHash = enrollmentContent(old);
        let allowed = false;
        if (value.kind === "Role" && ["controller-route", "abra-ax-client"].includes(m.name)) {
          const rules = Schema.decodeUnknownSync(
            Schema.Array(
              Schema.Struct({
                apiGroups: Schema.Array(Schema.String),
                resources: Schema.Array(Schema.String),
                resourceNames: Schema.optional(Schema.Array(Schema.String)),
                verbs: Schema.Array(Schema.String),
              }),
            ),
          )(old.rules);
          allowed =
            sha256Json(rules.filter((rule) => !rule.resources.includes("pods/portforward"))) ===
            sha256Json(value.rules);
        }
        if (value.kind === "ClusterRole" && m.name === "abra-ax-observations") {
          const rules = Schema.decodeUnknownSync(
            Schema.Array(
              Schema.Struct({
                apiGroups: Schema.Array(Schema.String),
                resources: Schema.Array(Schema.String),
                resourceNames: Schema.Array(Schema.String),
                verbs: Schema.Array(Schema.String),
              }),
            ),
          )(value.rules);
          const original = rules
            .map((rule) => ({
              ...rule,
              resourceNames: rule.resourceNames.filter(
                (name) => !["controller-endpoint", "controller-endpoint-code"].includes(name),
              ),
            }))
            .filter((rule) => rule.resourceNames.length > 0);
          allowed =
            rules.every((rule) => rule.verbs.length === 1 && rule.verbs[0] === "get") &&
            sha256Json(original) === sha256Json(old.rules);
        }
        if (value.kind === "Secret" && m.name === "controller-endpoint-tls") {
          const data = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.String));
          allowed = data(old.data)["ca.pem"] === data(value.data)["ca.pem"];
        }
        if (!allowed || previousHash !== retained.expected || retained.uid !== old.metadata.uid)
          throw Error("Application resource identity/definition conflict: " + key);
        operation.value.steps[key] = {
          desired: enrollmentContent(value),
          before: previousHash,
          expected: enrollmentContent(value),
          uid: retained.uid,
          complete: false,
        };
        await operation.save();
      }
      verify(key, value, old, true);
      if (old) existing.set(key, old);
    }
    const shared = [definitions.workspace, definitions.gateway, definitions.verification_gateway]
      .filter((value) => value !== undefined)
      .map(nativeObject)
      .map((value) => ({
        ...value,
        metadata: {
          ...value.metadata,
          labels: {
            ...value.metadata.labels,
            [applicationOwner]: plan.owner,
            [enrollmentOperationLabel]: operation.value.id,
          },
        },
      }));
    for (const value of shared) {
      const key = documentKey(value);
      const old = await this.shared(value.kind as "Workspace" | "Gateway", value.metadata.name);
      verify(key, value, old, true);
      if (old) existing.set(key, old);
    }
    const spaces = fromJsonString(
      ListAtespacesResponseSchema,
      (await native.ate(["get", "atespaces", "-o", "json"])).toString(),
    );
    const profiles = spaces.atespaces.some((space) => space.metadata?.name === "default")
      ? fromJsonString(
          ListActorTemplatesResponseSchema,
          (await native.ate(["get", "actor-templates", "-a", "default", "-o", "json"])).toString(),
        ).actorTemplates
      : [];
    const profileDefinition = nativeObject(definitions.profile);
    const profileKey = "profile/" + profileDefinition.metadata.name;
    const profile = profiles.find(
      (value) => value.metadata?.name === profileDefinition.metadata.name,
    );
    const currentProfile = profile && nativeObject(toJson(ActorTemplateSchema, profile));
    verify(profileKey, profileDefinition, currentProfile, false);
    const grant = await this.grants(operation); // Detect all available native conflicts before writes.
    await operation.save();
    await operation.prepare(
      profileKey,
      enrollmentContent(profileDefinition),
      null,
      enrollmentContent(profileDefinition),
      currentProfile?.metadata.uid,
    );
    for (const value of [...resources, ...shared]) {
      const key = documentKey(value),
        old = existing.get(key);
      await operation.prepare(
        key,
        enrollmentContent(value),
        null,
        old ? enrollmentContent(old) : resources.includes(value) ? "" : enrollmentContent(value),
        old?.metadata.uid,
      );
    }
    this.stage = "application publication";
    for (const value of resources) {
      const key = documentKey(value),
        m = value.metadata,
        step = operation.step(key)!;
      const prior = existing.get(key);
      if (
        prior &&
        !step.complete &&
        enrollmentContent(prior) === step.before &&
        step.before !== step.expected
      ) {
        await native.k(
          ["replace", "-f", "-"],
          JSON.stringify({
            ...value,
            metadata: {
              ...value.metadata,
              uid: prior.metadata.uid,
              resourceVersion: prior.metadata.resourceVersion,
            },
          }),
        );
      }
      if (!existing.has(key)) {
        if (!step.expected) {
          const defaulted = nativeObject(
            JSON.parse(
              (
                await native.k(
                  ["create", "--dry-run=server", "-f", "-", "-o", "json"],
                  JSON.stringify(value),
                )
              ).toString(),
            ),
          );
          step.expected = enrollmentContent(defaulted);
          await operation.save();
        }
        try {
          await native.k(["create", "-f", "-"], JSON.stringify(value));
        } catch (error) {
          const observed = await native.get(value.kind!, m.name, m.namespace);
          verify(key, value, observed, true);
          if (!observed) throw error;
        }
      }
      const observed = await native.get(value.kind!, m.name, m.namespace);
      verify(key, value, observed, true);
      if (!observed?.metadata.uid) throw Error("Application creation is unconfirmed: " + key);
      await operation.observed(key, enrollmentContent(observed), observed.metadata.uid);
    }
    await native.k(
      [
        "-n",
        "abra-client",
        "wait",
        "--for=condition=Ready",
        "pod/controller-tunnel",
        "--timeout=120s",
      ],
      undefined,
      150000,
    );
    this.stage = "native controller grants";
    await grant();
    this.stage = "memory Workspace publication";
    if (!currentProfile) {
      const path = join(state, "client/profile-definition.json");
      await privateJson(path, definitions.profile);
      try {
        await native.ate(["create", "actor-template", "-f", path]);
      } catch (error) {
        const found = fromJsonString(
          ListActorTemplatesResponseSchema,
          (await native.ate(["get", "actor-templates", "-a", "default", "-o", "json"])).toString(),
        );
        if (!found.actorTemplates.some((p) => p.metadata?.name === profileDefinition.metadata.name))
          throw error;
      }
    }
    const observedProfile = nativeObject(
      toJson(
        ActorTemplateSchema,
        fromJsonString(
          ActorTemplateSchema,
          (
            await native.ate([
              "get",
              "actor-template",
              profileDefinition.metadata.name,
              "-a",
              "default",
              "-o",
              "json",
            ])
          ).toString(),
        ),
      ),
    );
    verify(profileKey, profileDefinition, observedProfile, false);
    await operation.observed(
      profileKey,
      enrollmentContent(observedProfile),
      observedProfile.metadata.uid,
    );
    for (const value of shared) {
      const key = documentKey(value);
      if (!existing.has(key)) {
        const path = join(state, "client", value.kind + "-" + value.metadata.name + ".json");
        await privateJson(path, value);
        try {
          await native.ax(["apply", "-f", path]);
        } catch (error) {
          if (!(await this.shared(value.kind as "Workspace" | "Gateway", value.metadata.name)))
            throw error;
        }
      }
      const observed = await this.shared(
        value.kind as "Workspace" | "Gateway",
        value.metadata.name,
      );
      verify(key, value, observed, true);
      await operation.observed(key, enrollmentContent(observed!), observed!.metadata.uid);
    }
    this.stage = "private routine publication";
    const environment = await this.publishClient(operation, local);
    operation.value.complete = true;
    await operation.save();
    return environment;
  }
  close() {
    return this.native.close();
  }
}
