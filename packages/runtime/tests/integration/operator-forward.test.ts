import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, vi } from "vite-plus/test";
import { KubeOperator } from "../../src/operator/ax/operator-native.ts";

test("forward acquisition cancellation reaps its child and successful forwards close repeatedly", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-forward-owner-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const pidfile = join(root, "pid");
  await writeFile(
    join(root, "kubectl"),
    `#!${process.execPath}\nrequire('fs').writeFileSync(${JSON.stringify(pidfile)},String(process.pid));if(process.env.ABRA_FIXTURE_LISTEN==='1'){require('net').createServer(s=>s.destroy()).listen(Number(process.argv.at(-1).split(':')[0]),'127.0.0.1')}else setInterval(()=>{},1000);\n`,
    { mode: 0o700 },
  );
  vi.stubEnv("PATH", root + ":" + process.env.PATH);
  t.onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  const native = new KubeOperator("/fixture/config");
  const controller = new AbortController();
  const pending = native.openForward("fixture", "service/fixture", 443, controller.signal);
  t.onTestFinished(async () => {
    controller.abort();
    await pending.catch(() => {});
  });
  let pid = 0;
  await vi.waitFor(async () => {
    pid = Number(await readFile(pidfile, "utf8"));
    assert.ok(pid);
  });
  const rejected = assert.rejects(pending);
  controller.abort();
  await rejected;
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  vi.stubEnv("ABRA_FIXTURE_LISTEN", "1");
  const forward = await native.openForward("fixture", "service/fixture", 443);
  try {
    assert.ok(forward.port > 0);
  } finally {
    await forward.close();
    await forward.close();
  }
});
