import { AssignmentConnection } from "./assignment-connection.ts";
import { SandboxPreviews } from "./previews.ts";
import { repositorySetup } from "./commands.ts";
import { observeDiff, ObservedDiff, projectDiff } from "./diff.ts";
import type { DiffScope } from "@abracode/contracts/visibility/document-contracts";
import type { RelativePath } from "@abracode/contracts/identities";
import { transcriptKey, workerHistoryPage } from "../web/worker-history.ts";
import { adoptCandidate } from "./adoption.ts";
import { Effect, Queue, Schema, Schedule, Stream } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { type WorkerReport } from "@abracode/contracts/workflow/worker-report";
import { StorageKey, type SessionId, type IssueId } from "@abracode/contracts/identities";
import { ActorRoute } from "../storage/contracts.ts";
import type { PreparedAgent } from "@abracode/agents";
import { hasReviewDelegate } from "../opencode/role-policy.ts";
import { actorLocation, nativeWorkerConfig } from "./workspace.ts";
export { actorLocation } from "./workspace.ts";
import { GitTree } from "@abracode/contracts/identities";
import { retainPlan, PlanPatch } from "@abracode/agents/sandbox-plan";
import { ActorSpec } from "../openspec/contracts.ts";
import { workerSessionID } from "../workflow/worker-assignment.ts";
import { git, sourceBundle } from "@abracode/agents/sandbox-git";
import { CrewError, ensure, type Execution } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { decode } from "../decode.ts";
import { Substrate, sandboxIO } from "./substrate.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { checkWorkerInventory } from "../opencode/preflight.ts";
import { resolveSkills, missingTools } from "../opencode/worker-environment.ts";
import { collectWorkerReport, type ReportActor } from "./report-channel.ts";
import type { Controller } from "../workflow/controller.ts";
import { canonicalJSON } from "../presentation/identity.ts";

const { directory } = actorLocation;
export type Route = typeof ActorRoute.Type;
const diffKey = (assignment: Route["assignment"], scope: DiffScope) =>
  StorageKey.make(
    "sandbox/diffs/" +
      (scope === "session"
        ? assignment.session_id
        : assignment.execution_id + "/" + assignment.actor_uid) +
      "/" +
      scope,
  );
const rpc = (c: OpenCodeClient) => nativeDomain(c.rpc(workerChannel));
export class SandboxWorkers {
  private readonly previews: SandboxPreviews;
  private readonly connections = new Map<SessionId, AssignmentConnection>();
  private queue?: Queue.Queue<SessionId>;
  private readonly refreshes = new Map<SessionId, "queued" | "reading" | "dirty">();
  private readonly nativeRefresh = new Set<SessionId>();
  constructor(readonly records: Records) {
    this.previews = new SandboxPreviews(
      records,
      (session) => !!this.connections.get(session)?.stopping,
    );
  }
  get close() {
    return Effect.gen({ self: this }, function* () {
      yield* Effect.promise(() => this.previews.close());
      for (const connection of this.connections.values()) {
        connection.stopping = true;
        yield* connection.close;
      }
      this.connections.clear();
    });
  }

  preview = (issue: IssueId) => this.previews.status(issue);

