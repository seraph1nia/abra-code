import type { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import {
  StorageKey,
  type AbsolutePath,
  type ExecutionId,
  type IssueId,
} from "@abracode/contracts/identities";
import { CrewError, ensure } from "../domain.ts";
import type { IssueRepository } from "./issue-repository.ts";
import { runTransaction, sqlEffect } from "./sqlite.ts";

export type IssueTransition = "claim" | "block" | "resume" | "close";

export type CheckpointWrite = {
  readonly issue_id: IssueId;
  readonly execution_id: ExecutionId;
  readonly expected_revision: number | undefined;
  readonly revision: number;
  readonly record: Record<string, unknown>;
  readonly transition?: IssueTransition;
};

export interface ExecutionCheckpoints {
  readonly revision: Effect.Effect<string, CrewError>;
  get(id: IssueId): Effect.Effect<unknown, CrewError>;
  readonly entries: Effect.Effect<Array<{ key: StorageKey; value: unknown }>, CrewError>;
  commit(input: CheckpointWrite): Effect.Effect<void, CrewError>;
}

export class SqliteExecutionCheckpoints implements ExecutionCheckpoints {
  constructor(
    private readonly db: DatabaseSync,
    private readonly issues: IssueRepository,
  ) {}

  bindController(home: AbsolutePath) {
    return sqlEffect(() =>
      runTransaction(this.db, () => {
        const owner = this.db.prepare("SELECT home FROM work_controller WHERE id = 1").get()?.home;
        ensure(
          owner === undefined || owner === home,
          "WORK_DATABASE_OWNER",
          "Work database belongs to another installation home",
        );
        if (owner === undefined)
          this.db.prepare("INSERT INTO work_controller (id, home) VALUES (1, ?)").run(home);
      }),
    );
  }

  get revision() {
    return sqlEffect(() =>
      String(this.db.prepare("SELECT revision FROM execution_clock WHERE id = 1").get()?.revision),
    );
  }

  get(id: IssueId) {
    return sqlEffect(() => {
      const row = this.db
        .prepare("SELECT record FROM execution_checkpoints WHERE issue_id = ?")
        .get(id);
      return row ? (JSON.parse(String(row.record)) as unknown) : undefined;
    });
  }

  get entries() {
    return sqlEffect(() =>
      this.db
        .prepare("SELECT issue_id, record FROM execution_checkpoints ORDER BY issue_id")
        .all()
        .map((row) => ({
          key: StorageKey.make(`execution/${String(row.issue_id)}`),
          value: JSON.parse(String(row.record)) as unknown,
        })),
    );
  }

  commit(input: CheckpointWrite) {
    return sqlEffect((at) =>
      runTransaction(this.db, () => {
        const { issue_id, execution_id, expected_revision, revision, record, transition } = input;
        const row = this.db
          .prepare("SELECT execution_id, revision FROM execution_checkpoints WHERE issue_id = ?")
          .get(issue_id);
        ensure(
          row?.revision === expected_revision && (!row || row.execution_id === execution_id),
          "STALE_OPERATION",
          "Checkpoint revision or execution owner changed",
        );
        ensure(
          revision === (expected_revision ?? 0) + 1,
          "STALE_OPERATION",
          "Invalid next checkpoint revision",
        );
        const phase = record.current_phase;
        if (transition === "claim")
          ensure(phase === "provisioning", "WORK_DRIFT", "A claim must enter provisioning");
        if (transition === "block")
          ensure(
            phase === "blocked" || phase === "failed",
            "WORK_DRIFT",
            "A blocked issue requires a stopped execution",
          );
        if (transition === "resume")
          ensure(
            typeof phase === "string" &&
              ![
                "queued",
                "completed",
                "blocked",
                "failed",
                "recovery_required",
                "interrupted",
              ].includes(phase),
            "WORK_DRIFT",
            "A resumed issue requires an active execution phase",
          );
        if (transition === "close")
          ensure(
            phase === "completed",
            "WORK_DRIFT",
            "A closed issue requires a completed execution",
          );
        if (transition === "claim") this.issues.claimInTransaction(issue_id, execution_id, at);
        if (transition === "block")
          this.issues.transitionInTransaction(
            issue_id,
            execution_id,
            "in_progress",
            "blocked",
            at,
            typeof record.error_or_recovery_reason === "string"
              ? record.error_or_recovery_reason
              : "",
          );
        if (transition === "resume")
          this.issues.transitionInTransaction(issue_id, execution_id, "blocked", "in_progress", at);
        if (transition === "close")
          this.issues.transitionInTransaction(
            issue_id,
            execution_id,
            "in_progress",
            "closed",
            at,
            "AbraCode verified delivery and retired owned worktree",
          );
        this.db
          .prepare(`
          INSERT INTO execution_checkpoints (issue_id, execution_id, revision, record)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(issue_id) DO UPDATE SET revision = excluded.revision, record = excluded.record
        `)
          .run(issue_id, execution_id, revision, JSON.stringify(record));
        this.db.exec("UPDATE execution_clock SET revision = revision + 1 WHERE id = 1");
      }),
    );
  }
}
