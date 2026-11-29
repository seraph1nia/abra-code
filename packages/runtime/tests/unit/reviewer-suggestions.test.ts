import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { ownersFor } from "../../src/git/reviewers.ts";

test("CODEOWNERS suggestions honor rule precedence and disclose unsupported syntax", () => {
  const owners = ownersFor(
    "* @general\n/src/** @acme/api @alice\n/src/public/** @public\n/docs/[ab].md @unsupported\n/vendor/** @foreign/team",
    ["src/index.ts", "src/public/http.ts", "README.md", "vendor/code.ts"],
    "acme",
  );
  assert.deepEqual(owners.selected.get("user:alice"), ["CODEOWNERS: src/index.ts"]);
  assert.deepEqual(owners.selected.get("team:api"), ["CODEOWNERS: src/index.ts"]);
  assert.deepEqual(owners.selected.get("user:public"), ["CODEOWNERS: src/public/http.ts"]);
  assert.deepEqual(owners.selected.get("user:general"), ["CODEOWNERS: README.md"]);
  assert.equal(owners.selected.has("team:team"), false);
  assert.match(owners.notes.join("\n"), /Unsupported CODEOWNERS|different organization/);
});
