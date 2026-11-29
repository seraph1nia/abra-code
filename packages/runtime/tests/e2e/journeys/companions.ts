import { nativeObservation } from "../../helpers/native-observation.ts";

import { type NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
export function companionJourneys(h: NativeHarness) {
  const {
    root,
    engineeringEvidence,
    home,
    client,
    api,
    loc,
    observer,
    supervisor,
    invoke,
    restart,
  } = h;
  const { leads } = h.mock;
  const runLeads = () =>
    leads.run({
      observe: (value) => engineeringEvidence.push(value),
      snapshot: () => nativeObservation(() => observer.snapshot({}, loc)),
      leadEvidence: (query) => nativeObservation(() => observer.leads(query, loc)),
      root,
      home,
      client,
      supervisor: supervisor.id,
      invoke,
      eventually,
      leadTool: async (session, tool, args) =>
        ((await api.invoke({ tool, args, session }, loc)) as any).result,
      restart,
    });
  return { runLeads };
}
export type CompanionJourneys = ReturnType<typeof companionJourneys>;
