import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../../src/storage/lock.ts";
import { CredentialManager, type CredentialIssuer } from "../../src/sandbox/credential-renewal.ts";
import {
  CredentialError,
  type Candidate,
  type CredentialEnrollment,
} from "../../src/sandbox/credential-material.ts";

export function fixtureToken(principal: string, audience: string, now: number) {
  return Buffer.from(
    "header." +
      Buffer.from(
        JSON.stringify({
          sub: principal,
          aud: [audience],
          iss: "https://fixture.invalid",
          iat: Math.floor(now),
          exp: Math.floor(now + 7200),
        }),
      ).toString("base64url") +
      ".fixture",
  );
}
export class FixtureCredentialIssuer implements CredentialIssuer {
  failure?: string;
  override: Partial<Candidate> = {};
  constructor(
    readonly root: string,
    readonly clock: () => number,
  ) {}
  async verify() {
    if (this.failure) throw new CredentialError(this.failure);
  }
  async issue(e: CredentialEnrollment): Promise<Candidate> {
    const count = join(this.root, "count");
    const before = await readFile(count, "utf8").catch(() => "0");
    await writeFile(count, String(Number(before) + 1));
    await this.verify();
    return {
      "client.pem": await readFile(join(this.root, "client.pem")),
      "ca.pem": await readFile(join(this.root, "ca.pem")),
      "kube.token": fixtureToken(e.principal, "kube", this.clock()),
      "api.token": fixtureToken(e.principal, "api.ate-system.svc", this.clock()),
      "connection.json": Buffer.from(
        JSON.stringify({
          clusters: [
            {
              cluster: {
                server: "https://127.0.0.1:12345",
                "certificate-authority-data": "fixture",
                "proxy-url": "private-admin-secret",
              },
            },
          ],
          users: [{ user: { "client-key-data": "private-admin-secret" } }],
        }),
      ),
      ...this.override,
    };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, state, root] = process.argv.slice(2);
  if (mode === "ensure") {
    const health = await new CredentialManager(
      state,
      new FixtureCredentialIssuer(root, () => Date.now() / 1000),
    ).ensure();
    if (health.state !== "healthy") throw Error(health.state);
  } else if (mode === "hold") {
    await Effect.runPromise(
      new FileLocks(AbsolutePath.make(join(state, "client"))).with(
        LockKey.make("credentials"),
        () =>
          Effect.gen(function* () {
            console.log("locked");
            return yield* Effect.never;
          }),
      ),
    );
  } else throw Error("Unknown fixture mode");
}
