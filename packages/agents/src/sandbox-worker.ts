import { initializeProject } from "./sandbox-project.ts";
import { reviewGuidance } from "./sandbox-review.ts";
import { policyAllows, protectedControlPath } from "./policy.ts";
import { verifierChecks } from "./sandbox-check.ts";
import { checkoutSource, candidateBundle } from "./sandbox-git.ts";
import { capturePlan, workingTree } from "./plan-transfer.ts";
import { git } from "./sandbox-git.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ArtifactId } from "@abracode/contracts/identities";
import { Plugin } from "@opencode/plugin";
import { readFile, lstat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { engineeringSkills } from "./engineering-skills.ts";
import { skillFromSource } from "./skills.ts";
import { Effect, Schema } from "effect";
import { join, relative, resolve } from "node:path";
import { WorkerMailbox } from "./worker-mailbox.ts";
import { strictInput } from "./tool-boundary.ts";
import { readOwned } from "./worker-file.ts";
import { workerReports, workerAssignmentRole } from "@abracode/contracts/workflow/worker-report";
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
        [
          ...engineeringSkills,
          { name: "openspec-execution" },
          { name: "open-code-review-delegate" },
        ].map(async ({ name }) => {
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
        if (event.action !== "edit" || event.effect === "deny") return;
        const assignment = await mailbox.assignment();
        const root = ctx.location.directory;
        const role = workerAssignmentRole(assignment);
        const allowed =
          role === "explore" ? join(root, "openspec/changes", assignment.change!) : root;
        if (event.sessionID !== assignment.session_id || role === "review" || role === "research") {
          event.effect = "deny";
          return;
        }
        for (const resource of event.resources) {
          const path = resolve(root, resource);
          if (!path.startsWith(allowed + "/") || protectedControlPath(path, root, role)) {
            event.effect = "deny";
            return;
          }
          let component: string = root;
          for (const segment of relative(root, path).split("/")) {
            component = join(component, segment);
            try {
              if ((await lstat(component)).isSymbolicLink()) {
                event.effect = "deny";
                break;
              }
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== "ENOENT") event.effect = "deny";
              break;
            }
          }
        }
      });
      await ctx.tool.hook("execute.before", async (event) => {
        const assignment = await mailbox.assignment();
        if (
          event.sessionID !== assignment.session_id ||
          !policyAllows(workerAssignmentRole(assignment), event.tool)
        )
          throw Error("Tool is outside the current worker assignment");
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
              throw Error("No assigned OpenSpec change");
            if (input.action === "instructions" && !input.artifact)
              throw Error("Instructions require an artifact");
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
                throw Error("Unassigned worker session");
              if (name.startsWith("review_") && assignment.role !== "review")
                throw Error("Assigned Review required");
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
      const registration = await ctx.rpc.register(workerChannel, {
        specCheckpoint: (raw) =>
          specCheckpoint(raw, ctx.location.directory, mailbox).then(
            Schema.decodeUnknownSync(workerChannel.methods.specCheckpoint.output),
          ),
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
        workspace: async ({ assignment, base, expected }) => {
          await mailbox.assertBound(assignment);
          const root = ctx.location.directory;
          if ((await git(root, "rev-parse", "HEAD")) !== base)
            throw Error("Issue checkout differs from assigned revision");
          const tree = await workingTree(root);
          if (tree !== (expected ?? (await git(root, "rev-parse", "HEAD^{tree}"))))
            throw Error("Unaccounted changes in the issue checkout");
          return { tree };
        },
        plan: async ({ assignment, before, head }) => {
          await mailbox.assertBound(assignment);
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
          return {
            ...(await candidateBundle(ctx.location.directory, input.base)),
            assignment: input.assignment,
          };
        },
        inventory: async () => ({ tools: (await ctx.tool.list()).map((t) => t.id) }),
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
              : join("/workspace/.abracode/browser", assignment.session_id);
          return { data: (await readOwned(root, source.path, 2 * 1024 * 1024)).toString("base64") };
        },
      });
    },
  });
