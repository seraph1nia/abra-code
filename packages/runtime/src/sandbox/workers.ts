import { adoptCandidate } from "./adoption.ts";
import { StoragePrefix, type IssueId } from "@abracode/contracts/identities";
import { Effect, Schema, Schedule, Semaphore } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { WorkerAssignment, type WorkerReport } from "@abracode/contracts/workflow/worker-report";
import { StorageKey, type SessionId } from "@abracode/contracts/identities";
import { SubstrateEnvironment } from "../config/contracts.ts";
import type { PreparedAgent } from "@abracode/agents";
import { hasReviewDelegate } from "../opencode/role-policy.ts";
import { actorLocation, nativeWorkerConfig } from "./workspace.ts";
export { actorLocation } from "./workspace.ts";
import { Commit, GitTree } from "@abracode/contracts/identities";
import { capturePlan, installPlan, PlanPatch } from "@abracode/agents/sandbox-plan";
import { directoryIdentity, sameDirectory } from "../git/retirement.ts";
import { workerSessionID } from "../workflow/worker-assignment.ts";
import { git, sourceBundle } from "@abracode/agents/sandbox-git";
import { CrewError, type Execution } from "../domain.ts";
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
const Route = Schema.Struct({
  environment: SubstrateEnvironment,
  name: Schema.String,
  template_uid: Schema.String,
  retired: Schema.optional(Schema.Boolean),
  assignment: WorkerAssignment,
  previous: Schema.optional(WorkerAssignment),
  source: Schema.optional(Schema.Struct({ head: Commit, tree: GitTree })),
  completed_plan: Schema.optional(GitTree),
  completed_head: Schema.optional(Commit),
  stopped: Schema.optional(Schema.Literals(["completed", "interrupted"])),
});
export type Route = typeof Route.Type;
const key = (id: SessionId) => StorageKey.make("sandbox/sessions/" + id);
const rpc = (c: OpenCodeClient) => nativeDomain(c.rpc(workerChannel));
export class SandboxWorkers {
  private readonly connections = Semaphore.makeUnsafe(32);
  private readonly active = new Set<IssueId>();
  constructor(readonly records: Records) {}
  monitor = Effect.fn("Sandbox.monitor")({ self: this }, function* (c: Controller) {
    for (const { value } of yield* this.records.store.entries(
      StoragePrefix.make("sandbox/sessions/"),
    )) {
      const r = yield* decode(Route, value, "Retained sandbox session");
      if (!r.stopped) this.active.add(r.assignment.issue_id);
    }
    yield* Effect.forEach(
      this.active,
      (id) =>
        Effect.gen({ self: this }, function* () {
          const e = yield* this.records.execution(id);
          if (!e?.sandbox_actor || e.stop_status || e.current_phase === "completed") {
            this.active.delete(id);
            return;
          }
          if (e.active_role) yield* this.collect(c, e);
        }).pipe(Effect.catch((error) => Effect.logDebug("Sandbox report pending", error.code))),
      { concurrency: 4 },
    ).pipe(Effect.repeat(Schedule.spaced("500 millis")), Effect.forkScoped);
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
        this.withClient(route, (c) =>
          rpc(c).candidate(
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
  stop = Effect.fn("Sandbox.stop")(
    { self: this },
    function* (route: Route, reason: "completed" | "interrupted") {
      if (route.stopped) return;
      this.active.delete(route.assignment.issue_id);
      yield* this.connections.withPermits(32)(
        Effect.gen({ self: this }, function* () {
          if ((yield* this.route(route.assignment.session_id))?.stopped) return;
          yield* sandboxIO(() =>
            new Substrate(route.environment).suspend({
              name: route.name,
              uid: route.assignment.actor_uid,
            }),
          );
          yield* this.records.store.set(key(route.assignment.session_id), {
            ...route,
            stopped: reason,
          });
        }),
      );
    },
  );
  retire = Effect.fn("Sandbox.retire")({ self: this }, function* (e: Execution) {
    const routes: Route[] = [];
    for (const { value } of yield* this.records.store.entries(
      StoragePrefix.make("sandbox/sessions/"),
    )) {
      const route = yield* decode(Route, value, "Retained sandbox session");
      if (route.assignment.execution_id !== e.execution_id || route.retired) continue;
      if (!route.stopped)
        return yield* new CrewError(
          "SANDBOX_STOP_UNCONFIRMED",
          "Actor retirement requires a confirmed stop",
        );
      routes.push(route);
    }
    const retired = new Set<string>();
    for (const route of routes) {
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
      yield* this.records.store.set(key(route.assignment.session_id), { ...route, retired: true });
    }
  });
  route = (session: SessionId) =>
    this.records.store
      .get(key(session))
      .pipe(
        Effect.flatMap((value) =>
          decode(Schema.UndefinedOr(Route), value, "Sandbox session route"),
        ),
      );
  withClient<A>(r: Route, use: (client: OpenCodeClient) => Effect.Effect<A, CrewError>) {
    return this.connections.withPermits(1)(
      Effect.gen({ self: this }, function* () {
        if ((yield* this.route(r.assignment.session_id))?.stopped)
          return yield* new CrewError("SANDBOX_STOPPED", "The actor has confirmed suspension");
        return yield* new Substrate(r.environment).withClient(
          { name: r.name, uid: r.assignment.actor_uid },
          use,
        );
      }),
    );
  }
  prepare = Effect.fn("Sandbox.prepare")(
    { self: this },
    function* (e: Execution, prepared: PreparedAgent) {
      const sandbox = e.configuration_snapshot?.sandbox,
        intent = e.session_intent;
      const shared = e.configuration_snapshot?.sandbox_session_scope === "issue";
      if (
        !sandbox ||
        !intent?.prompt ||
        intent.role === "research" ||
        !e.worktree_directory ||
        !e.base_commit ||
        (!shared && !e.scope)
      )
        return yield* new CrewError("SANDBOX_ASSIGNMENT", "Missing source or admission intent");
      const role = intent.role;
      const root = e.worktree_directory;
      const config = yield* nativeWorkerConfig(e, role, prepared, shared);
      const existing = yield* this.route(intent.id);
      if (existing?.stopped)
        return yield* new CrewError("SANDBOX_STOPPED", "The retained session has already stopped");
      const previous = existing ? existing.previous : e.sandbox_actor?.assignment;
      const priorRoute = previous && (yield* this.route(previous.session_id));
      if (shared && previous && previous.session_id !== intent.id && !priorRoute?.stopped)
        return yield* new CrewError(
          "SANDBOX_STOP_UNCONFIRMED",
          "Previous issue session still owns the checkout",
        );
      if (
        shared &&
        role === "review" &&
        (!e.sandbox_checks?.retired ||
          !e.verification_receipt ||
          e.sandbox_checks.head !== e.sandbox_actor?.candidate?.head)
      )
        return yield* new CrewError(
          "SANDBOX_ASSIGNMENT",
          "Review needs clean verification of the adopted candidate",
        );
      const head = shared
        ? Commit.make(yield* sandboxIO(() => git(root, "rev-parse", "HEAD")))
        : e.base_commit;
      if (role === "review" && head !== e.sandbox_actor?.candidate?.head)
        return yield* new CrewError("SANDBOX_IDENTITY", "Verified revision changed before Review");
      const baseTree = GitTree.make(
        yield* sandboxIO(() => git(root, "rev-parse", head + "^{tree}")),
      );
      const plan =
        shared && e.workflow_policy === "full-openspec" && role !== "review"
          ? yield* sandboxIO(() =>
              capturePlan(
                root,
                priorRoute?.source?.head === head
                  ? (priorRoute.completed_plan ?? baseTree)
                  : baseTree,
                e.openspec_change,
                true,
              ),
            )
          : undefined;
      const assignment = {
        ...(shared && {
          role,
          ...(e.workflow_policy === "full-openspec" && { change: e.openspec_change }),
        }),
        generation: e.control_generation,
        execution_id: e.execution_id,
        issue_id: e.issue_id,
        session_id: intent.id,
        prompt_id: intent.prompt,
      };
      const substrate = new Substrate(sandbox);
      const actor = yield* sandboxIO(() =>
        substrate.provision(
          shared
            ? {
                kind: "issue",
                issue: e.issue_id,
                execution: e.execution_id,
                template: sandbox.template,
              }
            : { ...assignment, scope: e.scope!.fingerprint, template: sandbox.template },
          config,
          false,
          shared || e.sandbox_actor?.generation === e.control_generation
            ? e.sandbox_actor
            : undefined,
        ),
      );
      if (e.sandbox_actor?.generation === e.control_generation && e.sandbox_actor.uid !== actor.uid)
        return yield* new CrewError("SANDBOX_IDENTITY", "Previous actor has been replaced");
      const route = {
        ...(shared && { source: { head, tree: plan?.after ?? baseTree } }),
        ...(shared && previous && previous.session_id !== intent.id && { previous }),
        environment: sandbox,
        name: actor.name,
        template_uid: actor.template_uid,
        assignment: { ...assignment, actor_uid: actor.uid },
      };
      if (existing && canonicalJSON(existing) !== canonicalJSON(route))
        return yield* new CrewError("SANDBOX_IDENTITY", "Session already belongs to another actor");
      yield* this.records.store.set(key(intent.id), route);
      const saved = yield* this.records.commitOwned(e, {
        sandbox_actor: {
          ...(shared && role !== "apply" && { candidate: e.sandbox_actor?.candidate }),
          ...(shared && { assignment: route.assignment }),
          ...actor,
          generation: e.control_generation,
          receipts: e.sandbox_actor?.uid === actor.uid ? e.sandbox_actor.receipts : [],
        },
      });
      const binding = route.previous
        ? { assignment: route.assignment, previous: route.previous }
        : route.assignment;
      yield* this.withClient(route, (c) => rpc(c).bind(binding, { location: actorLocation })).pipe(
        Effect.retry({ times: 15, schedule: Schedule.spaced("500 millis") }),
        Effect.mapError(
          (error) =>
            new CrewError(
              "SANDBOX_BIND",
              "Could not bind the native worker mailbox: " + error.code,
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
              ...(retainedHead && { previous: retainedHead }),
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
      // Native locations change project identity when the first checkout appears.
      yield* this.withClient(route, (c) => rpc(c).bind(binding, { location: actorLocation })).pipe(
        Effect.retry({ times: 10, schedule: Schedule.spaced("500 millis") }),
      );
      if (shared)
        yield* this.withClient(route, (c) =>
          rpc(c).workspace(
            { assignment: route.assignment, base: head, ...(plan && { plan }) },
            { location: actorLocation },
          ),
        );
      this.active.add(e.issue_id);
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
        if (
          delta.before !== route.source.tree ||
          !e.worktree_directory ||
          !e.worktree_identity ||
          !sameDirectory(e.worktree_identity, yield* directoryIdentity(e.worktree_directory))
        )
          return yield* new CrewError("SANDBOX_IDENTITY", "Planning checkout identity changed");
        const root = e.worktree_directory;
        yield* sandboxIO(async () => {
          if (
            (await git(root, "rev-parse", "HEAD")) !== route.source!.head ||
            (await git(root, "symbolic-ref", "--short", "HEAD")) !== e.branch
          )
            throw Error("Planning branch changed");
          await installPlan(root, delta, e.openspec_change);
        });
        return yield* this.stop({ ...route, completed_plan: delta.after }, "completed");
      }
      yield* this.stop(route, "completed");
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
