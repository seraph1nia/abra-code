import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { Schema } from "effect";
import { ActorUid } from "@abracode/contracts/workflow/worker-report";
import type { AxEnvironment, CodingEnvironment } from "../config/contracts.ts";
import { CrewError } from "../domain.ts";
import { sha256Json } from "../digest.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { SandboxAccess } from "./access.ts";
import {
  Substrate,
  actorName,
  type ActorIdentity,
  type ProvisionIdentity,
  type RetainedActor,
  type WorkerConfiguration,
  workerTemplateFields,
  type WorkerTemplate,
} from "./substrate.ts";

const revision = "f4fe6429d4c07442cfefda27ce0d1d9f9aed5868";
const run = promisify(execFile);
const Resource = Schema.Struct({
  metadata: Schema.Struct({ name: Schema.String, uid: ActorUid, atespace: Schema.String }),
  spec: Schema.Record(Schema.String, Schema.Json),
});
const Task = Schema.Struct({
  ...Resource.fields,
  status: Schema.Struct({
    actor: Schema.String,
    actorUid: ActorUid,
    state: Schema.String,
    ateTemplate: Schema.Struct({ name: Schema.String, atespace: Schema.String }),
    conditions: Schema.optional(
      Schema.Array(
        Schema.Struct({
          type: Schema.String,
          status: Schema.String,
          reason: Schema.optional(Schema.String),
        }),
      ),
    ),
  }),
});
const Actor = Schema.Struct({
  metadata: Schema.Struct({ name: Schema.String, uid: ActorUid }),
  actorTemplate: Schema.Struct({ name: Schema.String, atespace: Schema.String }),
  status: Schema.Struct({ state: Schema.String }),
});
const Template = Schema.Struct({
  metadata: Schema.Struct({ uid: ActorUid }),
  containers: Schema.Array(
    Schema.Struct({
      image: Schema.String,
      command: Schema.Array(Schema.String),
      env: Schema.optional(
        Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.String })),
      ),
    }),
  ),
  snapshotConfig: Schema.Struct({ preferredFidelity: Schema.String }),
});
const TemplateFields = Schema.Struct({
  containers: Schema.Array(Schema.Json),
  resources: Schema.optional(Schema.Json),
  workerSelector: Schema.optional(Schema.Json),
  snapshotConfig: Schema.Json,
  volumes: Schema.optional(Schema.Json),
});
const templateHash = (fields: Pick<WorkerTemplate, (typeof workerTemplateFields)[number]>) =>
  sha256Json(workerTemplateFields.map((field) => fields[field]));
const Qualification = Schema.Struct({
  schema_version: Schema.Literal(1),
  ax_revision: Schema.Literal(revision),
  installation_uid: Schema.String,
  atespace: Schema.String,
  template_uid: ActorUid,
  template_hash: Schema.String,
  image: Schema.String,
  profile: Schema.Literals(["memory", "rootfs"]),
  workloads: Schema.Struct({ writer: Schema.Boolean, commands: Schema.Boolean }),
});
const CapturedShared = Schema.Struct({
  name: Schema.String,
  uid: ActorUid,
  spec_hash: Schema.String,
});
const Intent = Schema.Struct({
  revision: Schema.Literal(revision),
  installation_uid: Schema.String,
  operation: Schema.String,
  profile_uid: ActorUid,
  template_uid: ActorUid,
  template_hash: Schema.String,
  workspace: CapturedShared,
  gateway: Schema.optional(CapturedShared),
});
type Environment = typeof AxEnvironment.Type;
type TaskValue = typeof Task.Type;
const identityError = (detail: string) =>
  new CrewError(
    "SANDBOX_IDENTITY",
    detail + ". Preserve the original AX resource and reconcile custody.",
  );

/** AX owns Task creation and lifecycle. The inherited transport retains Abra's native admission guards. */
export class Ax extends Substrate {
  protected override readonly space: string;
  protected override readonly nativePort = 4096;
  constructor(
    readonly axEnvironment: Environment,
    access?: SandboxAccess,
  ) {
    super({ ...axEnvironment, mode: "substrate" }, access);
    this.space = axEnvironment.atespace;
  }

