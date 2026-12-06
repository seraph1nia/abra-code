import { useState } from "react";
import { Button } from "@abracode/presentation/ui/button";
import { WebSubmissionId } from "@abracode/contracts/identities";
import type { Presence, PresenceChange } from "@abracode/contracts/web/operator-presence";
import { Effect, Exit } from "effect";
import { useWorkspaceCall, WorkspaceApi } from "./data.ts";
import { requestError } from "./request-error.ts";

const change = (payload: typeof PresenceChange.Type) =>
  Effect.flatMap(WorkspaceApi, (client) => client.workspace.changePresence({ payload }));

export function PresenceControl({
  state,
  refresh,
  ask,
}: {
  state: typeof Presence.Type;
  refresh: () => void;
  ask: (prompt: string) => void;
}) {
  const update = useWorkspaceCall(change);
  const [pending, setPending] = useState<typeof PresenceChange.Type>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const interval = state.interval;
  const away = !!interval && !interval.ended_at;
  async function submit() {
    if (busy) return;
    const input =
      pending?.expected_revision === state.revision
        ? pending
        : {
            expected_revision: state.revision,
            request_id: WebSubmissionId.make(crypto.randomUUID()),
            action: away ? ("return" as const) : ("away" as const),
          };
    setBusy(true);
    setPending(input);
    try {
      const result = await update(input);
      if (Exit.isFailure(result)) setNotice(requestError(result.cause));
      else {
        setPending(undefined);
        setNotice(
          result.value.result === "stale"
            ? "Presence changed in another tab. Review the current state."
            : "",
        );
      }
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Operator availability" className="button-row">
      {away && (
        <span>
          Away since{" "}
          <time dateTime={interval.started_at}>
            {new Date(interval.started_at).toLocaleTimeString()}
          </time>
        </span>
      )}
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void submit()}>
        {away ? "Return" : "Mark away"}
      </Button>
      {interval?.ended_at && (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            ask(
              "Give me my return briefing for absence " +
                interval.id +
                ". Use abra_work_briefing with absence_id " +
                interval.id +
                ".",
            )
          }
        >
          Prepare return briefing in Chat
        </Button>
      )}
      {notice && <output>{notice}</output>}
    </section>
  );
}
