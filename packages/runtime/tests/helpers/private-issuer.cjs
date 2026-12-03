const fs = require("node:fs");
const { spawn } = require("node:child_process");
const [mode, ready, group] = process.argv.slice(2);
process.on("SIGTERM", () => fs.writeFileSync(ready + ".term", "ignored"));
setInterval(() => {}, 1000);
if (mode === "descendant") {
  const child = spawn(process.execPath, [__filename, "leaf", ready, String(process.pid)], {
    stdio: ["ignore", 1, 2, "ipc"],
  });
  child.once("message", () => process.exit(0));
} else {
  fs.writeFileSync(
    ready,
    JSON.stringify({ group: Number(group || process.pid), leaf: process.pid }),
  );
  if (process.send) {
    process.send("ready");
    process.disconnect();
  }
}
