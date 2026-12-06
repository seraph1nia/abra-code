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

test.skipIf(!supported)(
  "mission scope reaps detached service orphans before native shutdown observes them",
  async () => {
    const [command, ...args] = processScopeCommand(
      process.execPath,
      [
        "-e",
        `
    const {spawn}=require('node:child_process');
    const intermediary=spawn(process.execPath,['-e', 'const c=require("node:child_process").spawn(process.execPath,["-e","setTimeout(()=>{},100)"],{detached:true,stdio:"ignore"});console.log(c.pid);c.unref()'],{stdio:['ignore','pipe','inherit']});
    let output='';intermediary.stdout.on('data',v=>output+=v);
    intermediary.on('exit',()=>{const pid=Number(output.trim());const until=Date.now()+3000;const timer=setInterval(()=>{try{process.kill(pid,0);if(Date.now()>until)process.exit(2)}catch(e){if(e.code!=='ESRCH')throw e;clearInterval(timer);console.log('reaped')}},20)});
  `,
      ],
      { reap: true },
    );
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (value) => {
      output += value;
    });
    const [code] = await once(child, "exit");
    expect(code).toBe(0);
    expect(output).toBe("reaped\n");
  },
);
