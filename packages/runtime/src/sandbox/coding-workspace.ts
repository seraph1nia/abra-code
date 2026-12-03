import { resolveTree } from "../git/object-resolution.ts";
import { tryDomainValue } from "../effect.ts";
import { checkpoint } from "./worker-rpc.ts";
import { repositorySetup } from "./commands.ts";

import type { RelativePath } from "@abracode/contracts/identities";

import { adoptCandidate } from "./adoption.ts";
import { Effect, Schedule } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";

import { type SessionId } from "@abracode/contracts/identities";

import type { PreparedAgent } from "@abracode/agents";
import { hasReviewDelegate } from "../opencode/role-policy.ts";
import { actorLocation, nativeWorkerConfig } from "./workspace.ts";
import { retainPlan } from "./planning-evidence.ts";

import { workerSessionID } from "../workflow/worker-assignment.ts";
import { git, sourceBundle } from "@abracode/agents/git-transfer";
import { CrewError, ensure, type Execution } from "../domain.ts";
import type { Records } from "../storage/store.ts";

import { sandboxIO } from "./task.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { checkWorkerInventory } from "../opencode/preflight.ts";
import { resolveSkills, missingTools } from "../opencode/worker-environment.ts";

import { canonicalJSON } from "../presentation/identity.ts";
import { WorkerReportRefusal } from "../errors.ts";

import { assignmentRoutes, assignmentRole, type Route } from "./assignments.ts";

