import { createHash, randomUUID } from "node:crypto";
import { Effect, Schema } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { SessionMessage } from "@opencode/schema/session-message";
import { StorageKey, Timestamp, timestamp } from "@abracode/contracts/identities";
import {
  WorkerHistoryPageSchema,
  workerHistoryMessage,
  type WorkerHistoryQuery,
} from "@abracode/contracts/web/worker-history";
import { CrewError } from "../errors.ts";
import type { Execution } from "../domain.ts";
import { decode } from "../decode.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { projectMessage } from "../opencode/worker-history.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { assignmentRole, sandboxIdentity, type Route } from "./assignments.ts";
import { actorLocation } from "./workspace.ts";
import type { AssignmentConnections } from "./connections.ts";

const Page = Schema.Array(SessionMessage.Info).check(Schema.isMaxLength(8));
const Hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const Manifest = Schema.Struct({
  version: Schema.Literal(1),
  identity: Schema.String,
  capture: Schema.String,
  observed_at: Timestamp,
  head: Hash,
  pages: Schema.Array(Hash),
  next: Schema.optional(Schema.String),
  terminal: Schema.Boolean,
  complete: Schema.Boolean,
  final: Schema.Boolean,
  absent: Schema.Boolean,
});
type Manifest = typeof Manifest.Type;
const identity = (r: Route) => canonicalJSON({ ...sandboxIdentity(r), assignment: r.assignment });
export const historyKey = (r: Route) =>
  StorageKey.make("sandbox/history/" + r.assignment.session_id + "/manifest");
export const historyPageKey = (r: Route, hash: string) =>
  StorageKey.make("sandbox/history/" + r.assignment.session_id + "/pages/" + hash);
const digest = (value: unknown) => createHash("sha256").update(canonicalJSON(value)).digest("hex");
const incomplete = () =>
  new CrewError(
    "SANDBOX_HISTORY_INCOMPLETE",
    "Complete worker history is required before actor retirement; retry finish to recover the archive",
  );

const unadmitted = (route: Route, execution: Execution | undefined) => {
  const intent = execution?.session_intent;
  return !!(
    intent &&
    intent.id === route.assignment.session_id &&
    intent.prompt === route.assignment.prompt_id &&
    intent.role === assignmentRole(route.assignment) &&
    !intent.native_started
  );
};

