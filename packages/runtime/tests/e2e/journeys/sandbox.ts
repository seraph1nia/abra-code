import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { repo } from "../../fixtures.ts";
import { run } from "../../effects.ts";
import { AbsolutePath } from "@abracode/contracts/identities";
import { Substrate } from "../../../src/sandbox/substrate.ts";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";

export async function sandboxJourney(h: NativeHarness) {
  const shared = h.journey === "sandbox-issue";
  const gateway = shared || h.journey === "sandbox-gateway";
  const path = await run(repo(h.root, "sandbox-parser"));
  const fixtureGit = (...args: string[]) => promisify(execFile)("git", args, { cwd: path });
  const baseline = "export const parse = value => Number.parseInt(value, 10);\n";
  await writeFile(join(path, "parser.mjs"), baseline);
  const check = "import {parse} from './parser.mjs'; if(parse(' 4.5 ')!==4.5)process.exit(1)";
  await assert.rejects(
    promisify(execFile)("node", ["--input-type=module", "-e", check], { cwd: path }),
    { code: 1 },
  );
  if (shared) {
    await writeFile(
      join(path, "parser.test.mjs"),
      [
        "import assert from 'node:assert/strict';",
        "import {parse} from './parser.mjs';",
        "for (const [text, expected] of [[' 4.5 ',4.5],['4.5',4.5],['\\t-1.75\\n',-1.75],['0',0],[' 42 ',42]]) assert.equal(parse(text),expected);",
        "console.log('All five decimal and integer regression cases passed');",
        "",
      ].join("\n"),
    );
    await assert.rejects(promisify(execFile)("node", ["parser.test.mjs"], { cwd: path }), {
      code: 1,
    });
    await fixtureGit("add", "parser.test.mjs");
  }
  await fixtureGit("add", "parser.mjs");
  await fixtureGit("commit", "-m", "Add failing decimal parser");
  assert.equal((await fixtureGit("remote", "get-url", "origin")).stdout.trim(), path + ".git");
  await fixtureGit("push", "origin", "main");
  const mode = {
    mode: "substrate",
    state_directory: process.env.ABRA_SANDBOX_STATE,
    template: process.env.ABRA_WORKER_TEMPLATE,
    api_port: Number(process.env.ABRA_API_PORT ?? 18443),
    router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
  };
  await h.invoke("abra_project_onboard", {
    id: "sandbox-parser",
    action: "register",
    path,
    [shared ? "coding_execution" : "lightweight_execution"]: mode,
    plan_approval: false,
    merge_approval: false,
    delivery: "branch",
    verification: [
      shared ? ["node", "parser.test.mjs"] : ["node", "--input-type=module", "-e", check],
    ],
  });
  const { issue } = await h.invoke("abra_work_create", {
    repository_id: "sandbox-parser",
    title: "Sandbox parser journey",
    description: shared
      ? "Preserve the fractional part when parsing decimal input in parser.mjs, including surrounding whitespace. The existing parser.test.mjs is the acceptance suite. Its five cases cover padded and unpadded decimals, signed inputs with whitespace, zero and padded integers. The fixture ran node parser.test.mjs on the base commit and observed exit 1 because the parser returned 4 for the first expected 4.5. Use the assigned full OpenSpec workflow. Planning, implementation and review each have their own turn."
      : gateway
        ? "Fix decimal parsing in parser.mjs. Use your shell to reproduce the failing decimal case, edit the parser, verify it, and report the result with abra_worker_progress."
        : "Fix decimal parsing with one isolated writer",
    ...(gateway && {
      dispatch: Object.fromEntries(
        (shared ? ["explore", "apply", "review"] : ["apply"]).map((role) => [
          role,
          { model: { providerID: "abra-gateway", id: "abra-apply" } },
        ]),
      ),
    }),
    workflow_policy: shared ? "full-openspec" : "lightweight-fix",
    ...(!shared && {
      scope: {
        goal: "Parse decimal numbers",
        acceptance: ["The parser preserves the fractional part"],
        constraints: [],
      },
    }),
    request_id: "sandbox-parser",
  });
  let accepted: { id: string; message: string } | undefined;
  if (gateway) {
    await h.invoke("abra_work_start", { issue_id: issue.id });
  } else {
    const interrupted = h.invoke("abra_work_start", { issue_id: issue.id }).catch(() => undefined);
    accepted = await eventually(
      async () =>
        JSON.parse(await readFile(join(h.home, "accepted-remote-prompt.json"), "utf8")) as {
          id: string;
          message: string;
        },
      60000,
    );
    await h.restart(100);
    await interrupted;
    await h.invoke("abra_work_reconcile", { issue_id: issue.id });
  }
  const roleSessions = new Map<string, { actor_uid: string; session_id: string }>();
  let observedAt = 0;
  const e = await eventually(
    async () => {
      const work = await h.observeWork(issue.id);
      if (shared && Date.now() - observedAt > 1000 && roleSessions.size < 3) {
        observedAt = Date.now();
        const { execution } = await h.invoke("abra_work_status", { issue_id: issue.id });
        const binding = execution.sandbox_actor?.assignment;
        if (binding && execution[binding.role + "_session_id"] === binding.session_id)
          roleSessions.set(binding.role, {
            actor_uid: binding.actor_uid,
            session_id: binding.session_id,
          });
      }
      if (work.phase === "completed")
        return (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
      if (["blocked", "failed", "recovery_required"].includes(work.phase ?? "")) {
        const status = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
        throw Object.assign(
          Error(
            JSON.stringify({
              phase: status.current_phase,
              error: status.error_or_recovery_reason,
              actor: status.sandbox_actor?.uid,
              checks: status.sandbox_checks,
              blocker: status.blocker,
              review: status.review_receipt?.findings,
            }),
          ),
          { terminal: true },
        );
      }
    },
    shared ? 540000 : gateway ? 240000 : 120000,
  );
  assert.ok(e.sandbox_actor.candidate);
  if (accepted) {
    assert.equal(accepted.id, e.sandbox_actor.candidate.assignment.session_id);
    assert.equal(accepted.message, e.sandbox_actor.candidate.assignment.prompt_id);
  }
  assert.equal(e.sandbox_checks.head, e.sandbox_actor.candidate.head);
  assert.notEqual(e.sandbox_checks.actor_uid, e.sandbox_actor.uid);
  assert.equal(e.sandbox_checks.results.length, 1);
  assert.equal(e.retirement.native, "confirmed");
  assert.equal(e.review_receipt.passed, true);
  assert.notEqual(e.review_receipt.session_id, e.sandbox_actor.candidate.assignment.session_id);
  if (gateway) assert.ok(e.sandbox_actor.receipts?.length > 0);
  else assert.equal(e.sandbox_actor.receipts.length, 1);
  assert.ok(
    e.sandbox_checks.results.every(
      (r: { exit: number; mutated: boolean }) => r.exit === 0 && !r.mutated,
    ),
  );
  if (shared) {
    assert.deepEqual([...roleSessions.keys()], ["explore", "apply", "review"]);
    assert.deepEqual(
      [...new Set([...roleSessions.values()].map((s) => s.actor_uid))],
      [e.sandbox_actor.uid],
    );
    assert.equal(e.sandbox_actor.assignment.role, "review");
    assert.equal(e.sandbox_actor.assignment.session_id, e.review_receipt.session_id);
    assert.equal(
      e.sandbox_actor.assignment.actor_uid,
      e.sandbox_actor.candidate.assignment.actor_uid,
    );
    assert.equal(new Set([e.explore_session_id, e.apply_session_id, e.review_session_id]).size, 3);
    assert.ok(e.review_receipt.spec_verification);
    await fixtureGit(
      "merge-base",
      "--is-ancestor",
      e.sandbox_actor.candidate.head,
      e.delivered_commit,
    );
  } else assert.equal(e.sandbox_actor.candidate.head, e.delivered_commit);
  assert.equal(e.verification_receipt.fingerprint, e.review_receipt.fingerprint);
  assert.equal((await fixtureGit("rev-parse", e.branch)).stdout.trim(), e.delivered_commit);
  const diff = await h.observer.diff(
    { issue_id: issue.id, scope: "all", file: "parser.mjs" },
    h.loc,
  );
  assert.ok(diff.historical);
  if (gateway) assert.ok(diff.patch?.includes("parser.mjs"));
  else assert.match(diff.patch!, /Number\(value.trim\(\)\)/);
  const state = mode.state_directory!;
  const api = (...args: string[]) =>
    promisify(execFile)(join(state, "bin", "kubectl-ate"), [
      "--kubeconfig",
      join(state, "client/kubeconfig"),
      "--endpoint",
      "127.0.0.1:" + mode.api_port,
      "--token-file",
      join(state, "client/api.token"),
      ...args,
      "-a",
      "abra-lightweight",
      "-o",
      "json",
    ]);
  const actors = async () =>
    JSON.parse((await api("get", "actors")).stdout).actors as
      | { metadata: { name: string; uid: string } }[]
      | undefined;
  assert.ok(
    !(await actors())?.some(
      (a) =>
        a.metadata.uid === e.sandbox_actor.uid || a.metadata.uid === e.sandbox_checks.actor_uid,
    ),
  );
  h.engineeringEvidence.push({
    issue: issue.id,
    baseline_exit: 1,
    ...(shared && { role_sessions: Object.fromEntries(roleSessions) }),
    recovered_native_prompt: accepted,
    candidate: e.sandbox_actor.candidate,
    check: e.sandbox_checks,
    review: e.review_receipt,
    branch: e.branch,
    historical_diff: diff.patch,
    actors_retired: true,
    cleanup: e.retirement,
  });
  if (gateway) return;
  const pause = await h.invoke("abra_work_create", {
    repository_id: "sandbox-parser",
    title: "Sandbox parser journey pause fixture",
    description: "Pause a running remote turn",
    workflow_policy: "lightweight-fix",
    scope: { goal: "Observe the writer", acceptance: ["Pause the writer"], constraints: [] },
    request_id: "sandbox-pause",
  });
  const id = pause.issue.id;
  await h.invoke("abra_work_start", { issue_id: id });
  const status = async () => (await h.invoke("abra_work_status", { issue_id: id })).execution;
  const writer = await eventually(async () => {
    const current = await status();
    return current.progress?.summary ? current : undefined;
  });
  const actor = writer.sandbox_actor;
  assert.equal(
    (await actors())?.find((a) => a.metadata.name === actor.name)?.metadata.uid,
    actor.uid,
  );
  await api("suspend", "actor", actor.name, "--mode", "sync");
  await h.invoke("abra_work_control", { issue_id: id, action: "pause" }).catch(() => undefined);
  const unresolved = await status();
  assert.equal(unresolved.stop_status, "requested");
  assert.ok(unresolved.capacity_reservation);
  await api("resume", "actor", actor.name);
  const stopped = await eventually(async () => {
    await h.invoke("abra_work_reconcile", { issue_id: id });
    const current = await status();
    return current.stop_status === "confirmed" ? current : undefined;
  }, 60000);
  assert.ok(!stopped.capacity_reservation);
  assert.ok(!stopped.delivered_commit);
  h.engineeringEvidence.push({
    pause_during_apply: {
      actor_uid: actor.uid,
      prompt: writer.prompt_id,
      unreachable_stop: unresolved.stop_status,
      retained_reservation: unresolved.capacity_reservation.status,
      reconnected_stop: stopped.stop_status,
    },
  });
  // The pause proof ends with a deliberately suspended actor in the disposable installation.
  await new Substrate({
    ...mode,
    mode: "substrate",
    state_directory: AbsolutePath.make(state),
    template: mode.template!,
  }).retire({ name: actor.name, uid: actor.uid, template_uid: actor.template_uid });
}
