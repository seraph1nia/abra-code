import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { Agent } from "@opencode/schema/agent";
import { SessionMessage } from "@opencode/schema/session-message";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { eventually } from "../e2e/native-timing.ts";

test(
  "the pinned native task returns a child-only finding and exposes descendant cancellation",
  { timeout: 120000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "native-delegation-probe" });
    const finding = "child-finding-" + randomBytes(12).toString("hex");
    await writeFile(join(h.home, "child-only.txt"), finding + "\n");
    const parent = () =>
      h.client.session.create({
        title: "Native delegation qualification",
        agent: Agent.ID.make("qualification-parent"),
        location: { directory: h.home },
      });
    const completed = await parent();
    const jobs = (id: typeof completed.id) =>
      h.client.experimental.job.list({
        sessionID: id,
        descendants: true,
        kind: "subagent",
      });
    await h.client.session.prompt({
      sessionID: completed.id,
      id: SessionMessage.ID.create(),
      text: "QUALIFICATION_PARENT READ",
    });
    const successfulJob = await eventually(
      async () => (await jobs(completed.id)).find((job) => job.kind === "subagent"),
      5000,
    );
    assert.equal(successfulJob.kind, "subagent");
    const result = await eventually(async () => {
      const history = await h.client.session.context({ sessionID: completed.id });
      return JSON.stringify(history).includes(`Reader reported ${finding}`) ? history : undefined;
    }, 10000).catch(async (error) => {
      console.info(
        "Qualification session",
        JSON.stringify(await h.client.session.context({ sessionID: completed.id })).slice(-4000),
      );
      console.info("Qualification jobs", await jobs(completed.id));
      throw error;
    });
    assert.match(JSON.stringify(result), /Reader reported/);
    const stopping = await parent();
    await h.client.session.prompt({ sessionID: stopping.id, text: "QUALIFICATION_PARENT HOLD" });
    const activeJob = await eventually(
      async () =>
        (await jobs(stopping.id)).find(
          (job) => job.kind === "subagent" && job.status === "running",
        ),
      20000,
    );
    assert.equal(activeJob.kind, "subagent");
    await eventually(
      async () =>
        h.engineeringEvidence.some((entry) =>
          Boolean(entry && typeof entry === "object" && "active_child_provider" in entry),
        ) || undefined,
      5000,
    );
    await eventually(
      async () => ((await h.client.session.active())[stopping.id] ? undefined : true),
      5000,
    );
    await h.client.session.interrupt({ sessionID: stopping.id });
    const retainedAfterParentInterrupt = (await jobs(stopping.id)).find(
      (job) => job.id === activeJob.id,
    );
    assert.equal(retainedAfterParentInterrupt?.status, "running");
    await h.client.session.interrupt({ sessionID: activeJob.childSessionID });
    await eventually(
      async () => ((await h.client.session.active())[activeJob.childSessionID] ? undefined : true),
      5000,
    );
    const remainingJobs = await jobs(stopping.id);
    assert.ok(!remainingJobs.some((job) => job.status === "running"));
    assert.ok(
      h.engineeringEvidence.some((entry) =>
        Boolean(entry && typeof entry === "object" && "cancelled_child_provider" in entry),
      ),
    );
    h.engineeringEvidence.push({
      native_delegation: {
        successfulJob,
        activeJob,
        retainedAfterParentInterrupt,
        remainingJobs,
        parent_retained_report: false,
      },
    });
  },
);
