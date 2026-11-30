import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import type { Plugin } from "@opencode/plugin";
import type { Skill } from "@opencode/schema/skill";
import { sandboxWorker } from "../../src/sandbox-worker.ts";

test("the shipped actor registers portable browser guidance without supervisor procedures", async () => {
  const inventory = new Map<string, Skill.Info>();
  const ctx = {
    skill: {
      transform: async (edit: (editor: { add: (s: Skill.Info) => void }) => void) =>
        edit({
          add: (s) => {
            inventory.set(s.id, s);
          },
        }),
    },
    permission: { hook: async () => {} },
    tool: { hook: async () => {}, transform: async () => {} },
    rpc: { register: async () => ({ events: { emit: async () => {} } }) },
    storage: {},
  } as unknown as Plugin.Context;
  await sandboxWorker(async () => {
    throw Error("Unused checkpoint");
  }).setup!(ctx);
  assert.match(inventory.get("abra-browser")?.content ?? "", /agent-browser/);
  assert.ok(inventory.has("abra-memory"));
  assert.ok(!inventory.has("abra-orchestration"));
  assert.ok(!inventory.has("abra-recovery"));
});

// Exercise the shipped native tool adapter and its durable mailbox, rather than
// replacing submit with an already decoded response.
import { randomUUID } from "node:crypto";
import { Schema } from "effect";
import { Tool } from "@opencode/schema/tool";
import { WorkerMailbox } from "../../src/worker-mailbox.ts";
import type { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import * as Id from "@abracode/contracts/identities";

async function actorFixture(directory = "/workspace", external = true) {
  const values = new Map<string, Schema.Json>();
  const storage = {
    get: async (key: string) => values.get(key),
    set: async (key: string, value: Schema.Json) => {
      values.set(key, value);
    },
    remove: async (key: string) => {
      values.delete(key);
    },
    scan: async ({ prefix = "" }: { prefix?: string }) => ({
      entries: [...values]
        .filter(([k]) => k.startsWith(prefix))
        .map(([key, value]) => ({ key, value })),
    }),
  };
  const tools = new Map<
    string,
    { execute: (input: unknown, call: Tool.Context) => Promise<unknown> }
  >();
  let pending!: () => void;
  const notification = new Promise<void>((r) => {
    pending = r;
  });
  let rpc!: Record<string, (input: unknown) => Promise<unknown>>;
  const ctx = {
    storage,
    location: { directory },
    skill: { transform: async () => {} },
    permission: { hook: async () => {} },
    tool: {
      hook: async () => {},
      transform: async (edit: (editor: unknown) => void) =>
        edit({
          namespace: () => {},
          add: (tool: {
            name: string;
            execute: (input: unknown, call: Tool.Context) => Promise<unknown>;
          }) => {
            tools.set(tool.name, tool);
          },
        }),
    },
    rpc: {
      register: async (_channel: unknown, handlers: typeof rpc) => {
        rpc = handlers;
        return {
          events: {
            emit: async () => {
              pending();
            },
          },
        };
      },
    },
  } as unknown as Plugin.Context;
  await sandboxWorker(async () => {
    throw Error("Unused checkpoint");
  }).setup!(ctx);
  const assignment: WorkerAssignment = {
    actor_uid: randomUUID(),
    issue_id: Id.IssueId.make("issue"),
    execution_id: Id.ExecutionId.make("execution"),
    generation: 0,
    role: "research",
    session_id: Id.SessionId.make("ses_research"),
    prompt_id: Id.MessageId.make("msg_prompt"),
    ...(external && { browser_layout: "external-v1" as const }),
  };
  await rpc.bind(assignment);
  return { storage, tools, notification, assignment, rpc };
}

test("native report tool returns a durable semantic error after lost answer acknowledgement and restart", async () => {
  const f = await actorFixture();
  const input = {
    generation: 0,
    report_id: "report-one",
    conclusions: "Explained",
    findings: [],
    acceptance: [{ criterion: "Wrong", met: true, evidence: "Observed" }],
    limitations: [],
  };
  const call = {
    sessionID: f.assignment.session_id,
    messageID: Id.MessageId.make("msg_report"),
    id: "call-report",
    agent: "abra-research",
    signal: AbortSignal.timeout(5000),
  } as unknown as Tool.Context;
  const invoke = () => f.tools.get("research_report")!.execute(input, call);
  const failure = assert.rejects(
    invoke(),
    (error) =>
      error instanceof Tool.Error &&
      error.metadata?.code === "REPORT_ACCEPTANCE" &&
      error.metadata?.reason === "Use the scoped criterion",
  );
  await f.notification;
  const restarted = new WorkerMailbox(f.storage);
  const { report } = await restarted.poll(f.assignment);
  assert.ok(report);
  const { createHash } = await import("node:crypto");
  const { canonicalJson } = await import("@abracode/contracts/canonical-json");
  const id = createHash("sha256")
    .update(canonicalJson([report.assignment, report.message_id, report.call_id]))
    .digest("hex");
  await restarted.answer({
    id,
    assignment: f.assignment,
    response: {
      ok: false,
      code: "REPORT_ACCEPTANCE",
      message: "Address every criterion",
      action: "Use the scoped criterion",
    },
  });
  // Simulate loss of the answer acknowledgement, then restore the original
  // actor's durable reader without redelivering a mutating report command.
  await f.rpc.answer({
    id,
    assignment: f.assignment,
    response: {
      ok: false,
      code: "REPORT_ACCEPTANCE",
      message: "Address every criterion",
      action: "Use the scoped criterion",
    },
  });
  await failure;
  await assert.rejects(
    invoke(),
    (error) => error instanceof Tool.Error && error.metadata?.code === "REPORT_ACCEPTANCE",
  );
  await assert.rejects(
    f.tools.get("research_report")!.execute({ ...input, conclusions: "Changed" }, call),
    /different|changed|identity/i,
  );
  assert.deepEqual(await restarted.poll(f.assignment), { report: null });
});

test("actor capture selects the retained layout and legacy checkout conflicts preserve their source", async (t) => {
  const { temporaryGit, git } = await import("../../src/sandbox-git.ts");
  const { mkdir, writeFile, readFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { workerBrowserDirectory } = await import("@abracode/contracts/workflow/worker-report");
  await temporaryGit(async (root) => {
    await git(root, "init", "-q");
    await writeFile(join(root, "README.md"), "Source");
    await git(root, "add", ".");
    await git(
      root,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-qm",
      "Base",
    );
    const base = await git(root, "rev-parse", "HEAD");
    for (const external of [false, true]) {
      const f = await actorFixture(root, external);
      const directory = workerBrowserDirectory(f.assignment, root);
      t.onTestFinished(() => rm(directory, { recursive: true, force: true }));
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, "screen.png"), "Retained screenshot");
      const report = {
        assignment: f.assignment,
        tool: "worker_progress",
        input: {
          generation: 0,
          summary: "Captured",
          capture: {
            kind: "screenshot",
            request_id: "capture-one",
            path: "screen.png",
            description: "Observed",
          },
        },
      };
      assert.deepEqual(await f.rpc.capture(report), {
        data: Buffer.from("Retained screenshot").toString("base64"),
      });
      await assert.rejects(
        f.rpc.capture({
          ...report,
          input: {
            ...report.input,
            capture: { ...report.input.capture, path: "../other/screen.png" },
          },
        }),
      );
      if (!external) {
        await assert.rejects(
          f.rpc.candidate({ assignment: f.assignment, base }),
          /Legacy browser evidence dirties/,
        );
        assert.equal(await readFile(join(directory, "screen.png"), "utf8"), "Retained screenshot");
        await rm(directory, { recursive: true });
      }
    }
    assert.equal(await git(root, "status", "--porcelain"), "");
  });
});
