import { Link } from "@tanstack/react-router";
import type { MissionSelection, MissionView } from "@abracode/contracts/web/missions";
import type { WorkspaceSnapshot } from "@abracode/contracts/web/contracts";
import { phaseLabel } from "@abracode/contracts/presentation/work-state";
import { Button } from "@abracode/presentation/ui/button";
import { queries } from "./work-data.ts";
import { RequestState } from "./request-state.tsx";
import { type WorkspaceSearch } from "./navigation.ts";

export function MissionCanvas({
  selection,
  route,
  workspace,
  open,
  shown,
  focusForm,
}: {
  selection: MissionSelection;
  route: WorkspaceSearch;
  workspace: WorkspaceSnapshot;
  open: (id: string) => void;
  shown: boolean;
  focusForm: (id: string, binding?: string) => void;
}) {
  return (
    <RequestState
      query={queries.mission(
        `${selection.controller_id}:${selection.id}:${selection.receipt ?? ""}`,
      )}
      keepPrevious
      live={shown}
      showRefresh
      unavailable={<p>Mission unavailable. Open a mission from an issue in this workspace.</p>}
    >
      {(mission) => (
        <MissionContent
          mission={mission}
          selection={selection}
          route={route}
          workspace={workspace}
          open={open}
          focusForm={focusForm}
        />
      )}
    </RequestState>
  );
}
function MissionContent({
  mission,
  selection,
  route,
  workspace,
  open,
  focusForm,
}: {
  mission: MissionView;
  selection: MissionSelection;
  route: WorkspaceSearch;
  workspace: WorkspaceSnapshot;
  open: (id: string) => void;
  focusForm: (id: string, binding?: string) => void;
}) {
  const stage =
    mission.stages.find((s) => s.key === selection.stage) ??
    mission.stages.find((s) => s.history.some((c) => c.operation_id === selection.receipt)) ??
    mission.stages.find((s) => !s.accepted) ??
    mission.stages[mission.stages.length - 1]!;
  const members = mission.stages.flatMap((s) => s.members);
  const labels = new Map<string, string>(members.map((m) => [m.issue_id, m.title]));
  const decision = workspace.forms.find(
    (f) =>
      f.active &&
      f.checkpoint?.active &&
      members.some((m) => m.issue_id === f.checkpoint?.issue_id),
  );
  const blocker = members.find((m) => m.blocker);
  const location = (change: Partial<MissionSelection>) => ({
    to: "/work" as const,
    search: { ...route, collection: { ...route.collection, mission: { ...selection, ...change } } },
  });
  const receipt =
    stage.history.find((c) => c.operation_id === selection.receipt) ??
    stage.accepted ??
    stage.history[0];
  return (
    <article className="mission-canvas" aria-label="Mission canvas">
      <header className="mission-heading">
        <Link to="/work" search={{ collection: { ...route.collection, mission: undefined } }}>
          All work
        </Link>
        <h1>{mission.goal}</h1>
        <p>{mission.repositories.map((r) => r.repository_id).join(" / ")}</p>
        <p className="muted">
          Observed{" "}
          <time dateTime={mission.observed_at}>
            {new Date(mission.observed_at).toLocaleTimeString()}
          </time>
          . Each issue keeps its own approvals, checks and delivery.
        </p>
        {!mission.enabled && (
          <output>
            Pilot admission is disabled. Historical evidence and owned cleanup remain available.
          </output>
        )}
        {mission.freshness.state !== "observed" && (
          <output className="mission-warning">
            Current compatibility is {mission.freshness.state}. {mission.freshness.reason}
          </output>
        )}
        <details>
          <summary>Acceptance conditions</summary>
          <ul>
            {mission.acceptance.map((criterion) => (
              <li key={criterion}>{criterion}</li>
            ))}
          </ul>
        </details>
      </header>
      <section className="mission-next" aria-label="Next decision or blocker">
        <h2>
          {decision ? "Decision needed" : blocker ? "Progress is blocked" : "Next checkpoint"}
        </h2>
        {decision ? (
          <>
            <p>
              {labels.get(decision.checkpoint!.issue_id!) ?? "This member"} needs human
              authorization.
            </p>
            <Link
              to="/work"
              onClick={(event) => {
                if (
                  event.button === 0 &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey &&
                  !event.altKey
                ) {
                  event.preventDefault();
                  focusForm(decision.form.id, decision.binding);
                }
              }}
              search={{
                ...route,
                issue: decision.checkpoint?.issue_id,
                decision: { id: decision.form.id, binding: decision.binding },
              }}
            >
              Review exact {decision.checkpoint?.kind} decision
            </Link>
          </>
        ) : blocker ? (
          <>
            <p>
              {blocker.title}: {blocker.blocker}
            </p>
            <p>Owner: {blocker.owner}</p>
            <Button variant="outline" onClick={() => open(blocker.issue_id)}>
              Inspect blocked issue
            </Button>
          </>
        ) : (
          <p>
            {mission.stages.every((s) => s.accepted)
              ? "All stage receipts are retained. Delivery, current source preservation and cleanup remain separate evidence below."
              : "Complete the current stage members, then ask Abra to run the independent compatibility check."}
          </p>
        )}
      </section>
      <nav aria-label="Mission stages" className="mission-stages">
        <ol>
          {mission.stages.map((s) => (
            <li key={s.key}>
              <Link
                {...location({ stage: s.key, receipt: undefined })}
                aria-current={s.key === stage.key ? "step" : undefined}
              >
                <span>{s.ordinal + 1}</span>
                <strong>{s.key}</strong>
                <small>
                  {s.accepted
                    ? mission.freshness.state === "observed"
                      ? "Compatibility observed"
                      : "Retained acceptance; refresh needed"
                    : s.history[0]?.state === "active"
                      ? "Checking compatibility"
                      : "Acceptance pending"}
                </small>
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <section aria-label={`Stage ${stage.key}`} className="mission-stage">
        <h2>
          {stage.ordinal + 1}. {stage.key}
        </h2>
        <p>
          {stage.ordinal === 0
            ? "Starts from the captured initial repository heads."
            : `Requires the accepted ${mission.stages[stage.ordinal - 1]!.key} checkpoint.`}
        </p>
        <ul className="mission-members">
          {stage.members.map((m) => (
            <li key={m.issue_id}>
              <div className="mission-member-heading">
                <Button variant="link" onClick={() => open(m.issue_id)}>
                  {m.title}
                </Button>
                <span>{m.phase === "not_started" ? "Not started" : phaseLabel(m.phase)}</span>
              </div>
              <p>
                {m.repository_id} · Owner: {m.owner}
              </p>
              {m.blocker && <p className="mission-warning">{m.blocker}</p>}
              <p>
                Depends on:{" "}
                {m.dependencies.length
                  ? m.dependencies.map((id, index) => (
                      <span key={id}>
                        {index > 0 ? ", " : ""}
                        <button
                          type="button"
                          className="mission-text-link"
                          onClick={() => open(id)}
                        >
                          {labels.get(id) ?? id}
                        </button>
                      </span>
                    ))
                  : "no issue dependency"}
                .
              </p>
              <p>
                Base checkpoint: {m.base_checkpoint}
                {m.base ? (
                  <>
                    {" "}
                    at <code>{m.base}</code>
                  </>
                ) : (
                  "; source is captured at admission"
                )}
                .
              </p>
              {m.publication_note && <p>{m.publication_note}</p>}
              <dl className="mission-outcomes">
                <div>
                  <dt>Issue checks</dt>
                  <dd>{m.verified ? "Verified" : "Pending"}</dd>
                </div>
                <div>
                  <dt>Independent Review</dt>
                  <dd>{m.reviewed ? "Passed" : "Pending"}</dd>
                </div>
                <div>
                  <dt>Delivery</dt>
                  <dd>{m.delivered ? <code>{m.delivered}</code> : "Not delivered"}</dd>
                </div>
                <div>
                  <dt>Cleanup</dt>
                  <dd>
                    {m.cleanup === "confirmed"
                      ? "Confirmed"
                      : m.cleanup === "retained"
                        ? "Resources retained"
                        : "Not started"}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      </section>
      <section className="mission-evidence" aria-label="Compatibility evidence">
        <h2>Independent compatibility</h2>
        <p>
          {stage.accepted
            ? "Current stage receipt: " + stage.accepted.operation_id
            : "This stage has no current accepted receipt."}
        </p>
        {stage.history.length > 0 && (
          <nav aria-label="Retained compatibility receipts">
            <ul>
              {stage.history.map((c) => (
                <li key={c.operation_id}>
                  <Link
                    {...location({ stage: stage.key, receipt: c.operation_id })}
                    aria-current={receipt?.operation_id === c.operation_id ? "true" : undefined}
                  >
                    Check {c.generation + 1}: {c.state}
                    {c.accepted ? ", current acceptance" : ", historical or pending"}
                  </Link>
                  {c.error && <span> {c.error}</span>}
                </li>
              ))}
            </ul>
          </nav>
        )}
        {receipt ? (
          <>
            <h3>Check {receipt.generation + 1}</h3>
            <p>
              Operation <code>{receipt.operation_id}</code>
            </p>
            <p>
              Cleanup: {receipt.state === "retired" ? "confirmed" : "retained or not yet started"}.{" "}
              {receipt.accepted && mission.freshness.state === "observed"
                ? "This checkpoint is accepted for the observed sources."
                : "This observation grants no new stage clearance."}
            </p>
            <p>
              Input <code>{receipt.input_hash}</code>
            </p>
          </>
        ) : (
          <p>No independent check has been recorded.</p>
        )}
        <p>
          Frozen oracle <code>{stage.oracle_digest}</code>
        </p>
        {stage.vector.length > 0 && (
          <div className="mission-table-wrap">
            <table>
              <caption>Exact source vector for the displayed receipt</caption>
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Commit</th>
                  <th>Preserved ref</th>
                </tr>
              </thead>
              <tbody>
                {stage.vector.map((source) => (
                  <tr key={source.repository_id}>
                    <th scope="row">{source.repository_id}</th>
                    <td>
                      <code>{source.head}</code>
                    </td>
                    <td>{source.ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {stage.commands.map((command, index) => (
          <details key={index}>
            <summary>
              Command {index + 1}: exit {command.exit}
              {command.timed_out ? ", timed out" : ""}
              {command.overflow ? ", output limit exceeded" : ""}
              {command.mutated ? ", source changed" : ""}
            </summary>
            <pre>{command.output || "No command output."}</pre>
          </details>
        ))}
      </section>
    </article>
  );
}
