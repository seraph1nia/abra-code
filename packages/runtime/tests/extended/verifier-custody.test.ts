import { FixtureRecords } from "../helpers/fixture-records.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { Ax } from "../../src/sandbox/ax.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Fiber } from "effect";
import { test, vi } from "vite-plus/test";
import { git, temporaryGit } from "@abracode/agents/git-transfer";
import { Provider } from "@opencode/schema/provider";
import { Model } from "@opencode/schema/model";
import * as Id from "@abracode/contracts/identities";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { verifyRemote, reconcileVerifier } from "../../src/sandbox/verifier.ts";
import { CrewError } from "../../src/domain.ts";
import { FileLocks } from "../../src/storage/lock.ts";
import { Coordination } from "../../src/workflow/coordination.ts";
import { FileStore } from "../helpers/file-store.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { removeFixture } from "../helpers/resources.ts";
import { eventually } from "../e2e/native-timing.ts";
import { run } from "../effects.ts";
import type { ActorIdentity } from "../../src/sandbox/task.ts";

const state = process.env.ABRA_CODING_ENVIRONMENT ? nativeEnvironment().state_directory : undefined,
  template = process.env.ABRA_CODING_ENVIRONMENT;
test.skipIf(!state || !template)(
  "native verifier interruption and lost retirement acknowledgement retain restart custody",
  { timeout: 180000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "abra-verifier-custody-"));
    t.onTestFinished(() => removeFixture(root));
    const environment = nativeEnvironment();
    const makeRecords = () =>
      new FixtureRecords(
        new FileStore(join(root, "store")),
        new Coordination(new FileLocks(Id.AbsolutePath.make(join(root, "locks")))),
      );
    const records = makeRecords(),
      access = new SandboxAccess(),
      substrate = new Ax(environment, access);
    t.onTestFinished(() => access.close());
    const retire = substrate.retire.bind(substrate);
    let actor: ActorIdentity | undefined;
    t.onTestFinished(async () => {
      vi.restoreAllMocks();
      if (actor) await retire(actor);
    });
    const command = [
      Id.Executable.make("node"),
      "-e",
      "require('node:fs').writeFileSync('/workspace/.abra-custody-running','running');setInterval(()=>{},1000)",
    ];
    await temporaryGit(async (objects) => {
      await git(objects, "init", "-q");
      await writeFile(join(objects, "source.txt"), "Source\n");
      await git(objects, "add", ".");
      await git(
        objects,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@localhost",
        "commit",
        "-qm",
        "Base",
      );
      const base = Id.Commit.make(await git(objects, "rev-parse", "HEAD"));
      const f = await retainedExecution({
        current_phase: "verifying",
        object_directory: Id.AbsolutePath.make(objects),
        base_commit: base,
        target_branch: Id.BranchName.make("main"),
        plan_fingerprint: Id.Fingerprint.make("a".repeat(64)),
        operation: {
          id: Id.OperationId.make("verify-native"),
          generation: 0,
          fingerprint: Id.Fingerprint.make("b".repeat(64)),
          action: Id.OperationAction.make("advance"),
          status: "running",
          expected: "Verify",
          started_at: 0,
        },
        configuration_snapshot: {
          definitions: {},
          digest: "native",
          workers: {},
          supervisor: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") },
          sandbox: environment,
          sandbox_checks: [command],
        },
      });
      const assignment = {
        actor_uid: Id.ActorUid.make(randomUUID()),
        role: "apply" as const,
        issue_id: f.execution.issue_id,
        execution_id: f.execution.execution_id,
        generation: 0,
        session_id: Id.SessionId.make("ses_writer"),
        prompt_id: Id.MessageId.make("msg_writer"),
        browser_layout: "external-v1" as const,
      };
      const e = await run(
        records.create({
          ...f.execution,
          sandbox_actor: {
            earlier: [],
            current: {
              name: "preserved-writer",
              profile_uid: Id.AxProfileUid.make(randomUUID()),
              ax: {
                installation_uid: environment.installation_uid,
                atespace: environment.atespace,
                task_uid: Id.AxTaskUid.make(randomUUID()),
              },
              assignment,
              environment,
              stopped: "paused",
            },
            candidate: { assignment, base, head: base, scope: f.execution.plan_fingerprint! },
          },
        }),
      );
      const fiber = Effect.runFork(verifyRemote(records, e, access));
      t.onTestFinished(async () => {
        await run(Fiber.interrupt(fiber));
      });
      const active = await eventually(async () => {
        const current = await run(records.execution(e.issue_id));
        if (!current?.verifier_custody?.actor) return;
        actor = current.verifier_custody.actor;
        const states = await substrate.listActorStates();
        return states.some((s) => s.uid === actor!.uid && s.status === "running")
          ? current
          : undefined;
      }, 120000);
      // Observe an actual long-running command before interrupting its controller fiber.
      await eventually(async () => {
        const files = await run(
          substrate.withClient(actor!, (c) =>
            c.file
              .list({ location: { directory: "/workspace" }, path: "." })
              .pipe(Effect.mapError(CrewError.from)),
          ),
        );
        return files.data.some((entry) => entry.path === ".abra-custody-running")
          ? true
          : undefined;
      }, 60000);
      vi.spyOn(
        environment.mode === "ax" ? Ax.prototype : Ax.prototype,
        "retire",
      ).mockImplementationOnce(async function (this: Ax, resource) {
        await retire(resource);
        throw new CrewError("SANDBOX_UNAVAILABLE", "Injected lost retirement acknowledgement");
      });
      await run(Fiber.interrupt(fiber));
      const interrupted = (await run(records.execution(e.issue_id)))!;
      assert.match(interrupted.verifier_custody?.error ?? "", /lost retirement acknowledgement/);
      assert.equal(interrupted.verification_receipt, undefined);
      assert.deepEqual(interrupted.sandbox_actor, e.sandbox_actor);
      const recovered = await run(reconcileVerifier(makeRecords(), interrupted, access));
      assert.equal(recovered.verifier_custody?.state, "retired");
      assert.equal(recovered.sandbox_checks?.retired, true);
      assert.deepEqual(recovered.sandbox_checks?.results, []);
      assert.ok(!(await substrate.listActorStates()).some((s) => s.uid === actor!.uid));
      vi.restoreAllMocks();
      const pipeRecords = new FixtureRecords(
        new FileStore(join(root, "pipe-store")),
        records.coordination,
      );
      const pipeExecution = await run(
        pipeRecords.create({
          ...e,
          operation: { ...e.operation!, id: Id.OperationId.make("verify-native-pipes") },
          configuration_snapshot: {
            ...e.configuration_snapshot!,
            sandbox_checks: [
              [
                Id.Executable.make("node"),
                "-e",
                "require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'inherit'}).unref()",
              ],
            ],
          },
        }),
      );
      const pipes = await run(verifyRemote(pipeRecords, pipeExecution, access));
      assert.equal(pipes.sandbox_checks?.results[0]?.exit, 0);
      assert.equal(pipes.sandbox_checks?.results[0]?.timed_out, false);
      assert.equal(pipes.verifier_custody?.state, "retired");
      assert.equal(pipes.sandbox_checks?.retired, true);
      const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
      if (evidence) {
        await mkdir(evidence, { recursive: true });
        await writeFile(
          join(evidence, "verifier-custody.json"),
          JSON.stringify(
            {
              template,
              actor,
              active: active.verifier_custody,
              interrupted: interrupted.verifier_custody,
              recovered: recovered.verifier_custody,
              writer_preserved: true,
              verification_accepted: false,
              cleanup_confirmed: true,
              inherited_pipe_result: pipes.sandbox_checks,
              inherited_pipe_cleanup: pipes.verifier_custody,
            },
            null,
            2,
          ) + "\n",
        );
      }
    });
  },
);
