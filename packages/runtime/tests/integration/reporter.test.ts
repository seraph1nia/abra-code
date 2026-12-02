import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createDiagramRenderer } from "@abracode/report-renderer/diagrams";
const command = promisify(execFile);

test(
  "prepared diagram tooling validates supported syntax, rendering failures and portable SVG",
  { timeout: 60000 },
  async (t) => {
    const renderer = await createDiagramRenderer();
    t.onTestFinished(() => renderer.close());
    for (const source of [
      "flowchart LR\n A --> B",
      "sequenceDiagram\n A->>B: Captured evidence",
      "stateDiagram-v2\n [*] --> Observed",
      "flowchart LR\n A <--> B",
      'flowchart LR\n A["literal click and href"] --> B',
      'flowchart LR\n A["literal #quot;quoted#quot; text"] --> B',
      "flowchart LR\n A[image: ordinary label] --> B",
      'flowchart LR\n A["url(cache) is a label"] --> B',
      "sequenceDiagram\n A->>B: Press #59;click to continue",
      "classDiagram\n Animal <|-- Duck",
      "erDiagram\n CUSTOMER ||--o{ ORDER : places",
      "gantt\n dateFormat YYYY-MM-DD\n section Work\n Build :a, 2026-11-16, 1d",
      "mindmap\n root((Reports))\n  Evidence\n  Findings",
    ]) {
      const svg = await renderer.render(source);
      assert.match(svg, /<svg/);
      assert.doesNotMatch(svg, /<script|<iframe|<image[^>]+https?:/i);
    }
    for (const unsafe of [
      "%%{init: {securityLevel: 'loose'}}%%\nflowchart LR\nA --> B",
      'flowchart LR\nclick A href "https://example.invalid"',
      'flowchart LR\nA[<img src="https://example.invalid">]',
      'flowchart LR\nA@{img: "https://example.invalid/image.png"}',
      "flowchart LR\nstyle A fill:url(https://example.invalid)",
      'flowchart LR\nA --> B\nclassDef unused background-image:image-set("https://example.invalid/image.png" 1x)',
    ])
      await assert.rejects(renderer.render(unsafe), /FORBIDDEN/);
    await assert.rejects(renderer.render("flowchart TD\n A -->"), /Parse error/);
    await assert.rejects(
      renderer.render("flowchart TD\n A@{ shape: nonexistent_shape }"),
      /nonexistent_shape/,
    );
  },
);

test(
  "explicit diagram validator reports bounded source and missing-file errors",
  { timeout: 60000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "abra-prepared-diagrams-"));
    t.onTestFinished(() => rm(root, { recursive: true, force: true }));
    const valid = join(root, "valid.mmd"),
      invalid = join(root, "invalid.mmd");
    await writeFile(valid, "flowchart LR\n A --> B");
    await writeFile(invalid, "flowchart LR\n A -->");
    const cli = resolve("apps/report/scripts/validate.ts"),
      tsx = resolve("node_modules/.bin/tsx");
    const result = await command(tsx, [cli, valid], { timeout: 30000 });
    assert.match(result.stdout, /OK .*valid.mmd/);
    await assert.rejects(command(tsx, [cli, invalid], { timeout: 30000 }), (error) => {
      assert.match(String(Reflect.get(error as Error, "stderr")), /FAIL .*invalid.mmd/);
      return true;
    });
    await assert.rejects(
      command(tsx, [cli, join(root, "missing.mmd")], { timeout: 30000 }),
      (error) => {
        assert.match(String(Reflect.get(error as Error, "stderr")), /ENOENT.*missing.mmd/);
        return true;
      },
    );
  },
);
