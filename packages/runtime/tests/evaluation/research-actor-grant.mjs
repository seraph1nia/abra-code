// Build input for the disposable qualification image. The normal worker image contains no grant.
import { realpath } from "node:fs/promises";
import { Tool } from "@opencode/schema/tool";

const reader = "qualification-reader";
const reference = "/workspace/reference.txt";
const instructions = "Read reference.txt and give its exact finding for this one question.";

export function researchGrant(ctx, mailbox) {
  const launched = new Set();
  const reject = () => {
    throw new Tool.Error({ message: "Operation is outside the disposable Research grant" });
  };
  const isChild = async (event, assignment) => {
    if (event.agent !== reader || !launched.has(assignment.session_id)) return false;
    const child = await ctx.session.get({ sessionID: event.sessionID });
    return child.parentID === assignment.session_id && child.location.directory === "/workspace";
  };
  return {
    async permission(event, assignment) {
      if (assignment.role !== "research") return false;
      if (event.sessionID === assignment.session_id) {
        if (event.action === "abra_research_report") return false;
        if (
          event.action === "subagent" &&
          event.resources.length === 1 &&
          event.resources[0] === reader
        )
          return true;
        reject();
      }
      if (event.action === "read" && (await isChild(event, assignment))) return true;
      reject();
    },
    async execute(event, assignment) {
      if (assignment.role !== "research") return false;
      if (event.sessionID === assignment.session_id) {
        if (event.tool === "abra_research_report") return false;
        const input = event.input;
        if (
          event.tool !== "subagent" ||
          input?.agent !== reader ||
          input.prompt !== instructions ||
          input.sessionID !== undefined ||
          launched.has(assignment.session_id)
        )
          reject();
        launched.add(assignment.session_id);
        return true;
      }
      if (
        event.tool === "read" &&
        event.input?.path === reference &&
        (await isChild(event, assignment)) &&
        (await realpath(reference)) === reference
      ) {
        await mailbox.assertBound(assignment);
        return true;
      }
      reject();
    },
  };
}