  private connection(route: Route) {
    const id = route.assignment.session_id;
    let connection = this.connections.get(id);
    if (!connection) {
      connection = new AssignmentConnection(route);
      this.connections.set(id, connection);
    }
    return connection;
  }
  private refresh(id: SessionId) {
    if (this.refreshes.get(id) === "reading") this.refreshes.set(id, "dirty");
    if (this.queue && !this.refreshes.has(id)) {
      this.refreshes.set(id, "queued");
      Queue.offerUnsafe(this.queue, id);
    }
  }
  private observe = Effect.fn("Sandbox.observe")({ self: this }, function* (route: Route) {
    const connection = this.connection(route);
    if (connection.observing || connection.stopping || !this.queue) return;
    connection.observing = true;
    const id = route.assignment.session_id;
    const listen = Effect.gen({ self: this }, function* () {
      const client = yield* connection.open;
      yield* client.event
        .subscribe({
          types: ["session.idle", "session.tool.called", "rpc.abra-sandbox-worker.pending"],
        })
        .pipe(
          Stream.runForEach((event) =>
            Effect.sync(() => {
              if (
                event.type === "server.connected" ||
                (event.type === "session.idle" && event.data.sessionID === id)
              )
                this.nativeRefresh.add(id);
              if (
                event.type === "server.connected" ||
                event.type === "rpc.abra-sandbox-worker.pending" ||
                ("sessionID" in event.data && event.data.sessionID === id)
              )
                this.refresh(id);
            }),
          ),
        );
    }).pipe(Effect.ignore, Effect.repeat(Schedule.spaced("2 seconds")));
    yield* listen.pipe(Effect.forkIn(connection.scope));
  });
  monitor = Effect.fn("Sandbox.monitor")({ self: this }, function* (c: Controller) {
    const queue = yield* Queue.unbounded<SessionId>();
    this.queue = queue;
    yield* Effect.addFinalizer(() =>
      Effect.gen({ self: this }, function* () {
        this.queue = undefined;
        yield* this.close;
        this.refreshes.clear();
        this.nativeRefresh.clear();
        yield* Queue.shutdown(queue);
      }),
    );
    for (const e of yield* this.records.executions) {
      const route = e.sandbox_actor?.current;
      if (route && !route.stopped && !e.stop_status && e.current_phase !== "completed")
        yield* this.observe(route);
    }
    yield* Stream.fromQueue(queue).pipe(
      Stream.mapEffect(
        (id) =>
          Effect.gen({ self: this }, function* () {
            this.refreshes.set(id, "reading");
            const e = yield* this.records.workerAssignment(id);
            const native = this.nativeRefresh.delete(id);
            if (
              e?.sandbox_actor?.current.assignment.session_id === id &&
              !e.sandbox_actor.current.stopped &&
              e.active_role &&
              !e.stop_status
            ) {
              yield* this.collect(c, e);
              if (native) yield* c.observeWorker(id);
            }
          }).pipe(
            Effect.catch((error) => Effect.logDebug("Sandbox report pending", error.code)),
            Effect.ensuring(
              Effect.sync(() => {
                const dirty = this.refreshes.get(id) === "dirty";
                this.refreshes.delete(id);
                if (dirty && !this.connections.get(id)?.stopping) this.refresh(id);
              }),
            ),
          ),
        { concurrency: 4 },
      ),
      Stream.runDrain,
      Effect.forkScoped,
    );
    yield* Effect.sync(() => {
      for (const [id, connection] of this.connections)
        if (connection.observing && !connection.stopping) this.refresh(id);
    }).pipe(Effect.delay("15 seconds"), Effect.forever, Effect.forkScoped);
  });
  adopt = Effect.fn("Sandbox.adopt")({ self: this }, function* (e: Execution) {
    const route = e.apply_session_id && (yield* this.route(e.apply_session_id));
    if (!route)
      return yield* new CrewError(
        "SANDBOX_IDENTITY",
        "Missing source actor for candidate adoption",
      );
    const current = yield* adoptCandidate(
      this.records,
      e,
      route.assignment,
      () =>
        this.withClient<unknown>(route, (c) =>
          route.assignment.change
            ? rpc(c).specCheckpoint(
                {
                  action: "submit",
                  assignment: route.assignment,
                  base: route.source!.head,
                  ...(e.actor_spec && { binding: e.actor_spec.binding }),
                },
                { location: actorLocation },
              )
            : rpc(c).candidate(
                { assignment: route.assignment, base: route.source?.head ?? e.base_commit! },
                { location: actorLocation },
              ),
        ),
      route.source,
    );
    yield* this.stop(
      { ...route, completed_head: current.sandbox_actor!.candidate!.head },
      "completed",
    );
    return current;
  });
  diff = Effect.fn("Sandbox.diff")(
    { self: this },
    function* (
      e: Execution,
      scope: DiffScope,
      file?: RelativePath,
      filesOnly = false,
      selectedSession?: SessionId,
    ) {
      const session = e.sandbox_actor?.current.assignment?.session_id ?? e.apply_session_id;
      const route = session && (yield* this.route(session));
      if (
        !route ||
        !e.base_commit ||
        route.assignment.issue_id !== e.issue_id ||
        route.assignment.execution_id !== e.execution_id ||
        route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid
      )
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "No assigned actor observation is available",
        );
      const base = e.base_commit;
      const writerRoutes = [...e.sandbox_actor.earlier, e.sandbox_actor.current].filter(
        (r) => r.assignment.actor_uid === route.assignment.actor_uid,
      );
      const selected =
        selectedSession && scope === "session"
          ? writerRoutes.find((r) => r.assignment.session_id === selectedSession)
          : route;
      if (!selected)
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "Select a session from this issue workspace",
        );
      const sessions = {
        selected: selected.assignment.session_id,
        options: writerRoutes.map((r) => ({
          id: r.assignment.session_id,
          role: r.assignment.role ?? ("apply" as const),
        })),
      };
      const retainedKey = diffKey(selected.assignment, scope);
      const assertCurrent = () =>
        Effect.gen({ self: this }, function* () {
          const current = yield* this.records.execution(e.issue_id);
          if (
            !current ||
            current.execution_id !== e.execution_id ||
            current.control_generation !== e.control_generation ||
            current.base_commit !== base ||
            current.sandbox_actor?.current.assignment.actor_uid !== route.assignment.actor_uid ||
            (current.sandbox_actor?.current.assignment?.session_id ?? current.apply_session_id) !==
              session ||
            current.sandbox_actor?.candidate?.head !== e.sandbox_actor?.candidate?.head ||
            current.delivered_commit !== e.delivered_commit ||
            current.stop_status !== e.stop_status
          )
            return yield* new CrewError(
              "SANDBOX_IDENTITY",
              "The issue assignment changed during the diff read",
            );
        });
      if (
        !route.stopped &&
        !route.retired &&
        !e.stop_status &&
        route.assignment.generation === e.control_generation
      ) {
        const result = yield* this.withClient(route, (client) =>
          Effect.gen({ self: this }, function* () {
            const observed = yield* observeDiff(client, selected.assignment, base, scope, file);
            yield* this.records.coordinateCommit(() =>
              Effect.gen({ self: this }, function* () {
                yield* assertCurrent();
                if (file) return;
                const prior = yield* this.records.store.get(retainedKey);
                if (
                  !prior ||
                  (yield* decode(ObservedDiff, prior, "Retained sandbox diff")).at <= observed.at
                )
                  yield* this.records.store.set(retainedKey, observed);
              }),
            );
            return { ...projectDiff(observed, "Live sandbox", file, filesOnly), sessions };
          }),
        ).pipe(Effect.result);
        if (result._tag === "Success") return result.success;
        yield* assertCurrent();
        if (!(yield* this.records.store.get(retainedKey))) return yield* result.failure;
      }
      const raw = yield* this.records.store.get(retainedKey);
      if (!raw)
        return yield* new CrewError(
          "DIFF_UNAVAILABLE",
          "No diff was retained for this assignment and comparison",
        );
      const observed = yield* decode(ObservedDiff, raw, "Retained sandbox diff");
      yield* assertCurrent();
      return { ...projectDiff(observed, "Last observed", file, filesOnly), sessions };
    },
  );
  stop = Effect.fn("Sandbox.stop")(
    { self: this },
    function* (route: Route, reason: "completed" | "interrupted" | "paused") {
      if (route.stopped || (yield* this.route(route.assignment.session_id))?.stopped) return;
      const connection = this.connection(route);
      connection.stopping = true;
      this.previews.revoke(route.assignment.session_id);
      yield* connection.close;
      yield* connection.requests.withPermits(32)(
        Effect.gen({ self: this }, function* () {
          if ((yield* this.route(route.assignment.session_id))?.stopped) return;
          const session_id = route.assignment.session_id;
          const execution = yield* this.records.execution(route.assignment.issue_id);
          const base = execution?.base_commit;
          if (
            base &&
            execution.execution_id === route.assignment.execution_id &&
            route.assignment.role !== "review"
          ) {
            yield* new Substrate(route.environment)
              .withClient({ name: route.name, uid: route.assignment.actor_uid }, (client) =>
                observeDiff(client, route.assignment, base, "all").pipe(
                  Effect.flatMap((observed) =>
                    this.records.store.set(diffKey(route.assignment, "all"), observed),
                  ),
                ),
              )
              .pipe(
                Effect.timeout("10 seconds"),
                Effect.catch((error) =>
                  Effect.logWarning("Could not retain final sandbox diff", session_id, error._tag),
                ),
              );
          }
          // Suspension also runs during recovery when native session creation may have failed.
          yield* new Substrate(route.environment)
            .withClient({ name: route.name, uid: route.assignment.actor_uid }, (client) =>
              workerHistoryPage(client, { session_id }),
            )
            .pipe(
              Effect.timeout("5 seconds"),
              Effect.flatMap(({ older: _older, ...page }) =>
                this.records.store.set(transcriptKey(session_id), { ...page, source: "retained" }),
              ),
              Effect.catch((error) =>
                Effect.logWarning(
                  "Could not retain final sandbox transcript",
                  session_id,
                  error._tag,
                ),
              ),
            );
          yield* sandboxIO(() =>
            new Substrate(route.environment).suspend({
              name: route.name,
              uid: route.assignment.actor_uid,
            }),
          );
          yield* this.replaceRoute(route, { ...route, stopped: reason });
          this.connections.delete(session_id);
        }),
      );
    },
  );
  resume = Effect.fn("Sandbox.resume")(
    { self: this },
    function* (e: Execution, session: SessionId) {
      const route = yield* this.route(session);
      if (
        !route ||
        route.retired ||
        (route.stopped && route.stopped !== "paused") ||
        route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid ||
        route.assignment.execution_id !== e.execution_id ||
        route.assignment.generation !== e.control_generation ||
        route.assignment.prompt_id !== e.prompt_id
      )
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "Resume requires the original suspended assignment",
        );
      const substrate = new Substrate(route.environment);
      const actor = { name: route.name, uid: route.assignment.actor_uid };
      yield* sandboxIO(() => substrate.resume(actor));
      yield* substrate
        .withClient(actor, (client) =>
          nativeDomain(client.session)
            .get({ sessionID: session })
            .pipe(
              Effect.flatMap((info) =>
                info.id === session && info.location.directory === directory
                  ? Effect.void
                  : Effect.fail(
                      new CrewError(
                        "SANDBOX_IDENTITY",
                        "The resumed server has a different session",
                      ),
                    ),
              ),
            ),
        )
        .pipe(Effect.retry({ times: 10, schedule: Schedule.spaced("500 millis") }));
      yield* this.records.ownedSnapshot(e);
      const { stopped: _paused, ...active } = route;
      yield* this.replaceRoute(route, active);
      yield* this.observe(active);
    },
  );
  retire = Effect.fn("Sandbox.retire")({ self: this }, function* (e: Execution) {
    const actor = e.sandbox_actor;
    if (!actor) return;
    const routes = [...actor.earlier, actor.current].filter((route) => !route.retired);
    if (routes.some((route) => !route.stopped))
      return yield* new CrewError(
        "SANDBOX_STOP_UNCONFIRMED",
        "Actor retirement requires a confirmed stop",
      );
    const retired = new Set<string>();
    for (const route of routes) {
      this.previews.revoke(route.assignment.session_id);
      if (!retired.has(route.assignment.actor_uid)) {
        yield* sandboxIO(() =>
          new Substrate(route.environment).retire({
            name: route.name,
            uid: route.assignment.actor_uid,
            template_uid: route.template_uid,
          }),
        );
        retired.add(route.assignment.actor_uid);
      }
      yield* this.replaceRoute(route, { ...route, retired: true });
    }
  });
  route = (session: SessionId) =>
    this.records.workerAssignment(session).pipe(
      Effect.map((e) => {
        const actor = e?.sandbox_actor;
        if (actor?.current.assignment.session_id === session) return actor.current;
        return actor?.earlier.find((route) => route.assignment.session_id === session);
      }),
    );
  private replaceRoute = Effect.fn("Sandbox.replaceRoute")(
    { self: this },
    function* (expected: Route, next: Route) {
      const e = yield* this.records.execution(expected.assignment.issue_id);
      if (e?.execution_id !== expected.assignment.execution_id)
        return yield* new CrewError("SANDBOX_IDENTITY", "Execution no longer owns this assignment");
      yield* this.records.commitOwned(e, (current) => {
        const actor = current.sandbox_actor;
        ensure(actor, "SANDBOX_IDENTITY", "Actor assignment missing");
        const matches = (r: Route) => r.assignment.session_id === expected.assignment.session_id;
        const latest = matches(actor.current);
        const prior = latest ? actor.current : actor.earlier.find(matches);
        ensure(
          prior &&
            canonicalJSON(prior.assignment) === canonicalJSON(expected.assignment) &&
            prior.stopped === expected.stopped &&
            prior.retired === expected.retired,
          "SANDBOX_IDENTITY",
          "Actor assignment changed during operation",
        );
        return {
          sandbox_actor: latest
            ? { ...actor, current: next }
            : {
                ...actor,
                earlier: actor.earlier.map((r) => (matches(r) ? next : r)),
              },
        };
      });
    },
  );
  withClient<A>(r: Route, use: (client: OpenCodeClient) => Effect.Effect<A, CrewError>) {
    return Effect.gen({ self: this }, function* () {
      const assertCurrent = () =>
        Effect.gen({ self: this }, function* () {
          const e = yield* this.records.execution(r.assignment.issue_id);
          const owned = e?.sandbox_actor?.current;
          if (
            !owned ||
            e.control_generation !== r.assignment.generation ||
            e.execution_id !== r.assignment.execution_id ||
            owned.stopped ||
            owned.retired ||
            canonicalJSON(owned.assignment) !== canonicalJSON(r.assignment)
          )
            return yield* new CrewError(
              "SANDBOX_IDENTITY",
              "The actor assignment changed. Reconcile the issue before retrying.",
            );
        });
      yield* assertCurrent();
      const connection = this.connection(r);
      return yield* connection.requests.withPermits(1)(
        Effect.gen({ self: this }, function* () {
          yield* assertCurrent();
          const client = yield* connection.open;
          const value = yield* use(client);
          yield* assertCurrent();
          if (connection.stopping)
            return yield* new CrewError("SANDBOX_STOPPED", "The actor is stopping");
          return value;
        }),
      );
    });
  }
  prepare = Effect.fn("Sandbox.prepare")(
    { self: this },
    function* (e: Execution, prepared: PreparedAgent) {
      const sandbox = e.configuration_snapshot?.sandbox,
        intent = e.session_intent;
      if (!sandbox || !intent?.prompt || !e.object_directory || !e.base_commit)
        return yield* new CrewError("SANDBOX_ASSIGNMENT", "Missing source or admission intent");
      const role = intent.role;
      const root = e.object_directory;
      const config = yield* nativeWorkerConfig(e, role, prepared);
      const existing = yield* this.route(intent.id);
      if (existing?.stopped)
        return yield* new CrewError("SANDBOX_STOPPED", "The retained session has already stopped");
      const current = e.sandbox_actor?.current.assignment;
      const workspace =
        e.sandbox_actor &&
        [...e.sandbox_actor.earlier, e.sandbox_actor.current].findLast(
          (r) => r.assignment.role !== "review",
        );
      const previous = existing
        ? existing.previous
        : role === "review"
          ? undefined
          : workspace?.assignment;
      if (
        current &&
        current.session_id !== intent.id &&
        !(yield* this.route(current.session_id))?.stopped
      )
        return yield* new CrewError(
          "SANDBOX_STOP_UNCONFIRMED",
          "The current actor still owns its assignment",
        );
      const priorRoute = previous && (yield* this.route(previous.session_id));
      if (previous && previous.session_id !== intent.id && !priorRoute?.stopped)
        return yield* new CrewError(
          "SANDBOX_STOP_UNCONFIRMED",
          "Previous issue session still owns the checkout",
        );
      if (
        role === "review" &&
        (!e.sandbox_checks?.retired ||
          !e.verification_receipt ||
          e.sandbox_checks.head !== e.sandbox_actor?.candidate?.head)
      )
        return yield* new CrewError(
          "SANDBOX_ASSIGNMENT",
          "Review needs clean verification of the adopted candidate",
        );
      const head =
        role === "review"
          ? e.sandbox_actor!.candidate!.head
          : (e.sandbox_actor?.candidate?.head ?? e.base_commit);
      const baseTree = GitTree.make(
        yield* sandboxIO(() => git(root, "rev-parse", head + "^{tree}")),
      );
      const expected =
        role === "apply" || (role === "explore" && !e.sandbox_actor?.candidate)
          ? e.approved_plan_tree
          : undefined;
      const assignment = {
        role,
        ...(e.workflow_policy === "full-openspec" && { change: e.openspec_change }),
        generation: e.control_generation,
        execution_id: e.execution_id,
        issue_id: e.issue_id,
        session_id: intent.id,
        prompt_id: intent.prompt,
      };
      const substrate = new Substrate(sandbox);
      const actor = yield* sandboxIO(() =>
        substrate.provision(
          {
            ...(role === "review"
              ? { kind: "review", candidate: head, session: intent.id }
              : { kind: "issue" }),
            issue: e.issue_id,
            execution: e.execution_id,
            template: sandbox.template,
          },
          config,
          false,
          existing
            ? {
                name: existing.name,
                uid: existing.assignment.actor_uid,
                template_uid: existing.template_uid,
              }
            : workspace && role !== "review"
              ? {
                  name: workspace.name,
                  uid: workspace.assignment.actor_uid,
                  template_uid: workspace.template_uid,
                }
              : undefined,
        ),
      );
      if (
        role === "review" &&
        (actor.uid === workspace?.assignment.actor_uid || actor.uid === e.sandbox_checks?.actor_uid)
      )
        return yield* new CrewError("SANDBOX_IDENTITY", "Review requires an independent actor");
      let route: Route = {
        ...(existing?.location_ready && { location_ready: true }),
        source: { head, tree: expected ?? baseTree },
        ...(previous && previous.session_id !== intent.id && { previous }),
        environment: sandbox,
        name: actor.name,
        template_uid: actor.template_uid,
        assignment: { ...assignment, actor_uid: actor.uid },
      };
      if (existing && canonicalJSON(existing) !== canonicalJSON(route))
        return yield* new CrewError("SANDBOX_IDENTITY", "Session already belongs to another actor");
      const saved = yield* this.records.commitOwned(e, (latest) => {
        const actor = latest.sandbox_actor;
        ensure(
          latest.session_intent?.id === intent.id &&
            actor?.current.assignment.session_id === current?.session_id,
          "SANDBOX_IDENTITY",
          "The issue changed assignments while provisioning",
        );
        if (existing) return undefined;
        return {
          sandbox_actor: {
            earlier: actor ? [...actor.earlier, actor.current] : [],
            current: route,
            ...(role !== "apply" && { candidate: actor?.candidate }),
            receipts:
              actor?.current.assignment.actor_uid === route.assignment.actor_uid
                ? actor.receipts
                : [],
          },
        };
      });
      yield* sandboxIO(() => substrate.resume(actor));
      const binding = route.previous
        ? { assignment: route.assignment, previous: route.previous }
        : route.assignment;
      yield* this.withClient(route, (c) => rpc(c).bind(binding, { location: actorLocation })).pipe(
        Effect.retry({ times: 15, schedule: Schedule.spaced("500 millis") }),
        Effect.mapError((error) =>
          error.code.startsWith("SANDBOX_")
            ? error
            : new CrewError(
                "SANDBOX_BIND",
                "Could not bind the native worker mailbox. Check the worker plugin and retry. " +
                  error.message,
              ),
        ),
      );
      const retainedHead = priorRoute?.completed_head ?? priorRoute?.source?.head;
      if (!route.previous || (retainedHead && retainedHead !== head)) {
        const data = yield* sandboxIO(() => sourceBundle(root, head));
        yield* this.withClient(route, (c) =>
          rpc(c).source(
            {
              assignment: route.assignment,
              base: head,
              data,
              ...(route.previous && retainedHead && { previous: retainedHead }),
            },
            { location: actorLocation },
          ),
        ).pipe(
          Effect.retry({ times: 5, schedule: Schedule.spaced("500 millis") }),
          Effect.mapError(
            (error) =>
              new CrewError(
                "SANDBOX_SOURCE",
                "Could not import the pinned source bundle: " + error.code,
              ),
          ),
        );
      }
      // The server starts before /workspace is a repository. Reload once before
      // admitting its first native session, so OpenCode discovers the imported Git base.
      if (!route.previous && !route.location_ready) {
        yield* this.withClient(route, (c) => nativeDomain(c.location).reload());
        const ready = { ...route, location_ready: true as const };
        yield* this.replaceRoute(route, ready);
        route = ready;
      }
      yield* this.withClient(route, (c) => rpc(c).bind(binding, { location: actorLocation })).pipe(
        Effect.retry({ times: 10, schedule: Schedule.spaced("500 millis") }),
      );
      yield* this.withClient(route, (c) =>
        rpc(c).workspace(
          { assignment: route.assignment, base: head, ...(expected && { expected }) },
          { location: actorLocation },
        ),
      );
      if (!route.previous && sandbox.setup?.length)
        yield* this.withClient(route, (c) =>
          repositorySetup(c, route.assignment, head, sandbox.setup!),
        );
      yield* this.observe(route);
      if (role === "explore" && assignment.change) {
        const snapshot = yield* this.withClient(route, (c) =>
          rpc(c).specCheckpoint(
            {
              action: "initialize",
              assignment: route.assignment,
              base: head,
              ...(e.openspec_schema && { schema: e.openspec_schema }),
              ...(e.openspec_schema_binding?.state === "bound" && {
                binding: e.openspec_schema_binding,
              }),
            },
            { location: actorLocation },
          ),
        ).pipe(Effect.flatMap((raw) => decode(ActorSpec, raw, "Initialized OpenSpec change")));
        return yield* this.records.commitOwned(saved, {
          actor_spec: snapshot,
          openspec_schema_binding: snapshot.binding,
        });
      }
      return saved;
    },
  );
  finishRole = Effect.fn("Sandbox.finishRole")(
    { self: this },
    function* (e: Execution, session: SessionId) {
      const route = yield* this.route(session);
      if (!route || !route.source)
        return yield* new CrewError("SANDBOX_IDENTITY", "Missing issue workspace route");
      if (route.stopped === "completed") return;
      if (route.assignment.role === "explore") {
        const raw = yield* this.withClient(route, (c) =>
          rpc(c).plan(
            { assignment: route.assignment, before: route.source!.tree, head: route.source!.head },
            { location: actorLocation },
          ),
        );
        const delta = yield* decode(PlanPatch, raw, "Explore planning artifacts");
        yield* this.records.ownedSnapshot(e);
        if (!e.object_directory || delta.before !== route.source.tree)
          return yield* new CrewError("SANDBOX_IDENTITY", "Planning base changed");
        const snapshot = yield* this.withClient(route, (c) =>
          rpc(c).specCheckpoint(
            {
              action: "plan",
              assignment: route.assignment,
              base: route.source!.head,
              ...(e.actor_spec && { binding: e.actor_spec.binding }),
            },
            { location: actorLocation },
          ),
        ).pipe(Effect.flatMap((raw) => decode(ActorSpec, raw, "Completed planning checkpoint")));
        if (
          !e.actor_spec ||
          snapshot.binding.hash !== e.actor_spec.binding.hash ||
          snapshot.status.changeName !== e.openspec_change
        )
          return yield* new CrewError(
            "SCHEMA_IDENTITY",
            "Planning checkpoint belongs to another assignment",
          );
        yield* sandboxIO(() => retainPlan(e.object_directory!, delta, e.openspec_change, session));
        yield* this.records.commitOwned(e, {
          approved_plan_tree: delta.after,
          actor_spec: snapshot,
        });
        return yield* this.stop({ ...route, completed_plan: delta.after }, "completed");
      }
      yield* this.stop(route, "completed");
    },
  );
  assertClean = Effect.fn("Sandbox.assertClean")({ self: this }, function* (e: Execution) {
    const route = e.research_session_id && (yield* this.route(e.research_session_id));
    if (
      !route ||
      route.assignment.role !== "research" ||
      route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid ||
      route.assignment.execution_id !== e.execution_id ||
      !e.base_commit
    )
      return yield* new CrewError("SANDBOX_IDENTITY", "Missing research workspace assignment");
    yield* this.withClient(route, (c) =>
      rpc(c).workspace(
        { assignment: route.assignment, base: e.base_commit! },
        { location: actorLocation },
      ),
    );
    yield* this.records.ownedSnapshot(e);
  });
  reviewGuidance = Effect.fn("Sandbox.reviewGuidance")(
    { self: this },
    function* (e: Execution, paths?: readonly RelativePath[]) {
      const session = e.review_session_id;
      const route = session && (yield* this.route(session));
      if (
        !route ||
        route.assignment.role !== "review" ||
        route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid ||
        route.assignment.execution_id !== e.execution_id ||
        !e.base_commit ||
        !e.sandbox_actor.candidate ||
        !e.base_commit
      )
        return yield* new CrewError("SANDBOX_IDENTITY", "Missing independent Review assignment");
      return yield* this.withClient(route, (c) =>
        rpc(c).reviewGuidance(
          {
            assignment: route.assignment,
            head: e.sandbox_actor!.candidate!.head,
            base: e.base_commit!,
            ...(paths && { paths }),
          },
          { location: actorLocation },
        ),
      );
    },
  );
  inventory = Effect.fn("Sandbox.inventory")({ self: this }, function* (e: Execution) {
    const session = e.session_intent?.id ?? workerSessionID(e);
    const route = session && (yield* this.route(session));
    if (!route) return yield* new CrewError("SANDBOX_IDENTITY", "Missing retained actor route");
    return yield* this.withClient(route, (c) =>
      Effect.gen(function* () {
        const [agents, models, skills, tools] = yield* Effect.all(
          [
            nativeDomain(c.agent).list({ location: actorLocation }),
            nativeDomain(c.model).list({ location: actorLocation }),
            nativeDomain(c.skill).list({ location: actorLocation }),
            rpc(c).inventory({}, { location: actorLocation }),
          ],
          { concurrency: "unbounded" },
        );
        const role = route.assignment.role ?? "apply";
        const configured = e.configuration_snapshot!.workers[role];
        const profile = e.configuration_snapshot!.definitions?.[role];
        const selected = yield* checkWorkerInventory(
          { ...configured, agent: configured?.agent ?? profile?.id },
          e.worker_model,
          role,
          agents.data,
          models.data,
        );
        const abilities = yield* resolveSkills(
          role,
          e.workflow_policy,
          {
            required_skills: [
              ...(profile?.requirements.required_skills ?? []),
              ...(configured?.required_skills ?? []),
            ],
            required_tools: [
              ...(profile?.requirements.required_tools ?? []),
              ...(configured?.required_tools ?? []),
            ],
          },
          skills.data,
          directory,
          hasReviewDelegate(profile),
        );
        const names = yield* decode(
          Schema.Struct({ tools: Schema.Array(Schema.String) }),
          tools,
          "Actor tool inventory",
        );
        if (missingTools(abilities.tools, names.tools).length)
          return yield* new CrewError("WORKER_TOOLS", "Actor lacks a required role tool");
        return { ...selected, ...abilities };
      }),
    );
  });
  collect = Effect.fn("Sandbox.collect")(
    { self: this },
    function* (controller: Controller, e: Execution) {
      const session = workerSessionID(e);
      if (
        !session ||
        !e.prompt_id ||
        !e.sandbox_actor ||
        !e.configuration_snapshot?.sandbox ||
        e.stop_status
      )
        return;
      const route = yield* this.route(session);
      if (!route || route.stopped) return;
      const assignment = route.assignment;

      const options = { location: actorLocation };
      const actor: ReportActor = {
        poll: (a) =>
          this.withClient(route, (c) => rpc(c).poll(a, options)).pipe(
            Effect.flatMap((v) => decode(Schema.Struct({ report: Schema.Json }), v, "Actor poll")),
            Effect.map((v) => v.report),
          ),
        origin: (r) =>
          this.withClient(route, (c) =>
            nativeDomain(c.session).context({ sessionID: assignment.session_id }),
          ).pipe(
            Effect.map((messages) => {
              const index = messages.findIndex(
                (m) => m.id === r.message_id && m.type === "assistant",
              );
              if (index < 0) return;
              const message = messages[index];
              if (
                message.type !== "assistant" ||
                !message.content.some(
                  (p) =>
                    p.type === "tool" &&
                    p.id === r.call_id &&
                    p.name === "abra_" + r.tool &&
                    "input" in p.state &&
                    canonicalJSON(p.state.input) === canonicalJSON(r.input),
                )
              )
                return;
              return messages.slice(0, index).findLast((m) => m.type === "user")?.id;
            }),
          ),
        capture: (r: WorkerReport) =>
          this.withClient(route, (c) => rpc(c).capture(r, options)).pipe(
            Effect.flatMap((v) =>
              decode(
                Schema.Struct({ data: Schema.String.check(Schema.isMaxLength(2796204)) }),
                v,
                "Actor capture",
              ),
            ),
            Effect.map((v) => Buffer.from(v.data, "base64")),
          ),
        answer: (id, a, response) =>
          this.withClient(route, (c) =>
            rpc(c).answer({ id, assignment: a, response }, options),
          ).pipe(Effect.asVoid),
      };
      return yield* collectWorkerReport(controller, this.records.coordination, assignment, actor);
    },
  );
}