import { AssignmentConnections } from "./connections.ts";
import { AssignmentLifecycle } from "./lifecycle.ts";
const { directory } = actorLocation;
const rpc = (c: OpenCodeClient) => nativeDomain(c.rpc(workerChannel));
/** Ordered actor preparation and role handoff; workflow remains the admission authority. */
export class CodingWorkspace {
  constructor(
    readonly records: Records,
    readonly connections: AssignmentConnections,
    readonly lifecycle: AssignmentLifecycle,
  ) {}
  adopt = Effect.fn("Sandbox.adopt")({ self: this }, function* (e: Execution) {
    const route = e.apply_session_id && (yield* this.connections.route(e.apply_session_id));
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
        this.connections.withClient(route, (c) =>
          route.assignment.change
            ? checkpoint(
                c,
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
    yield* this.lifecycle.stop(
      { ...route, completed_head: current.sandbox_actor!.candidate!.head },
      "completed",
    );
    return current;
  });
  prepare = Effect.fn("Sandbox.prepare")(
    { self: this },
    function* (e: Execution, prepared: PreparedAgent) {
      // 1. Retained intent pins role/session/prompt before infrastructure effects.
      const sandbox = e.configuration_snapshot?.sandbox,
        intent = e.session_intent;
      if (!sandbox || !intent?.prompt || !e.object_directory || !e.base_commit)
        return yield* new CrewError("SANDBOX_ASSIGNMENT", "Missing source or admission intent");
      const owned = yield* this.records.ownedSnapshot(e);
      if (canonicalJSON(owned.session_intent) !== canonicalJSON(intent))
        return yield* new CrewError("SANDBOX_IDENTITY", "Retained preparation intent changed");
      const role = intent.role;
      const root = e.object_directory;
      const config = yield* nativeWorkerConfig(e, role, prepared);
      const existing = yield* this.connections.route(intent.id);
      if (existing?.stopped)
        return yield* new CrewError("SANDBOX_STOPPED", "The retained session has already stopped");
      const current = e.sandbox_actor?.current.assignment;
      const workspace =
        e.sandbox_actor &&
        assignmentRoutes(e).findLast((r) => assignmentRole(r.assignment) !== "review");
      const previous = existing
        ? existing.previous
        : role === "review"
          ? undefined
          : workspace?.assignment;
      if (
        current &&
        current.session_id !== intent.id &&
        !(yield* this.connections.route(current.session_id))?.stopped
      )
        return yield* new CrewError(
          "SANDBOX_STOP_UNCONFIRMED",
          "The current actor still owns its assignment",
        );
      const priorRoute = previous && (yield* this.connections.route(previous.session_id));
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
      const baseTree = yield* resolveTree(
        { run: (_path, args) => sandboxIO(() => git(root, ...args)) },
        root,
        head,
      );
      const expected =
        role === "apply" || (role === "explore" && !e.sandbox_actor?.candidate)
          ? e.approved_plan_tree
          : undefined;
      // Reused actors keep their image/schema and retained layout across role handoffs.
      const layout = existing?.assignment ?? workspace?.assignment;
      const assignment = {
        role,
        ...(!layout
          ? { browser_layout: "external-v1" as const }
          : layout.browser_layout
            ? { browser_layout: layout.browser_layout }
            : {}),
        ...(e.workflow_policy === "full-openspec" && { change: e.openspec_change }),
        generation: e.control_generation,
        execution_id: e.execution_id,
        issue_id: e.issue_id,
        session_id: intent.id,
        prompt_id: intent.prompt,
      };
      const tasks = yield* tryDomainValue(() => this.connections.tasks(sandbox));
      // 2. Provision or recover the same actor; save its assignment before resuming it.
      const actor = yield* sandboxIO((signal) =>
        tasks.provision(
          {
            ...(role === "review"
              ? { kind: "review", candidate: head, session: intent.id }
              : { kind: "issue" }),
            issue: e.issue_id,
            execution: e.execution_id,
          },
          config,
          "writer",
          existing
            ? {
                name: existing.name,
                uid: existing.assignment.actor_uid,
                profile_uid: existing.profile_uid,
                ...(existing.ax && { ax: existing.ax }),
              }
            : workspace && role !== "review"
              ? {
                  name: workspace.name,
                  uid: workspace.assignment.actor_uid,
                  profile_uid: workspace.profile_uid,
                  ...(workspace.ax && { ax: workspace.ax }),
                }
              : undefined,
          { signal },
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
        profile_uid: actor.profile_uid,
        ...(actor.ax && { ax: actor.ax }),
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
      // Reconciliation of a prepared assignment is observation, not permission
      // to undo an administrator's pause. Initial preparation and a new approved
      // role handoff may start their captured Task.
      yield* sandboxIO((signal) =>
        existing?.location_ready
          ? tasks.assertRunning(actor, { signal })
          : tasks.resume(actor, { signal }),
      );
      // 3. Bind the mailbox before importing source; handoff retains the writer checkout.
      const binding = route.previous
        ? { assignment: route.assignment, previous: route.previous }
        : route.assignment;
      yield* this.connections
        .withClient(route, (c) => rpc(c).bind(binding, { location: actorLocation }))
        .pipe(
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
        yield* this.connections
          .withClient(route, (c) =>
            rpc(c).source(
              {
                assignment: route.assignment,
                base: head,
                data,
                ...(route.previous && retainedHead && { previous: retainedHead }),
              },
              { location: actorLocation },
            ),
          )
          .pipe(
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
        yield* this.connections.withClient(route, (c) => nativeDomain(c.location).reload());
        const ready = { ...route, location_ready: true as const };
        yield* this.connections.resolver.replace(route, ready);
        route = ready;
      }
      yield* this.connections
        .withClient(route, (c) => rpc(c).bind(binding, { location: actorLocation }))
        .pipe(Effect.retry({ times: 10, schedule: Schedule.spaced("500 millis") }));
      yield* this.connections.withClient(route, (c) =>
        rpc(c).workspace(
          { assignment: route.assignment, base: head, ...(expected && { expected }) },
          { location: actorLocation },
        ),
      );
      // 4. Workspace/setup gates finish before WorkerSessions admits a native model session.
      if (!route.previous && sandbox.setup?.length)
        yield* this.connections.withClient(route, (c) =>
          repositorySetup(c, route.assignment, head, sandbox.setup!),
        );
      yield* this.connections.observe(route);
      if (role === "explore" && assignment.change) {
        const snapshot = yield* this.connections.withClient(route, (c) =>
          checkpoint(
            c,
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
        );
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
      const route = yield* this.connections.route(session);
      if (!route || !route.source)
        return yield* new CrewError("SANDBOX_IDENTITY", "Missing issue workspace route");
      if (route.stopped === "completed") return;
      if (route.assignment.role === "explore") {
        const delta = yield* this.connections.withClient(route, (c) =>
          rpc(c).plan(
            { assignment: route.assignment, before: route.source!.tree, head: route.source!.head },
            { location: actorLocation },
          ),
        );
        yield* this.records.ownedSnapshot(e);
        if (!e.object_directory || delta.before !== route.source.tree)
          return yield* new CrewError("SANDBOX_IDENTITY", "Planning base changed");
        const snapshot = yield* this.connections.withClient(route, (c) =>
          checkpoint(
            c,
            {
              action: "plan",
              assignment: route.assignment,
              base: route.source!.head,
              ...(e.actor_spec && { binding: e.actor_spec.binding }),
            },
            { location: actorLocation },
          ),
        );
        if (
          !e.actor_spec ||
          snapshot.binding.hash !== e.actor_spec.binding.hash ||
          snapshot.status.changeName !== e.openspec_change
        )
          return yield* new CrewError(
            "SCHEMA_IDENTITY",
            "Planning checkpoint belongs to another assignment",
          );
        yield* sandboxIO(() =>
          retainPlan(e.object_directory!, delta, e.openspec_change, route.assignment),
        );
        yield* this.records.commitOwned(e, {
          approved_plan_tree: delta.after,
          actor_spec: snapshot,
        });
        return yield* this.lifecycle.stop({ ...route, completed_plan: delta.after }, "completed");
      }
      yield* this.lifecycle.stop(route, "completed");
    },
  );
  assertClean = Effect.fn("Sandbox.assertClean")({ self: this }, function* (e: Execution) {
    const role = e.active_role;
    const session = role === "review" ? e.review_session_id : e.research_session_id;
    const route = session && (yield* this.connections.route(session));
    const base = role === "review" ? e.sandbox_actor?.candidate?.head : e.base_commit;
    if (
      !route ||
      (role !== "review" && role !== "research") ||
      route.assignment.role !== role ||
      route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid ||
      route.assignment.execution_id !== e.execution_id ||
      !base
    )
      return yield* new CrewError(
        "SANDBOX_IDENTITY",
        "Missing current report workspace assignment",
      );
    const observed = yield* this.connections.withClient(route, (c) =>
      rpc(c).workspace(
        { assignment: route.assignment, base, check_index: true },
        { location: actorLocation },
      ),
    );
    if (observed.clean === undefined)
      return yield* new WorkerReportRefusal(
        "WORKSPACE_POLICY",
        "The actor cannot validate its index and source checkout.",
        "Ask Abra to provision a current worker image through explicit assignment recovery; preserve the retained actor and prompt.",
      );
    if (!observed.clean)
      return yield* new WorkerReportRefusal(
        "WORKER_OUTPUT_CHANGED",
        "The report actor's HEAD, index or source differs from its assigned revision.",
        "Preserve the changed files, deliberately restore the assigned checkout, rerun invalidated proof and submit a new report call.",
      );
    yield* this.records.ownedSnapshot(e);
  });
  reviewGuidance = Effect.fn("Sandbox.reviewGuidance")(
    { self: this },
    function* (e: Execution, paths?: readonly RelativePath[]) {
      const session = e.review_session_id;
      const route = session && (yield* this.connections.route(session));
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
      return yield* this.connections.withClient(route, (c) =>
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
    const route = session && (yield* this.connections.route(session));
    if (!route) return yield* new CrewError("SANDBOX_IDENTITY", "Missing retained actor route");
    return yield* this.connections.withClient(route, (c) =>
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
        const role = assignmentRole(route.assignment);
        if (tools.guard_version !== 2)
          return yield* new CrewError(
            "WORKSPACE_POLICY",
            "The assigned worker image lacks current source/index validation. Select a qualified AX Workspace through explicit assignment recovery; preserve the retained actor and prompt.",
          );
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
        const names = tools;
        if (missingTools(abilities.tools, names.tools).length)
          return yield* new CrewError("WORKER_TOOLS", "Actor lacks a required role tool");
        return { ...selected, ...abilities };
      }),
    );
  });
}
