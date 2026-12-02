import { generateKeyPairSync, sign } from "node:crypto";
import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import * as oidc from "openid-client";
import { BrowserLogin, discoverIssuer } from "../../src/web/team-auth.ts";

const issuer = "https://issuer.example.test",
  callback = "http://web.abra.localhost:4097/auth/callback";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
function provider() {
  const config = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: issuer + "/authorize",
      token_endpoint: issuer + "/token",
      jwks_uri: issuer + "/keys",
    },
    "abra",
    { client_secret: "test", [oidc.clockTolerance]: 0 },
  );
  let authorization: URL;
  let overrides: Record<string, unknown> = {};
  let badSignature = false;
  config[oidc.customFetch] = async (address, options) => {
    if (address === issuer + "/keys")
      return Response.json({
        keys: [{ ...keys.publicKey.export({ format: "jwk" }), alg: "RS256", kid: "one" }],
      });
    assert.ok(options.body instanceof URLSearchParams || typeof options.body === "string");
    const body = new URLSearchParams(options.body);
    const challenge = await oidc.calculatePKCECodeChallenge(body.get("code_verifier")!);
    if (challenge !== authorization.searchParams.get("code_challenge"))
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    assert.equal(body.get("redirect_uri"), callback);
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: issuer,
      aud: "abra",
      sub: "alice",
      iat: now,
      exp: now + 60,
      nonce: authorization.searchParams.get("nonce"),
      groups: ["Payments"],
      ...overrides,
    };
    const payload = encode({ alg: "RS256", kid: "one" }) + "." + encode(claims);
    const sig = sign(
      "RSA-SHA256",
      Buffer.from(payload),
      badSignature ? other.privateKey : keys.privateKey,
    );
    return Response.json({
      id_token: payload + "." + sig.toString("base64url"),
      token_type: "bearer",
      access_token: "provider-only",
    });
  };
  oidc.enableNonRepudiationChecks(config);
  const login = new BrowserLogin(config, callback);
  const start = async () => {
    const txn = await login.start();
    authorization = new URL(txn.url);
    const url = new URL(callback);
    url.searchParams.set("state", authorization.searchParams.get("state")!);
    url.searchParams.set("code", "one");
    return { browser: txn.browser, url, authorization };
  };
  return {
    login,
    start,
    claims: (v: Record<string, unknown>) => {
      overrides = v;
    },
    corrupt: () => {
      badSignature = true;
    },
  };
}
test("browser-bound code exchange checks PKCE, state, nonce and signed claims", async () => {
  for (const failure of [
    "valid",
    "browser",
    "state",
    "replay",
    "verifier",
    "nonce",
    "issuer",
    "audience",
    "expiry",
    "signature",
    "groups",
    "missing",
  ]) {
    const p = provider(),
      { browser, url, authorization } = await p.start();
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    if (failure === "valid" || failure === "replay") {
      const identity = await p.login.finish(browser, url);
      assert.deepEqual(identity, { issuer, subject: "alice", name: "alice", groups: ["Payments"] });
      if (failure === "valid") continue;
    }
    if (failure === "state") url.searchParams.set("state", "incorrect");
    if (failure === "verifier") authorization.searchParams.set("code_challenge", "incorrect");
    if (failure === "nonce") p.claims({ nonce: "wrong" });
    if (failure === "issuer") p.claims({ iss: "https://another.test" });
    if (failure === "audience") p.claims({ aud: "another-client" });
    if (failure === "expiry") p.claims({ exp: Math.floor(Date.now() / 1000) - 1 });
    if (failure === "groups") p.claims({ groups: "Payments" });
    if (failure === "signature") p.corrupt();
    await assert.rejects(
      p.login.finish(
        failure === "browser"
          ? (await p.login.start()).browser
          : failure === "missing"
            ? ""
            : browser,
        url,
      ),
      failure,
    );
  }
  await assert.rejects(discoverIssuer("http://remote.test", "abra", "unused"), /HTTPS/);
});

test("login transactions expire five minutes after initiation", async () => {
  const p = provider();
  const { browser, url } = await p.start();
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300_001);
  try {
    await assert.rejects(p.login.finish(browser, url), /Invalid login transaction/);
  } finally {
    clock.mockRestore();
  }
});
