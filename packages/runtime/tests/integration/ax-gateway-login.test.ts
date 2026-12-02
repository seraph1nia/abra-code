import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, test, vi } from "vite-plus/test";
import { ModelGateway } from "../../src/operator/ax/model-gateway.ts";
import { runAxGateway } from "../../src/cli/ax-gateway.ts";

test("explicit login delegates only the upstream entrypoint and cleans its state Pod on success/failure", async () => {
  const root = await mkdtemp(join(tmpdir(), "abra-upstream-login-"));
  const original = {
    argv: process.argv,
    path: process.env.PATH,
    record: process.env.ABRA_LOGIN_FIXTURE,
    code: process.exitCode,
    exit: process.env.ABRA_LOGIN_FIXTURE_EXIT,
  };
  const calls: string[] = [];
  const prepare = vi.spyOn(ModelGateway.prototype, "prepare").mockImplementation(async () => {
    calls.push("prepare");
  });
  const quiesce = vi.spyOn(ModelGateway.prototype, "quiesce").mockImplementation(async () => {
    calls.push("quiesce");
  });
  const state = vi.spyOn(ModelGateway.prototype, "statePod").mockImplementation(async () => {
    calls.push("state");
  });
  const stop = vi.spyOn(ModelGateway.prototype, "stopStatePod").mockImplementation(async () => {
    calls.push("stop");
  });
  const log = vi.spyOn(console, "log").mockImplementation(() => {}),
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const bin = join(root, "bin");
    await mkdir(bin);
    await writeFile(
      join(bin, "kubectl"),
      '#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.ABRA_LOGIN_FIXTURE,JSON.stringify(process.argv.slice(2)));process.exit(Number(process.env.ABRA_LOGIN_FIXTURE_EXIT||0));\n',
      { mode: 0o700 },
    );
    process.env.PATH = bin + ":" + original.path;
    process.env.ABRA_LOGIN_FIXTURE = join(root, "argv.json");
    process.argv = [
      process.execPath,
      "gateway",
      "login",
      "--kubeconfig",
      join(root, "admin"),
      "--state",
      join(root, "state"),
      "--model",
      "chatgpt/explicit-model",
    ];
    await runAxGateway();
    expect(calls).toEqual(["prepare", "quiesce", "state", "stop"]);
    const args = JSON.parse(await readFile(join(root, "argv.json"), "utf8"));
    expect(args.slice(-5)).toEqual([
      "CHATGPT_TOKEN_DIR=/login",
      "python",
      "-u",
      "-c",
      "from litellm.llms.chatgpt.authenticator import Authenticator; Authenticator().get_access_token()",
    ]);
    const privateValue = JSON.parse(await readFile(join(root, "state/private.json"), "utf8"));
    expect(JSON.stringify(log.mock.calls)).not.toContain(privateValue.master_key);
    process.env.ABRA_LOGIN_FIXTURE_EXIT = "7";
    calls.length = 0;
    await runAxGateway();
    expect(process.exitCode).toBe(1);
    expect(calls.at(-1)).toBe("stop");
    expect(JSON.stringify(error.mock.calls)).not.toContain(privateValue.master_key);
  } finally {
    prepare.mockRestore();
    quiesce.mockRestore();
    state.mockRestore();
    stop.mockRestore();
    log.mockRestore();
    error.mockRestore();
    process.argv = original.argv;
    process.env.PATH = original.path;
    process.exitCode = original.code;
    for (const [name, value] of [
      ["ABRA_LOGIN_FIXTURE", original.record],
      ["ABRA_LOGIN_FIXTURE_EXIT", original.exit],
    ])
      if (value === undefined) delete process.env[name!];
      else process.env[name!] = value;
    await rm(root, { force: true, recursive: true });
  }
});
