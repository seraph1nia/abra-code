import { inspectorUrl } from "../../helpers/inspector-url.ts";
import { nativeObservation } from "../../helpers/native-observation.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { Effect, Exit, Scope } from "effect";
import { AbsolutePath, IssueId } from "@abracode/contracts/identities";
import { reportBrowserExecutable } from "@abracode/report-renderer/browser";
import { NativeWebBackend } from "../../../src/web/backend.ts";
import { workspaceServer } from "../../../src/web/server.ts";
import { readFile } from "node:fs/promises";
import { reviewMissionOutput } from "../../evaluation/mission-output-review.ts";
import type { NativeHarness } from "../native-harness.ts";

/** Actual native projection and shipped assets, with owned agent-browser evidence. */
export async function missionBrowserProof(
  h: NativeHarness,
  issue: string,
  label: string,
  options: { restart?: boolean } = {},
) {
  const scope = Scope.makeUnsafe();
  const backend = new NativeWebBackend(
    AbsolutePath.make(h.home),
    h.supervisor.id,
    Effect.sync(() => ({
      url: `http://127.0.0.1:${h.port}`,
      auth: { type: "basic" as const, username: "opencode", password: h.password },
    })),
  );
  const session = `abra-mission-${basename(h.root)}-${label}`;
  const browser = (...args: string[]) =>
    promisify(execFile)(
      resolve("node_modules/.bin/agent-browser"),
      ["--session", session, ...args],
      {
        timeout: 30000,
        env: { ...process.env, AGENT_BROWSER_EXECUTABLE_PATH: reportBrowserExecutable() },
      },
    );
  try {
    const detail = await nativeObservation(() =>
      Effect.runPromise(backend.work.overview({ issue_id: IssueId.make(issue) })),
    );
    assert.ok(detail.mission);
    const selection = detail.mission;
    const mission = await nativeObservation(() =>
      Effect.runPromise(
        backend.work.mission({ campaign_id: selection.id, controller_id: selection.controller_id }),
      ),
    );
    const declaration = JSON.parse(
      await readFile(join(h.evidenceDirectory!, "manifest.json"), "utf8"),
    );
    const review = reviewMissionOutput(h.home, h.root, mission, declaration);
    await writeFile(
      join(h.evidenceDirectory!, label + "-independent-review.json"),
      JSON.stringify(review, null, 2) + "\n",
      { mode: 0o600, flag: "wx" },
    );
    const web = await Effect.runPromise(
      workspaceServer({ port: 0, backend }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    await writeFile(
      join(h.evidenceDirectory!, label + "-matched.json"),
      JSON.stringify(
        {
          comparison: "Same retained campaign observation; scripted navigation only",
          mission,
          ordinary_inspector: detail,
          questions: [
            "What is the goal?",
            "What blocks progress and who owns it?",
            "What exact decision comes next?",
            "What is delivered versus independently accepted?",
          ],
          frozen_answers: review.frozen_answers,
          participants: 0,
          human_answer_times_ms: null,
          human_correctness: null,
          conclusion: "inconclusive",
        },
        null,
        2,
      ) + "\n",
      { mode: 0o600, flag: "wx" },
    );
    await browser("open", inspectorUrl(web.origin + "/", issue, "Overview"));
    await browser("wait", "--text", "Open this mission");
    const retain = async (view: string) => {
      await writeFile(
        join(h.evidenceDirectory!, `${label}-${view}.txt`),
        (await browser("snapshot")).stdout,
      );
      await browser("screenshot", join(h.evidenceDirectory!, `${label}-${view}.png`));
    };
    await retain("baseline");
    const links = (await browser("snapshot", "-i", "-u")).stdout;
    await writeFile(join(h.evidenceDirectory!, label + "-links.txt"), links);
    const link = links.split("\n").find((line) => line.includes('link "Open this mission"'));
    const ref = link && /\[ref=([^,\]\s]+)/.exec(link)?.[1];
    assert.ok(ref, "The observed mission link has an exact browser reference");
    await writeFile(
      join(h.evidenceDirectory!, label + "-click.txt"),
      (await browser("find", "role", "link", "click", "--name", "Open this mission")).stdout,
    );
    await writeFile(
      join(h.evidenceDirectory!, label + "-navigation.txt"),
      (await browser("get", "url")).stdout,
    );
    await browser("wait", "article[aria-label='Mission canvas']");
    if (label === "failed-compatibility") {
      const failed = mission.stages.find((stage) => stage.history[0]?.error);
      assert.ok(failed);
      await browser("wait", `section[aria-label='Stage ${failed.key}']`);
    }
    await retain("canvas");
    await browser("reload");
    await browser("wait", "article[aria-label='Mission canvas']");
    if (options.restart) {
      await browser("fill", '[aria-label="Message Abra"]', "Keep the native mission question");
      const address = (await browser("get", "url")).stdout;
      await h.restart(5000);
      await browser("find", "role", "button", "click", "--name", "Refresh retained evidence");
      await browser("wait", "article[aria-label='Mission canvas']");
      assert.equal((await browser("get", "url")).stdout, address);
      assert.match(
        (await browser("get", "value", '[aria-label="Message Abra"]')).stdout,
        /Keep the native mission question/,
      );
      const reopened = await Effect.runPromise(
        backend.work.mission({ campaign_id: selection.id, controller_id: selection.controller_id }),
      );
      assert.equal(reopened.id, mission.id);
      assert.equal(reopened.controller_id, mission.controller_id);
      assert.deepEqual(
        reopened.stages.map((s) => s.history.map((c) => c.operation_id)),
        mission.stages.map((s) => s.history.map((c) => c.operation_id)),
      );
      await retain("reconnected");
    }
    await browser("set", "viewport", "390", "900");
    await retain("narrow");
    h.engineeringEvidence.push({
      mission_browser: label,
      campaign_id: mission.id,
      observed_revision: mission.revision,
      human_participants: 0,
    });
  } catch (error) {
    await writeFile(
      join(h.evidenceDirectory!, label + "-browser-error.txt"),
      String(error) +
        "\nURL: " +
        (await browser("get", "url").catch(() => ({ stdout: "unavailable" }))).stdout,
    );
    await writeFile(
      join(h.evidenceDirectory!, label + "-browser-error-snapshot.txt"),
      (await browser("snapshot").catch(() => ({ stdout: "unavailable" }))).stdout,
    );
    throw Object.assign(error instanceof Error ? error : Error(String(error)), { terminal: true });
  } finally {
    await browser("close").catch(() => undefined);
    await Effect.runPromise(Scope.close(scope, Exit.void));
  }
}
