import { initializeProject } from "./sandbox-project.ts";
import { reviewGuidance } from "./sandbox-review.ts";
import { policyAllows } from "./policy.ts";
import { assertWorkerWrite, nativeWritePaths } from "./worker-write.ts";
import { Tool } from "@opencode/schema/tool";
import { verifierChecks } from "./sandbox-check.ts";
import { campaignChecks } from "./campaign-check.ts";
import { campaignCheckChannel } from "@abracode/contracts/workflow/campaign-check";
import { checkoutSource, candidateBundle, inspectWorkspace } from "./sandbox-git.ts";
import { capturePlan } from "./plan-transfer.ts";
import { git } from "./sandbox-git.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ArtifactId } from "@abracode/contracts/identities";
import { Plugin } from "@opencode/plugin";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { skillFromSource, skillNames } from "./skills.ts";
import { Effect, Schema } from "effect";
import { WorkerMailbox } from "./worker-mailbox.ts";
import { strictInput, toToolError } from "./tool-boundary.ts";
import { readOwned } from "./worker-file.ts";
import {
  workerReports,
  workerAssignmentRole,
  workerBrowserDirectory,
} from "@abracode/contracts/workflow/worker-report";
import {
  type SpecCheckpointInput,
  type SpecCheckpointOutput,
  workerChannel,
} from "@abracode/contracts/workflow/worker-channel";

