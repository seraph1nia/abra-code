import { coverageDescription } from "@abracode/contracts/visibility/document-contracts";
import { revisionEvidence } from "../visibility/revision-evidence.ts";
import { type Commit } from "@abracode/contracts/identities";
import { ensure, type ManagedExecution, type Project } from "../domain.ts";
import { verificationCommand } from "../config/contracts.ts";

const start = "<!-- abracode:summary:start -->",
  end = "<!-- abracode:summary:end -->";
// Keep each raw HTML block on one physical line so supplied lines cannot start Markdown blocks.
export const literal = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r\n?|\n/g, "<br>");
export function prContent(p: Project, e: ManagedExecution, commit: Commit, draft = false) {
  const title = (
    e.setup ? "Initialize OpenSpec for " + p.id : (e.intent?.title ?? "Work " + e.issue_id)
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  const revisions = !e.setup && revisionEvidence(e, commit);
  const checks = e.verification_receipt?.commands ?? [];
  const check = coverageDescription(revisions ? revisions.verification : undefined);
  const review = coverageDescription(revisions ? revisions.review : undefined);
  const outcome = e.setup
    ? "Initialize repository-local OpenSpec configuration."
    : (e.scope?.contract.goal ?? e.intent?.description ?? title);
  const lines = [
    start,
    "## Requested outcome",
    "",
    "<p>" + literal(outcome) + "</p>",
    "",
    "<p><strong>Controller checks</strong> · " + check + "</p>",
    "<p><strong>Independent Review</strong> · " +
      review +
      (e.review_receipt
        ? " " +
          literal(
            e.review_receipt.findings.length > 420
              ? e.review_receipt.findings.slice(0, 420) + "…"
              : e.review_receipt.findings,
          )
        : "") +
      "</p>",
    ...(draft
      ? ["<p>Draft publication. Final delivery and applicable merge gates remain pending.</p>"]
      : []),
    "",
    "<details><summary>Check details</summary>",
    "",
    "<p>Issue " +
      literal(e.issue_id) +
      " · " +
      literal(title) +
      " · " +
      literal(e.workflow_policy) +
      "</p>",
    "<p>Source commit <code>" + literal(commit) + "</code></p>",
    ...(e.intent?.description && e.intent.description !== outcome
      ? ["<p>" + literal(e.intent.description) + "</p>"]
      : []),
    ...(e.archive_path
      ? ["<p>OpenSpec archive <code>" + literal(e.archive_path) + "</code></p>"]
      : []),
    ...(e.scope
      ? e.scope.contract.acceptance
          .map((c) => "<p>Acceptance · " + literal(c) + "</p>")
          .concat(e.scope.contract.constraints.map((c) => "<p>Constraint · " + literal(c) + "</p>"))
      : []),
    ...(e.review_receipt && e.review_receipt.findings.length > 420
      ? ["<p>Review findings · " + literal(e.review_receipt.findings.slice(0, 8192)) + "</p>"]
      : []),
    ...checks.map(
      (c) => "<pre><code>" + literal(JSON.stringify(verificationCommand(c).argv)) + "</code></pre>",
    ),
    ...(e.verification_receipt
      ? [
          "<p>Check receipt " +
            literal(e.verification_receipt.fingerprint) +
            " · " +
            literal(e.verification_receipt.at) +
            "</p>",
        ]
      : []),
    "",
    "</details>",
    end,
  ];
  const body = lines.join("\n");
  ensure(
    Buffer.byteLength(body) <= 64 * 1024,
    "PR_CONTENT_LIMIT",
    "Controller PR summary exceeds its bounded size; shorten request context explicitly",
  );
  return { title, body };
}
/** Replace only a complete, unambiguous owned section; preserve every outside byte. */
export function updateSummary(existing: string, owned: string) {
  const a = existing.indexOf(start),
    b = existing.indexOf(end);
  if (a === -1 && b === -1)
    return existing ? `${existing}${existing.endsWith("\n") ? "\n" : "\n\n"}${owned}` : owned;
  ensure(
    a >= 0 && b > a && existing.lastIndexOf(start) === a && existing.lastIndexOf(end) === b,
    "PR_BODY_AMBIGUOUS",
    "Controller summary markers are incomplete or duplicated; preserve the PR body for inspection",
  );
  return existing.slice(0, a) + owned + existing.slice(b + end.length);
}
