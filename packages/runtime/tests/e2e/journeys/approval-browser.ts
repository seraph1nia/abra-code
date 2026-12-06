import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Effect, Exit, Scope } from "effect";
import { AbsolutePath } from "@abracode/contracts/identities";
import { reportBrowserExecutable } from "@abracode/report-renderer/browser";
import { NativeWebBackend } from "../../../src/web/backend.ts";
import { workspaceServer } from "../../../src/web/server.ts";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";

/** Observe and answer one retained native form through the shipped browser UI. */
export async function answerCheckpoint(
  h: NativeHarness,
  form: string,
  answer: "approve" | "reject" | "adopt",
  label: string,
  openDecision?: (
    origin: string,
    browser: (...args: string[]) => Promise<{ stdout: string }>,
  ) => Promise<void>,
) {
  const scope = await Effect.runPromise(Scope.make());
  const backend = new NativeWebBackend(
    AbsolutePath.make(h.home),
    h.supervisor.id,
    Effect.succeed({
      url: "http://127.0.0.1:" + h.port,
      auth: { type: "basic" as const, username: "opencode", password: h.password },
    }),
  );
  const name = `abra-approval-${process.pid}-${label}`;
  const browser = (...args: string[]) =>
    promisify(execFile)(resolve("node_modules/.bin/agent-browser"), ["--session", name, ...args], {
      timeout: 30000,
      env: { ...process.env, AGENT_BROWSER_EXECUTABLE_PATH: reportBrowserExecutable() },
    });
  try {
    const item = await eventually(async () => {
      const snapshot = await Effect.runPromise(backend.snapshot);
      return snapshot.forms.find((item) => item.form.id === form && item.active);
    });
    assert.ok(item.checkpoint?.owner);
    const web = await Effect.runPromise(
      workspaceServer({ port: 0, backend }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    if (openDecision) {
      await openDecision(web.origin, browser);
    } else {
      await browser("open", web.origin + "/attention#form-" + form + "-" + item.binding);
      if (item.checkpoint.issue_id) {
        await browser("wait", "--text", "Review decision and evidence");
        await browser("find", "role", "link", "click", "--name", "Review decision and evidence");
      }
    }
    const selector = `[data-native-form-id="${form}"]`;
    await browser("wait", selector);
    const snapshot = (await browser("snapshot", "-i", "-s", selector)).stdout;
    const click = async (name: string) => {
      const current = (await browser("snapshot", "-i", "-s", selector)).stdout;
      const buttons = current.split("\n").filter((line) => line.includes(`button "${name}"`));
      const button = buttons.length === 1 ? buttons[0] : undefined;
      assert.ok(button, `One ${name} button in the selected native form`);
      const ref = /\[ref=([^\]]+)\]/.exec(button)?.[1];
      assert.ok(ref, `The selected ${name} button has a browser reference`);
      await browser("click", "@" + ref);
    };
    if (h.evidenceDirectory) {
      await writeFile(join(h.evidenceDirectory, label + ".txt"), snapshot);
      await browser("screenshot", join(h.evidenceDirectory, label + ".png"));
    }
    if (answer === "reject") {
      await click("Request changes");
      await browser(
        "fill",
        `#${form}-feedback`,
        "Revise the proposal wording while preserving the accepted parser scope.",
      );
      await click("Send change request");
    } else if (answer === "adopt") {
      await browser("select", `#${form}-action`, "authorize");
      await click("Submit answer");
    } else {
      await click(`Approve ${item.checkpoint.kind}`);
    }
    const native = await eventually(async () => {
      const value = await h.client.session.form.get({
        sessionID: h.supervisor.id,
        formID: item.form.id,
      });
      return value.state.status === "answered" ? value : undefined;
    }).catch(async (error) => {
      if (h.evidenceDirectory) {
        await writeFile(
          join(h.evidenceDirectory, label + ".after.txt"),
          (await browser("snapshot", "-i", "-s", selector)).stdout,
        );
        await browser("screenshot", join(h.evidenceDirectory, label + ".after.png"));
      }
      throw error;
    });
    h.engineeringEvidence.push({
      browser_checkpoint: label,
      owner: item.checkpoint.owner,
      checkpoint: item.checkpoint,
      form_id: form,
      metadata: native.metadata,
      answer: native.state,
    });
  } catch (error) {
    throw Object.assign(error instanceof Error ? error : Error(String(error)), { terminal: true });
  } finally {
    await browser("close").catch(() => undefined);
    await Effect.runPromise(Scope.close(scope, Exit.void));
  }
}
