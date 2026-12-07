import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Grant one native delegation from the parent in the disposable controller's source copy. */
export async function installResearchQualification(home: string) {
  const policy = join(home, "packages/agents/src/policy.ts");
  const permissions = await readFile(policy, "utf8");
  const researchPermissions =
    "  return [...nativePermissions(role, change, roots, profile), ...authoredDenials(profile)];";
  assert.equal(permissions.split(researchPermissions).length, 2);
  await writeFile(
    policy,
    permissions.replace(
      researchPermissions,
      [
        '  if (role === "research") return [',
        '    { action: "*", resource: "*", effect: "deny" },',
        '    { action: "subagent", resource: "qualification-reader", effect: "allow" },',
        '    { action: "abra_research_report", resource: "*", effect: "allow" },',
        "  ] as ReturnType<typeof nativePermissions>;",
        researchPermissions,
      ].join("\n"),
    ),
  );

  const runtime = join(home, "packages/runtime/src/sandbox/runtime.ts");
  const runtimeSource = await readFile(runtime, "utf8");
  const sessionPermissions = "  return Effect.succeed(\n    workerPermissions(role, profile";
  assert.equal(runtimeSource.split(sessionPermissions).length, 2);
  // Keep the parent rules on its agent so inherited session rules do not override the
  // child's read scope. The disposable actor also checks each call against the assignment.
  await writeFile(
    runtime,
    runtimeSource.replace(
      sessionPermissions,
      '  if (role === "research") return Effect.succeed([]);\n' + sessionPermissions,
    ),
  );

  const workspace = join(home, "packages/runtime/src/sandbox/workspace.ts");
  const config = await readFile(workspace, "utf8");
  const open = "    agent: Object.fromEntries(";
  const close = "    ),\n  };";
  assert.equal(config.split(open).length, 2);
  assert.equal(config.split(close).length, 2);
  await writeFile(
    workspace,
    config
      .replace(open, "    agents: { ...Object.fromEntries(")
      .replace(
        close,
        [
          '    ), ...(role === "research" && {',
          '      "qualification-reader": {',
          '        description: "Read one reference file for the assigned Research parent.",',
          '        mode: "subagent",',
          "        permissions: [",
          '          { action: "*", resource: "*", effect: "deny" },',
          '          { action: "read", resource: "reference.txt", effect: "allow" },',
          '          { action: "read", resource: "/workspace/reference.txt", effect: "allow" },',
          "        ],",
          "      },",
          "    }) },",
          "  };",
        ].join("\n"),
      ),
  );
}
