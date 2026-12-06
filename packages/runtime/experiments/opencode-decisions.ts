import type { ExperimentalGenerateDecisionsInput } from "@opencode/client/effect/api";
import { Model } from "@opencode/schema/model";
import { Provider } from "@opencode/schema/provider";

/** Builds the input for an explicit call to ctx.experimental.generate.decisions(request). */
export function textDecisionRequest(
  text: string,
  questions: ExperimentalGenerateDecisionsInput["questions"],
): ExperimentalGenerateDecisionsInput {
  return {
    model: { providerID: Provider.ID.opencode, id: Model.ID.make("jev-1.13-free") },
    input: [{ type: "text", text }],
    questions,
  };
}
