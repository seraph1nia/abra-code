import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createServer } from "node:net";
import {
  privateCommand,
  privateJson,
  checkAxGateway,
  axRelease,
} from "@abracode/runtime/ax-operator";
import { AcceptanceCommands } from "./acceptance-commands.ts";
import {
  acceptanceRepo,
  sourceManifest,
  assertSanitizedEvidence,
  backupManifest,
  assertGatewayIdentity,
} from "./acceptance-evidence.ts";
import {
  stopOwnedProcesses,
  preflightProcessCleanup,
  type ProcessCleanup,
} from "./process-cleanup.ts";
import { prepareWorkerRegistry, publishWorker } from "./worker.ts";
import { verifyInterruptedEnrollment } from "./acceptance-enrollment.ts";

export const acceptanceCases = [
  ["ax-local-operation", "ax-local-operation.test.ts"],
  ["ax-operations", "ax-operations.test.ts"],
  ["sandbox-continuity", "sandbox-continuity.test.ts"],
  ["sandbox-policy", "sandbox-policy.test.ts"],
  ["actor-connection", "actor-connection.test.ts"],
  ["sandbox-history", "sandbox-history.test.ts"],
  ["verifier-custody", "verifier-custody.test.ts"],
  ["sandbox-research", "native.test.ts", "sandbox-research"],
  ["preview-ingress", "preview-ingress.test.ts"],
  ["sandbox-previews", "sandbox-previews.test.ts"],
  ["sandbox-setup", "native.test.ts", "sandbox-setup"],
  ["sandbox-gateway", "native.test.ts", "sandbox-gateway"],
  ["sandbox-repair", "native.test.ts", "sandbox-repair"],
  ["sandbox-issue", "native.test.ts", "sandbox-issue"],
] as const;
export type AcceptanceCase = (typeof acceptanceCases)[number];
const json = async (path: string) => JSON.parse(await readFile(path, "utf8"));
async function present(path: string) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No private control port available");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

/** A daemon error is never evidence that a container, volume or image is absent. */
export async function dockerPresent(kind: "image" | "volume", name: string) {
  try {
    await privateCommand(["docker", kind, "inspect", name]);
    return true;
  } catch {
    // Use a successful inventory rather than matching localized daemon errors.
    const values = (
      await privateCommand([
        "docker",
        kind,
        "ls",
        "--format",
        kind === "image" ? "{{.Repository}}:{{.Tag}}" : "{{.Name}}",
      ])
    )
      .toString()
      .trim()
      .split("\n");
    if (values.includes(name)) throw Error("Could not inspect owned Docker " + kind);
    return false;
  }
}

export class Acceptance {
  readonly marker = randomUUID().replaceAll("-", "");
  readonly cluster = "abra-accept-" + this.marker.slice(0, 10);
  readonly context = "kind-" + this.cluster;
  root = "";
  state = "";
  gateway = "";
  admin = "";
  commands!: AcceptanceCommands;
  source: Record<string, string> = {};
  sourceGateway = "";
  sourceConfig = "";
  private originalBackups: Record<string, string> = {};
  transferred = false;
  transferStarted = false;
  returned = false;
  allocated = false;
  tag: string | undefined;
  readonly results: Array<{ case: string; passed: boolean; error?: string }> = [];
  constructor(
    readonly evidence: string,
    readonly ax: string,
    readonly native: ProcessCleanup,
    readonly signal: AbortSignal,
    readonly cases: readonly AcceptanceCase[] = acceptanceCases,
  ) {}