/** This plugin runs only inside the actor. It has no controller client or credentials. */
export interface SpecOperation {
  (input: SpecCheckpointInput, root: string, mailbox: WorkerMailbox): Promise<SpecCheckpointOutput>;
}
export const sandboxWorker = (specCheckpoint: SpecOperation) =>
  Plugin.define({
    id: "abra-sandbox-worker",
    async setup(ctx) {
      const skills = await Promise.all(
        skillNames(false).map(async (name) => {
          const file = fileURLToPath(
            new URL("../assets/skills/" + name + "/SKILL.md", import.meta.url),
          );
          return Effect.runPromise(skillFromSource(name, file, await readFile(file, "utf8")));
        }),
      );
      await ctx.skill.transform((editor) => {
        for (const skill of skills) editor.add(skill);
      });
      const mailbox = new WorkerMailbox(ctx.storage, async (session_id) => {
        await registration.events.emit("pending", { session_id });
      });
      await ctx.permission.hook("evaluate", async (event) => {
        try {
          const assignment = await mailbox.assignment();
          if (event.sessionID !== assignment.session_id)
            throw toToolError(
              "WORKER_ASSIGNMENT",
              "This session no longer owns the actor assignment.",
              "Ask Abra to reconcile the current assignment; do not retry from the replaced session.",
            );
          if (event.action !== "edit") {
            if (event.effect === "deny")
              event.message =
                event.action === "external_directory"
                  ? "[READ_SCOPE] This resource is outside the assigned native read roots. Use the assigned workspace or evidence directory and report missing access."
                  : !policyAllows(workerAssignmentRole(assignment), event.action)
                    ? "[ROLE_TOOL] This capability is outside the assigned worker role. Use the worker reporting tools to request the controller action."
                    : "[PROFILE_DENIED] The captured permissions deny this action. Report the restriction through the assigned worker tools; loading a skill does not override it.";
            return;
          }
          for (const resource of event.resources)
            await assertWorkerWrite(ctx.location.directory, assignment, resource);
          if (event.effect === "deny")
            event.message =
              "[PROFILE_DENIED] Native editing is denied by the captured permissions. Report the restriction through the assigned worker tools.";
        } catch (error) {
          event.effect = "deny";
          const code =
            error instanceof Tool.Error && typeof error.metadata?.code === "string"
              ? error.metadata.code
              : "WORKER_UNAVAILABLE";
          const action =
            error instanceof Tool.Error && typeof error.metadata?.action === "string"
              ? error.metadata.action
              : "";
          event.message =
            error instanceof Tool.Error
              ? `[${code}] ${error.message} ${action}`
              : "[WORKER_UNAVAILABLE] Cannot verify the current actor authority. Ask Abra to inspect the retained assignment before retrying.";
        }
      });
      await ctx.tool.hook("execute.before", async (event) => {
        const assignment = await mailbox.assignment().catch(() => {
          throw toToolError(
            "WORKER_UNAVAILABLE",
            "Cannot verify the current actor assignment.",
            "Ask Abra to inspect the retained assignment before retrying.",
          );
        });
        if (event.sessionID !== assignment.session_id)
          throw toToolError(
            "WORKER_ASSIGNMENT",
            "This session no longer owns the actor assignment.",
            "Ask Abra to reconcile the current assignment; do not retry from the replaced session.",
          );
        if (!policyAllows(workerAssignmentRole(assignment), event.tool))
          throw toToolError(
            "ROLE_TOOL",
            "This tool is outside the assigned worker role.",
            "Use the assigned worker reporting tools to request the controller action.",
          );
        for (const path of nativeWritePaths(event.tool, event.input))
          await assertWorkerWrite(ctx.location.directory, assignment, path);
      });
      await ctx.tool.transform((editor) => {
        editor.namespace({
          name: "abra",
          description: "Report to the controller for this assignment",
        });
        editor.add({
          name: "spec",
          description: "Read the status or instructions for your assigned OpenSpec change.",
          input: strictInput(
            Schema.Struct({
              action: Schema.Literals(["status", "instructions", "apply"]),
              artifact: Schema.optional(ArtifactId),
            }),
          ),
          options: { namespace: "abra", codemode: false, permission: "abra_spec" },
          execute: async (input, call) => {
            const assignment = await mailbox.assignment();
            if (call.sessionID !== assignment.session_id || !assignment.change)
              throw toToolError(
                "WORKER_ASSIGNMENT",
                "No current assigned OpenSpec change.",
                "Use the assigned change or ask Abra to reconcile the current assignment.",
              );
            if (input.action === "instructions" && !input.artifact)
              throw toToolError(
                "SPEC_INPUT",
                "Instructions require an artifact.",
                "Read status and provide its next artifact ID.",
              );
            const args =
              input.action === "status"
                ? ["status"]
                : ["instructions", input.action === "apply" ? "apply" : input.artifact!];
            const { stdout } = await promisify(execFile)(
              "openspec",
              [...args, "--change", assignment.change, "--json"],
              {
                cwd: ctx.location.directory,
                timeout: 30000,
                signal: call.signal,
                maxBuffer: 1024 * 1024,
              },
            );
            return { content: stdout };
          },
        });
        for (const [name, definition] of Object.entries(workerReports)) {
          editor.add({
            name,
            description: definition.description,
            input: strictInput(definition.input),
            options: { namespace: "abra", codemode: false, permission: "abra_" + name },
            execute: async (input, call) => {
              const assignment = await mailbox.assignment();
              if (call.sessionID !== assignment.session_id)
                throw toToolError(
                  "WORKER_ASSIGNMENT",
                  "This session no longer owns the actor assignment.",
                  "Ask Abra to reconcile the current assignment.",
                );
              if (!policyAllows(workerAssignmentRole(assignment), "abra_" + name))
                throw toToolError(
                  "ROLE_TOOL",
                  "This report is outside the assigned worker role.",
                  "Use the role's assigned reporting tools; ask Abra to route other work.",
                );
              const response = await mailbox.submit(
                {
                  assignment,
                  tool: name,
                  input,
                  message_id: call.messageID,
                  call_id: call.id,
                  agent: call.agent,
                },
                call.signal,
              );
              if (
                response &&
                typeof response === "object" &&
                "ok" in response &&
                response.ok === false
              ) {
                const refusal = Schema.decodeUnknownSync(
                  Schema.Struct({
                    code: Schema.String,
                    message: Schema.optional(Schema.String),
                    action: Schema.optional(Schema.String),
                  }),
                )(response);
                throw toToolError(
                  refusal.code,
                  refusal.message ?? "The controller refused this report.",
                  refusal.action,
                );
              }
              const output =
                name.startsWith("review_") &&
                response &&
                typeof response === "object" &&
                "result" in response
                  ? response.result
                  : response;
              return { content: JSON.stringify(output) };
            },
          });
        }
      });
      const runCheck = verifierChecks(ctx, mailbox);
      const campaign = campaignChecks(ctx);
      await ctx.rpc.register(campaignCheckChannel, campaign);
      const assertLegacyScratch = async (
        assignment: import("@abracode/contracts/workflow/worker-report").WorkerAssignment,
      ) => {
        if (assignment.browser_layout) return;
        if (
          await git(
            ctx.location.directory,
            "--literal-pathspecs",
            "status",
            "--porcelain=v1",
            "--untracked-files=all",
            "--",
            workerBrowserDirectory(assignment, ctx.location.directory),
          )
        )
          throw Error(
            "Legacy browser evidence dirties the checkout. Preserve the assigned screenshots outside repository source and explicitly retry; existing files were retained.",
          );
      };
      const registration = await ctx.rpc.register(workerChannel, {
        specCheckpoint: async (raw) => {
          await mailbox.assertBound(raw.assignment);
          await assertLegacyScratch(raw.assignment);
          return Schema.decodeSync(workerChannel.methods.specCheckpoint.output)(
            await specCheckpoint(raw, ctx.location.directory, mailbox),
          );
        },
        reviewGuidance: (raw) => reviewGuidance(ctx.location.directory, mailbox, raw),
        check: async (raw) =>
          Schema.decodeUnknownSync(workerChannel.methods.check.output)(await runCheck(raw)),
        bind: (input) => mailbox.bind(input),
        poll: (input) => mailbox.poll(input),
        answer: (input) => mailbox.answer(input),
        source: async (input) => {
          await mailbox.assertBound(input.assignment);
          await checkoutSource(ctx.location.directory, input.base, input.data, input.previous);
          return { base: input.base };
        },
        initializeProject: (raw) => initializeProject(ctx.location.directory, mailbox, raw),
        workspace: async ({ assignment, base, expected, check_index }) => {
          await mailbox.assertBound(assignment);
          await assertLegacyScratch(assignment);
          return inspectWorkspace(ctx.location.directory, base, expected, check_index);
        },
        plan: async ({ assignment, before, head }) => {
          await mailbox.assertBound(assignment);
          await assertLegacyScratch(assignment);
          if (
            assignment.role !== "explore" ||
            !assignment.change ||
            (await git(ctx.location.directory, "rev-parse", "HEAD")) !== head
          )
            throw Error("Planning source changed");
          return capturePlan(ctx.location.directory, before, assignment.change, true);
        },
        candidate: async (input) => {
          await mailbox.assertBound(input.assignment);
          await assertLegacyScratch(input.assignment);
          return {
            ...(await candidateBundle(ctx.location.directory, input.base)),
            assignment: input.assignment,
          };
        },
        inventory: async () => ({
          tools: (await ctx.tool.list()).map((t) => t.id),
          guard_version: 2 as const,
        }),
        capture: async (report) => {
          await mailbox.assertBound(report.assignment);
          const assignment = report.assignment;
          if (
            report.tool !== "worker_progress" ||
            !("capture" in report.input) ||
            !report.input.capture
          )
            throw Error("Missing actor capture");
          const source = report.input.capture;
          const root =
            source.kind === "trace"
              ? ctx.location.directory
              : workerBrowserDirectory(assignment, ctx.location.directory);
          return { data: (await readOwned(root, source.path, 2 * 1024 * 1024)).toString("base64") };
        },
      });
      return async () => {
        await mailbox.close();
        await runCheck.close();
        await campaign.close();
      };
    },
  });
