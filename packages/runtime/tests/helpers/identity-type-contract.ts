import type { ActorIdentity } from "../../src/sandbox/task.ts";
import type { RequestId, WebSubmissionId } from "@abracode/contracts/identities";
import type {
  SessionToken,
  SessionDigest,
  PreviewTicket,
  PreviewViewerToken,
} from "../../src/web/team-sessions.ts";
import type { PreparedAgent, StaticProfile } from "@abracode/agents";

/** Identity brands must survive the decoded custody and lifecycle interfaces. */
export function rejectInterchangedAxIdentities(actor: ActorIdentity) {
  // @ts-expect-error A Task UID cannot identify its installation.
  const installation: ActorIdentity["ax"]["installation_uid"] = actor.ax.task_uid;
  // @ts-expect-error A profile UID cannot identify a live actor.
  const uid: ActorIdentity["uid"] = actor.profile_uid;
  // @ts-expect-error An actor UID cannot identify its profile.
  const profile: ActorIdentity["profile_uid"] = actor.uid;
  return { installation, uid, profile };
}

export function rejectInterchangedSubmission(request: RequestId) {
  // @ts-expect-error A work request does not establish a valid web submission identity.
  const submission: WebSubmissionId = request;
  return submission;
}

export function rejectInterchangedBrowserCapabilities(token: SessionToken, ticket: PreviewTicket) {
  // @ts-expect-error The raw session capability is not its storage digest.
  const digest: SessionDigest = token;
  // @ts-expect-error A one-use ticket is not a redeemed viewer capability.
  const viewer: PreviewViewerToken = ticket;
  return { digest, viewer };
}

export function rejectInterchangedAgentDigests(prepared: PreparedAgent, profile: StaticProfile) {
  // @ts-expect-error Prepared context and static profile hash different material.
  const revision: StaticProfile["revision"] = prepared.digest;
  // @ts-expect-error A profile revision cannot identify a tool schema.
  const schema: StaticProfile["contributions"][number]["schema_digest"] = profile.revision;
  return { revision, schema };
}
