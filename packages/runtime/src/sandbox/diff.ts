import { Effect, Schema } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import {
  ContentHash,
  Commit,
  RelativePath,
  Timestamp,
  timestamp,
} from "@abracode/contracts/identities";
import type { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import {
  WorkDiffSchema,
  type DiffScope,
  type WorkDiff,
} from "@abracode/contracts/visibility/document-contracts";
import { actorLocation } from "./workspace.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { digest } from "../digest.ts";
import { CrewError } from "../domain.ts";

const limit = 65536;
const File = WorkDiffSchema.fields.files.value;
export const ObservedDiff = Schema.Struct({
  at: Timestamp,
  base: Schema.optional(Commit),
  files: Schema.Array(
    Schema.Struct({ ...File.fields, patch: Schema.optional(Schema.String) }),
  ).check(Schema.isMaxLength(500)),
  limited: Schema.Boolean,
});
type ObservedDiff = typeof ObservedDiff.Type;

export const observeDiff = Effect.fn("Sandbox.observeDiff")(function* (
  client: OpenCodeClient,
  assignment: WorkerAssignment,
  base: Commit,
  scope: DiffScope,
  selected?: RelativePath,
) {
  const entries =
    scope === "session"
      ? yield* nativeDomain(client.session).diff({ sessionID: assignment.session_id, context: 3 })
      : yield* nativeDomain(client.vcs)
          .diff({
            location: actorLocation,
            mode: scope === "all" ? "branch" : "working",
            ...(scope === "all" && { base }),
            context: 3,
            untracked: "files",
          })
          .pipe(
            Effect.flatMap((result) =>
              result.location.directory === actorLocation.directory
                ? Effect.succeed(result.data)
                : Effect.fail(
                    new CrewError("SANDBOX_IDENTITY", "Diff came from a different workspace"),
                  ),
            ),
          );
  let remaining = limit;
  let limited = entries.length > 500;
  const files = entries.slice(0, 500).map((entry) => {
    const path = RelativePath.make(entry.file);
    const binary =
      ("binary" in entry && entry.binary === true) || /^Binary files .* differ$/m.test(entry.patch);
    const size = Buffer.byteLength(entry.patch) + (entry.patch.endsWith("\n") ? 0 : 1);
    const include =
      !binary && entry.patch.length > 0 && size <= remaining && (!selected || path === selected);
    if (include) remaining -= size;
    const clipped = !!entry.more || (!binary && (!selected || path === selected) && !include);
    limited ||= clipped;
    return {
      path,
      status: entry.status,
      additions: entry.additions,
      deletions: entry.deletions,
      binary,
      limited: clipped,
      ...(include && {
        patch: entry.patch,
        patch_id: ContentHash.make(digest([assignment, base, scope, path, entry.patch])),
      }),
    };
  });
  return {
    at: yield* timestamp,
    ...(scope === "all" && { base }),
    files,
    limited,
  } satisfies ObservedDiff;
});

export function projectDiff(
  observed: ObservedDiff,
  source: "Live sandbox" | "Last observed",
  file?: RelativePath,
  filesOnly = false,
): WorkDiff {
  const entry = file && observed.files.find((f) => f.path === file);
  const files = observed.files.map(({ patch: _patch, ...info }) => info);
  const result = {
    at: observed.at,
    base: observed.base,
    source,
    historical: false,
    files,
    limited: observed.limited,
  };
  if (filesOnly) return result;
  if (file && !entry)
    return { ...result, message: "Selected file is unavailable in this comparison." };
  const patch = entry
    ? entry.patch
    : observed.files
        .flatMap((f) => (f.patch ? [f.patch.endsWith("\n") ? f.patch : f.patch + "\n"] : []))
        .join("");
  return {
    ...result,
    file,
    patch: patch || undefined,
    ...(!patch && {
      message: files.length
        ? "A text preview is unavailable for this comparison."
        : "No changes against this base.",
    }),
  };
}
