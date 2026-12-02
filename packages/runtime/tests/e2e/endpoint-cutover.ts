import assert from "node:assert/strict";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Ax } from "../../src/sandbox/ax.ts";
import { Enrollment } from "../../src/operator/ax/enrollment.ts";
import { qualifyAx } from "../../src/operator/ax/ax-qualification.ts";
import type { Execution } from "../../src/domain.ts";
import type { NativeHarness } from "./native-harness.ts";
import { TaskState } from "@abracode/ax/protocol/pkg/apis/v1alpha1/task_pb";

const exists = async (path: string) => {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
};

/** A pending real approval keeps managed work quiesced during explicit endpoint enrollment. */
export async function proveEndpointCutoverAtApproval(
  h: NativeHarness,
  pending: Execution,
  form: string,
) {
  const planPath = process.env.ABRA_AX_ENROLLMENT_PLAN;
  if (!process.env.ABRACODE_ACCEPTANCE_RUN || !planPath) return;
  const environment = pending.configuration_snapshot?.sandbox;
  assert.ok(environment);
  assert.equal(environment.endpoints, undefined, "Retain the port-only execution record");
  const route = pending.sandbox_actor?.current;
  assert.ok(route?.ax && route.stopped, "The original writer is stopped at plan approval");
  const actor = {
    name: route.name,
    uid: route.assignment.actor_uid,
    profile_uid: route.profile_uid,
    ax: route.ax,
  };
  const first = new Ax(environment);
  let workspaceUid: string;
  try {
    assert.equal((await first.get(actor.name)).status.state, TaskState.SUSPENDED);
    workspaceUid = (await first.inspectResources()).workspace.metadata.uid;
  } finally {
    first.close();
  }
  const paths = [
    join(environment.state_directory, "client/endpoints.json"),
    join(environment.state_directory, "ax/native", workspaceUid + ".json"),
  ];
  const held: Array<{ path: string; backup: string }> = [];
  const refuses = async (expected: string) => {
    const client = new Ax(environment);
    try {
      await assert.rejects(
        client.assertQualifiedEndpoints(actor),
        (error) => error instanceof Error && "code" in error && error.code === expected,
      );
    } finally {
      client.close();
    }
  };
  try {
    for (const path of paths) {
      const backup = path + ".cutover-" + randomUUID();
      await rename(path, backup);
      held.push({ path, backup });
    }
    await refuses("AX_ENROLLMENT_REQUIRED");
    const plan = JSON.parse(await readFile(planPath, "utf8"));
    const enrollment = new Enrollment(plan);
    try {
      await enrollment.enroll(environment.state_directory);
    } finally {
      await enrollment.close();
    }
    await refuses("AX_PROFILE_UNQUALIFIED");
    await qualifyAx(
      environment,
      {
        providers: plan.providers,
        preparation_marker: "/opt/abra-workspace-prepared",
        requests: [{ url: "https://litellm.abra-model.svc.cluster.local/v1/models", status: 200 }],
      },
      join(h.evidenceDirectory ?? h.root, "endpoint-cutover-qualification"),
      AbortSignal.timeout(240000),
    );
    await h.restart(100);
    const after = (await h.invoke("abra_work_status", { issue_id: pending.issue_id })).execution;
    assert.equal(after.execution_id, pending.execution_id);
    assert.equal(after.plan_fingerprint, pending.plan_fingerprint);
    assert.deepEqual(after.approval_receipts, pending.approval_receipts);
    assert.deepEqual(after.configuration_snapshot, pending.configuration_snapshot);
    assert.deepEqual(after.sandbox_actor.current.assignment, route.assignment);
    assert.deepEqual(after.sandbox_actor.current.ax, route.ax);
    const final = new Ax(environment);
    try {
      await final.assertQualifiedEndpoints(actor);
      assert.equal((await final.get(actor.name)).status.state, TaskState.SUSPENDED);
    } finally {
      final.close();
    }
    h.engineeringEvidence.push({
      endpoint_cutover: {
        original_task: route.ax,
        original_actor: actor.uid,
        original_session: route.assignment.session_id,
        same_execution: pending.execution_id,
        plan_fingerprint: pending.plan_fingerprint,
        original_pending_approval_form: form,
        approval_receipts_preserved: true,
        port_only_record_preserved: true,
        partial_publication_refused: true,
        fresh_qualification_required: true,
        same_task_and_session_after_controller_restart: true,
      },
    });
  } finally {
    for (const { path, backup } of held.reverse()) {
      if (!(await exists(path))) await rename(backup, path);
      else await rm(backup);
    }
  }
}
