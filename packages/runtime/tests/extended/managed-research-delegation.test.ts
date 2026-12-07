import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import { AbsolutePath } from "@abracode/contracts/identities";
import { Ax } from "../../src/sandbox/ax.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { repo } from "../fixtures.ts";
import { run } from "../effects.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { eventually } from "../e2e/native-timing.ts";

test.skipIf(
  !process.env.ABRA_CODING_ENVIRONMENT || process.env.ABRA_RESEARCH_QUALIFICATION === "1",
)(
  "a managed Research worker on the pinned actor keeps its report authority and exposes no delegation tool",
  { timeout: 180000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "managed-research-delegation" });
    const path = await run(repo(h.root, "research-probe"));
    await h.invoke("abra_project_onboard", {
      id: "research-probe",
      action: "register",
      path,
      delivery: "branch",
      plan_approval: false,
      merge_approval: false,
      verification: [["node", "--version"]],
      coding_execution: nativeEnvironment(),
    });
    const { issue } = await h.invoke("abra_work_create", {
      repository_id: "research-probe",
      title: "Test the managed Research delegation boundary",
      description:
        "managed-research-delegation-probe. Read the scoped sample and report whether native read-only delegation is available.",
      workflow_policy: "research-only",
      scope: {
        goal: "Inspect one read-only source sample",
        acceptance: ["Describe the assigned source file"],
        constraints: ["Do not edit source"],
      },
      dispatch: { research: { model: { providerID: "fixture", id: "native" } } },
      request_id: "managed-research-delegation-probe",
    });
    await h.invoke("abra_work_start", { issue_id: issue.id });
    const record = await eventually(async () => {
      const { execution } = await h.invoke("abra_work_status", { issue_id: issue.id });
      if (execution.current_phase === "completed") return execution;
      if (["blocked", "failed", "recovery_required"].includes(execution.current_phase))
        throw Object.assign(Error(execution.error_or_recovery_reason), { terminal: true });
      return undefined;
    }, 90000);
    const report = await readFile(record.report_receipt.path, "utf8");
    assert.match(report, /did not advertise a native subagent capability/);
    assert.equal(record.report_receipt.session_id, record.research_session_id);
    assert.equal(record.retirement.actors, "confirmed");
    assert.equal(record.review_receipt, undefined);
    assert.equal(record.delivery_receipt, undefined);
    h.engineeringEvidence.push({
      managed_research: {
        parent_session: record.research_session_id,
        actor: record.sandbox_actor.current.assignment.actor_uid,
        report: record.report_receipt.report_id,
        native_delegation_advertised: false,
        disposition: "decline",
      },
    });
  },
);

