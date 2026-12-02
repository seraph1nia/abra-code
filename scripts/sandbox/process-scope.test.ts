import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { expect, test } from "vite-plus/test";
import { processScopeCommand } from "./process-scope.ts";

const supported =
  process.platform === "linux" &&
  spawnSync("unshare", [
    "--user",
    "--map-current-user",
    "--pid",
    "--fork",
    "--mount-proc",
    "--forward-signals",
    "true",
  ]).status === 0;

test.skipIf(!supported)(
  "private process scope retains the user and excludes host processes",
  async () => {
    const [command, ...args] = processScopeCommand(process.execPath, [
      "-e",
      `console.log(JSON.stringify({pid:process.pid,uid:process.getuid(),pids:require('node:fs').readdirSync('/proc').filter(p=>/^\\d+$/.test(p))}))`,
    ]);
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (value) => {
      output += value;
    });
    const [code] = await once(child, "exit");
    expect(code).toBe(0);
    expect(JSON.parse(output)).toEqual({ pid: 1, uid: process.getuid!(), pids: ["1"] });
  },
);

test.skipIf(!supported)(
  "termination reaches the scoped runner and waits for its cleanup",
  async () => {
    const [command, ...args] = processScopeCommand(process.execPath, [
      "-e",
      `process.on('SIGTERM',()=>{console.log('cleanup');setTimeout(()=>process.exit(0),100)});console.log('ready');setInterval(()=>{},1000)`,
    ]);
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (value) => {
      output += value;
      if (output === "ready\n") child.kill("SIGTERM");
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
    try {
      const [code] = await once(child, "exit");
      expect(code).toBe(0);
      expect(output).toBe("ready\ncleanup\n");
    } finally {
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
  },
);
