import { Context, Effect } from "effect";
import { type PrepareAgentInput, type PreparedAgent } from "./contracts.ts";
import { type AgentDefinition, type AgentService } from "./agent-definition.ts";
import { AgentDefinitionError } from "./errors.ts";
export interface AgentsService {
  readonly list: Effect.Effect<readonly AgentDefinition[]>;
  readonly get: (id: string) => Effect.Effect<AgentService, AgentDefinitionError>;
  readonly prepare: (
    id: string,
    input: PrepareAgentInput,
  ) => Effect.Effect<PreparedAgent, AgentDefinitionError>;
}
export class Agents extends Context.Service<Agents, AgentsService>()("@abracode/agents/Agents") {}
export const makeCatalog = (agents: readonly AgentService[]) =>
  Effect.gen(function* () {
    const byId = new Map<string, AgentService>();
    for (const agent of agents) {
      const id = agent.definition.id;
      if (byId.has(id))
        return yield* new AgentDefinitionError({
          code: "DUPLICATE_DEFINITION",
          definition: id,
          message: `Duplicate definition ${id}`,
        });
      byId.set(id, agent);
    }
    const get = Effect.fn("Agents.get")((
      id: string,
    ): Effect.Effect<AgentService, AgentDefinitionError> => {
      const agent = byId.get(id);
      return agent
        ? Effect.succeed(agent)
        : Effect.fail(
            new AgentDefinitionError({
              code: "UNKNOWN_DEFINITION",
              definition: id,
              message: `Unknown definition ${id}`,
            }),
          );
    });
    return {
      list: Effect.sync(() => agents.map((a) => a.definition)).pipe(Effect.withSpan("Agents.list")),
      get,
      prepare: Effect.fn("Agents.prepare")((id: string, input: PrepareAgentInput) =>
        get(id).pipe(Effect.flatMap((a) => a.prepare(input))),
      ),
    } satisfies AgentsService;
  });
