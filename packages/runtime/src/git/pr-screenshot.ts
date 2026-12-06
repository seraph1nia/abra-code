import { Effect } from "effect";
import { tryDomainValue } from "../effect.ts";
import { join } from "node:path";
import { writeFile as writeBytes } from "node:fs/promises";
import type { Commit } from "@abracode/contracts/identities";
import type { ManagedExecution, Project } from "../domain.ts";
import { CrewError } from "../domain.ts";
import type { Store } from "../storage/store.ts";
import { scopedTemporaryDirectory, writeFile } from "../filesystem.ts";
import { retainedEvidence } from "../workflow/worker-evidence.ts";
import { sha256 } from "../digest.ts";
import { literal, updateSummary } from "./pr-content.ts";
import type { Forge, PR } from "./forge.ts";

export function selectedScreenshot(p: Project, e: ManagedExecution, commit: Commit) {
  const review = e.review_receipt,
    choice = review?.pr_screenshot;
  if (
    e.setup ||
    !review?.passed ||
    review.head !== commit ||
    !choice ||
    choice.repository_id !== p.id ||
    e.repository_id !== p.id
  )
    return;
  const marker =
    "<!-- abracode:screenshot:" +
    sha256(
      JSON.stringify([
        commit,
        choice.repository_id,
        choice.request_id,
        choice.hash,
        choice.caption,
      ]),
    ) +
    " -->";
  const evidence = e.worker_evidence?.find(
    (r) =>
      r.kind === "screenshot" &&
      r.issue_id === e.issue_id &&
      r.hash === choice.hash &&
      r.request_id === choice.request_id,
  );
  const caption =
    "<p>" +
    literal(choice.caption) +
    (evidence?.claimed_revision
      ? " · Worker-reported revision <code>" + literal(evidence.claimed_revision) + "</code>"
      : "") +
    "</p>";
  return { choice, marker, caption };
}
type Selection = NonNullable<ReturnType<typeof selectedScreenshot>>;
function imageSummary(body: string, selection: Selection, url: string) {
  return body.replace(
    "\n<!-- abracode:summary:end -->",
    () =>
      "\n\n" +
      selection.marker +
      "\n![Reviewed screenshot](" +
      url +
      ")\n" +
      selection.caption +
      "\n<!-- abracode:summary:end -->",
  );
}
function hosted(body: string, selection: Selection) {
  const owned = body
    .split("<!-- abracode:summary:start -->")[1]
    ?.split("<!-- abracode:summary:end -->")[0];
  const parts = owned?.split(selection.marker);
  if (parts?.length !== 2) return;
  return /^\n!\[Reviewed screenshot\]\((https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9-]+)\)\n/i.exec(
    parts[1]!,
  )?.[1];
}
export function preserveHostedImage(body: string, prior: string, selection: Selection | undefined) {
  const url = selection && hosted(prior, selection);
  return url ? imageSummary(body, selection!, url) : body;
}

/** The text PR already exists. Reobserve an ambiguous image edit before treating it as missing. */
export function attachScreenshot(
  store: Store | undefined,
  client: Forge,
  p: Project,
  e: ManagedExecution,
  commit: Commit,
  plain: string,
  observe: () => Effect.Effect<PR, CrewError>,
) {
  return Effect.scoped(
    Effect.gen(function* () {
      const selection = selectedScreenshot(p, e, commit);
      if (!selection || e.setup) return;
      const pr = yield* observe();
      if (pr.state !== "OPEN" || pr.body === undefined || hosted(pr.body, selection)) return;
      if (!store) return "Screenshot unavailable. The text summary was published.";
      const item = yield* retainedEvidence(store, e, { issue_id: e.issue_id, ...selection.choice });
      if (item.receipt.kind !== "screenshot")
        return "Screenshot unavailable. The text summary was published.";
      const temp = yield* scopedTemporaryDirectory("abracode-pr-image-");
      let suffix = 0,
        filename = "";
      do {
        filename = "abra-" + selection.choice.hash.slice(0, 20) + "-" + suffix++ + ".png";
      } while (
        pr.body.includes(filename) ||
        plain.includes(filename) ||
        selection.caption.includes(filename)
      );
      const path = join(temp, filename),
        bodyFile = join(temp, "body.md");
      yield* Effect.tryPromise({
        try: () => writeBytes(path, Buffer.from(item.data, "base64"), { mode: 0o600, flag: "wx" }),
        catch: CrewError.from,
      });
      const body = yield* tryDomainValue(
        updateSummary,
        pr.body,
        imageSummary(plain, selection, "./" + filename),
      );
      yield* writeFile(bodyFile, body, { mode: 0o600, flag: "wx" });
      const before = yield* observe();
      if (before.state !== "OPEN" || before.body !== pr.body)
        return "PR changed before the screenshot upload. Refresh the owned PR.";
      yield* client
        .run(p, ["pr", "edit", pr.url, "--body-file", bodyFile, "--attach", path])
        .pipe(Effect.result);
      const after = yield* observe();
      if (!after.body || !hosted(after.body, selection))
        return "Screenshot upload unconfirmed. The text summary is available.";
    }),
  ).pipe(
    Effect.catchIf(
      (error) => !["PR_HEAD", "PR_AMBIGUOUS", "PR_BODY_AMBIGUOUS"].includes(error.code),
      () => Effect.succeed("Screenshot unavailable. Inspect the retained PNG and the owned PR."),
    ),
  );
}
