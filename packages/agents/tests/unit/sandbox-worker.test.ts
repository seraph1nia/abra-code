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
import type { ToolHooks } from "@opencode/plugin/effect/tool";

type EditEvent = {
  sessionID: Id.SessionId;
  action: string;
  resources: string[];
  effect: "allow" | "deny" | "ask";
  message?: string;
};

async function actorFixture(
  directory = "/workspace",
  external = true,
  role: NonNullable<WorkerAssignment["role"]> = "research",
) {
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
  let permission!: (event: EditEvent) => Promise<void>;
  let before!: (event: ToolHooks["execute.before"]) => Promise<void>;
  const ctx = {
    storage,
    location: { directory },
    skill: { transform: async () => {} },
    permission: {
      hook: async (_name: string, handler: typeof permission) => {
        permission = handler;
      },
    },
    tool: {
      hook: async (_name: string, handler: typeof before) => {
        before = handler;
      },
      list: async () => [],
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
    actor_uid: Id.ActorUid.make(randomUUID()),
    issue_id: Id.IssueId.make("issue"),
    execution_id: Id.ExecutionId.make("execution"),
    generation: 0,
    role,
    ...(role === "explore" && { change: Id.ChangeName.make("assigned") }),
    session_id: Id.SessionId.make("ses_research"),
    prompt_id: Id.MessageId.make("msg_prompt"),
    ...(external && { browser_layout: "external-v1" as const }),
  };
  await rpc.bind(assignment);
  return { storage, tools, notification, assignment, rpc, permission, before };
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
      error.metadata?.action === "Use the scoped criterion",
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

test("report workspace checks include staged-only changes, preserve conflicts and allow ignored caches", async () => {
  const { temporaryGit, git } = await import("../../src/sandbox-git.ts");
  const { mkdir, writeFile, readFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await temporaryGit(async (root) => {
    await git(root, "init", "-q");
    await git(root, "config", "user.name", "Fixture");
    await git(root, "config", "user.email", "fixture@localhost");
    await writeFile(join(root, ".gitignore"), "node_modules/\n");
    await writeFile(join(root, "source"), "base\n");
    await git(root, "add", ".");
    await git(root, "commit", "-qm", "Base");
    const base = await git(root, "rev-parse", "HEAD");
    for (const role of ["review", "research"] as const) {
      const f = await actorFixture(root, true, role);
      const inspect = () => f.rpc.workspace({ assignment: f.assignment, base, check_index: true });
      await mkdir(join(root, "node_modules"), { recursive: true });
      await writeFile(join(root, "node_modules/cache"), "ignored");
      assert.equal(((await inspect()) as { clean: boolean }).clean, true);
      await writeFile(join(root, "source"), "changed\n");
      assert.equal(((await inspect()) as { clean: boolean }).clean, false);
      await git(root, "add", "source");
      await writeFile(join(root, "source"), "base\n");
      assert.equal(((await inspect()) as { clean: boolean }).clean, false);
      assert.equal(await readFile(join(root, "source"), "utf8"), "base\n");
      await git(root, "reset", "--", "source");
      assert.equal(((await inspect()) as { clean: boolean }).clean, true);
      await writeFile(join(root, "experiment"), "untracked");
      assert.equal(((await inspect()) as { clean: boolean }).clean, false);
      await rm(join(root, "experiment"));
      await git(root, "commit", "--allow-empty", "-qm", "Wrong HEAD");
      assert.equal(((await inspect()) as { clean: boolean }).clean, false);
      await git(root, "reset", "--hard", base);
      assert.equal(((await inspect()) as { clean: boolean }).clean, true);
      await assert.rejects(
        f.rpc.workspace({
          assignment: { ...f.assignment, generation: 1 },
          base,
          check_index: true,
        }),
        /Stale assignment/,
      );
    }
    const explore = await actorFixture(root, true, "explore");
    await git(root, "commit", "--allow-empty", "-qm", "Explore changed HEAD");
    await assert.rejects(
      explore.rpc.plan({
        assignment: explore.assignment,
        head: base,
        before: await git(root, "rev-parse", base + "^{tree}"),
      }),
      /Planning source changed/,
    );
  });
});

test("native editing follows contained links and rejects every escaping patch or move before mutation", async () => {
  const { temporaryGit } = await import("../../src/sandbox-git.ts");
  const { mkdir, writeFile, readFile, symlink } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await temporaryGit(async (root) => {
    await mkdir(join(root, "files"));
    await mkdir(join(root, ".git"));
    await mkdir(join(root, ".opencode"));
    await writeFile(join(root, "files/source"), "original");
    await symlink("files", join(root, "alias"));
    await symlink("alias", join(root, "chain"));
    await symlink("/tmp", join(root, "escape"));
    await symlink(".git", join(root, "control"));
    await symlink(".opencode", join(root, "config"));
    await symlink("loop-b", join(root, "loop-a"));
    await symlink("loop-a", join(root, "loop-b"));
    const f = await actorFixture(root, true, "apply");
    const edit = async (path: string) => {
      const event: EditEvent = {
        sessionID: f.assignment.session_id,
        action: "edit",
        resources: [path],
        effect: "allow",
      };
      await f.permission(event);
      return event;
    };
    for (const path of ["alias/source", "chain/new/leaf", "files/new"])
      assert.equal((await edit(path)).effect, "allow", path);
    for (const path of [
      "escape/file",
      "control/config",
      "config/agent",
      "loop-a/file",
      "../outside",
    ])
      assert.match((await edit(path)).message!, /PATH_SCOPE/, path);
    const call = (tool: string, input: unknown, sessionID = f.assignment.session_id) =>
      f.before({
        tool,
        input,
        sessionID,
        agent: Id.AgentId.make("abra-apply"),
        messageID: Id.MessageId.make("msg_edit"),
        id: "call-edit" as never,
      });
    await call("patch", {
      patchText: "*** Begin Patch\n*** Add File: alias/new\n+hello\n*** End Patch",
    });
    await assert.rejects(
      call("patch", {
        patchText:
          "*** Begin Patch\n*** Update File: files/source\n*** Move to: escape/moved\n@@\n-original\n+changed\n*** End Patch",
      }),
      (e) => e instanceof Tool.Error && e.metadata?.code === "PATH_SCOPE",
    );
    await assert.rejects(
      call("patch", {
        patchText:
          "*** Begin Patch\n*** Add File: files/new\n+allowed\n*** Add File: .opencode/control\n+forbidden\n*** End Patch",
      }),
      (e) => e instanceof Tool.Error && e.metadata?.code === "PATH_SCOPE",
    );
    await assert.rejects(
      call("write", { path: "files/new" }, Id.SessionId.make("ses_stale")),
      (e) => e instanceof Tool.Error && e.metadata?.code === "WORKER_ASSIGNMENT",
    );
    const stale: EditEvent = {
      sessionID: Id.SessionId.make("ses_stale"),
      action: "shell",
      resources: ["node fixture.js"],
      effect: "allow",
    };
    await f.permission(stale);
    assert.equal(stale.effect, "deny");
    assert.match(stale.message!, /WORKER_ASSIGNMENT/);
    await assert.rejects(
      call("abra_work_finish", {}),
      (e) => e instanceof Tool.Error && e.metadata?.code === "ROLE_TOOL",
    );
    assert.equal(await readFile(join(root, "files/source"), "utf8"), "original");
    const explore = await actorFixture(root, true, "explore");
    const plan = join(root, "openspec/changes/assigned");
    await mkdir(join(plan, "notes"), { recursive: true });
    await symlink("notes", join(plan, "inside"));
    await symlink("../../../files", join(plan, "outside"));
    for (const [path, effect] of [
      ["inside/new", "allow"],
      ["outside/source", "deny"],
    ] as const) {
      const event: EditEvent = {
        sessionID: explore.assignment.session_id,
        action: "edit",
        resources: [join(plan, path)],
        effect: "allow",
      };
      await explore.permission(event);
      assert.equal(event.effect, effect);
    }
  });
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
