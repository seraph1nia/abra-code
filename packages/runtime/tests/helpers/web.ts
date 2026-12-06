import { compactSurface, observedSurface } from "../../src/web/surface-records.ts";
import { prepareDiagrams as prepareDiagramBatch } from "../../src/reporting/diagrams.ts";
import { collectDiagrams } from "@abracode/contracts/presentation/diagrams";
import { readReportDocument } from "@abracode/contracts/presentation/report-document";
import { presentationHash } from "../../src/presentation/identity.ts";
import { selectBindingRows } from "@abracode/contracts/web/bindings";
import { Effect, Stream, Schema } from "effect";
import { SessionMessage } from "@opencode/schema/session-message";
import { CrewError } from "../../src/domain.ts";
import { AbsolutePath, IssueId, SessionId, Timestamp } from "@abracode/contracts/identities";
import type { WebBackend, WorkspaceSnapshot, SurfaceEntry } from "../../src/web/contracts.ts";
import type { SubmissionReceipt } from "@abracode/contracts/web/http-api";
import type { ResourceSelection } from "@abracode/contracts/web/resources";

import {
  WorkspaceSnapshotSchema,
  TranscriptMessageSchema,
} from "@abracode/contracts/web/workspace-wire";
export const FixtureViewSchema = Schema.Struct({
  ...WorkspaceSnapshotSchema.fields,
  messages: Schema.Array(TranscriptMessageSchema),
});

