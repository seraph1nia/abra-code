import { ReviewInventory, ReviewRules } from "@abracode/contracts/workflow/worker-channel";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Schema } from "effect";
import { Commit, SafeRelativePath } from "@abracode/contracts/identities";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { git } from "./sandbox-git.ts";
import type { WorkerMailbox } from "./worker-mailbox.ts";

const Request = Schema.Struct({
  assignment: WorkerAssignment,
  base: Commit,
  head: Commit,
  paths: Schema.optional(Schema.Array(SafeRelativePath).check(Schema.isMaxLength(32))),
});

export async function reviewGuidance(directory: string, mailbox: WorkerMailbox, raw: unknown) {
  const request = Schema.decodeUnknownSync(Request)(raw);
  await mailbox.assertBound(request.assignment);
  if (
    request.assignment.role !== "review" ||
    (await git(directory, "rev-parse", "HEAD")) !== request.head ||
    (await git(directory, "status", "--porcelain=v1"))
  )
    throw Error("Review requires its clean submitted candidate");
  const args = request.paths
    ? ["rule", "--format", "json", "--", ...request.paths]
    : ["preview", "--format", "json", "--from", request.base, "--to", request.head];
  const { stdout } = await promisify(execFile)("ocr", ["delegate", ...args], {
    cwd: directory,
    timeout: 30000,
    maxBuffer: 2 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      GIT_OPTIONAL_LOCKS: "0",
      OCR_NO_UPDATE: "1",
    },
  });
  await mailbox.assertBound(request.assignment);
  return request.paths
    ? Schema.decodeUnknownSync(ReviewRules)(JSON.parse(stdout))
    : Schema.decodeUnknownSync(ReviewInventory)(JSON.parse(stdout));
}
