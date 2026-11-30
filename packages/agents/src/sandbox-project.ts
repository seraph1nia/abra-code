import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { Schema } from "effect";
import { parse } from "yaml";
import { Commit } from "@abracode/contracts/identities";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { git, candidateBundle } from "./sandbox-git.ts";
import type { WorkerMailbox } from "./worker-mailbox.ts";

export async function initializeProject(root: string, mailbox: WorkerMailbox, raw: unknown) {
  const { assignment, base } = Schema.decodeUnknownSync(
    Schema.Struct({ assignment: WorkerAssignment, base: Commit }),
  )(raw);
  await mailbox.assertBound(assignment);
  const run = (args: string[]) =>
    promisify(execFile)("openspec", args, { cwd: root, timeout: 30000, maxBuffer: 1024 * 1024 });
  if ((await git(root, "rev-parse", "HEAD")) === base)
    await run(["init", "--tools", "none", "--no-animation", root]);
  const config = Schema.decodeUnknownSync(Schema.Struct({ schema: Schema.String }))(
    parse(await readFile(join(root, "openspec/config.yaml"), "utf8")),
  );
  const available = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ name: Schema.String })))(
    JSON.parse((await run(["schemas", "--json"])).stdout),
  );
  if (!available.some((s) => s.name === config.schema))
    throw Error("Generated OpenSpec schema is unavailable in the pinned image");
  return { ...(await candidateBundle(root, base)), assignment };
}
