import { readFile, writeFile } from "node:fs/promises";
import { Ax } from "../../src/sandbox/ax.ts";
import { nativeEnvironment } from "./native-environment.ts";
const [phase, path] = process.argv.slice(2);
const tasks = new Ax(nativeEnvironment());
try {
  if (phase === "create") {
    const actor = await tasks.provision(
      { fixture: "stock-studio", run: process.env.ABRACODE_ACCEPTANCE_RUN },
      {},
      "commands",
    );
    await writeFile(path, JSON.stringify(actor), { mode: 0o600 });
    await tasks.resume(actor);
    console.log(JSON.stringify({ actor, ready: true }));
  } else {
    const actor = JSON.parse(await readFile(path, "utf8"));
    if (phase === "retire") await tasks.retire(actor);
    else if (phase === "observe") {
      try {
        await tasks.assertRunning(actor);
        console.log(JSON.stringify({ running: true }));
      } catch (error) {
        console.log(JSON.stringify({ running: false, code: (error as { code: string }).code }));
      }
    } else throw Error("Unknown probe phase");
  }
} finally {
  tasks.close();
}
