import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "vite-plus/test";
import { AbsolutePath, ExecutionId, RepositoryId, RequestId } from "@abracode/contracts/identities";
import type { CheckpointWrite, IssueTransition } from "../../src/work/execution-checkpoints.ts";
import type { Issue } from "../../src/work/model.ts";
import type { WorkEvent } from "../../src/work/graph.ts";
import { run } from "../effects.ts";
import { workDatabase } from "../helpers/work-database.ts";

const helper = fileURLToPath(new URL("../helpers/checkpoint-process.ts", import.meta.url));

function checkpointProcess(path: AbsolutePath, mode: string, write: CheckpointWrite) {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", helper, path, mode, JSON.stringify(write)],
    {
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const done = once(child, "close");
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  return {
    result: async () => {
      const [code] = await done;
      assert.equal(code, 0, stderr);
      return stdout.trim();
    },
    killAtBoundary: async () => {
      await Promise.race([
        once(child.stdout, "data"),
        done.then(() => {
          throw Error(`Checkpoint boundary was not reached: ${stderr}`);
        }),
      ]);
      child.kill("SIGKILL");
      const [, signal] = await done;
      assert.equal(signal, "SIGKILL");
      assert.equal(stdout.trim(), "boundary");
    },
  };
}

test(
  "all four status transitions retain either side of a killed transaction, with one event on retry",
  { timeout: 45000 },
  async (t) => {
    const { graph, path } = await workDatabase(t);
    const issue = await run(
      graph.create({
        request_id: RequestId.make("checkpoint-crash"),
        repository_id: RepositoryId.make("api"),
        title: "Test checkpoint transitions",
        description: "Test checkpoint transitions",
        priority: 1,
        dependencies: [],
      }),
    );
    const execution_id = ExecutionId.make("execution-owner");
    let revision = 1;
    let previousStatus: Issue["status"] = "open";
    const checkpoint = (phase: string, transition?: IssueTransition): CheckpointWrite => ({
      issue_id: issue.id,
      execution_id,
      expected_revision: revision === 1 ? undefined : revision - 1,
      revision,
      record: { issue_id: issue.id, execution_id, revision, current_phase: phase },
      transition,
    });
    const preclaim = checkpoint("claiming");
    await run(graph.checkpoints.commit(preclaim));
    assert.equal((await run(graph.show(issue.id))).assignee, undefined);
    const read = async () =>
      JSON.parse(await checkpointProcess(path, "read", preclaim).result()) as {
        issue: Issue;
        checkpoint: { revision: number; current_phase: string };
        history: WorkEvent[];
      };
    for (const [transition, phase, status] of [
      ["claim", "provisioning", "in_progress"],
      ["block", "blocked", "blocked"],
      ["resume", "verifying", "in_progress"],
      ["close", "completed", "closed"],
    ] as const) {
      revision++;
      const next = checkpoint(phase, transition);
      await checkpointProcess(path, "before", next).killAtBoundary();
      const before = await read();
      assert.equal(before.checkpoint.revision, revision - 1);
      assert.equal(before.issue.status, previousStatus);
      assert.equal(before.history.length, revision - 1);
      await checkpointProcess(path, "after", next).killAtBoundary();
      const after = await read();
      assert.equal(after.checkpoint.revision, revision);
      assert.equal(after.checkpoint.current_phase, phase);
      assert.equal(after.issue.status, status);
      assert.equal(after.issue.assignee, execution_id);
      assert.equal(after.history.length, revision);
      assert.equal(await checkpointProcess(path, "retry", next).result(), "STALE_OPERATION");
      assert.deepEqual(await read(), after);
      previousStatus = status;
    }
  },
);

test(
  "competing process writes fence a stale report after an execution stop",
  { timeout: 15000 },
  async (t) => {
    const { graph, path } = await workDatabase(t);
    const issue = await run(
      graph.create({
        request_id: RequestId.make("checkpoint-contention"),
        repository_id: RepositoryId.make("api"),
        title: "Test competing checkpoints",
        description: "Test competing checkpoints",
        priority: 1,
        dependencies: [],
      }),
    );
    const execution_id = ExecutionId.make("execution-owner");
    const write: CheckpointWrite = {
      issue_id: issue.id,
      execution_id,
      expected_revision: undefined,
      revision: 1,
      record: { issue_id: issue.id, execution_id, revision: 1, current_phase: "claiming" },
    };
    await run(graph.checkpoints.commit(write));
    const stop = {
      ...write,
      expected_revision: 1,
      revision: 2,
      record: { ...write.record, revision: 2, current_phase: "interrupted", control_generation: 2 },
    };
    const report = {
      ...write,
      expected_revision: 1,
      revision: 2,
      record: { ...write.record, revision: 2, current_phase: "verifying", control_generation: 1 },
    };
    const outputs = await Promise.all([
      checkpointProcess(path, "race", stop).result(),
      checkpointProcess(path, "race", report).result(),
    ]);
    assert.deepEqual([...outputs].sort(), ["STALE_OPERATION", "committed"]);
    const retained = await run(graph.checkpoints.get(issue.id));
    assert.deepEqual(retained, outputs[0] === "committed" ? stop.record : report.record);
    assert.equal(await checkpointProcess(path, "retry", report).result(), "STALE_OPERATION");
    assert.deepEqual(await run(graph.checkpoints.get(issue.id)), retained);
    assert.equal((await run(graph.history(issue.id))).length, 1);
  },
);
