import { PaginationBar } from "../pagination-bar.tsx";
import { useState } from "react";
import { useDeadline } from "../deadline.ts";
import { Markdown as DeferredMarkdown } from "../markdown.tsx";
import type { IssueId } from "@abracode/contracts/identities";
import type { FeedbackPageSchema } from "@abracode/contracts/web/wire";
import { queries } from "../work-data.ts";
import { RequestState } from "../request-state.tsx";
import { Card, CardHeader, CardTitle, CardContent } from "@abracode/presentation/ui/card";
import { StatusBadge, statusTone } from "@abracode/presentation/cockpit";
import { FindingCard, Evidence } from "@abracode/presentation/cards";
const words = (value: string) =>
  value
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/^./, (c) => c.toUpperCase());
type Page = typeof FeedbackPageSchema.Type;
function Markdown({ text }: { text: string }) {
  return <DeferredMarkdown content={text} mode="static" className="prose" />;
}
function Deadline({ deadline }: { deadline: number }) {
  return useDeadline(deadline) ? " · Stale retained observation" : null;
}
export function ReviewsPanel({ issue }: { issue: IssueId }) {
  const [page, setPage] = useState(0);
  return (
    <RequestState query={queries.feedback(issue, page)}>
      {(evidence) => {
        const next =
          (page + 1) * evidence.page_size <
          Math.max(evidence.finding_total, evidence.history_total, evidence.action_total);
        return (
          <div className="space-y-4">
            <h3>Reviews & checks</h3>
            {evidence.checks && (
              <section aria-label="Independent verification">
                <h4>Independent verification</h4>
                <p>
                  {evidence.checks.passed ? "Passed" : "No passing receipt"} ·{" "}
                  <code>{evidence.checks.head}</code>
                </p>
                <ul>
                  {evidence.checks.results.map((result, index) => (
                    <li key={index}>
                      <code>{result.command}</code> · {result.passed ? "Passed" : "Failed"} (exit{" "}
                      {result.exit})
                    </li>
                  ))}
                </ul>
                <details>
                  <summary>Verification actor</summary>
                  <code>{evidence.checks.actor_uid}</code>
                </details>
              </section>
            )}
            {evidence.review && (
              <section aria-label="Independent Review">
                <h4>Independent Review</h4>
                <p>
                  {evidence.review.passed ? "Passed" : "Findings"} ·{" "}
                  <code>{evidence.review.head}</code>
                </p>
                <Markdown text={evidence.review.findings} />
                <details>
                  <summary>Review actor and session</summary>
                  <code>{evidence.review.actor_uid}</code> ·{" "}
                  <code>{evidence.review.session_id}</code>
                </details>
              </section>
            )}
            {evidence.observation ? (
              <>
                <p>
                  {evidence.observation.complete
                    ? "Complete feedback observation"
                    : "Feedback observation incomplete"}{" "}
                  · {new Date(evidence.observation.observed_at).toLocaleString()}
                </p>
                <p className="muted">
                  Recheck due {new Date(evidence.observation.next_check_at).toLocaleString()}
                  <Deadline deadline={evidence.observation.next_check_at} />
                </p>
                {evidence.observation.error && <output>{evidence.observation.error}</output>}
                <Evidence>
                  <p>
                    Assessed head <code>{evidence.observation.head}</code> · Target{" "}
                    {evidence.observation.target}
                  </p>
                </Evidence>
              </>
            ) : (
              <p>No retained PR feedback observation. This does not establish successful checks.</p>
            )}
            <section className="space-y-3" aria-label="Current review and check findings">
              <h4>Current findings · {evidence.finding_total}</h4>
              {evidence.findings.map((finding) => (
                <FindingEvidence key={finding.id} finding={finding} issue={issue} />
              ))}
              {!evidence.findings.length && <p>No findings on this page.</p>}
            </section>
            {evidence.history_total > 0 && (
              <details>
                <summary>Previous findings · {evidence.history_total}</summary>
                <div className="space-y-3">
                  {evidence.history.map((finding) => (
                    <FindingEvidence key={finding.id} finding={finding} issue={issue} />
                  ))}
                </div>
              </details>
            )}
            {evidence.action_total > 0 && (
              <section className="space-y-3" aria-label="Retained review actions">
                <h4>Actions · {evidence.action_total}</h4>
                {evidence.actions.map((action) => (
                  <Card key={action.id} size="sm">
                    <CardHeader>
                      <CardTitle>
                        {words(action.kind)}{" "}
                        <StatusBadge tone={statusTone(action.status)}>
                          {words(action.status)}
                        </StatusBadge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p>
                        Authority:{" "}
                        {action.authority === "manual"
                          ? "Explicit approval"
                          : words(action.authority)}
                      </p>
                      <p>Submission: {words(action.submission.stage)}</p>
                      {action.preflight && (
                        <output>
                          {action.preflight.retryable
                            ? "Preflight retry available"
                            : "Preflight refused"}
                          : {action.preflight.reason}
                          {action.preflight.next_check_at !== undefined &&
                            ` · Recheck due ${new Date(action.preflight.next_check_at).toLocaleString()}`}
                        </output>
                      )}
                      <Evidence>
                        {action.result && <Markdown text={action.result} />}
                        <p>
                          Head: <code>{action.head}</code>
                        </p>
                        <p>Updated {new Date(action.updated_at).toLocaleString()}</p>
                      </Evidence>
                    </CardContent>
                  </Card>
                ))}
              </section>
            )}
            <PaginationBar
              label="Review and check pages"
              previousLabel="Previous evidence"
              nextLabel="Next evidence"
              previous={page ? () => setPage(page - 1) : undefined}
              next={next ? () => setPage(page + 1) : undefined}
            />
          </div>
        );
      }}
    </RequestState>
  );
}
function FindingEvidence({
  finding,
  issue,
}: {
  finding: Page["findings"][number];
  issue: IssueId;
}) {
  return (
    <FindingCard finding={finding} issue={issue}>
      {finding.review_state && <p>Review disposition: {words(finding.review_state)}</p>}
      <Evidence>
        {finding.path && <p>Path: {finding.path}</p>}
        {finding.author && <p>Author: {finding.author}</p>}
        {finding.logs && (
          <details>
            <summary>Retained check logs</summary>
            <pre className="whitespace-pre-wrap break-all">{finding.logs}</pre>
          </details>
        )}
        <p>
          Assessed head <code>{finding.head}</code>
        </p>
      </Evidence>
    </FindingCard>
  );
}
