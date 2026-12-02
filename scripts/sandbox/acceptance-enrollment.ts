import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { privateJson } from "@abracode/runtime/ax-operator";
import { acceptanceRepo } from "./acceptance-evidence.ts";
import type { AcceptanceCommands } from "./acceptance-commands.ts";

export async function verifyInterruptedEnrollment(
  commands: AcceptanceCommands,
  input: { root: string; state: string; plan: string },
) {
  const directory = join(input.root, "enrollment-fault"),
    receipt = join(directory, "created.json");
  await mkdir(directory, { mode: 0o700 });
  const real = (await commands.run("find-native-kubectl", ["which", "kubectl"])).trim();
  const proxy = pathToFileURL(
    join(acceptanceRepo, "scripts/sandbox/enrollment-interruption.ts"),
  ).href;
  await writeFile(
    join(directory, "kubectl"),
    "#!/usr/bin/env -S node --import tsx\nimport " + JSON.stringify(proxy) + ";\n",
    { mode: 0o700 },
  );
  let failed = false;
  try {
    await commands.run(
      "interrupt-native-enrollment",
      ["pnpm", "ax:enroll", input.plan, "--state", input.state],
      {
        timeout: 300,
        env: {
          ...commands.env,
          PATH: directory + ":" + commands.env.PATH,
          ABRA_ACCEPTANCE_REAL_KUBECTL: real,
          ABRA_ACCEPTANCE_ENROLLMENT_FAULT: receipt,
        },
      },
    );
  } catch {
    commands.signal.throwIfAborted();
    failed = true;
  }
  if (!failed) throw Error("Native enrollment fault did not interrupt publication");
  const created = JSON.parse(await readFile(receipt, "utf8"));
  const ledger = join(input.state, "client/enrollment-operation.json"),
    before = JSON.parse(await readFile(ledger, "utf8"));
  const key = `${created.kind}/${created.namespace ?? ""}/${created.name}`;
  if (
    before.id !== created.operation ||
    !before.steps[key] ||
    before.steps[key].uid ||
    before.complete
  )
    throw Error("Native enrollment was not interrupted between creation and UID capture");
  await commands.run(
    "native-enroll-recover",
    ["pnpm", "ax:enroll", input.plan, "--state", input.state],
    { timeout: 300 },
  );
  const after = JSON.parse(await readFile(ledger, "utf8"));
  if (after.id !== created.operation || after.steps[key]?.uid !== created.uid || !after.complete)
    throw Error("Enrollment retry did not retain the original native effect");
  await privateJson(join(commands.evidence, "enrollment-recovery.json"), {
    interrupted_after_creation: true,
    original_operation: created.operation,
    original_uid: created.uid,
    reconciled_same_uid: true,
    completed: true,
  });
}
