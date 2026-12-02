import { mkdtemp, mkdir, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test, vi, type TestContext } from "vite-plus/test";
import { Acceptance, executeAcceptance, acceptanceCases, dockerPresent } from "./acceptance-run.ts";
import { assertSanitizedEvidence } from "./acceptance-evidence.ts";
import { processScopeCommand } from "./process-scope.ts";
import type { ProcessCleanup } from "./process-cleanup.ts";
const noProcesses: ProcessCleanup = {
  open: () => ({ exited: () => true, signal() {}, close() {} }),
  close() {},
};
const json = async (path: string) => JSON.parse(await readFile(path, "utf8"));
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-accept-unit-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const evidence = join(root, "evidence");
  await mkdir(evidence);
  const abort = new AbortController();
  const run = new Acceptance(evidence, "/fixture/ax", noProcesses, abort.signal);
  await run.initialize();
  t.onTestFinished(() => rm(run.root, { recursive: true, force: true }));
  return { root, evidence, run, abort };
}

test("all original native case selections are retained", () => {
  expect(acceptanceCases).toHaveLength(14);
  expect(
    acceptanceCases.filter((entry) => entry[1] === "native.test.ts").map((entry) => entry[2]),
  ).toEqual([
    "sandbox-research",
    "sandbox-setup",
    "sandbox-gateway",
    "sandbox-repair",
    "sandbox-issue",
  ]);
});
test("acceptance enrolls and qualifies the same model with low reasoning effort", async (t) => {
  const { run } = await fixture(t);
  const example = new URL("./ax/plan.example.json", import.meta.url);
  const original = await readFile(example, "utf8");
  const plan = await run.prepareModelInputs();
  const command = vi.spyOn(run.commands, "run").mockResolvedValue("");
  await run.qualify("fixture-qualification", "qualification");
  const args = command.mock.calls[0]![1];
  const probes = await json(args[3]!);
  expect(probes.providers).toEqual(plan.providers);
  expect(plan.providers["abra-gateway"].models["abra-apply"].settings).toEqual({
    reasoningEffort: "low",
  });
  expect(await readFile(example, "utf8")).toBe(original);
});
test("secret scans reject raw, base64 and JSON-escaped values without echoing them", async (t) => {
  const { root, evidence } = await fixture(t),
    state = join(root, "state");
  await mkdir(join(state, "client"), { recursive: true });
  const secret = "private-model-fixture-token",
    key = "-----BEGIN PRIVATE KEY-----\nfixture-private-key\n-----END PRIVATE KEY-----";
  await writeFile(
    join(state, "client/provider.json"),
    JSON.stringify({ providers: { fixture: { settings: { apiKey: secret } } } }),
  );
  await writeFile(join(state, "client/client.pem"), key);
  for (const value of [
    secret,
    Buffer.from(secret).toString("base64"),
    JSON.stringify(key).slice(1, -1),
  ]) {
    await writeFile(join(evidence, "native.log"), value);
    await expect(assertSanitizedEvidence(evidence, state)).rejects.toThrow("Private credentials");
    const proof = await readFile(join(evidence, "secret-scan.json"), "utf8");
    expect(proof).not.toContain(secret);
    expect(proof).not.toContain("fixture-private-key");
  }
  await writeFile(join(evidence, "native.log"), "[redacted]");
  await assertSanitizedEvidence(evidence, state);
  expect((await json(join(evidence, "secret-scan.json"))).findings).toEqual([]);
});
test("failed gateway return preserves cluster, private state and failed summary", async (t) => {
  const { run, evidence } = await fixture(t);
  run.allocated = true;
  run.transferred = true;
  vi.spyOn(run, "preflight").mockResolvedValue();
  vi.spyOn(run, "run").mockRejectedValue(Error("fixture failed"));
  vi.spyOn(run, "returnGateway").mockRejectedValue(Error("denied"));
  vi.spyOn(run, "nodes").mockResolvedValue("owned-node");
  const command = vi.spyOn(run.commands, "run");
  expect(await executeAcceptance(run, "/source", "/config")).toBe(false);
  expect(command).not.toHaveBeenCalled();
  await access(run.root);
  const proof = await json(join(evidence, "summary.json"));
  expect(proof.passed).toBe(false);
  expect(proof.cleanup_complete).toBe(false);
  expect((await json(join(evidence, "cleanup.json"))).gateway_current_state_preserved).toBe(false);
});
test("interruption finishes cleanup and retains a failed summary", async (t) => {
  const { run, evidence, abort } = await fixture(t);
  vi.spyOn(run, "preflight").mockResolvedValue();
  vi.spyOn(run, "run").mockImplementation(async () => {
    abort.abort();
    abort.signal.throwIfAborted();
  });
  vi.spyOn(run, "nodes").mockResolvedValue("");
  expect(await executeAcceptance(run, "/source", "/config")).toBe(false);
  const proof = await json(join(evidence, "summary.json"));
  expect(proof.error).toContain("signal");
  expect(proof.cleanup_complete).toBe(true);
  await expect(access(run.root)).rejects.toThrow();
});
test("command failures and failed spawns retain exit evidence", async (t) => {
  const { run, evidence } = await fixture(t);
  await expect(
    run.commands.run("fails", [process.execPath, "-e", "process.exit(7)"]),
  ).rejects.toThrow("failed");
  expect((await json(join(evidence, "steps/00-fails/result.json"))).exit_code).toBe(7);
  await expect(run.commands.run("missing", ["/missing/abra-accept-executable"])).rejects.toThrow(
    "failed",
  );
  expect((await json(join(evidence, "steps/01-missing/result.json"))).spawn_error).toBe(true);
});
test("Docker unavailability is not absence proof", async () => {
  const child = await import("@abracode/runtime/ax-operator");
  const command = vi.spyOn(child, "privateCommand").mockRejectedValue(Error("daemon unavailable"));
  try {
    await expect(dockerPresent("volume", "fixture")).rejects.toThrow();
  } finally {
    command.mockRestore();
  }
});
const namespaceAvailable =
  process.platform === "linux" &&
  (await promisify(execFile)("unshare", [
    "--user",
    "--map-current-user",
    "--pid",
    "--fork",
    "--mount-proc",
    "true",
  ]).then(
    () => true,
    () => false,
  ));
test.skipIf(!namespaceAvailable)(
  "timeouts stop marked descendants inside the private process namespace",
  async (t) => {
    const { evidence } = await fixture(t);
    const code = `
    import {processCleanup,stopOwnedProcesses} from './scripts/sandbox/process-cleanup.ts';
    import {AcceptanceCommands} from './scripts/sandbox/acceptance-commands.ts';
    const native=await processCleanup();
    const commands=new AcceptanceCommands(${JSON.stringify(evidence)},'fixture',native,{...process.env},new AbortController().signal);
    try { await commands.run('timeout',[process.execPath,'-e','process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'],{timeout:0.1}); process.exitCode=9; }
    catch(e) { if(!e.message.includes('failed')) throw e; }
    finally { if((await stopOwnedProcesses('fixture',native)).length) process.exitCode=8; native.close(); }
  `;
    const [command, ...args] = processScopeCommand(process.execPath, [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      code,
    ]);
    await promisify(execFile)(command, args, { timeout: 15000 });
    const proof = await json(join(evidence, "steps/00-timeout/result.json"));
    expect(proof.timed_out).toBe(true);
    expect(proof.signal).toBe("SIGKILL");
  },
);
