import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, unlink, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "vite-plus/test";
import { SandboxCredentials } from "../../src/sandbox/credentials.ts";
import { CrewError } from "../../src/errors.ts";

async function fixture(t: { onTestFinished: (cleanup: () => Promise<void>) => void }) {
  const root = await mkdtemp(join(tmpdir(), "abra-credential-client-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "client"));
  await mkdir(join(root, "bin"));
  await writeFile(join(root, "client/credential-enrollment.json"), "{}");
  await writeFile(
    join(root, "bin/abra-credentials"),
    `#!/usr/bin/env node
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
process.stdout.write(readFileSync(join(process.argv[3], 'client/credential-health.json')));
`,
    { mode: 0o700 },
  );
  const health = (state: string, extra: object = {}) =>
    writeFile(
      join(root, "client/credential-health.json"),
      JSON.stringify({
        schema_version: 1,
        state,
        generation: "a".repeat(32),
        expires_at: Date.now() / 1000 + 7200,
        renew_after: Date.now() / 1000 + 3600,
        ...extra,
      }),
    );
  const owner = new SandboxCredentials(root);
  t.onTestFinished(async () => owner.close());
  return { root, health, owner };
}

test("a cached identity conflict never becomes permission to use still-valid credentials", async (t) => {
  const f = await fixture(t);
  await f.health("identity_conflict", { retry_at: Date.now() / 1000 + 300 });
  for (let attempt = 0; attempt < 2; attempt++)
    await assert.rejects(
      f.owner.ensure(),
      (error) => error instanceof CrewError && error.code === "SANDBOX_IDENTITY",
    );
});

test("removing a managed enrollment cannot fall back to legacy credential files", async (t) => {
  const f = await fixture(t);
  await writeFile(join(f.root, "client/metadata.json"), "{}");
  await unlink(join(f.root, "client/credential-enrollment.json"));
  await assert.rejects(f.owner.identity(), (error) => {
    if (!(error instanceof CrewError) || error.code !== "SANDBOX_CREDENTIAL_WAIT") return false;
    assert.deepEqual(error.details, {
      credential_health: {
        schema_version: 1,
        state: "enrollment_revoked",
        reason: "enrollment_revoked",
      },
      submitted: false,
    });
    return true;
  });
});

test("a retained client loads each newly published TLS generation and reports expiry honestly", async (t) => {
  const f = await fixture(t);
  await f.health("healthy");
  const publish = async (id: string) => {
    const directory = join(f.root, "client");
    await writeFile(join(directory, "client.pem"), "certificate-" + id);
    await writeFile(join(directory, "ca.pem"), "trust-" + id);
  };
  await publish("a");
  assert.equal((await f.owner.identity()).cert.toString(), "certificate-a");
  await publish("b");
  assert.equal((await f.owner.identity()).cert.toString(), "certificate-b");
  await f.health("healthy", { expires_at: Date.now() / 1000 - 1 });
  assert.equal((await f.owner.health()).state, "waiting");
});
