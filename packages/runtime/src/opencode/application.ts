import { OperatorPresence } from "../workflow/operator-presence.ts";
import { sandboxRuntime } from "../sandbox/runtime.ts";
import { SandboxAccess } from "../sandbox/access.ts";
import { CampaignChecks } from "../workflow/campaign-checks.ts";
import { CampaignGuards } from "../workflow/campaign-guards.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sandboxServices, type SandboxServices } from "../sandbox/services.ts";
import { type InboxDetailCache } from "../work/inbox-cache.ts";
import { answerSelection } from "../workflow/messaging/selected-requests.ts";
import { AgentMemory } from "../memory/service.ts";
import { PersonalThoughts } from "../work/thoughts.ts";
import { GithubInbox } from "../work/github-inbox.ts";
import { Forge } from "../git/forge.ts";
import { InboxForge } from "../git/inbox.ts";
import { ExecutionRecovery } from "../workflow/execution-recovery.ts";
import {
  assertApprovalActor,
  Authorizations,
  CheckpointEvidence,
} from "../workflow/authorization.ts";
import { WorkAdmission } from "../workflow/admission.ts";
import { ProposalReviews } from "../workflow/proposal-reviews.ts";
import { Advancement } from "../workflow/advancement.ts";
import { Obligations } from "../workflow/obligations.ts";
import { AttentionService } from "../workflow/attention.ts";
import { Operations } from "../workflow/operations.ts";
import { Capacity } from "../workflow/capacity.ts";
import { Scopes } from "../workflow/scopes.ts";
import { Corrections } from "../workflow/corrections.ts";
import { Reports } from "../reporting/reports.ts";
import { Queries } from "../workflow/queries.ts";
import { SessionInspection } from "../workflow/worker-assignment.ts";
import { WorkerSessions } from "../workflow/sessions.ts";
import { LeadActions as Leads } from "../workflow/leads/actions.ts";
import { CodingChecks } from "../workflow/checks.ts";
import { ExecutionTransitions } from "../workflow/transitions.ts";
import { PRFeedback } from "../workflow/pr/supervision.ts";
import { Finishing } from "../workflow/finishing/preparation.ts";
import { Finalization } from "../workflow/finishing/pipeline.ts";
import { Scheduler } from "../scheduler/scheduler.ts";
import { ConfigApplication } from "../config/application.ts";
import { invalidationsLayer } from "../invalidations.ts";
import { readBindings } from "../visibility/bindings.ts";
import { AbsolutePath, IssueId, SessionId } from "@abracode/contracts/identities";
import type { BindingSelection } from "@abracode/contracts/web/bindings";
import { Clock, Context, Effect, FileSystem, Layer, Path } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { HttpClient } from "effect/http";
import { type Context as PluginContext } from "@opencode/plugin/effect/plugin";
import { join } from "node:path";
import { loadControllerConfig } from "../config/load.ts";
import {
  teamControllerResources,
  teamDirectory,
  teamMemoryReservation,
  verifyTeamRepositories,
} from "../config/team-resources.ts";
import type { TeamControllerIdentity } from "../web/protocol.ts";
import { ProcessRunner } from "../process.ts";
import { NativeStore, Records } from "../storage/store.ts";
import { FileLocks, type Locks } from "../storage/lock.ts";
import { openWorkGraph, type WorkGraph } from "../work/graph.ts";
import { OpenSpec } from "../openspec/adapter.ts";
import { Git } from "../git/repository.ts";
import { GitHubDelivery, type Delivery } from "../git/delivery.ts";
import { NativeRuntime, type Runtime } from "./runtime.ts";
import { Onboarding } from "../config/onboard.ts";
import { ProjectSetup } from "../config/setup.ts";
import { RepositorySources } from "../git/source.ts";
import { Workspaces } from "../git/workspaces.ts";
import { Controller } from "../workflow/controller.ts";
import { Coordination } from "../workflow/coordination.ts";
import { PlanningBaselines } from "../workflow/planning.ts";
import { CrewError, type Config } from "../domain.ts";
import { platformLayer } from "../platform.ts";
import { Agents } from "@abracode/agents";
import { AgentsLive, sourcesLayer, bundledAssets, bundledSkills } from "@abracode/agents/bundled";
import { OpenCodeAgentsLive } from "@abracode/agents/native";
import { StaticProfile } from "@abracode/agents/contracts";
import { contributionAuthorization } from "./agent-contributions.ts";
import { TeamSessions } from "../web/team-sessions.ts";
import { realpath } from "../filesystem.ts";

