import { sandboxResearchJourney } from "./sandbox-research.ts";
import { missionJourney } from "./missions.ts";
import { sandboxJourney, sandboxSetupJourney } from "./sandbox.ts";
import { thoughtsJourney } from "../memos-thoughts.ts";
import { inboxJourney } from "../github-inbox.ts";

import { type NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import { type CompanionJourneys } from "./companions.ts";
export async function runSelectedJourney(h: NativeHarness, companions: CompanionJourneys) {
  const {
    journey,
    inboxFixture,
    evidenceDirectory,
    root,
    engineeringEvidence,
    home,
    projects,
    port,
    password,
    client,
    supervisor,
    invoke,
    restart,
  } = h;
  const { memory, controls } = h.mock;
  const { runLeads } = companions;
  if (journey === "sandbox-missions") {
    await missionJourney(h);
    return true;
  }
  if (journey === "sandbox")
    throw Error(
      "The legacy sandbox journey is retired; use sandbox-gateway, sandbox-issue or sandbox-repair with AX.",
    );
  if (journey === "sandbox-research") {
    await sandboxResearchJourney(h);
    return true;
  }
  if (journey === "sandbox-setup") {
    await sandboxSetupJourney(h);
    return true;
  }
  if (
    journey === "sandbox-gateway" ||
    journey === "sandbox-issue" ||
    journey === "sandbox-repair"
  ) {
    await sandboxJourney(h);
    return true;
  }
  if (memory) {
    engineeringEvidence.push(
      await memory.run({
        client,
        root,
        home,
        projects,
        session: supervisor.id,
        evidence: evidenceDirectory,
        invoke,
        restart: () => restart(5000),
        eventually,
        endpoint: {
          url: `http://127.0.0.1:${port}`,
          auth: { type: "basic", username: "opencode", password },
        },
      }),
    );
    return true;
  }
  if (journey === "memos-thoughts") {
    engineeringEvidence.push(
      await thoughtsJourney({
        home,
        project: projects[1],
        session: supervisor.id,
        evidence: evidenceDirectory,
        invoke,
        endpoint: {
          url: `http://127.0.0.1:${port}`,
          auth: { type: "basic", username: "opencode", password },
        },
      }),
    );
    return true;
  }
  if (inboxFixture) {
    controls.failFirstExplore = false;
    engineeringEvidence.push(
      await inboxJourney({
        briefing: journey === "work-briefing",
        releaseProject: projects[0],
        root,
        home,
        project: projects[1],
        session: supervisor.id,
        endpoint: {
          url: `http://127.0.0.1:${port}`,
          auth: { type: "basic", username: "opencode", password },
        },
        evidence: evidenceDirectory,
        invoke,
        restart,
        eventually,
      }),
    );
    return true;
  }
  if (journey === "leads") {
    engineeringEvidence.push(await runLeads());
    return true;
  }
  return false;
}