  async initialize() {
    // Keep Unix socket paths below 104 bytes even for long approval sessions.
    // The full cluster/operation identity is retained in run.json.
    this.root = await mkdtemp(join(tmpdir(), "abra-"));
    this.state = join(this.root, "state");
    this.gateway = join(this.root, "gateway");
    this.admin = join(this.root, "admin.kubeconfig");
    const fixtures = join(this.root, "fixtures"),
      sockets = join(this.root, "b");
    await mkdir(fixtures, { mode: 0o700 });
    await mkdir(sockets, { mode: 0o700 });
    const env = {
      ...process.env,
      TMPDIR: fixtures,
      ABRACODE_TEST_INSTALL_ROOT: fixtures,
      PATH: dirname(this.ax) + ":" + process.env.PATH,
      KUBECONFIG: this.admin,
      ABRA_AX_BIN: this.ax,
      ABRA_AX_ADMIN_KUBECONFIG: this.admin,
      AGENT_BROWSER_SOCKET_DIR: sockets,
      AGENT_BROWSER_NAMESPACE: this.marker.slice(0, 10),
    };
    for (const name of [
      "ABRA_SANDBOX_STATE",
      "ABRA_WORKER_TEMPLATE",
      "ABRA_DIRECT_WORKER_TEMPLATE",
      "ABRA_API_PORT",
      "ABRA_ROUTER_PORT",
      "ABRACODE_TEST_JOURNEY",
      "ABRACODE_TEST_EVIDENCE_DIR",
      "ABRA_CODING_ENVIRONMENT",
      "AGENT_BROWSER_CDP",
      "AGENT_BROWSER_AUTO_CONNECT",
      "AGENT_BROWSER_PROFILE",
      "AGENT_BROWSER_STATE",
      "AGENT_BROWSER_SESSION",
      "AGENT_BROWSER_RESTORE",
    ])
      delete (env as NodeJS.ProcessEnv)[name];
    this.commands = new AcceptanceCommands(
      this.evidence,
      this.marker,
      this.native,
      env,
      this.signal,
    );
    this.source = await sourceManifest();
    await privateJson(join(this.evidence, "source-manifest.json"), this.source);
    const revision = (await privateCommand(["git", "-C", acceptanceRepo, "rev-parse", "HEAD"]))
      .toString()
      .trim();
    await privateJson(join(this.evidence, "run.json"), {
      cluster: this.cluster,
      private_root: this.root,
      marker: this.marker,
      source_revision: revision,
      process_isolation: "private Linux user/PID/mount namespace and proc; same UID/GID",
    });
  }
  async preflight(source: string, config: string) {
    await preflightProcessCleanup(this.native);
    for (const tool of ["docker", "kubectl", "git", "openssl", "pnpm", "tar", this.ax])
      await this.commands.run("prerequisite", ["which", tool], { timeout: 15 });
    await this.commands.run("docker-ready", ["docker", "info"], { timeout: 30 });
    const version = await this.commands.run("ax-version", [this.ax, "version"], { timeout: 15 });
    if (!version.includes("ax version " + axRelease.ax_tag))
      throw Error("Use the supported stock AX executable before native acceptance");
    await checkAxGateway(config, source, "ax-local", "abra-local");
  }
  async model(action: string, state = this.gateway, kubeconfig = this.admin, backup?: string) {
    return this.commands.run(
      "gateway-" + action,
      [
        "pnpm",
        "ax:gateway",
        action,
        "--kubeconfig",
        kubeconfig,
        "--context",
        kubeconfig === this.admin ? this.context : "ax-local",
        "--state",
        state,
        ...(backup ? ["--backup", backup] : []),
      ],
      { timeout: 600 },
    );
  }
  async nodes() {
    return (
      await this.commands.run(
        "owned-node-inventory",
        [
          "docker",
          "ps",
          "-a",
          "--filter",
          "label=io.x-k8s.kind.cluster=" + this.cluster,
          "--format",
          "{{.ID}}",
        ],
        { timeout: 30 },
      )
    ).trim();
  }
  async assertSource() {
    if (JSON.stringify(await sourceManifest()) !== JSON.stringify(this.source))
      throw Error("Source changed during native acceptance; rerun final verification");
  }
  async run(source: string, config: string) {
    this.sourceGateway = source;
    this.sourceConfig = config;
    this.originalBackups = await backupManifest(join(dirname(source), "backups"));
    const run = this.commands.run.bind(this.commands);
    await run("browser-build", ["pnpm", "web:build"]);
    if (await this.nodes()) throw Error("Generated native cluster identity already exists");
    this.allocated = true;
    await run("native-start", [this.ax, "local", "start", "--name", this.cluster], {
      timeout: 900,
    });
    const sentinelName = this.cluster + "-unrelated";
    const sentinel = JSON.parse(
      await run("create-unrelated-sentinel", [
        "kubectl",
        "--kubeconfig",
        this.admin,
        "create",
        "namespace",
        sentinelName,
        "-o",
        "json",
      ]),
    );
    await prepareWorkerRegistry(async (argv) => (await run("worker-registry", argv)).trim());
    this.tag = "localhost:5001/abra-worker:" + this.cluster;
    const image = await publishWorker((name, argv) => run(name, argv, { timeout: 1200 }), this.tag);
    await privateJson(join(this.evidence, "worker-image.json"), { image });
    const plan = await this.prepareModelInputs();
    Object.assign(plan, {
      admin_kubeconfig: this.admin,
      ax_cli: this.ax,
      ate_cli: join(dirname(this.ax), "kubectl-ate"),
      owner: this.cluster,
      cluster: this.cluster,
      context: this.context,
    });
    plan.profile.containers[0].image = image;
    const ports = new Set<number>();
    for (const key of ["ax_port", "api_port", "router_port"]) {
      let port = await freePort();
      while (ports.has(port)) port = await freePort();
      ports.add(port);
      plan.ports[key] = port;
    }
    delete plan.model_access;
    const planPath = join(this.root, "enrollment.json");
    await privateJson(planPath, plan);
    this.commands.env.ABRA_AX_ENROLLMENT_PLAN = planPath;
    this.commands.env.ABRA_AX_GATEWAY_STATE = this.gateway;
    await verifyInterruptedEnrollment(this.commands, {
      root: this.root,
      state: this.state,
      plan: planPath,
    });
    this.commands.env.ABRA_CODING_ENVIRONMENT = await readFile(
      join(this.state, "coding-execution.json"),
      "utf8",
    );
    this.commands.env.ABRA_ROUTER_PORT = String(plan.ports.router_port);
    await run(
      "direct-api-without-litellm",
      [
        "pnpm",
        "test:one",
        "packages/runtime/tests/extended/ax-native-qualification.test.ts",
        "--maxWorkers=1",
      ],
      {
        timeout: 600,
        env: {
          ...this.commands.env,
          ABRACODE_TEST_EVIDENCE_DIR: join(this.evidence, "direct-api"),
        },
      },
    );
    const direct = await json(join(this.evidence, "direct-api/ax-native-qualification.json"));
    if (
      !direct.litellm_absent_during_direct_probe ||
      !direct.native_default_credential_policy_preserved
    )
      throw Error(
        "Direct API injection without LiteLLM and preserved native grants was not proved",
      );
    this.transferStarted = true;
    await this.model("export", source, config, join(this.root, "gateway-before"));
    this.transferred = true;
    await this.model("restore", undefined, undefined, join(this.root, "gateway-before"));
    await this.model("probe");
    plan.model_access = "subscription";
    await privateJson(planPath, plan);
    await run("subscription-enroll", ["pnpm", "ax:enroll", planPath, "--state", this.state], {
      timeout: 300,
    });
    await this.qualify("subscription-qualify", "qualification");
    await this.assertSource();
    for (const entry of this.cases) {
      const [name, file] = entry,
        journey = entry.length === 3 ? entry[2] : undefined;
      const directory = join(this.evidence, name);
      await mkdir(directory, { mode: 0o700 });
      const result = { case: name, passed: false } as (typeof this.results)[number];
      try {
        await run(
          name,
          ["pnpm", "test:one", "packages/runtime/tests/extended/" + file, "--maxWorkers=1"],
          {
            timeout: name === "sandbox-issue" ? 1200 : 720,
            env: {
              ...this.commands.env,
              ABRACODE_TEST_EVIDENCE_DIR: directory,
              ...(journey && { ABRACODE_TEST_JOURNEY: journey }),
            },
          },
        );
        if (journey) {
          const proof = await json(join(directory, "native-engineering.json")),
            resources = await json(join(directory, "resources.json"));
          if (
            proof.result !== "pass" ||
            !proof.cleanup_complete ||
            resources.cleanup !== "removed" ||
            (await present(resources.fixture_root))
          )
            throw Error(name + " did not confirm native cleanup");
        }
        result.passed = true;
      } catch (error) {
        this.signal.throwIfAborted();
        result.error = error instanceof Error ? error.message : "Native case failed";
      }
      this.results.push(result);
    }
    await this.assertSource();
    const retainedSentinel = JSON.parse(
      await run("unrelated-sentinel-preserved", [
        "kubectl",
        "--kubeconfig",
        this.admin,
        "get",
        "namespace",
        sentinelName,
        "-o",
        "json",
      ]),
    );
    if (!sentinel.metadata.uid || sentinel.metadata.uid !== retainedSentinel.metadata.uid)
      throw Error("Unrelated sentinel was replaced");
    await privateJson(join(this.evidence, "unrelated-sentinel.json"), {
      uid: sentinel.metadata.uid,
      preserved: true,
    });
    const tasks = await run("remaining-ax-tasks", [
      this.ax,
      "--context",
      this.context,
      "get",
      "tasks",
    ]);
    if (tasks.trim().split("\n").length !== 1) throw Error("Fixture Tasks remain after acceptance");
    await privateJson(join(this.evidence, "final-inventory.json"), {
      tasks: [],
      cluster: this.cluster,
    });
    await this.recreate();
    await this.returnGateway();
    const failures = this.results.filter((result) => !result.passed).map((result) => result.case);
    if (failures.length) throw Error("Native cases failed: " + failures.join(", "));
  }
  async prepareModelInputs() {
    const plan = await json(join(acceptanceRepo, "scripts/sandbox/ax/plan.example.json"));
    const probes = await json(join(acceptanceRepo, "scripts/sandbox/ax/probes.example.json"));
    // The fixture asks for a tiny parser fix. Keep enrollment and qualification
    // consistent without changing the operator's production model configuration.
    const model = plan.providers["abra-gateway"].models["abra-apply"];
    model.settings = { ...model.settings, reasoningEffort: "low" };
    probes.providers = plan.providers;
    await privateJson(join(this.root, "qualification-probes.json"), probes);
    return plan;
  }
  async qualify(name: string, directory: string) {
    await this.commands.run(
      name,
      [
        "pnpm",
        "ax:qualify",
        join(this.state, "coding-execution.json"),
        join(this.root, "qualification-probes.json"),
        join(this.evidence, directory),
      ],
      { timeout: 600 },
    );
  }
  async recreate() {
    const run = this.commands.run.bind(this.commands),
      custody = join(this.root, "original-custody.json");
    await run(
      "capture-before-recreation",
      [
        "pnpm",
        "exec",
        "tsx",
        "packages/runtime/tests/helpers/ax-recreation.ts",
        "capture",
        custody,
      ],
      { timeout: 180 },
    );
    await this.model("export", undefined, undefined, join(this.root, "gateway-before-recreation"));
    await run("native-delete-for-recovery", [this.ax, "local", "delete", "--name", this.cluster], {
      timeout: 180,
    });
    await run("native-recreate", [this.ax, "local", "start", "--name", this.cluster], {
      timeout: 900,
    });
    await run(
      "refuse-old-custody",
      ["pnpm", "exec", "tsx", "packages/runtime/tests/helpers/ax-recreation.ts", "refuse", custody],
      { timeout: 180 },
    );
    const empty = await run("new-installation-empty", [this.ax, "get", "tasks"]);
    if (empty.trim().split("\n").length !== 1)
      throw Error("Old custody caused successor allocation");
    const old = await json(join(this.state, "coding-execution.json"));
    this.gateway = join(this.root, "gateway-recreated");
    await this.model("restore", undefined, undefined, join(this.root, "gateway-before-recreation"));
    await this.model("probe");
    this.state = join(this.root, "state-recreated");
    await run(
      "reenroll-new-installation",
      ["pnpm", "ax:enroll", join(this.root, "enrollment.json"), "--state", this.state],
      { timeout: 300 },
    );
    const current = await json(join(this.state, "coding-execution.json"));
    if (current.installation_uid === old.installation_uid)
      throw Error("Recreated cluster did not establish a fresh installation identity");
    this.commands.env.ABRA_CODING_ENVIRONMENT = JSON.stringify(current);
    this.commands.env.ABRA_AX_GATEWAY_STATE = this.gateway;
    await this.qualify("requalify-new-installation", "recreated-qualification");
    await privateJson(join(this.evidence, "recreation.json"), {
      old_installation: old.installation_uid,
      new_installation: current.installation_uid,
      old_custody_refused: true,
      latest_login_and_keys_restored: true,
      new_qualification_required: true,
    });
  }
  async returnGateway() {
    if (!this.transferred || this.returned) return;
    await this.model("export", undefined, undefined, join(this.root, "gateway-after"));
    await assertGatewayIdentity(
      join(this.root, "gateway-before"),
      join(this.root, "gateway-after"),
    );
    await this.model(
      "recover",
      this.sourceGateway,
      this.sourceConfig,
      join(this.root, "gateway-after"),
    );
    this.returned = true;
    await assertGatewayIdentity(join(this.root, "gateway-before"), this.sourceGateway);
    if (
      JSON.stringify(this.originalBackups) !==
      JSON.stringify(await backupManifest(join(dirname(this.sourceGateway), "backups")))
    )
      throw Error("Existing source backups changed during acceptance");
    await privateJson(join(this.evidence, "gateway-transfer.json"), {
      single_writer: true,
      latest_state_returned: true,
      keys_preserved: true,
      original_backups_preserved: true,
    });
  }
  async cleanup() {
    this.commands.cleaning = true;
    const failures: string[] = [];
    if (this.transferStarted && !this.transferred && !this.returned) {
      // No target writer has been started. Resume the current source PVC, never a backup copy.
      try {
        await this.model("start", this.sourceGateway, this.sourceConfig);
        this.returned = true;
      } catch {
        failures.push(
          "Source export was interrupted; preserve current source PVC/private state for explicit recovery",
        );
      }
    }
    if (this.transferred && !this.returned) {
      try {
        await this.returnGateway();
      } catch {
        failures.push(
          "Current gateway state could not be returned; preserve private cluster/state for explicit recovery",
        );
      }
    }
    let live: number[] = [];
    try {
      live = await stopOwnedProcesses(this.marker, this.native);
    } catch {
      failures.push("Owned process cleanup could not be confirmed");
    }
    if (this.allocated && !failures.length && !live.length) {
      try {
        await this.commands.run(
          "delete-cluster",
          [this.ax, "local", "delete", "--name", this.cluster],
          { timeout: 180 },
        );
      } catch {
        failures.push("Owned cluster deletion could not be confirmed");
      }
    }
    let absent = false;
    try {
      absent = !(await this.nodes());
    } catch {
      failures.push("Owned cluster inventory unavailable");
    }
    for (const tag of this.tag ? [this.tag, this.tag + "-base"] : []) {
      if (!absent) break;
      try {
        if (await dockerPresent("image", tag))
          await this.commands.run("delete-worker-tag", ["docker", "image", "rm", tag], {
            timeout: 60,
          });
      } catch {
        failures.push("Owned worker tag cleanup could not be confirmed");
      }
    }
    try {
      for (const state of [
        this.sourceGateway,
        join(this.root, "gateway-before"),
        this.gateway,
        join(this.root, "gateway-after"),
        this.state,
      ])
        if (state && (await present(state))) await assertSanitizedEvidence(this.evidence, state);
    } catch {
      failures.push("Evidence secret scan could not be confirmed; keep evidence private");
    }
    if (!failures.length && absent && !live.length) await rm(this.root, { recursive: true });
    const result = {
      cluster_absent: absent,
      owned_children_not_live:
        !live.length && !failures.includes("Owned process cleanup could not be confirmed"),
      private_state_removed: !(await present(this.root)),
      gateway_current_state_preserved: !this.transferred || this.returned,
      errors: failures,
    };
    await privateJson(join(this.evidence, "cleanup.json"), result);
    return (
      result.cluster_absent &&
      result.owned_children_not_live &&
      result.private_state_removed &&
      result.gateway_current_state_preserved &&
      !failures.length
    );
  }
}

export async function executeAcceptance(
  run: Acceptance,
  source: string,
  config: string,
  check = false,
) {
  let error: string | null = null,
    cleaned = false;
  try {
    await run.preflight(source, config);
    if (!check) await run.run(source, config);
  } catch (failure) {
    error = run.signal.aborted
      ? "Native acceptance interrupted by signal"
      : failure instanceof Error
        ? failure.message
        : "Native acceptance failed";
  } finally {
    run.commands.cleaning = true;
    try {
      cleaned = await run.cleanup();
    } catch {
      await privateJson(join(run.evidence, "cleanup.json"), {
        complete: false,
        error: "Cleanup is unconfirmed; preserve private state and inspect run.json",
      });
    }
    await privateJson(join(run.evidence, "summary.json"), {
      passed: error === null && cleaned,
      prerequisite_check_only: check,
      selected_cases: check ? [] : run.cases.map((entry) => entry[0]),
      cases: run.results,
      error,
      cleanup_complete: cleaned,
    });
  }
  return error === null && cleaned;
}