interface WorkflowResources {
  readonly sandboxAccess?: SandboxAccess;
  readonly details?: InboxDetailCache;
  readonly operations?: Operations;
  readonly thoughts?: PersonalThoughts;
  readonly memory?: AgentMemory;
  readonly team?: boolean;
}

function createInfrastructure(
  catalog: typeof Agents.Service,
  config: Config,
  records: Records,
  work: WorkGraph,
  git: Git,
  runtime: Runtime,
  locks: Locks,
  resources: WorkflowResources & {
    operations: Operations;
    thoughts: PersonalThoughts;
    memory: AgentMemory;
  },
) {
  const sources = new RepositorySources(git, config.repository_root);
  const workspaces = new Workspaces(
    git,
    sources,
    runtime,
    AbsolutePath.make(join(config.home, ".abracode/objects")),
  );
  const coordination = records.coordination;
  const assertActor = assertApprovalActor(records, runtime, config.home);
  const checkpoints = new CheckpointEvidence(git);
  const obligations = new Obligations(
    records,
    runtime,
    work,
    coordination,
    config.home,
    git,
    assertActor,
    checkpoints,
  );
  const attention = new AttentionService(config, records, runtime, coordination, locks);
  const operations = resources.operations;
  const capacity = new Capacity(config, records);
  const scopes = new Scopes(records);
  const corrections = new Corrections(records, git, config);
  const inspection = new SessionInspection(runtime);
  const { thoughts, memory } = resources;
  return {
    presence: resources.team ? undefined : new OperatorPresence(records),
    details: resources?.details,
    catalog,
    sources,
    assertActor,
    workspaces,
    coordination,
    obligations,
    attention,
    operations,
    capacity,
    scopes,
    corrections,
    checkpoints,
    inspection,
    thoughts,
    memory,
    sandboxAccess: resources.sandboxAccess!,
  };
}

type Infrastructure = ReturnType<typeof createInfrastructure>;

function createReporting(
  config: Config,
  records: Records,
  git: Git,
  locks: Locks,
  work: WorkGraph,
  runtime: Runtime,
) {
  return new Reports(
    config.home,
    records,
    git,
    locks,
    work,
    runtime.notify.bind(runtime),
    runtime.coding,
  );
}

function createWorkflowCore(
  config: Config,
  records: Records,
  work: WorkGraph,
  spec: OpenSpec,
  git: Git,
  runtime: Runtime,
  delivery: Delivery,
  infra: Infrastructure,
  reports: Reports,
  assets: string,
) {
  const planning = new PlanningBaselines({
    assertActor: infra.assertActor,
    records,
    git,
    work,
    spec,
    inspection: infra.inspection,
    obligations: infra.obligations,
  });
  const authorizations = new Authorizations(
    records,
    runtime,
    infra.checkpoints,
    infra.assertActor,
    planning.assertDelta,
  );
  const queries = new Queries(
    config,
    records,
    work,
    spec,
    git,
    runtime,
    (e) => reports.read(e),
    infra.checkpoints,
  );
  const readBinding = (selection: BindingSelection) =>
    readBindings(queries, {
      issue_ids: selection.ids.map((id) => IssueId.make(id)),
      include_population: selection.unfiltered,
    });
  const campaignGuards = new CampaignGuards(records, work, queries.campaigns);
  const sessions = new WorkerSessions(
    config,
    records,
    runtime,
    infra.capacity,
    infra.coordination,
    queries,
    git,
    spec,
    infra.attention,
    infra.inspection,
    planning,
    assets,
    campaignGuards,
  );
  const messages = sessions.messages;
  const checks = new CodingChecks(
    records,
    git,
    spec,
    sessions,
    infra.coordination,
    queries,
    infra.checkpoints,
    runtime.coding,
  );
  const transitions = new ExecutionTransitions(
    records,
    work,
    runtime,
    infra.coordination,
    queries,
    infra.operations,
    sessions,
  );
  const prFeedback = new PRFeedback({
    records,
    work,
    spec,
    delivery,
    runtime,
    operations: infra.operations,
    sessions,
    queries,
    corrections: infra.corrections,
    transitions,
  });
  const finishing = new Finishing({ git, sessions, obligations: infra.obligations });
  const finalization = new Finalization({
    campaigns: campaignGuards,
    operations: infra.operations,
    finishing,
    feedback: prFeedback,
    git,
    records,
    delivery,
    work,
    reports,
    workspaces: infra.workspaces,
    coordination: infra.coordination,
    obligations: infra.obligations,
    sessions,
    transitions,
  });
  return {
    planning,
    campaignGuards,
    authorizations,
    queries,
    readBinding,
    sessions,
    messages,
    checks,
    transitions,
    prFeedback,
    finishing,
    finalization,
  };
}