test.skipIf(
  process.env.ABRA_RESEARCH_QUALIFICATION !== "1" || !process.env.ABRA_CODING_ENVIRONMENT,
)(
  "a managed Research parent keeps the native child's attributed finding and the active job can be stopped before release",
  { timeout: 240000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "sandbox-research-delegation" });
    const environment = nativeEnvironment();
    const ax = new Ax(environment);
    t.onTestFinished(() => ax.close());

    async function startResearch(hold: boolean) {
      const name = hold ? "interrupt-reader" : "observe-reader";
      const path = AbsolutePath.make(await run(repo(h.root, name)));
      const finding = "child-finding-" + randomBytes(12).toString("hex");
      await writeFile(join(path, "reference.txt"), finding + "\n");
      await run(h.git.run(path, ["add", "reference.txt"]));
      await run(h.git.run(path, ["commit", "-m", "Record the child-only reference"]));
      await run(h.git.run(path, ["push", "origin", "main"]));
      await h.invoke("abra_project_onboard", {
        id: name,
        action: "register",
        path,
        delivery: "branch",
        plan_approval: false,
        merge_approval: false,
        verification: [["node", "--version"]],
        coding_execution: environment,
      });
      const { issue } = await h.invoke("abra_work_create", {
        repository_id: name,
        title: "Inspect one reference with the native Research subagent",
        description:
          "managed-research-delegation-grant. Delegate exactly one read-only question." +
          (hold ? " QUALIFICATION_HOLD" : ""),
        workflow_policy: "research-only",
        scope: {
          goal: "Inspect the scoped reference file",
          acceptance: ["Recover the child-only finding"],
          constraints: ["Use the scoped native reader once", "Keep all repository files unchanged"],
        },
        dispatch: { research: { model: { providerID: "fixture", id: "native" } } },
        request_id: name,
      });
      const observe = async () =>
        (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
      await h.invoke("abra_work_start", { issue_id: issue.id });
      const route: Route = await eventually(async () => (await observe()).sandbox_actor?.current);
      const actor = {
        name: route.name,
        uid: route.assignment.actor_uid,
        profile_uid: route.profile_uid,
        ax: route.ax,
      };
      assert.ok(actor.ax);
      const retained = { ...actor, ax: actor.ax };
      const parent = route.assignment.session_id;
      const jobs = () =>
        Effect.runPromise(
          ax.withClient(retained, (client) =>
            nativeDomain(client.experimental.job).list({
              sessionID: parent,
              descendants: true,
              kind: "subagent",
            }),
          ),
        );
      const job = await eventually(async () => {
        const job = (await jobs()).find(
          (entry) => entry.kind === "subagent" && entry.status === "running",
        );
        if (job?.kind === "subagent") return job;
        const record = await observe();
        if (["blocked", "failed", "recovery_required"].includes(record.current_phase))
          throw Object.assign(Error(record.error_or_recovery_reason), { terminal: true });
        return undefined;
      }, 40000).catch(async (error: unknown) => {
        const context = await Effect.runPromise(
          ax.withClient(retained, (client) =>
            nativeDomain(client.session).context({ sessionID: parent }),
          ),
        ).catch(() => undefined);
        if (context)
          h.engineeringEvidence.push({ parent_context_tail: JSON.stringify(context).slice(-6000) });
        throw error;
      });
      assert.equal(job.sessionID, parent);
      assert.equal(job.agent, "qualification-reader");
      assert.notEqual(job.childSessionID, parent);
      const child = await Effect.runPromise(
        ax.withClient(retained, (c) =>
          nativeDomain(c.session).get({ sessionID: job.childSessionID }),
        ),
      );
      assert.equal(child.parentID, parent);
      assert.equal(child.location.directory, "/workspace");
      return { issue, observe, retained, job, parent, jobs, finding };
    }

    const successful = await startResearch(false);
    const done = await eventually(async () => {
      const record = await successful.observe();
      if (record.current_phase === "completed") return record;
      if (["blocked", "failed", "recovery_required"].includes(record.current_phase))
        throw Object.assign(Error(record.error_or_recovery_reason), { terminal: true });
      return undefined;
    }, 50000);
    assert.equal(done.report_receipt.session_id, successful.parent);
    assert.equal(done.report_receipt.report_id, "managed-child-finding");
    const report = await readFile(done.report_receipt.path, "utf8");
    assert.ok(report.includes("The native qualification reader reported " + successful.finding));
    assert.equal(done.review_receipt, undefined);
    assert.equal(done.delivery_receipt, undefined);
    assert.equal(done.retirement.actors, "confirmed");
    h.engineeringEvidence.push({
      managed_child_result: {
        parent: successful.parent,
        actor: successful.retained.uid,
        child: successful.job.childSessionID,
        job: successful.job.id,
        report: done.report_receipt.report_id,
        author: done.report_receipt.session_id,
        from_native_result: true,
        child_tools: ["read"],
        independent_review: false,
        delivery: false,
      },
    });

    const interrupted = await startResearch(true);
    const active = () =>
      Effect.runPromise(
        ax.withClient(interrupted.retained, (c) => nativeDomain(c.session).active()),
      );
    await eventually(async () => {
      const sessions = await active();
      return !sessions[interrupted.parent] && sessions[interrupted.job.childSessionID]
        ? true
        : undefined;
    }, 10000);
    await Effect.runPromise(
      ax.withClient(interrupted.retained, (c) =>
        nativeDomain(c.session).interrupt({ sessionID: interrupted.parent }),
      ),
    );
    assert.ok(
      (await interrupted.jobs()).some(
        (job) => job.id === interrupted.job.id && job.status === "running",
      ),
    );
    await Effect.runPromise(
      ax.withClient(interrupted.retained, (c) =>
        nativeDomain(c.session).interrupt({ sessionID: interrupted.job.childSessionID }),
      ),
    );
    await eventually(async () => {
      const [sessions, jobs] = await Promise.all([active(), interrupted.jobs()]);
      return !sessions[interrupted.job.childSessionID] &&
        jobs.every((job) => job.status !== "running")
        ? true
        : undefined;
    }, 10000);
    await h.invoke("abra_work_control", { issue_id: interrupted.issue.id, action: "interrupt" });
    h.engineeringEvidence.push({
      managed_child_stop: {
        parent: interrupted.parent,
        actor: interrupted.retained.uid,
        child: interrupted.job.childSessionID,
        job: interrupted.job.id,
        parent_was_idle: true,
        parent_interrupt_left_job_running: true,
        child_stopped_before_controller_interrupt: true,
        remaining_running_descendants: 0,
      },
    });
  },
);
