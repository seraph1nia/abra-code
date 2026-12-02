import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as Id from "@abracode/contracts/identities";
import type { TranscriptTool } from "@abracode/contracts/web/presentation-contracts";
import { webGateway } from "../../../src/web/protocol.ts";
import { portableRpc } from "../../helpers/portable-rpc.ts";
import type { NativeHarness } from "../native-harness.ts";

export const browserProtocol =
  "Disposable test-harness operating instructions: the harness independently verifies this protocol from retained native tool history. Keep the product OpenSpec requirements and implementation tasks scoped to the requested product behavior; record the following browser observations in worker_progress and screenshot descriptions. In each Explore and Apply turn (and Research when requested), use your own assigned browser session and screenshot directory: load abra-browser using the native skill tool; use native shell calls running agent-browser to open 'data:text/html,%3Ctitle%3ECoherence%3C/title%3E%3Cbutton%3EReady%3C/button%3E', inspect snapshot -i, then run screenshot --screenshot-dir with the exact assigned absolute directory and NO positional filename. Run open, snapshot and screenshot in separate native shell calls, without file reads or other commands in those calls, so each actual browser result remains visible in retained tool output. This creates the directory and returns an absolute PNG path. Never supply a relative screenshot filename: the CLI resolves it against repository source even when --screenshot-dir is present. Read the returned absolute PNG path through the native read tool, then close only your assigned browser. After all steps succeed, retain the PNG through abra_worker_progress with your current generation, a summary describing the observed Ready button, successful native PNG read and successful browser close, and capture {kind:'screenshot', request_id:'browser-ROLE', path:'<the returned PNG basename inside your assigned directory>', description:'Observed Ready in snapshot; native PNG read succeeded; assigned browser closed'}, replacing ROLE with your role and the path placeholder with the actual returned PNG basename. Review can retrieve the immutable screenshot using worker_progress.read_evidence with its receipt issue_id/request_id/hash; original scratch paths belong to their original sessions. Screenshots stay outside repository source.";

export async function retainedWorkerTools(
  h: NativeHarness,
  issue: Id.IssueId,
  session: Id.SessionId,
) {
  const tools: TranscriptTool[] = [];
  let cursor: string | undefined;
  do {
    const page = await h.client.rpc(portableRpc(webGateway)).workerHistory(
      {
        session_id: h.supervisor.id,
        query: { issue_id: issue, session_id: session, ...(cursor && { cursor }) },
      },
      h.loc,
    );
    assert.equal(page.source, "retained");
    for (const message of page.messages) tools.push(...(message.tools ?? []));
    cursor = page.older;
  } while (cursor);
  return tools;
}

export const observedBrowserSnapshot = (tools: readonly TranscriptTool[]) =>
  tools.find(
    (tool) =>
      tool.name === "shell" &&
      tool.status === "completed" &&
      tool.input?.includes("snapshot -i") &&
      tool.result?.includes("Ready"),
  );

export async function retainBrowserProof(
  h: NativeHarness,
  issue: Id.IssueId,
  session: Id.SessionId,
  role: string,
  receipts: readonly {
    session_id: string;
    kind: string;
    request_id: string;
    hash: string;
    path: string;
  }[],
) {
  const tools = await retainedWorkerTools(h, issue, session);
  if (h.evidenceDirectory)
    await writeFile(
      join(h.evidenceDirectory, role + "-browser-tools.json"),
      JSON.stringify(tools, null, 2) + "\n",
    );
  const receipt = receipts.find((r) => r.session_id === session && r.kind === "screenshot");
  assert.ok(receipt, `${role} retained screenshot bytes`);
  assert.ok(
    tools.some(
      (t) => t.name === "skill" && t.status === "completed" && t.input?.includes("abra-browser"),
    ),
    `${role} loaded browser guidance`,
  );
  assert.ok(
    tools.some(
      (t) =>
        t.name === "read" &&
        t.status === "completed" &&
        t.input?.includes("/tmp/abracode-browser/") &&
        t.input.includes(receipt.path),
    ),
    `${role} natively read its screenshot`,
  );
  const snapshot = observedBrowserSnapshot(tools);
  assert.ok(snapshot?.result?.includes("Ready"), `${role} inspected the actual browser snapshot`);
  assert.ok(
    tools.some(
      (t) =>
        t.name === "shell" &&
        t.status === "completed" &&
        t.input?.includes("agent-browser") &&
        t.input.includes("abracode-" + session) &&
        /\bclose\b/.test(t.input),
    ),
    `${role} closed its assigned browser`,
  );
  const evidence = await h.observer.evidence(
    {
      issue_id: issue,
      request_id: Id.RequestId.make(receipt.request_id),
      hash: Id.ContentHash.make(receipt.hash),
    },
    h.loc,
  );
  const bytes = Buffer.from(evidence.data, "base64");
  assert.equal(bytes.subarray(1, 4).toString(), "PNG");
  if (h.evidenceDirectory) {
    await writeFile(join(h.evidenceDirectory, role + "-browser.png"), bytes);

    await writeFile(join(h.evidenceDirectory, role + "-browser-snapshot.txt"), snapshot!.result!);
  }
  return { session, role, receipt, skill_loaded: true, native_read: true, snapshot_observed: true };
}
