import { useCallback, useContext } from "react";
import { RegistryContext } from "@effect/atom-react";
import type { ResourceSelection } from "@abracode/contracts/web/resources";
import type { BindingSelection } from "@abracode/contracts/web/bindings";
import { workInvalidationKeys, type ChangeScope } from "@abracode/contracts/web/changes";
import type {
  SaveSurfaceSchema,
  ExportDocumentSchema,
} from "@abracode/contracts/web/report-actions";
import { Effect, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { Atom, AtomRegistry, AtomHttpApi, Reactivity } from "effect/reactivity";
import { Form } from "@opencode/schema/form";
import { Permission } from "@opencode/schema/permission";
import { workspaceApi } from "@abracode/contracts/web/http-api";
import { IssueId, type WebSubmissionId } from "@abracode/contracts/identities";
import { PrepareDiagramSelectionSchema } from "@abracode/contracts/web/diagram-actions";

export class WorkspaceApi extends AtomHttpApi.Service<WorkspaceApi>()("WorkspaceApi", {
  api: workspaceApi,
  httpClient: FetchHttpClient.layer,
}) {}

const workKey = (issue: string) => `work:${issue}`;
export const queryOptions = (issue: string) => ({
  reactivityKeys: ["work-observed", workKey(issue)],
  timeToLive: "30 seconds" as const,
});
export const bootstrapQuery = WorkspaceApi.query("workspace", "bootstrap", {});
export const workerInventoryQuery = WorkspaceApi.query("workspace", "workerInventory", {});
export const agentsQuery = WorkspaceApi.query("workspace", "agents", { timeToLive: "30 seconds" });
export const memoryEnabledQuery = WorkspaceApi.query("workspace", "memoryEnabled", {
  timeToLive: "30 seconds",
});
export const repositoriesQuery = WorkspaceApi.query("workspace", "repositories", {});
/** An uncached exact read; missing admission evidence must be checked afresh. */
export const readReceipt = (request_id: WebSubmissionId) =>
  Effect.flatMap(WorkspaceApi, (client) => client.workspace.receipt({ query: { request_id } }));

/** Each invocation owns its result even while other callers use the same HTTP client. */
export function useWorkspaceCall<I, A, E>(call: (input: I) => Effect.Effect<A, E, WorkspaceApi>) {
  const registry = useContext(RegistryContext);
  return useCallback(
    (input: I, signal?: AbortSignal) =>
      Effect.runPromiseExit(
        AtomRegistry.getResult(registry, WorkspaceApi.runtime).pipe(
          Effect.flatMap((context) => call(input).pipe(Effect.provide(context))),
        ),
        { signal },
      ),
    [registry, call],
  );
}
export const selectedReceiptQuery = (request_id: WebSubmissionId, issue: string) =>
  WorkspaceApi.query("workspace", "receipt", { query: { request_id }, ...queryOptions(issue) });
export const historyQuery = (cursor: string) =>
  WorkspaceApi.query("workspace", "history", { query: { cursor }, timeToLive: "30 seconds" });
export const surfaceQuery = (
  id: string,
  revision: number,
  session?: import("@abracode/contracts/identities").SessionId,
) =>
  WorkspaceApi.query("workspace", "surface", {
    query: { surface_id: id, revision, ...(session ? { session_id: session } : {}) },
    timeToLive: "30 seconds",
  });
/** Exact preparation is a read, even though its typed endpoint takes a POST body. */
export const diagramQuery = Atom.family((key: string) =>
  WorkspaceApi.runtime
    .atom(
      Effect.gen(function* () {
        const selection = yield* Schema.decodeEffect(
          Schema.fromJsonString(PrepareDiagramSelectionSchema),
        )(key);
        const client = yield* WorkspaceApi;
        return yield* client.workspace.prepareDiagrams({ payload: selection });
      }),
    )
    .pipe(Atom.setIdleTTL(0)),
);
const bindingQueryFamily = Atom.family((key: string) => {
  const [mode, rawIds = ""] = key.split(":");
  const unfiltered = mode === "all";
  const ids = rawIds ? rawIds.split(",") : [];
  return WorkspaceApi.query("work", "binding", {
    query: {
      issue_ids: ids.map((id) => IssueId.make(id)),
      include_population: unfiltered,
    },
    reactivityKeys: ["work-observed", ...(unfiltered ? ["work-finder"] : []), ...ids.map(workKey)],
    timeToLive: "0 seconds",
  });
});
export const bindingQuery = (selection: BindingSelection) => {
  const ids = [...new Set(selection.ids)].sort();
  return bindingQueryFamily(`${selection.unfiltered ? "all" : "ids"}:${ids.join(",")}`);
};
// A separate mutation per observed binding prevents concurrent forms sharing results.
export const formReply = Atom.family((_binding: string) =>
  WorkspaceApi.runtime.fn<{
    id: Form.ID;
    binding: string;
    answer: Form.Answer;
  }>()((payload) =>
    Effect.flatMap(WorkspaceApi, (client) => client.workspace.replyForm({ payload })),
  ),
);
export const permissionReply = Atom.family((_binding: string) =>
  WorkspaceApi.runtime.fn<{
    id: Permission.ID;
    binding: string;
    decision: Permission.Reply;
  }>()((payload) =>
    Effect.flatMap(WorkspaceApi, (client) => client.workspace.replyPermission({ payload })),
  ),
);
// Stop belongs to the CopilotKit transport and requires positive acknowledgement.
export const stopTurn = (session: string) =>
  HttpClient.execute(
    HttpClientRequest.post(`/api/copilotkit/agent/abra/stop/${encodeURIComponent(session)}`).pipe(
      HttpClientRequest.bodyJsonUnsafe({}),
    ),
  ).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.Struct({ stopped: Schema.Boolean }))),
    Effect.provide(FetchHttpClient.layer),
  );
export const submitMessage = (
  payload: import("@abracode/contracts/web/workspace-wire").Submission,
) => Effect.flatMap(WorkspaceApi, (client) => client.workspace.submit({ payload }));
export const resolveResource = ({ payload }: { payload: ResourceSelection }) =>
  Effect.flatMap(WorkspaceApi, (client) => client.work.resolve({ payload }));
export const saveSurface = (payload: typeof SaveSurfaceSchema.Type) =>
  Effect.flatMap(WorkspaceApi, (client) => client.work.saveSurface({ payload }));
const workReactivity = WorkspaceApi.runtime.atom(Reactivity.Reactivity);
export const invalidateWork = (registry: AtomRegistry.AtomRegistry, scope: ChangeScope) => {
  const keys = [
    ...workInvalidationKeys(scope),
    ...(scope.all ||
    scope.presentations ||
    scope.admissions ||
    scope.work_all ||
    scope.issues?.length
      ? ["reviews-observed"]
      : []),
  ];
  return keys.length
    ? AtomRegistry.getResult(registry, workReactivity).pipe(
        Effect.flatMap((service) => service.invalidate(keys)),
      )
    : Effect.void;
};

export const exportDocument = Atom.family((_identity: string) =>
  WorkspaceApi.runtime.fn<typeof ExportDocumentSchema.Type>()((payload) =>
    Effect.flatMap(WorkspaceApi, (client) => client.work.exportDocument({ payload })),
  ),
);
