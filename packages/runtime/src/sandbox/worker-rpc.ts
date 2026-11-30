import { Effect } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import {
  workerChannel,
  SubmittedCandidate,
  type SpecCheckpointInput,
} from "@abracode/contracts/workflow/worker-channel";
import { ActorSpec } from "@abracode/contracts/openspec/progress";
import type { CrewError } from "../domain.ts";
import { decode } from "../decode.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { actorLocation } from "./workspace.ts";

type Planning = SpecCheckpointInput & { action: "initialize" | "plan" };
type Submission = SpecCheckpointInput & { action: "submit" };
/** Narrow the unchanged untagged wire union using the request, never a guessed result discriminator. */
export function checkpoint(
  client: OpenCodeClient,
  input: Planning,
  options: { location: typeof actorLocation },
): Effect.Effect<typeof ActorSpec.Type, CrewError>;
export function checkpoint(
  client: OpenCodeClient,
  input: Submission,
  options: { location: typeof actorLocation },
): Effect.Effect<typeof SubmittedCandidate.Type, CrewError>;
export function checkpoint(
  client: OpenCodeClient,
  input: SpecCheckpointInput,
  options: { location: typeof actorLocation },
) {
  return nativeDomain(client.rpc(workerChannel))
    .specCheckpoint(input, options)
    .pipe(
      Effect.flatMap(
        (value): Effect.Effect<typeof ActorSpec.Type | typeof SubmittedCandidate.Type, CrewError> =>
          input.action === "submit"
            ? decode(SubmittedCandidate, value, "Submitted OpenSpec candidate")
            : decode(ActorSpec, value, "OpenSpec planning checkpoint"),
      ),
    );
}
