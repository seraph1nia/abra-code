import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Schema } from "effect";
import type { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { axRelease } from "./ax-contract.ts";

const run = promisify(execFile);
const Local = Schema.Struct({
  version: Schema.Literal(1),
  installation_uid: Schema.String,
  cluster: Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]{0,62}$/)),
  context: Schema.String,
  runtime: Schema.Literals(["docker", "podman"]),
  node: Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]{0,100}$/)),
  node_id: Schema.String,
  ax_tag: Schema.String,
  substrate_tag: Schema.String,
  studio_tag: Schema.String,
});
export async function localEnrollment(e: typeof AxEnvironment.Type) {
  let local: typeof Local.Type;
  try {
    local = Schema.decodeUnknownSync(Local)(
      JSON.parse(await readFile(join(e.state_directory, "client/local-installation.json"), "utf8")),
    );
  } catch {
    throw new CrewError(
      "AX_ENROLLMENT_REQUIRED",
      "Native AX enrollment is missing or unsupported. Run explicit enrollment for the stock local installation; preserve existing Task custody.",
    );
  }
  if (local.installation_uid !== e.installation_uid)
    throw new CrewError(
      "SANDBOX_IDENTITY",
      "Native enrollment identifies another installation; existing work cannot be rebound.",
    );
  if (
    local.ax_tag !== axRelease.ax_tag ||
    local.substrate_tag !== axRelease.substrate_tag ||
    local.studio_tag !== axRelease.studio_tag
  )
    throw new CrewError(
      "AX_RELEASE_MISMATCH",
      "Enrollment uses an incompatible AX/bundled-platform release. Qualify the supported native combination explicitly.",
    );
  return local;
}
export async function observeLocal(e: typeof AxEnvironment.Type) {
  const local = await localEnrollment(e);
  try {
    const listed = await run(
      local.runtime,
      ["ps", "-a", "--filter", "name=^/" + local.node + "$", "--format", "{{.ID}}"],
      { timeout: 5000, maxBuffer: 4096 },
    );
    if (!listed.stdout.trim())
      throw new CrewError(
        "AX_LOCAL_MISSING",
        "The captured native cluster is absent. Use explicit native setup; old Task custody cannot authorize a recreated cluster.",
      );
    const value = await run(
      local.runtime,
      ["inspect", local.node, "--format", "{{.Id}} {{.State.Status}}"],
      { timeout: 5000, maxBuffer: 4096 },
    );
    const [uid, status] = value.stdout.trim().split(/\s+/);
    if (uid !== local.node_id)
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "The native local node was recreated; retain old work and enroll the new installation separately.",
      );
    if (status !== "running")
      throw new CrewError(
        "AX_LOCAL_STOPPED",
        "The native cluster is stopped. Start it explicitly with ax local start; no Task was resumed.",
      );
  } catch (error) {
    if (error instanceof CrewError) throw error;
    throw new CrewError(
      "AX_LOCAL_UNAVAILABLE",
      "Native cluster observation is unavailable or denied. Check the existing container engine/context without starting or repairing infrastructure.",
    );
  }
}

/** Verify the retained installation before a native AX operation. */
export async function assertAxInstallation(e: typeof AxEnvironment.Type) {
  await localEnrollment(e);
  let uid: string;
  try {
    uid = (
      await run(
        "kubectl",
        [
          "--kubeconfig",
          join(e.state_directory, "client/kubeconfig"),
          "--request-timeout=5s",
          "get",
          "namespace",
          e.namespace ?? "ax-system",
          "-o",
          "jsonpath={.metadata.uid}",
        ],
        { timeout: 6000, maxBuffer: 4096 },
      )
    ).stdout.trim();
  } catch {
    await observeLocal(e);
    throw new CrewError("AX_CREDENTIAL_WAIT", "Cannot validate the enrolled AX installation.");
  }
  if (uid !== e.installation_uid)
    throw new CrewError("SANDBOX_IDENTITY", "The captured AX installation changed.");
}
