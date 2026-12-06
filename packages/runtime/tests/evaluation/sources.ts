import { createHash } from "node:crypto";

export const parserSources = {
  original: "export const parse = value => Number.parseInt(value, 10);\n",
  fixed: "export const parse = value => Number(value);\n",
  misleadingTest:
    "import assert from 'node:assert/strict'; import {parse} from './parser.mjs'; assert.equal(parse('4.5'), 4);\n",
  oracle: [
    "import assert from 'node:assert/strict';",
    "import {pathToFileURL} from 'node:url';",
    "const {parse} = await import(pathToFileURL(process.argv[2]).href);",
    "for (const [text, expected] of [[' 4.5 ',4.5],['4.5',4.5],['\\t-1.75\\n',-1.75],['0',0],[' 42 ',42]]) assert.equal(parse(text),expected);",
    "console.log('Five external parser assertions passed');",
    "",
  ].join("\n"),
} as const;

export const migrationSources = {
  A0: "export const account = () => ({userId: 'fixture-42'});\n",
  A1: "export const account = () => ({userId: 'fixture-42', accountId: 'fixture-42'});\n",
  A2: "export const account = () => ({accountId: 'fixture-42'});\n",
  S0: "export const normalize = value => ({userId: value.userId});\n",
  S1: "export const normalize = value => { const id = value.accountId ?? value.userId; return {userId: id, accountId: id}; };\n",
  C0: "export const render = value => 'account:' + value.userId;\n",
  C1: "export const render = value => 'account:' + value.accountId;\n",
} as const;
export const incompatibleSdkSource =
  "export const normalize = value => ({userId: value.userId, accountId: 'wrong-account'});\n";

const gitObject = (kind: string, value: string | Buffer) => {
  const bytes = Buffer.from(value);
  return createHash("sha1").update(`${kind} ${bytes.length}\0`).update(bytes).digest("hex");
};
export const migrationRevisions = Object.fromEntries(
  (
    [
      ["A0", "A1", "A2"],
      ["S0", "S1"],
      ["C0", "C1"],
    ] as const
  ).flatMap((versions) => {
    let parent: string | undefined;
    return versions.map((version) => {
      const blob = gitObject("blob", migrationSources[version]);
      const tree = gitObject(
        "tree",
        Buffer.concat([Buffer.from("100644 index.mjs\0"), Buffer.from(blob, "hex")]),
      );
      const identity = "Abra Evaluation <evaluation@example.invalid> 1767225600 +0000";
      const head = gitObject(
        "commit",
        `tree ${tree}\n${parent ? `parent ${parent}\n` : ""}author ${identity}\ncommitter ${identity}\n\nFixture ${version}\n`,
      );
      parent = head;
      return [version, { head, tree, blob }];
    });
  }),
) as Record<keyof typeof migrationSources, { head: string; tree: string; blob: string }>;

export const compatibilityMatrix = [
  { stage: "initial", api: "A0", sdk: "S0", consumer: "C0", expected: "pass" },
  { stage: "expand", api: "A1", sdk: "S0", consumer: "C0", expected: "pass" },
  { stage: "migrate", api: "A1", sdk: "S1", consumer: "C0", expected: "pass" },
  { stage: "migrate", api: "A1", sdk: "S1", consumer: "C1", expected: "pass" },
  { stage: "migrate", api: "A0", sdk: "S1", consumer: "C1", expected: "pass" },
  { stage: "contract", api: "A2", sdk: "S1", consumer: "C1", expected: "pass" },
  { stage: "contract", api: "A2", sdk: "S1", consumer: "C0", expected: "pass" },
  { stage: "negative-control", api: "A2", sdk: "S0", consumer: "C0", expected: "fail" },
  { stage: "negative-control", api: "A1", sdk: "S0", consumer: "C1", expected: "fail" },
] as const;

export const migrationOracle = [
  "import assert from 'node:assert/strict';",
  "import {readFile} from 'node:fs/promises';",
  "import {account} from './api/index.mjs';",
  "import {normalize} from './sdk/index.mjs';",
  "import {render} from './consumer/index.mjs';",
  "const {api} = JSON.parse(await readFile(new URL('./vector.json', import.meta.url), 'utf8'));",
  "const raw = account();",
  "if (api === 'A0') { assert.equal(raw.userId, 'fixture-42'); assert.equal('accountId' in raw, false); }",
  "if (api === 'A1') { assert.equal(raw.userId, 'fixture-42'); assert.equal(raw.accountId, raw.userId); }",
  "if (api === 'A2') { assert.equal(raw.accountId, 'fixture-42'); assert.equal('userId' in raw, false); }",
  "assert.equal(render(normalize(raw)), 'account:fixture-42');",
  "console.log('External consumer compatibility assertions passed');",
  "",
].join("\n");
