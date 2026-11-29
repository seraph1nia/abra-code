import { Effect, Schema } from "effect";
import { type SpecOperation } from "@abracode/agents/sandbox-worker";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { BoundSchema, SchemaName } from "@abracode/contracts/openspec/schema-contracts";
import { AbsolutePath, Commit, Executable } from "@abracode/contracts/identities";
import { candidateBundle, git } from "@abracode/agents/sandbox-git";
import { ProcessRunner } from "../process.ts";
import { OpenSpec, type SpecWorkspace } from "../openspec/adapter.ts";
import { ActorSpec } from "../openspec/contracts.ts";

const Request = Schema.Struct({
  assignment: WorkerAssignment,
  base: Commit,
  action: Schema.Literals(["initialize", "plan", "submit"]),
  schema: Schema.optional(SchemaName),
  binding: Schema.optional(BoundSchema),
});
const spec = new OpenSpec(new ProcessRunner(), Executable.make("openspec"));

/** Inside the actor, use the same pinned CLI and schema checks as the controller. */
export const specCheckpoint: SpecOperation = async (raw, directory, mailbox) => {
  const { assignment, base, action, schema, binding } = Schema.decodeUnknownSync(Request)(raw);
  await mailbox.assertBound(assignment);
  if (!assignment.change || assignment.role !== (action === "submit" ? "apply" : "explore"))
    throw Error("OpenSpec checkpoint belongs to another role");
  const workspace: SpecWorkspace = {
    directory: AbsolutePath.make(directory),
    openspec_change: assignment.change,
    openspec_schema: schema,
    openspec_schema_binding: binding,
  };
  const key = "openspec/" + assignment.prompt_id + "/" + action;
  // After archive a retry reads its original implementation snapshot and completes the same submission.
  const previous = await mailbox.checkpoint(key);
  const run = Effect.runPromise;
  const bound = binding ?? (await run(spec.bind(workspace)));
  const task = { ...workspace, openspec_schema_binding: bound };
  if (action === "initialize") {
    await run(spec.create(task));
    return {
      binding: bound,
      status: await run(spec.status(task)),
      apply: await run(spec.apply(task)),
    };
  }
  let snapshot, implementation;
  if (previous) {
    const saved = Schema.decodeUnknownSync(
      Schema.Struct({ spec: ActorSpec, implementation: Commit }),
    )(previous);
    snapshot = saved.spec;
    implementation = saved.implementation;
  } else {
    const { status, apply } = await run(spec.plan(task));
    snapshot = { binding: bound, status, apply, validation: await run(spec.validate(task)) };
    if (action === "plan") return snapshot;
    await run(spec.implemented(task));
    implementation = (await candidateBundle(directory, base)).head;
    await mailbox.saveCheckpoint(key, { spec: snapshot, implementation });
  }
  const archive = await run(spec.archive(task));
  const result = await candidateBundle(directory, base);
  if (
    (await git(directory, "rev-parse", result.head + ":" + archive)) !==
    (await git(directory, "rev-parse", implementation + ":openspec/changes/" + assignment.change))
  )
    throw Error("Archived documents differ from the completed implementation");
  return { ...result, assignment, implementation, spec: snapshot, archive };
};
