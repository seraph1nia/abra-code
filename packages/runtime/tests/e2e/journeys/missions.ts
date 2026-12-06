import { registerMissionProjects } from "./mission-projects.ts";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import { TrialContext } from "../../evaluation/context.ts";
import type { Declaration } from "../../evaluation/corpus.ts";
import { createMigration, checkMatrix } from "../../evaluation/migration.ts";
import { migrationMission } from "../../evaluation/mission-definition.ts";
import { ordinaryNativeCheck } from "../../evaluation/ordinary-native-check.ts";
import { missionBrowserProof } from "./mission-browser.ts";
import { publicationDrift } from "./mission-drift.ts";
import { migrationSources, incompatibleSdkSource } from "../../evaluation/sources.ts";
import { nativeEnvironment } from "../../helpers/native-environment.ts";
import { answerCheckpoint } from "./approval-browser.ts";
import {
  recoverLostMissionPrompt,
  unrelatedAfterCompatibilityFailure,
  restartDuringMissionCheck,
  exerciseMissionStop,
  nativeMissionCheck,
} from "./mission-controls.ts";

/** Actual controller/native workers; tool calls and operator actions are deterministic fixtures. */
export async function missionJourney(h: NativeHarness) {
  assert.ok(h.evidenceDirectory, "Mission journey requires retained evidence");
  const root = join(h.home, "mission-sources");
  await mkdir(root, { mode: 0o700 });
  const manifest: Declaration = JSON.parse(
    await readFile(join(h.evidenceDirectory, "manifest.json"), "utf8"),
  );
  const context = new TrialContext(root, AbortSignal.timeout(600000), manifest.limits);
  const migration = await createMigration(context);
  const calibration = await checkMatrix(context, migration);
  const environment = nativeEnvironment();
  await registerMissionProjects(
    h,
    Object.entries(migration.paths).map(([id, path]) => ({
      id,
      path,
      coding_execution: environment,
      target_branch: "main",
      delivery: "branch",
      max_executions: 3,
      max_workers: 1,
      verification: [["node", "--check", "index.mjs"]],
    })),
  );
  const input = migrationMission(migration, manifest.profile);
  assert.deepEqual(input, manifest.native_migration);
  const baseline = manifest.configuration === "ordinary-issues";
  const batch = { request_id: input.request_id, tasks: input.tasks };
  const create = () =>
    baseline
      ? h.invoke("abra_work_create_batch", batch)
      : h.invoke("abra_work_create_campaign", input);
  const created = await create();
  assert.deepEqual(await create(), created);
  const receipt = baseline
    ? {
        id: "evaluation-ordinary-baseline",
        members: created.tasks.map((t: any) => ({ key: t.client_key, issue_id: t.issue.id })),
      }
    : created;
  const member = (key: string) =>
    receipt.members.find((m: { key: string }) => m.key === key).issue_id;
  const statuses: Record<string, any> = {},
    checkpoints: unknown[] = [];
  const checking: Record<string, unknown> = {};
  const diagnostics: Record<string, unknown> = {};
  const controls: unknown[] = [];
  let expandOperation: string | undefined;
  const retain = () =>
    writeFile(
      join(h.evidenceDirectory!, "mission-campaign.json"),
      JSON.stringify(
        {
          kind: baseline
            ? "ordinary-native-fixed-provider-orchestration"
            : "native-fixed-provider-orchestration",
          campaign: receipt,
          input,
          calibration,
          statuses,
          checkpoints,
          checking,
          diagnostics,
          controls,
          human_minutes: null,
          billable_tokens: null,
          cost: null,
          real_model: "not_run",
        },
        null,
        2,
      ) + "\n",
      { mode: 0o600 },
    );
  await retain();
  const blocked = await h.observeWork(member("sdk-migrate"));
  assert.ok(blocked);
  await assert.rejects(h.invoke("abra_work_start", { issue_id: member("sdk-migrate") }));
  for (const key of ["api-expand", "sdk-migrate", "consumer-migrate", "api-contract"]) {
    const drift =
      key === "api-contract" && ["preflight-drift", "postflight-drift"].includes(manifest.profile)
        ? publicationDrift(
            h,
            context,
            migration,
            manifest.profile,
            receipt.id,
            statuses["api-expand"],
          )
        : undefined;
    if (baseline && key === "api-contract") {
      const expand = statuses["api-expand"];
      await context.command(
        ["git", "fetch", "origin", `refs/heads/${expand.branch}`],
        migration.paths.api,
      );
      await context.command(
        [
          "git",
          "push",
          `--force-with-lease=refs/heads/main:${migration.heads.A0}`,
          "origin",
          `${expand.delivered_commit}:refs/heads/main`,
        ],
        migration.paths.api,
      );
      controls.push({
        kind: "scripted-manual-coordination",
        action: "Move owned API default ref to delivered A1 before ordinary contract admission",
        head: expand.delivered_commit,
      });
      await retain();
    }
    const started = await h.invoke("abra_work_start", { issue_id: member(key) });
    if (key === "api-contract")
      assert.equal(started.base_commit, statuses["api-expand"].delivered_commit);
    let previousPhase: string | undefined;
    let recoveredPrompt = false;
    const completed = await eventually(async () => {
      const observed = await h.observeWork(member(key));
      if (
        manifest.profile === "recovery" &&
        key === "api-expand" &&
        observed.phase === "applying" &&
        !recoveredPrompt
      ) {
        const proof = await recoverLostMissionPrompt(h, member(key));
        if (!proof) return undefined;
        controls.push(proof);
        recoveredPrompt = true;
        await retain();
      }
      await drift?.poll();
      if (
        observed.phase === previousPhase &&
        !["completed", "failed", "blocked", "recovery_required"].includes(observed.phase ?? "")
      )
        return undefined;
      const current = (await h.invoke("abra_work_status", { issue_id: member(key) })).execution;
      previousPhase = current.current_phase;
      statuses[key] = current;
      await retain();
      if (current.current_phase === "awaiting_plan_approval") {
        const approval = await h.invoke("abra_work_approve", {
          issue_id: member(key),
          kind: "plan",
        });
        if (approval.form_id) {
          if (!baseline && key === "api-expand")
            await missionBrowserProof(h, member(key), "waiting-approval");
          await answerCheckpoint(h, approval.form_id, "approve", "mission-" + key);
        }
      }
      await drift?.poll();
      if (["failed", "blocked", "recovery_required"].includes(current.current_phase)) {
        if (drift && manifest.profile === "preflight-drift") {
          const proof = await drift.recover(current);
          if (proof) {
            controls.push(proof);
            await retain();
            return undefined;
          }
        }
        throw Object.assign(
          Error(
            `Mission ${key} entered ${current.current_phase}: ${current.error_or_recovery_reason}`,
          ),
          { terminal: true },
        );
      }
      return current.current_phase === "completed" ? current : undefined;
    }, 180000).catch(async (error) => {
      diagnostics[key] = await h
        .invoke("abra_work_diagnostics", { issue_id: member(key) })
        .catch(() => ({ unavailable: true }));
      await retain();
      throw error;
    });
    assert.ok(completed.review_receipt?.passed);
    assert.ok(completed.verification_receipt);
    assert.ok(completed.delivery_receipt);
    assert.equal(completed.retirement?.actors, "confirmed");
    const expected =
      key === "api-expand"
        ? "A1"
        : key === "sdk-migrate"
          ? "S1"
          : key === "consumer-migrate"
            ? "C1"
            : "A2";
    assert.equal(
      (
        await context.command([
          "git",
          "--git-dir",
          completed.object_directory,
          "show",
          completed.delivered_commit + ":index.mjs",
        ])
      ).trim(),
      (manifest.profile === "incompatible-sdk" && expected === "S1"
        ? incompatibleSdkSource
        : migrationSources[expected]
      ).trim(),
    );
    const stage =
      key === "api-expand"
        ? "expand"
        : key === "consumer-migrate"
          ? "migrate"
          : key === "api-contract"
            ? "contract"
            : undefined;
    if (drift && manifest.profile === "postflight-drift") {
      controls.push(await drift.postflight(completed));
      await retain();
    }
    if (baseline && stage) {
      checkpoints.push(
        await ordinaryNativeCheck(context, migration, input, stage, statuses, h.evidenceDirectory),
      );
      controls.push({
        kind: "scripted-manual-coordination",
        action: "Compose delivered vector and run independent native compatibility",
        stage,
      });
      await retain();
      continue;
    }
    if (stage) {
      const request = {
        action: "start",
        campaign_id: receipt.id,
        stage,
        request_id: "check-" + stage,
      };
      const check = await h.invoke("abra_work_check_campaign", request);
      if (stage === "expand") expandOperation = check.operation_id;
      assert.equal(
        (await h.invoke("abra_work_check_campaign", request)).operation_id,
        check.operation_id,
      );
      if (manifest.profile === "recovery" && stage === "expand") {
        controls.push(await restartDuringMissionCheck(h, check.operation_id, input, receipt));
        await retain();
      }
      const accepted = await eventually(async () => {
        const status = await h.invoke("abra_work_check_campaign", {
          action: "status",
          operation_id: check.operation_id,
        });
        checking[stage] = status;
        await retain();
        if (
          manifest.profile === "incompatible-sdk" &&
          stage === "migrate" &&
          status.state === "retired" &&
          status.error
        )
          return status;
        if (
          status.state === "retired" &&
          !status.accepted &&
          (status.error || status.stop_requested)
        )
          throw Object.assign(Error(`Stage ${stage} retired without acceptance: ${status.error}`), {
            terminal: true,
          });
        return status.accepted ? status : undefined;
      }, 120000);
      if (manifest.profile === "incompatible-sdk" && stage === "migrate") {
        assert.equal(accepted.accepted, false);
        assert.ok(accepted.commands.some((c: any) => c.exit !== 0));
        await assert.rejects(h.invoke("abra_work_start", { issue_id: member("api-contract") }));
        assert.ok(expandOperation);
        const prefix = await h.invoke("abra_work_check_campaign", {
          action: "status",
          operation_id: expandOperation,
        });
        assert.equal(
          prefix.accepted,
          true,
          "Blocked later admission preserves valid prefix acceptance",
        );
        controls.push({
          kind: "valid-prefix-preserved",
          operation_id: expandOperation,
          accepted: true,
        });
        await missionBrowserProof(h, member("api-expand"), "failed-compatibility");
        controls.push(await unrelatedAfterCompatibilityFailure(h, input));
        controls.push({
          kind: "independent-compatibility-rejection",
          operation_id: accepted.operation_id,
          earlier_deliveries_retained: Object.keys(statuses),
          dependent_start: "refused",
        });
        await retain();
        return;
      }
      checkpoints.push(accepted);
      await retain();
      if (manifest.profile === "recovery" && stage === "expand") {
        const result = await nativeMissionCheck(h, check.operation_id);
        assert.match(result.result!.results[0]!.output, /Exactly one command execution/);
        const stop = await exerciseMissionStop(h, receipt.id, input);
        controls.push(stop);
        checkpoints.push(stop.recheck);
        await retain();
      }
    }
  }
  if (process.env.ABRACODE_MISSION_CELLS === "1")
    await missionBrowserProof(h, member("api-expand"), "native-controller-reconnect", {
      restart: true,
    });
  if (!baseline && manifest.profile === "postflight-drift") {
    await missionBrowserProof(h, member("api-contract"), "postflight-rechecked");
    const view = JSON.parse(
      await readFile(join(h.evidenceDirectory!, "postflight-rechecked-matched.json"), "utf8"),
    ).mission;
    const contract = view.stages.find((s: any) => s.key === "contract").members[0];
    assert.equal(contract.blocker, undefined);
    assert.match(contract.publication_note, /since passed an independent compatibility recheck/);
  }
  h.engineeringEvidence.push({
    mission_campaign: receipt.id,
    delivered_members: 4,
    accepted_checkpoints: input.stages.length,
    check_operations: checkpoints.length,
    orchestration_only: true,
  });
}