/** Deterministic transport fixture; native authority is covered separately by E2E. */
export class WorkspaceFixture implements WebBackend {
  preview: NonNullable<WebBackend["preview"]> = () =>
    Effect.succeed({ state: "unconfigured", message: "Declare a preview port for new work." });
  memoryEnabled: WebBackend["memoryEnabled"] = Effect.succeed(false);
  memorySearch: WebBackend["memorySearch"] = () =>
    Effect.fail(new CrewError("MEMORY_DISABLED", "Memory disabled."));
  memoryRead: WebBackend["memoryRead"] = () =>
    Effect.fail(new CrewError("MEMORY_DISABLED", "Memory disabled."));
  memoryPublish: WebBackend["memoryPublish"] = () =>
    Effect.fail(new CrewError("MEMORY_DISABLED", "Memory disabled."));
  changePresence: NonNullable<WebBackend["changePresence"]> = () =>
    Effect.fail(new CrewError("PRESENCE_UNSUPPORTED", "Presence unavailable."));
  repositoryReadiness: WebBackend["repositoryReadiness"] = (query) =>
    Effect.succeed({ ...query, facts: [] });
  repositories: WebBackend["repositories"] = Effect.sync(() => this.value.projects);
  workerInventory: WebBackend["workerInventory"] = Effect.succeed({
    observed_at: "2026-01-01T12:00:00Z",
    assignments: [],
    environments: [],
  });
  agents: WebBackend["agents"] = Effect.succeed({ agents: [] });
  reviews?: NonNullable<WebBackend["reviews"]>;
  readonly sessionID = SessionId.make("ses_webfixture");
  readonly changes = Stream.never;
  readonly surfaceHistory = new Map<string, SurfaceEntry>();
  submissions = 0;
  stops = 0;
  reads = 0;
  replies = 0;
  value: WorkspaceSnapshot & {
    messages: readonly import("@abracode/contracts/web/contracts").TranscriptMessage[];
  } = {
    session_id: this.sessionID,
    agent_id: "abra",
    at: "2026-11-15T10:00:00Z",
    busy: false,
    messages: [],
    forms: [],
    permissions: [],
    receipts: [],
    inbox: [],
    surfaces: [],
    projects: [{ id: "fixture", name: "Fixture project", path: "/fixture" }],
    work: {
      home: AbsolutePath.make("/fixture"),
      at: Timestamp.make("2026-11-15T10:00:00Z"),
      work: [
        {
          issue_id: IssueId.make("abra-web"),
          title: "Build a single workspace",
          priority: 2,
          issue_status: "in_progress",
          eligible: false,
          blockers: [],
          sessions: [],
        },
      ],
    },
  };
  snapshot = Effect.sync(() => {
    const { messages: _messages, ...state } = this.value;
    return state;
  });
  nativeSnapshot = () => ({
    messages: this.value.messages,
    busy: this.value.busy,
    inbox: this.value.inbox,
    completions: this.completionEvidence(),
  });
  observe = (_scope: import("@abracode/contracts/web/changes").ChangeScope) =>
    Effect.suspend(() => this.snapshot);
  resolve = (target: ResourceSelection) => Effect.succeed(target);
  publications: WebBackend["publications"] = () =>
    Effect.succeed({ entries: [], incomplete: false });
  retainSurface(record: Extract<SurfaceEntry, { surface: unknown }>) {
    this.surfaceHistory.set(`${record.surface.createSurface.surfaceId}/${record.revision}`, record);
    return compactSurface(record);
  }
  surface = (id: string, revision: number) =>
    Effect.sync(
      () =>
        this.surfaceHistory.get(`${id}/${revision}`) ?? {
          surface_id: id,
          unavailable: "This exact generated-view revision is unavailable.",
        },
    ).pipe(Effect.map((record) => ("surface" in record ? observedSurface(record) : record)));
  prepareDiagrams = (
    selection: import("@abracode/contracts/web/diagram-actions").PrepareDiagramSelection,
  ) =>
    Effect.gen({ self: this }, function* () {
      if (selection.kind === "surface") {
        const record = yield* this.surface(selection.surface_id, selection.revision);
        if (!("surface" in record) || presentationHash(record.surface) !== selection.hash)
          return yield* new CrewError("DIAGRAM_SOURCE", "Invalid surface hash");
        return yield* prepareDiagramBatch(collectDiagrams(record.surface.createSurface.components));
      }
      const artifact = yield* this.work.artifactDocument(selection);
      const decoded = readReportDocument(artifact.json);
      if (!decoded.supported) return yield* new CrewError("REPORT_FORMAT", decoded.reason);
      return yield* prepareDiagramBatch(
        collectDiagrams(
          decoded.document.surface.createSurface.components,
          decoded.document.data.evidence,
        ),
      );
    });
  history = () => Effect.succeed({ messages: [] });
  readonly retainedReceipts = new Map<string, SubmissionReceipt>();
  receipt = (requestID: string) =>
    Effect.sync(
      () =>
        this.retainedReceipts.get(requestID) ??
        this.value.receipts.find((receipt) => receipt.request_id === requestID) ??
        null,
    );
  submit = (input: { request_id: string; text: string; delivery: "queue" | "steer" }) =>
    Effect.gen({ self: this }, function* () {
      const prior = this.value.receipts.find((r) => r.request_id === input.request_id);
      if (prior) {
        if (prior.text !== input.text) return yield* new CrewError("WEB_CONFLICT", "Input rebound");
        return prior;
      }
      this.submissions++;
      const receipt: SubmissionReceipt = {
        ...input,
        message_id: SessionMessage.ID.create(),
        at: new Date().toISOString(),
        status: "admitted",
      };
      this.retainedReceipts.set(input.request_id, receipt);
      this.value = {
        ...this.value,
        receipts: [...this.value.receipts, receipt],
        messages: [
          ...this.value.messages,
          { id: receipt.message_id, role: "user", text: input.text, at: receipt.at },
          {
            id: SessionMessage.ID.create(),
            role: "assistant",
            text: "I can help you build that.",
            at: receipt.at,
          },
        ],
      };
      return receipt;
    });
  completionEvidence = () =>
    this.value.busy
      ? []
      : [
          {
            inputs: this.value.receipts
              .filter((r) => r.status === "admitted")
              .map((r) => r.message_id),
            outcome: "succeeded" as const,
          },
        ];
  stop = Effect.sync(() => {
    this.stops++;
    return true;
  });
  private unavailableRead = () =>
    Effect.suspend(() => {
      this.reads++;
      return Effect.fail(new CrewError("FIXTURE_READ", "No resource configured in this fixture"));
    });
  readonly work: { -readonly [K in keyof WebBackend["work"]]: WebBackend["work"][K] } = {
    binding: (input) =>
      Effect.sync(() => {
        const selected = selectBindingRows(
          { ids: input.issue_ids, unfiltered: !!input.include_population },
          this.value.work.work,
          this.value.work.work.length,
        );
        return {
          work: selected.rows,
          coverage: selected.coverage,
          results: input.issue_ids.map((id) => ({
            issue_id: id,
            status: this.value.work.work.some((row) => row.issue_id === id)
              ? ("available" as const)
              : ("missing" as const),
          })),
          observed_at: this.value.at,
        };
      }),
    evidenceSearch: this.unavailableRead,
    sessions: this.unavailableRead,
    thoughtWork: this.unavailableRead,
    thoughtList: this.unavailableRead,
    thoughtDetail: this.unavailableRead,
    githubInbox: () => Effect.succeed({ entries: [], total: 0, coverage: [] }),
    githubItem: this.unavailableRead,
    find: this.unavailableRead,
    leads: this.unavailableRead,
    evidence: this.unavailableRead,
    verification: this.unavailableRead,
    overview: this.unavailableRead,
    mission: this.unavailableRead,
    detail: this.unavailableRead,
    document: this.unavailableRead,
    diff: this.unavailableRead,
    worker: this.unavailableRead,
    "worker-history": this.unavailableRead,
    messages: this.unavailableRead,
    feedback: this.unavailableRead,
    report: this.unavailableRead,
    decisions: this.unavailableRead,
    artifacts: this.unavailableRead,
    artifactDocument: this.unavailableRead,
    artifactSummary: this.unavailableRead,
  };
  exportDocument: WebBackend["exportDocument"] = () =>
    Effect.fail(new CrewError("FIXTURE_EXPORT", "No export configured in this fixture"));
  readExport: WebBackend["readExport"] = () =>
    Effect.fail(new CrewError("FIXTURE_EXPORT", "No export configured in this fixture"));
  saveSurface: WebBackend["saveSurface"] = () =>
    Effect.fail(new CrewError("FIXTURE_SAVE", "No save configured in this fixture"));
  replyForm = () =>
    Effect.sync(() => {
      this.replies++;
    });
  replyPermission = () =>
    Effect.sync(() => {
      this.replies++;
    });
}
