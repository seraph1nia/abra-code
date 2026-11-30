import { Effect } from "effect";
import { Agent, type Model } from "@opencode/client/effect";
import { CrewError, type Config, type Role, type WorkerModel } from "../domain.ts";
export type InventoryModel = Pick<
  Model.Info,
  "id" | "providerID" | "variants" | "capabilities" | "enabled"
>;

export interface ModelValidationMessages {
  readonly unavailable: string;
  readonly variantUnavailable: (variant: string, available: readonly string[]) => string;
  readonly capabilityCode?: string;
  readonly capabilityMessage?: string;
}

/** Validate that a selected model is enabled, supports tools, and exposes any requested variant. */
export const validateModelSelection = (
  selected: WorkerModel,
  models: readonly InventoryModel[],
  messages: ModelValidationMessages,
) =>
  Effect.gen(function* () {
    const model = models.find((m) => m.providerID === selected.providerID && m.id === selected.id);
    if (!model || !model.enabled)
      return yield* new CrewError("MODEL_UNAVAILABLE", messages.unavailable);
    if (!model.capabilities.tools)
      return yield* new CrewError(
        messages.capabilityCode ?? "MODEL_CAPABILITY",
        messages.capabilityMessage ?? messages.unavailable,
      );
    if (
      selected.variant &&
      selected.variant !== "default" &&
      !model.variants.some((v) => v.id === selected.variant)
    )
      return yield* new CrewError(
        "MODEL_VARIANT_UNAVAILABLE",
        messages.variantUnavailable(
          selected.variant,
          model.variants.map((v) => v.id),
        ),
      );
    return model;
  });

/** Validate only the native inventory fields needed for admission. */
export const checkWorkerInventory = (
  profile: Config["workers"][Role],
  inherited: WorkerModel | undefined,
  role: Role,
  agents: readonly Pick<Agent.Info, "id" | "model">[],
  models: readonly InventoryModel[],
) =>
  Effect.gen(function* () {
    const agentID = profile?.agent ?? Agent.ID.make("build");
    const agent: Pick<Agent.Info, "id" | "model"> | undefined =
      agents.find((a) => a.id === agentID) ??
      (profile?.agent === undefined ? Agent.Info.default(agentID) : undefined);
    if (!agent)
      return yield* new CrewError(
        "AGENT_UNAVAILABLE",
        `Configured ${role} agent ${agentID} is absent from the worker location (available: ${agents
          .map((a) => a.id)
          .join(",")
          .slice(0, 512)})`,
      );
    const selected = profile?.model ?? inherited ?? agent.model;
    if (!selected)
      return yield* new CrewError(
        "MODEL_UNAVAILABLE",
        "No effective worker model is selected; preserve the admission intent",
      );
    yield* validateModelSelection(selected, models, {
      unavailable: `Selected ${role} model is absent from the worker location`,
      variantUnavailable: (variant, available) =>
        `Selected model variant ${variant} is absent from the worker location (${available.join(",")})`,
      capabilityCode: "MODEL_CAPABILITY",
      capabilityMessage: "The selected worker model does not support tools",
    });
    return { agent: agentID, model: selected };
  });