type WorkflowCore = ReturnType<typeof createWorkflowCore>;

function createWorkflowControl(
  config: Config,
  records: Records,
  work: WorkGraph,
  spec: OpenSpec,
  git: Git,
  runtime: Runtime,
  delivery: Delivery,
  locks: Locks,
  infra: Infrastructure,
  reports: Reports,
  core: WorkflowCore,
  attention: AttentionService,
  messages: WorkflowCore["messages"],
) {
  const campaigns = new CampaignChecks({
    config,
    records,
    work,
    git,
    operations: infra.operations,
    observations: core.queries.campaigns,
    access: infra.sandboxAccess,
  });
  const admission = new WorkAdmission({
    campaignGuards: core.campaignGuards,
    campaignChecks: campaigns,
    catalog: infra.catalog,
    config,
    records,
    work,
    spec,
    git,
    runtime,
    reports,
    queries: core.queries,
    coordination: infra.coordination,
    operations: infra.operations,
    capacity: infra.capacity,
    transitions: core.transitions,
    sessions: core.sessions,
    workspaces: infra.workspaces,
  });
  const proposalReviews = new ProposalReviews(
    records,
    runtime,
    infra.capacity,
    config.progress_timeout_ms.review,
  );
  const recovery = new ExecutionRecovery({
    proposalReviews,
    capacity: infra.capacity,
    authorizations: core.authorizations,
    checkpoints: infra.checkpoints,
    work,
    spec,
    git,
    delivery,
    queries: core.queries,
    sessions: core.sessions,
    messages,
    obligations: infra.obligations,
    transitions: core.transitions,
    finishing: core.finishing,
    prFeedback: core.prFeedback,
    finalization: core.finalization,
    admission,
    checks: core.checks,
  });
  const advancement = new Advancement({
    proposalReviews,
    config,
    planning: core.planning,
    authorizations: core.authorizations,
    checkpoints: infra.checkpoints,
    recovery,
    admission,
    records,
    work,
    spec,
    git,
    delivery,
    obligations: infra.obligations,
    operations: infra.operations,
    scopes: infra.scopes,
    corrections: infra.corrections,
    reports,
    queries: core.queries,
    sessions: core.sessions,
    messages,
    checks: core.checks,
    transitions: core.transitions,
    finishing: core.finishing,
    finalization: core.finalization,
  });
  const leads = new Leads(
    config,
    records,
    work,
    runtime,
    locks,
    admission.createWorkBatch,
    advancement.workMessage,
    infra.memory,
  );
  const inbox = new GithubInbox(
    new InboxForge(new Forge(git.runner, config.commands.forge)),
    work.inbox,
    records,
    admission,
    config,
    infra.details,
  );
  return new Controller({
    presence: infra.presence,
    answerSelection: (session, request, issue, answer) =>
      answerSelection(records.store, locks, session, request, issue, answer),
    thoughts: infra.thoughts,
    memory: infra.memory,
    inbox,
    queries: core.queries,
    admission,
    execution: advancement,
    campaigns,
    publication: advancement,
    verification: core.prFeedback,
    reviews: core.checks,
    reports,
    attention,
    obligations: infra.obligations,
    communication: messages,
    contexts: core.sessions.contexts,
    leads,
    readBinding: core.readBinding,
  });
}

function createConfigurationServices(
  config: Config,
  records: Records,
  git: Git,
  runtime: Runtime,
  delivery: Delivery,
  locks: Locks,
  infra: Infrastructure,
  controller: Controller,
  team: boolean,
) {
  const onboarding = new Onboarding(records, git, config.repository_root, locks, config);
  const setup = new ProjectSetup({
    catalog: infra.catalog,
    config,
    records,
    git,
    runtime,
    delivery,
    sources: infra.sources,
    workspaces: infra.workspaces,
    locks,
  });
  return {
    onboarding,
    setup,
    configuration: new ConfigApplication(config, records, onboarding, team ? git : undefined),
    scheduler: new Scheduler(controller, records, setup),
  };
}