  private async call(args: string[], input?: unknown, timeout = 90000) {
    await this.access.axReady(this.axEnvironment);
    const e = this.axEnvironment;
    const file = join(e.state_directory, "bin/ax");
    const argv = ["--server", "127.0.0.1:" + e.ax_port, "-a", this.space, ...args];
    try {
      if (input === undefined) {
        for (let attempt = 0; ; attempt++) {
          try {
            return (await run(file, argv, { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout;
          } catch (cause) {
            const detail = cause instanceof Error && "stderr" in cause ? String(cause.stderr) : "";
            // A restarted server can leave a dying external forward briefly listening.
            // Retry bounded reads only; mutating requests are always reconciled explicitly.
            if (
              args[0] !== "get" ||
              timeout <= 6000 ||
              attempt >= 2 ||
              !/Unavailable|DeadlineExceeded|ECONNREFUSED|transport is closing/.test(detail)
            )
              throw cause;
            await new Promise((resolve) => setTimeout(resolve, 500));
            await this.access.axReady(e);
          }
        }
      }
      return await new Promise<string>((resolve, reject) => {
        const child = spawn(file, argv, { stdio: ["pipe", "pipe", "pipe"], timeout });
        let output = "",
          error = "";
        child.on("error", reject);
        child.stdout.setEncoding("utf8").on("data", (value: string) => {
          output += value;
          if (output.length > 4 * 1024 * 1024) child.kill();
        });
        child.stderr.setEncoding("utf8").on("data", (value: string) => {
          error = (error + value).slice(-8192);
        });
        child.stdin.on("error", reject);
        child.on("close", (code) =>
          code === 0
            ? resolve(output)
            : reject(Object.assign(Error("AX request failed"), { stderr: error })),
        );
        child.stdin.end(JSON.stringify(input));
      });
    } catch (cause) {
      const stderr = cause instanceof Error && "stderr" in cause ? String(cause.stderr) : "";
      if (/code = NotFound\b/.test(stderr))
        throw new CrewError("AX_NOT_FOUND", "The original AX resource is absent");
      if (/code = (Unauthenticated|PermissionDenied)\b/.test(stderr))
        throw new CrewError(
          "AX_CREDENTIAL_WAIT",
          "AX denied the routine identity. Check its enrollment and effective access before reconciling the original operation.",
        );
      throw new CrewError(
        /code = ResourceExhausted\b/.test(stderr) ? "AX_CAPACITY_WAIT" : "AX_OPERATION_UNCERTAIN",
        /code = ResourceExhausted\b/.test(stderr)
          ? "AX has no available capacity. Keep the reservation and retry the original operation."
          : "AX did not confirm the original operation. Inspect its Task and actor before retrying; no replacement was allocated.",
      );
    }
  }

  private async resource(kind: string, name: string) {
    const value = Schema.decodeUnknownSync(Resource)(parse(await this.call(["get", kind, name])));
    if (value.metadata.name !== name || value.metadata.atespace !== this.space)
      throw identityError("AX returned another resource");
    return value;
  }

  private async task(name: string) {
    const raw = parse(await this.call(["get", "task", name]));
    const observed = Schema.decodeUnknownSync(
      Schema.Struct({
        metadata: Resource.fields.metadata,
        status: Schema.Struct({ state: Schema.String }),
      }),
    )(raw);
    if (observed.metadata.name !== name || observed.metadata.atespace !== this.space)
      throw identityError("AX returned another Task");
    if (observed.status.state === "TASK_STATE_QUEUED")
      throw new CrewError(
        "AX_CAPACITY_WAIT",
        `The original AX Task ${name} (${observed.metadata.uid}) is queued. Keep its reservation and inspect worker capacity; do not allocate a replacement.`,
      );
    const task = Schema.decodeUnknownSync(Task)(raw);
    if (
      task.metadata.name !== name ||
      task.metadata.atespace !== this.space ||
      task.status.actor !== name ||
      task.status.ateTemplate.atespace !== this.space ||
      task.status.ateTemplate.name !== name
    )
      throw identityError("AX returned another Task, actor or worker profile");
    return task;
  }

  private async nativeActor(name: string) {
    return Schema.decodeUnknownSync(Actor)(
      JSON.parse(await this.api(["get", "actor", name, "-a", this.space, "-o", "json"])),
    );
  }

  override async get(name: string) {
    const task = await this.task(name);
    const actor = await this.nativeActor(name);
    if (
      actor.metadata.name !== name ||
      actor.metadata.uid !== task.status.actorUid ||
      actor.actorTemplate.name !== task.status.ateTemplate.name ||
      actor.actorTemplate.atespace !== this.space
    )
      throw identityError("AX Task and Substrate actor receipts disagree");
    return { ...actor, task };
  }

  private async assertCustody(actor: ActorIdentity & { template_uid?: string }) {
    const e = this.axEnvironment;
    if (
      !actor.ax ||
      actor.ax.installation_uid !== e.installation_uid ||
      actor.ax.atespace !== this.space
    )
      throw identityError("Missing original AX installation and Task receipt");
    const native = await this.get(actor.name);
    const task = native.task;
    if (task.metadata.uid !== actor.ax.task_uid || task.status.actorUid !== actor.uid)
      throw identityError("The AX Task or actor incarnation changed");
    if (native.metadata.uid !== actor.uid)
      throw identityError("The native actor incarnation changed");
    const { abra: intent } = Schema.decodeUnknownSync(Schema.Struct({ abra: Intent }))(
      task.spec.config,
    );
    const credentialTemplate = JSON.parse(
      await this.api(["get", "actor-template", actor.name, "-a", this.space, "-o", "json"]),
    );
    if (
      Schema.decodeUnknownSync(Schema.Struct({ metadata: Schema.Struct({ uid: ActorUid }) }))(
        credentialTemplate,
      ).metadata.uid !== intent.template_uid ||
      (actor.template_uid !== undefined && actor.template_uid !== intent.template_uid) ||
      templateHash(Schema.decodeUnknownSync(TemplateFields)(credentialTemplate)) !==
        intent.template_hash
    )
      throw identityError("The private worker credential template changed");
    return { ...task, native };
  }

  protected override async assertClientIdentity(actor: ActorIdentity) {
    await this.assertRunning(actor);
  }

  override async assertRunning(actor: ActorIdentity) {
    const task = await this.assertCustody(actor);
    if (task.status.state !== "TASK_STATE_RUNNING")
      throw new CrewError(
        "SANDBOX_STOPPED",
        "The original AX Task is not running. Inspect capacity, Workspace setup and Task state before explicit resume.",
      );
    const conditions = task.status.conditions ?? [];
    if (
      conditions.some(
        (c) => c.type === "WorkspaceReady" && c.status === "False" && c.reason === "SetupFailed",
      )
    )
      throw new CrewError(
        "AX_WORKSPACE_SETUP",
        "The original AX Workspace setup failed. Inspect its versioned setup commands and Task conditions; preserve the Task and repair the original preparation.",
      );
    if (!conditions.some((c) => c.type === "Ready" && c.status === "True"))
      throw new CrewError(
        "AX_INITIALIZING",
        "AX has not confirmed runner and Workspace readiness. Keep the reservation and inspect the original Task conditions before retrying attachment.",
      );
    if (task.native.status.state !== "ACTOR_STATE_RUNNING")
      throw new CrewError(
        "SANDBOX_STOPPED",
        "The original AX actor is stopped. Resume its captured Task before attaching.",
      );
  }

  private async shared(kind: "workspace" | "gateway", captured: typeof CapturedShared.Type) {
    const value = await this.resource(kind, captured.name);
    if (value.metadata.uid !== captured.uid || sha256Json(value.spec) !== captured.spec_hash)
      throw identityError("The versioned AX " + kind + " changed");
  }

  private async assertShared(task: TaskValue) {
    const { abra: intent } = Schema.decodeUnknownSync(Schema.Struct({ abra: Intent }))(
      task.spec.config,
    );
    if (intent.installation_uid !== this.axEnvironment.installation_uid)
      throw identityError("The Task belongs to another installation");
    await this.shared("workspace", intent.workspace);
    if (intent.gateway) await this.shared("gateway", intent.gateway);
    const template = await this.template();
    if (template.metadata.uid !== intent.profile_uid)
      throw identityError("The shared AX profile was replaced");
  }

  private async template() {
    const raw = JSON.parse(
      await this.api([
        "get",
        "actor-template",
        this.axEnvironment.template,
        "-a",
        this.space,
        "-o",
        "json",
      ]),
    );
    const template = Schema.decodeUnknownSync(Template)(raw);
    const fidelity =
      this.axEnvironment.profile === "memory"
        ? "SNAPSHOT_FIDELITY_MEMORY"
        : "SNAPSHOT_FIDELITY_ROOTFS";
    if (
      template.containers.length !== 1 ||
      template.containers[0].command[0] !== "/usr/local/bin/ax-runner" ||
      !/@sha256:[0-9a-f]{64}$/.test(template.containers[0].image) ||
      "worker-" + template.containers[0].image.split("@sha256:")[1].slice(0, 48) !==
        this.axEnvironment.template ||
      template.snapshotConfig.preferredFidelity !== fidelity
    )
      throw new CrewError(
        "AX_PROFILE_INVALID",
        "AX's worker image, runner or snapshot profile differs from its pinned declaration",
      );
    return { ...template, fields: Schema.decodeUnknownSync(TemplateFields)(raw) };
  }

  override async provision(
    identity: ProvisionIdentity,
    config: WorkerConfiguration,
    verifier = false,
    retained?: RetainedActor,
  ) {
    const e = this.axEnvironment;
    const name = actorName(identity);
    const template = await this.template();
    let qualification: typeof Qualification.Type;
    try {
      let receipt: string;
      try {
        receipt = await readFile(
          join(e.state_directory, "ax/qualifications", template.metadata.uid + ".json"),
          "utf8",
        );
      } catch (error) {
        if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT")
          throw error;
        // Keep the original single-profile installation receipt readable.
        receipt = await readFile(join(e.state_directory, "ax/qualification.json"), "utf8");
      }
      qualification = Schema.decodeUnknownSync(Qualification)(JSON.parse(receipt));
    } catch {
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "AX qualification is missing or does not match the pinned runtime. Run native qualification for this installation and worker profile.",
      );
    }
    if (
      qualification.installation_uid !== e.installation_uid ||
      qualification.atespace !== this.space ||
      qualification.template_uid !== template.metadata.uid ||
      qualification.template_hash !== templateHash(template.fields) ||
      qualification.image !== template.containers[0].image ||
      qualification.profile !== e.profile ||
      !(verifier
        ? qualification.workloads.commands
        : qualification.workloads.writer && e.profile === "memory")
    )
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "The pinned AX profile has not qualified for this workload. Keep the captured backend and run its native qualification.",
      );
    const workspace = await this.resource("workspace", e.workspace);
    const gatewayName = verifier ? e.verification_gateway : e.gateway;
    const gateway = gatewayName ? await this.resource("gateway", gatewayName) : undefined;
    const { provider, ca } = await this.workerProvider(verifier);
    let task: TaskValue | undefined;
    try {
      task = await this.task(name);
    } catch (error) {
      if (!(error instanceof CrewError) || error.code !== "AX_NOT_FOUND") throw error;
    }
    if (!task) {
      if (retained) throw identityError("The retained AX Task is missing");
      const actors = Schema.decodeUnknownSync(
        Schema.Struct({ actors: Schema.optional(Schema.Array(Actor)) }),
      )(JSON.parse(await this.api(["get", "actors", "-a", this.space, "-o", "json"])));
      if (actors.actors?.some((actor) => actor.metadata.name === name))
        throw identityError("An actor exists without its original AX Task receipt");
    }
    const prior = task
      ? Schema.decodeUnknownSync(Schema.Struct({ abra: Intent }))(task.spec.config).abra
      : undefined;
    if (
      prior &&
      (prior.operation !== sha256Json(identity) || prior.installation_uid !== e.installation_uid)
    )
      throw identityError("The Task belongs to another original operation");
    const container = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(
      template.fields.containers[0],
    );
    const snapshot = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(
      template.fields.snapshotConfig,
    );
    // Native credentials retain the existing authenticated Substrate template boundary.
    // AX Task metadata carries only resource references and content digests.
    const credentialTemplate = await this.ensureWorkerTemplate(
      {
        ...template.fields,
        metadata: { name, atespace: this.space },
        snapshotConfig: {
          ...snapshot,
          goldenSnapshotConfig: { mode: "GOLDEN_SNAPSHOT_MODE_DISABLED" },
        },
        containers: [
          {
            ...container,
            env: [
              ...(template.containers[0].env ?? []).filter(
                ({ name }) =>
                  ![
                    "HOME",
                    "ABRA_CONFIG",
                    "OPENCODE_CONFIG",
                    "OPENCODE_SERVER_PASSWORD",
                    "ABRA_PROVIDER_CA",
                    "NODE_EXTRA_CA_CERTS",
                  ].includes(name),
              ),
              { name: "HOME", value: "/home/node" },
              { name: "OPENCODE_CONFIG", value: "/tmp/abra-worker.json" },
              {
                name: "ABRA_CONFIG",
                value: JSON.stringify({
                  ...config,
                  plugins: ["/opt/abra/plugin"],
                  providers: provider.providers ?? {},
                }),
              },
              { name: "OPENCODE_SERVER_PASSWORD", value: await this.password(name) },
              ...(ca ? [{ name: "ABRA_PROVIDER_CA", value: ca.toString() }] : []),
            ],
          },
        ],
      },
      retained ?? (prior ? { template_uid: prior.template_uid } : undefined),
    );
    const capture = (resource: typeof Resource.Type) => ({
      name: resource.metadata.name,
      uid: resource.metadata.uid,
      spec_hash: sha256Json(resource.spec),
    });
    const spec = {
      profile: { ateTemplate: { name, atespace: this.space } },
      workspace: { name: e.workspace },
      ...(gatewayName && { gateway: { name: gatewayName } }),
      commands: [
        "/bin/sh",
        "-ec",
        "umask 077; " +
          (ca
            ? 'printf %s "$ABRA_PROVIDER_CA" > /tmp/abra-provider-ca.pem; if [ -r /run/ate/egress-trust-bundle/trust-bundle.pem ]; then cat /run/ate/egress-trust-bundle/trust-bundle.pem >> /tmp/abra-provider-ca.pem; fi; export NODE_EXTRA_CA_CERTS=/tmp/abra-provider-ca.pem; '
            : "") +
          'printf %s "$ABRA_CONFIG" > /tmp/abra-worker.json; exec opencode serve --hostname 0.0.0.0 --port 4096',
      ],
      config: {
        abra: {
          revision,
          installation_uid: e.installation_uid,
          operation: sha256Json(identity),
          profile_uid: template.metadata.uid,
          template_uid: credentialTemplate.metadata.uid,
          template_hash: templateHash(credentialTemplate),
          workspace: capture(workspace),
          ...(gateway && { gateway: capture(gateway) }),
        },
      },
    };
    if (!task) {
      try {
        await this.call(["apply", "-f", "-"], {
          apiVersion: "ax.io/v1alpha1",
          kind: "Task",
          metadata: { name, atespace: this.space },
          spec,
        });
      } catch (error) {
        // One observation can recover a lost successful reply. No second create is issued.
        try {
          task = await this.task(name);
        } catch {
          throw error;
        }
      }
      task ??= await this.task(name);
    }
    // AX fills a correlation sessionId when it is omitted from the requested spec.
    const { sessionId: _session, ...actualSpec } = task.spec;
    if (canonicalJSON(actualSpec) !== canonicalJSON(spec))
      throw identityError("The Task's immutable inputs differ from its original operation");
    const actor = {
      name,
      uid: task.status.actorUid,
      template_uid: credentialTemplate.metadata.uid,
      template: e.template,
      ax: {
        installation_uid: e.installation_uid,
        atespace: this.space,
        task_uid: task.metadata.uid,
      },
    };
    if (
      retained &&
      (retained.name !== name ||
        retained.uid !== actor.uid ||
        retained.template_uid !== actor.template_uid ||
        canonicalJSON(retained.ax) !== canonicalJSON(actor.ax))
    )
      throw identityError("The retained AX provisioning receipt changed");
    await this.assertCustody(actor);
    return actor;
  }

  override async resume(actor: ActorIdentity) {
    const task = await this.assertCustody(actor);
    await this.assertShared(task);
    if (task.status.state !== "TASK_STATE_RUNNING") await this.call(["resume", "task", actor.name]);
    await this.assertRunning(actor);
  }

  override async suspend(actor: ActorIdentity) {
    const task = await this.assertCustody(actor);
    if (task.status.state !== "TASK_STATE_SUSPENDED")
      await this.call(["suspend", "task", actor.name]);
    const observed = await this.assertCustody(actor);
    if (observed.status.state !== "TASK_STATE_SUSPENDED")
      throw new CrewError(
        "SANDBOX_STOP_UNCONFIRMED",
        "AX did not confirm suspension of the original Task",
      );
  }

  override async retire(actor: ActorIdentity & { template_uid: string }) {
    let task: TaskValue;
    try {
      task = await this.assertCustody(actor);
    } catch (error) {
      if (!(error instanceof CrewError) || error.code !== "AX_NOT_FOUND") throw error;
      const actors = Schema.decodeUnknownSync(
        Schema.Struct({ actors: Schema.optional(Schema.Array(Actor)) }),
      )(JSON.parse(await this.api(["get", "actors", "-a", this.space, "-o", "json"])));
      if (actors.actors?.some((current) => current.metadata.name === actor.name))
        throw identityError("Task deletion is incomplete");
      await this.retireWorkerTemplate(actor);
      return;
    }
    if (task.status.state !== "TASK_STATE_SUSPENDED") await this.suspend(actor);
    await this.assertCustody(actor);
    await this.call(["delete", "task", actor.name]);
    try {
      await this.task(actor.name);
    } catch (error) {
      if (error instanceof CrewError && error.code === "AX_NOT_FOUND") {
        const actors = Schema.decodeUnknownSync(
          Schema.Struct({ actors: Schema.optional(Schema.Array(Actor)) }),
        )(JSON.parse(await this.api(["get", "actors", "-a", this.space, "-o", "json"])));
        if (actors.actors?.some((current) => current.metadata.name === actor.name))
          throw identityError("Task deletion is incomplete");
        await this.retireWorkerTemplate(actor);
        return;
      }
      throw error;
    }
    throw new CrewError(
      "AX_OPERATION_UNCERTAIN",
      "AX Task deletion is not yet confirmed. Preserve custody and inspect the original delete.",
    );
  }

  override async listActorStates() {
    // Two bounded list calls avoid N sequential identity probes and permit observation
    // of queued Tasks which do not yet have an actor. Inventory grants no custody.
    const [table, actors] = await Promise.all([
      this.call(["get", "tasks"], undefined, 6000),
      super.listActorStates(),
    ]);
    return table
      .trim()
      .split("\n")
      .slice(1)
      .map((row) => {
        const [name, space, status, actorName] = row.trim().split(/\s+/);
        if (!/^[a-z][a-z0-9-]*$/.test(name) || space !== this.space || !status)
          throw identityError("AX returned an invalid inventory row");
        const actor = actors.find((value) => value.name === actorName);
        return {
          name,
          uid: actor?.uid ?? "",
          status: status.replace(/^TASK_STATE_/, "").toLowerCase(),
          ...(actor?.worker && { worker: actor.worker }),
        };
      });
  }
}

export function codingInfrastructure(
  environment: typeof CodingEnvironment.Type,
  access?: SandboxAccess,
): Substrate {
  return environment.mode === "ax"
    ? new Ax(environment, access)
    : new Substrate(environment, access);
}
