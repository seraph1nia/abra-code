import { Clock, Effect } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { workerChannel, type CommandResult } from "@abracode/contracts/workflow/worker-channel";
import type { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import type { Commit } from "@abracode/contracts/identities";
import { verificationCommand, type VerificationCommand } from "../config/contracts.ts";
import { CrewError } from "../domain.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { actorLocation } from "./workspace.ts";

export const actorCommand = Effect.fn("Sandbox.actorCommand")(function* (
  client: OpenCodeClient,
  assignment: WorkerAssignment,
  head: Commit,
  index: number,
  command: VerificationCommand,
) {
  const input = { ...verificationCommand(command), head, assignment, index };
  const deadline = (yield* Clock.currentTimeMillis) + input.deadline_ms + 30_000;
  while ((yield* Clock.currentTimeMillis) <= deadline) {
    const reply = yield* nativeDomain(client.rpc(workerChannel)).check(input, {
      location: actorLocation,
    });
    if (reply.state === "uncertain")
      return yield* new CrewError(
        "SANDBOX_VERIFIER",
        "Actor command has no confirmed result or cleanup. Preserve its identity and reconcile the assigned environment before retrying.",
      );
    if (reply.result) return reply.result;
    yield* Effect.sleep("250 millis");
  }
  return yield* new CrewError(
    "SANDBOX_VERIFIER",
    "Actor command exceeded its confirmation deadline",
  );
});

export const assertCommandPassed = (r: typeof CommandResult.Type) =>
  r.mutated
    ? Effect.fail(
        new CrewError("CHECKS_MUTATED", "Actor command modified the submitted Git content"),
      )
    : r.exit !== 0 || r.overflow || r.timed_out
      ? Effect.fail(
          new CrewError("VERIFICATION_FAILED", "Actor command failed: " + r.output.slice(-2048)),
        )
      : Effect.void;

export const repositorySetup = Effect.fn("Sandbox.repositorySetup")(function* (
  client: OpenCodeClient,
  assignment: WorkerAssignment,
  head: Commit,
  commands: readonly VerificationCommand[],
) {
  for (const [index, command] of commands.entries())
    yield* assertCommandPassed(yield* actorCommand(client, assignment, head, index, command));
});