const resolveAgentProfiles = (catalog: Context.Service.Shape<typeof Agents>) =>
  Effect.gen(function* () {
    const profiles: StaticProfile[] = [];
    for (const definition of yield* catalog.list) {
      const resolved = yield* catalog.get(definition.id).pipe(Effect.result);
      if (resolved._tag === "Failure") {
        yield* Effect.logWarning(
          "Cannot load agent definition",
          definition.id,
          resolved.failure.code,
        );
        continue;
      }
      const agent = resolved.success;
      for (const role of definition.roles) {
        const profile = yield* agent.resolve(role).pipe(Effect.result);
        if (profile._tag === "Success") profiles.push(profile.success);
        else
          yield* Effect.logWarning(
            "Cannot register agent profile",
            definition.id,
            role,
            profile.failure.code,
          );
      }
    }
    return profiles;
  });

export function createWorkflow(
  catalog: typeof Agents.Service,
  config: Config,
  records: Records,
  work: WorkGraph,
  spec: OpenSpec,
  git: Git,
  runtime: Runtime,
  delivery: Delivery,
  locks: Locks,
  assets: string = bundledAssets,
  resources?: WorkflowResources,
) {
  return Effect.gen(function* () {
    const sandboxAccess =
      resources?.sandboxAccess ??
      (yield* Effect.acquireRelease(
        Effect.sync(() => new SandboxAccess()),
        (access) => Effect.sync(() => access.close()),
      ));
    const operations =
      resources?.operations ??
      (yield* Effect.acquireRelease(
        Operations.make(records, locks, records.coordination, work),
        (operations) => operations.close,
      ));
    const thoughts = resources?.thoughts ?? new PersonalThoughts(config, work);
    const memory =
      resources?.memory ??
      (yield* Effect.acquireRelease(
        Effect.sync(() => new AgentMemory(config, records, thoughts, resources?.team)),
        (memory) => memory.close,
      ));
    const infra = createInfrastructure(catalog, config, records, work, git, runtime, locks, {
      ...resources,
      operations,
      thoughts,
      memory,
      sandboxAccess,
    });
    const reports = createReporting(config, records, git, locks, work, runtime);
    const core = createWorkflowCore(
      config,
      records,
      work,
      spec,
      git,
      runtime,
      delivery,
      infra,
      reports,
      assets,
    );
    const { attention } = infra;
    const { messages } = core;
    const controller = createWorkflowControl(
      config,
      records,
      work,
      spec,
      git,
      runtime,
      delivery,
      locks,
      infra,
      reports,
      core,
      attention,
      messages,
    );
    yield* Effect.addFinalizer(() => controller.inbox.close);
    const { onboarding, setup, configuration, scheduler } = createConfigurationServices(
      config,
      records,
      git,
      runtime,
      delivery,
      locks,
      infra,
      controller,
      resources?.team === true,
    );
    return {
      surfaces: reports.surfaces,
      controller,
      scheduler,
      config,
      onboarding,
      configuration,
      setup,
    };
  });
}
export class Crew extends Context.Service<
  Crew,
  Effect.Success<ReturnType<typeof createWorkflow>> & {
    readonly store: NativeStore;
    readonly sandbox: SandboxServices;
    readonly runtime: NativeRuntime;
    readonly central: boolean;
    readonly teamWorkspace: boolean;
    readonly teamIdentity?: (
      session: SessionId,
    ) => Effect.Effect<TeamControllerIdentity, CrewError>;
    readonly locks: FileLocks;
  }
>()("abracode/Crew") {}
/** The application entrypoint owns the live adapters; tests supply the same interfaces. */
type ApplicationDrivers =
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner
  | HttpClient.HttpClient;