/** Private native evidence; browser projection and lifecycle permission remain separate. */
export class SandboxHistory {
  constructor(readonly connections: AssignmentConnections) {}
  private get records() {
    return this.connections.resolver.records;
  }
  private load = Effect.fn("SandboxHistory.load")({ self: this }, function* (route: Route) {
    const raw = yield* this.records.store.get(historyKey(route));
    if (raw === undefined) return;
    const manifest = yield* decode(Manifest, raw, "Worker history manifest");
    if (manifest.identity !== identity(route))
      return yield* new CrewError(
        "SANDBOX_IDENTITY",
        "Worker history belongs to another assignment",
      );
    return manifest;
  });
  /** Every manifest write compares the whole checkpoint under commit coordination.
   * This also fences completion against invalidation and overlapping captures. */
  private save = (
    route: Route,
    expected: Manifest | undefined,
    manifest: Manifest,
    page?: { hash: string; raw: typeof Page.Encoded },
  ) =>
    this.records.coordinateCommit(() =>
      Effect.gen({ self: this }, function* () {
        yield* this.connections.resolver.assertOwned(route);
        if (canonicalJSON(yield* this.load(route)) !== canonicalJSON(expected))
          return yield* new CrewError("SANDBOX_IDENTITY", "Worker history capture was superseded");
        if (page) yield* this.records.store.set(historyPageKey(route, page.hash), page.raw);
        yield* this.records.store.set(historyKey(route), manifest);
      }),
    );
  invalidate = Effect.fn("SandboxHistory.invalidate")({ self: this }, function* (route: Route) {
    const prior = yield* this.load(route);
    if (prior) yield* this.save(route, prior, { ...prior, final: false, complete: false });
  });
  private page = Effect.fn("SandboxHistory.page")(
    { self: this },
    function* (route: Route, hash: string) {
      const raw = yield* this.records.store.get(historyPageKey(route, hash));
      if (raw === undefined || digest(raw) !== hash) return yield* incomplete();
      return yield* decode(Page, raw, "Native worker history page");
    },
  );
  private validate = Effect.fn("SandboxHistory.validate")(
    { self: this },
    function* (route: Route, m: Manifest) {
      if (
        !m.terminal ||
        m.next ||
        (m.pages.length > 0 && m.pages[0] !== m.head) ||
        (m.absent && m.pages.length) ||
        (!m.absent && !m.pages.length)
      )
        return yield* incomplete();
      const seen = new Set<string>();
      for (const hash of m.pages) {
        for (const message of yield* this.page(route, hash)) {
          if (seen.has(message.id)) return yield* incomplete();
          seen.add(message.id);
        }
      }
      return seen.size;
    },
  );
  assertComplete = Effect.fn("SandboxHistory.assertComplete")(
    { self: this },
    function* (route: Route) {
      yield* this.connections.resolver.assertOwned(route);
      const manifest = yield* this.load(route);
      if (!manifest?.complete || !manifest.final) return yield* incomplete();
      if (
        manifest.absent &&
        !unadmitted(route, yield* this.records.execution(route.assignment.issue_id))
      )
        return yield* incomplete();
      return yield* this.validate(route, manifest);
    },
  );
  private quiet = Effect.fn("SandboxHistory.quiet")(function* (
    client: OpenCodeClient,
    route: Route,
  ) {
    const id = route.assignment.session_id;
    if (
      (yield* nativeDomain(client.session).active())[id] ||
      (yield* nativeDomain(client.session.inbox).list({ sessionID: id })).length
    )
      return yield* new CrewError("WRITER_BUSY", "Worker history requires a confirmed native stop");
  });
  capture = Effect.fn("SandboxHistory.capture")(
    { self: this },
    function* (route: Route, client: OpenCodeClient, final = false) {
      const sessionID = route.assignment.session_id;
      const session = nativeDomain(client.session);
      if (final) {
        const exists = yield* session.get({ sessionID }).pipe(Effect.result);
        if (exists._tag === "Failure") {
          if (exists.failure.code !== "SESSION_NOT_FOUND") return yield* exists.failure;
          const execution = yield* this.records.execution(route.assignment.issue_id);
          const prior = yield* this.load(route);
          if (!unadmitted(route, execution) || prior?.pages.length) return yield* incomplete();
          yield* this.save(route, prior, {
            version: 1,
            identity: identity(route),
            capture: randomUUID(),
            observed_at: yield* timestamp,
            head: digest("absent"),
            pages: [],
            terminal: true,
            complete: true,
            final: true,
            absent: true,
          });
          return;
        }
        if (
          exists.success.id !== sessionID ||
          exists.success.location.directory !== actorLocation.directory
        )
          return yield* new CrewError(
            "SANDBOX_IDENTITY",
            "Native history belongs to a different session or workspace",
          );
        const inbox = nativeDomain(client.session.inbox);
        const pending = yield* inbox.list({ sessionID });
        for (const item of pending) yield* inbox.cancel({ sessionID, inboxID: item.id });
        if (pending.length || (yield* session.active())[sessionID]) {
          yield* session.interrupt({ sessionID, resume: false });
          yield* nativeDomain(client.experimental.session).wait({ sessionID });
        }
        yield* this.quiet(client, route);
      }
      const list = (cursor?: string) =>
        nativeDomain(client.message).list({
          sessionID,
          limit: 8,
          ...(cursor ? { cursor } : { order: "desc" as const }),
        });
      const encode = (messages: readonly SessionMessage.Info[]) =>
        Schema.encodeEffect(Page)(messages).pipe(
          Effect.mapError(
            () => new CrewError("INVALID_DATA", "Cannot encode native worker history"),
          ),
        );
      const first = yield* list();
      const head = digest(yield* encode(first.data));
      const prior = yield* this.load(route);
      if (!final && prior?.complete && !prior.final && prior.head === head) return;
      let m: Manifest =
        prior && prior.head === head && prior.final === final
          ? { ...prior, complete: false }
          : {
              version: 1,
              identity: identity(route),
              capture: randomUUID(),
              observed_at: yield* timestamp,
              head,
              pages: [],
              terminal: false,
              complete: false,
              final,
              absent: false,
            };
      yield* this.save(route, prior, m);
      let budget = final ? Infinity : 4;
      while (!m.terminal && budget-- > 0) {
        const page = m.pages.length ? yield* list(m.next) : first;
        if (page.cursor.next && (page.cursor.next === m.next || !page.data.length))
          return yield* new CrewError("INVALID_DATA", "Native history pagination made no progress");
        const raw = yield* encode(page.data);
        const hash = digest(raw);
        if (m.pages.includes(hash))
          return yield* new CrewError("INVALID_DATA", "Native history repeated an archived page");
        const next: Manifest = {
          ...m,
          pages: [...m.pages, hash],
          next: page.cursor.next,
          terminal: !page.cursor.next,
          observed_at: yield* timestamp,
        };
        yield* this.save(route, m, next, { hash, raw });
        m = next;
      }
      if (!m.terminal) return;
      yield* this.validate(route, m);
      if (final) {
        yield* this.quiet(client, route);
        if (digest(yield* encode((yield* list()).data)) !== head)
          return yield* new CrewError("WRITER_BUSY", "Native history changed during final capture");
      }
      yield* this.save(route, m, { ...m, complete: true });
    },
  );
  read = Effect.fn("SandboxHistory.read")(
    { self: this },
    function* (route: Route, query: Pick<typeof WorkerHistoryQuery.Type, "cursor">) {
      yield* this.connections.resolver.assertOwned(route);
      const m = yield* this.load(route);
      if (!m || (!m.pages.length && !m.complete)) return;
      let index = 0;
      if (query.cursor) {
        const prefix = "archive:" + m.capture + ":";
        const offset = query.cursor.slice(prefix.length);
        if (!query.cursor.startsWith(prefix) || !/^[1-9][0-9]*$/.test(offset))
          return yield* new CrewError(
            "WEB_CURSOR",
            "Retained history changed; refresh the session",
          );
        index = Number(offset);
        if (!Number.isSafeInteger(index) || index >= m.pages.length)
          return yield* new CrewError("WEB_CURSOR", "Invalid retained history page");
      }
      const messages = m.pages[index] ? yield* this.page(route, m.pages[index]) : [];
      yield* this.connections.resolver.assertOwned(route);
      return yield* decode(
        WorkerHistoryPageSchema,
        {
          session_id: route.assignment.session_id,
          observed_at: m.observed_at,
          source: "retained",
          archive_complete: m.complete && m.final,
          messages: [...messages].reverse().flatMap((message) => {
            const projected = projectMessage(message);
            return projected ? [workerHistoryMessage(projected)] : [];
          }),
          ...(index + 1 < m.pages.length
            ? { older: "archive:" + m.capture + ":" + (index + 1) }
            : {}),
        },
        "Retained worker history",
      );
    },
  );
}
