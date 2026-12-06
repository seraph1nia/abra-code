import { ContentHash } from "@abracode/contracts/identities";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import type { Plugin } from "@opencode/plugin";
type StorageDomain = Plugin.Context["storage"];
import { canonicalJson } from "@abracode/contracts/canonical-json";
import { WorkerAssignment, WorkerReport } from "@abracode/contracts/workflow/worker-report";
import { Schema } from "effect";
import { toToolError } from "./tool-boundary.ts";
import { claimWorkerMode } from "./worker-ownership.ts";

const decodeAssignment = Schema.decodeUnknownSync(WorkerAssignment, { onExcessProperty: "error" });
const decodeReport = Schema.decodeUnknownSync(WorkerReport, { onExcessProperty: "error" });
const Answer = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  assignment: WorkerAssignment,
  response: Schema.Json,
});
const decodeAnswer = Schema.decodeUnknownSync(Answer, { onExcessProperty: "error" });
const hash = (value: unknown) => createHash("sha256").update(canonicalJson(value)).digest("hex");

export class WorkerMailbox {
  private readonly changed = new EventEmitter();
  private readonly lifetime = new AbortController();
  async close() {
    this.lifetime.abort();
    await this.writes;
  }
  constructor(
    private readonly storage: StorageDomain,
    private readonly pendingChanged?: (id: WorkerAssignment["session_id"]) => Promise<void>,
  ) {}
  private writes = Promise.resolve();
  private serialize<A>(write: () => Promise<A>) {
    const operation = this.writes.then(() => {
      if (this.lifetime.signal.aborted) throw Error("Worker mailbox is closed");
      return write();
    });
    this.writes = operation.then(
      () => {},
      () => {},
    );
    return operation;
  }
  private async wait(
    event: string,
    signal: AbortSignal,
    read: () => Promise<Schema.Json | undefined>,
  ) {
    let wake!: () => void;
    const notification = new Promise<void>((resolve) => {
      wake = resolve;
    });
    this.changed.once(event, wake);
    signal.addEventListener("abort", wake, { once: true });
    try {
      const value = await read();
      if (value !== undefined || signal.aborted) return value;
      await notification;
      return await read();
    } finally {
      this.changed.off(event, wake);
      signal.removeEventListener("abort", wake);
    }
  }
  private pending(a: WorkerAssignment) {
    return a.role ? "pending/" + hash(a) + "/" : "pending/";
  }
  async bind(raw: unknown) {
    return this.serialize(() =>
      claimWorkerMode(this.storage, "issue", async () => {
        const transfer = Schema.decodeUnknownSync(
          Schema.Struct({ assignment: WorkerAssignment, previous: WorkerAssignment }),
        );
        const next =
          raw && typeof raw === "object" && "previous" in raw ? transfer(raw) : undefined;
        const assignment = next?.assignment ?? decodeAssignment(raw);
        const old = await this.storage.get("assignment");
        if (next && old === undefined) throw Error("Missing previous issue assignment");
        if (old !== undefined && canonicalJson(old) !== canonicalJson(assignment)) {
          if (
            !next ||
            !assignment.role ||
            !next.previous.role ||
            canonicalJson(old) !== canonicalJson(next.previous) ||
            next.previous.actor_uid !== assignment.actor_uid ||
            next.previous.issue_id !== assignment.issue_id ||
            next.previous.execution_id !== assignment.execution_id ||
            next.previous.generation > assignment.generation ||
            (await this.storage.get("closed/" + assignment.session_id))
          )
            throw Error("Actor is bound to another assignment");
          await this.storage.set("closed/" + next.previous.session_id, true);
        }
        await this.storage.set("assignment", assignment);
        return assignment;
      }),
    );
  }
  checkpoint(key: string) {
    return this.storage.get(key);
  }
  saveCheckpoint(key: string, value: Schema.Json) {
    return this.storage.set(key, value);
  }
  async assignment() {
    return decodeAssignment(await this.storage.get("assignment"));
  }
  async assertBound(raw: unknown) {
    const supplied = decodeAssignment(raw);
    if (canonicalJson(supplied) !== canonicalJson(await this.assignment()))
      throw toToolError(
        "WORKER_ASSIGNMENT",
        "Stale assignment: this call no longer owns the actor.",
        "Ask Abra to reconcile the current assignment; do not replay a replaced prompt.",
      );
  }
  async submit(raw: unknown, signal: AbortSignal) {
    const report = decodeReport(raw);
    await this.assertBound(report.assignment);
    const id = hash([report.assignment, report.message_id, report.call_id]);
    const result = () => this.storage.get("answers/" + id);
    const existing = await this.serialize(async () => {
      await this.assertBound(report.assignment);
      const previous = await this.storage.get("requests/" + id);
      if (previous !== undefined && canonicalJson(previous) !== canonicalJson(report))
        throw Error("Tool call identity already used");
      if (previous === undefined) {
        const count = (await this.storage.get("report-count")) ?? 0;
        if (typeof count !== "number" || count >= 512)
          throw Error("Assignment tool call limit reached");
        await this.storage.set("report-count", count + 1);
        await this.storage.set("requests/" + id, report);
      }
      const answer = await result();
      if (answer === undefined) {
        await this.storage.set(this.pending(report.assignment) + id, report);
        void this.pendingChanged?.(report.assignment.session_id).catch(() => {});
      }
      return answer;
    });
    if (existing !== undefined) return existing;
    while (!signal.aborted && !this.lifetime.signal.aborted) {
      const answer = await this.wait(
        id,
        AbortSignal.any([signal, this.lifetime.signal, AbortSignal.timeout(15000)]),
        result,
      );
      if (answer !== undefined) return answer;
    }
    throw Error("Worker call interrupted");
  }
  async poll(assignment: unknown) {
    await this.assertBound(assignment);
    const page = await this.storage.scan({
      prefix: this.pending(decodeAssignment(assignment)),
      limit: 1,
    });
    const value = page.entries[0]?.value;
    return { report: value === undefined ? null : decodeReport(value) };
  }
  async answer(raw: unknown) {
    return this.serialize(async () => {
      const answer = decodeAnswer(raw);
      await this.assertBound(answer.assignment);
      if ((await this.storage.get("requests/" + answer.id)) === undefined)
        throw Error("Unknown tool call");
      const prior = await this.storage.get("answers/" + answer.id);
      if (prior === undefined) await this.storage.set("answers/" + answer.id, answer.response);
      await this.storage.remove(this.pending(answer.assignment) + answer.id);
      this.changed.emit(answer.id);
      return { id: ContentHash.make(answer.id) };
    });
  }
}
