import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import type { TeamAccess } from "../../src/web/team-access.ts";

/** Observe an actual authenticated native AG-UI connection using a Dex-issued browser cookie. */
export async function cellStream(page: Page, origin: string, access: TeamAccess, thread: string) {
  const cookies = await page.context().cookies();
  const token = cookies.find((c) => c.name === "__Host-abra-session")!.value;
  const cookie = "__Host-abra-session=" + token;
  const session = access.session(cookie)!;
  const abort = new AbortController();
  const response = await fetch(origin + "/api/copilotkit/agent/abra/connect", {
    method: "POST",
    signal: abort.signal,
    headers: {
      origin,
      cookie,
      "x-abra-document": session.tag,
      "content-type": "application/json",
      accept: "text/event-stream",
    },
    body: JSON.stringify({
      threadId: thread,
      runId: "cell-observation",
      messages: [],
      tools: [],
      context: [],
      state: {},
    }),
  });
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  let closed = false,
    text = "";
  const monitor = (async () => {
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        text += new TextDecoder().decode(result.value);
        assert.ok(text.length <= 1048576);
      }
    } catch (error) {
      if (!text && !abort.signal.aborted) throw error;
    } finally {
      closed = true;
    }
  })();
  // Attach an observer immediately; caller still awaits completion or closes this stream.
  void monitor.catch(() => undefined);
  return {
    get closed() {
      return closed;
    },
    get text() {
      return text;
    },
    close: async () => {
      abort.abort();
      await monitor;
    },
  };
}