export const applicationLayer = (
  ctx: PluginContext,
  home: string,
  catalogLayer = AgentsLive,
  drivers: Layer.Layer<ApplicationDrivers> = platformLayer,
) =>
  Layer.effect(
    Crew,
    Effect.gen(function* () {
      const { config, team } = yield* loadControllerConfig(home);
      const runner = yield* ProcessRunner.make;
      const clock = yield* Clock.Clock;
      const git = new Git(runner);
      const catalog = yield* Agents;
      const store = new NativeStore(ctx.storage);
      const locks = new FileLocks(AbsolutePath.make(join(config.home, ".abracode/locks")));
      const coordination = new Coordination(locks);
      const records = new Records(store, coordination);
      if (team)
        yield* verifyTeamRepositories(config, config.repositories, yield* records.projects, git);
      const work = yield* openWorkGraph(config);
      const nativeRuntime = new NativeRuntime(ctx, config, records);
      const viewers = team
        ? yield* Effect.acquireRelease(
            Effect.try(() => new TeamSessions(team, () => clock.currentTimeMillisUnsafe())),
            (s) => Effect.sync(() => s.close()),
          )
        : undefined;
      const sandboxAccess = new SandboxAccess(clock);
      const sandbox = sandboxServices(records, sandboxAccess, viewers);
      yield* Effect.addFinalizer(() => sandbox.close);
      const routedRuntime = sandboxRuntime(nativeRuntime, sandbox, config);
      const thoughts = new PersonalThoughts(config, work);
      const operations = yield* Effect.acquireRelease(
        Operations.make(records, locks, coordination, work),
        (ops) => ops.close,
      );
      const memory = yield* Effect.acquireRelease(
        Effect.sync(() => new AgentMemory(config, records, thoughts, !!team)),
        (service) => service.close,
      );
      const application = yield* createWorkflow(
        catalog,
        config,
        records,
        work,
        new OpenSpec(runner, config.commands.openspec),
        git,
        routedRuntime,
        new GitHubDelivery(git, runner, config.commands.forge, records.store),
        locks,
        bundledAssets,
        {
          operations,
          sandboxAccess,
          thoughts,
          memory,
          team: !!team,
        },
      );
      const location = yield* realpath(ctx.location.directory);
      const central = location === config.home;
      const profiles = central ? yield* resolveAgentProfiles(catalog) : [];
      yield* Layer.build(
        OpenCodeAgentsLive(ctx, {
          central,
          skills: bundledSkills,
          profiles,
          supervisorModel: config.supervisor_model,
          authorize: contributionAuthorization(
            (session) => application.controller.queries.assignment(session),
            records.store,
            (session, message) => nativeRuntime.promptOrigin(session, message),
          ),
        }).pipe(Layer.provide(Layer.succeed(Agents, catalog))),
      );
      const teamIdentity = team
        ? (session_id: SessionId) =>
            Effect.gen(function* () {
              if ((yield* teamDirectory(config.home)) !== team)
                return yield* new CrewError("TEAM_CONFIG", "Team session directory is unavailable");
              yield* teamControllerResources(config);
              yield* verifyTeamRepositories(
                config,
                config.repositories,
                yield* records.projects,
                git,
              );
              const installations = yield* Effect.forEach(
                (yield* records.projects).flatMap((p) =>
                  p.coding_execution ? [p.coding_execution] : [],
                ),
                (environment) =>
                  Effect.gen(function* () {
                    return {
                      installation_uid: environment.installation_uid,
                      atespace: environment.atespace,
                      state_directory: yield* realpath(environment.state_directory),
                    };
                  }),
              );
              return {
                home: AbsolutePath.make(config.home),
                session_id,
                session_directory: AbsolutePath.make(team),
                work_database: config.work_database,
                repository_root: config.repository_root,
                memory_reservation: yield* teamMemoryReservation(config),
                coding_installations: [
                  ...new Map(installations.map((i) => [canonicalJSON(i), i])).values(),
                ].sort(
                  (a, b) =>
                    a.installation_uid.localeCompare(b.installation_uid) ||
                    a.atespace.localeCompare(b.atespace),
                ),
                ...(config.memos && { notebook_origin: new URL(config.memos.instance).origin }),
              };
            })
        : undefined;
      return {
        ...application,
        store,
        runtime: nativeRuntime,
        teamWorkspace: !!viewers,
        ...(teamIdentity && { teamIdentity }),
        sandbox,
        central,
        locks,
      };
    }),
  ).pipe(
    Layer.provideMerge(
      catalogLayer.pipe(Layer.provideMerge(sourcesLayer()), Layer.provideMerge(drivers)),
    ),
    Layer.provideMerge(invalidationsLayer),
  );
