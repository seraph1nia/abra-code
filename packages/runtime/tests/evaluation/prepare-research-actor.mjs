// Prepare a Docker context that layers only the disposable grant onto a pinned worker image.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [directory, image] = process.argv.slice(2);
assert.ok(directory && /^localhost:5001\/abra-worker@sha256:[a-f0-9]{64}$/.test(image));
await mkdir(directory, { recursive: false });
const source = execFileSync(
  "docker",
  [
    "run",
    "--rm",
    "--network",
    "none",
    "--entrypoint",
    "cat",
    image,
    "/opt/abra/packages/agents/src/sandbox-worker.ts",
  ],
  { encoding: "utf8" },
);
function substitute(source, anchor, updated) {
  assert.equal(source.split(anchor).length, 2, `Worker guard seam changed: ${anchor}`);
  return source.replace(anchor, updated);
}
let actor = 'import { researchGrant } from "./research-actor-grant.mjs";\n' + source;
actor = substitute(
  actor,
  '      await ctx.permission.hook("evaluate",',
  '      const grant = researchGrant(ctx, mailbox);\n      await ctx.permission.hook("evaluate",',
);
actor = substitute(
  actor,
  "          const assignment = await mailbox.assignment();\n          if (event.sessionID",
  "          const assignment = await mailbox.assignment();\n          if (await grant.permission(event, assignment)) return;\n          if (event.sessionID",
);
actor = substitute(
  actor,
  "\n        if (event.sessionID !== assignment.session_id)",
  "\n        if (await grant.execute(event, assignment)) return;\n        if (event.sessionID !== assignment.session_id)",
);
await copyFile(
  new URL("./research-actor-grant.mjs", import.meta.url),
  join(directory, "research-actor-grant.mjs"),
);
await writeFile(join(directory, "sandbox-worker.ts"), actor);
await writeFile(
  join(directory, "Dockerfile"),
  `FROM ${image}
COPY sandbox-worker.ts research-actor-grant.mjs /opt/abra/packages/agents/src/
`,
);
