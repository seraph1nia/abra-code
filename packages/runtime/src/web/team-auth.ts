import * as oidc from "openid-client";
import { sha256 } from "../digest.ts";
import { secret, TeamIdentity } from "./team-sessions.ts";
import { Schema } from "effect";

const claimsProjection = Schema.Struct({
  iss: Schema.NonEmptyString,
  sub: Schema.NonEmptyString,
  groups: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
});

export const demoIssuer = "http://dex.localhost:5556/dex";
export const callbackPath = "/auth/callback";

export async function discoverIssuer(issuer: string, clientId: string, clientSecret: string) {
  const url = new URL(issuer);
  const local = issuer === demoIssuer;
  if (
    (!local && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("Expected an HTTPS issuer or the loopback Dex pilot");
  const config = await oidc.discovery(
    url,
    clientId,
    { client_secret: clientSecret, [oidc.clockTolerance]: 0 },
    oidc.ClientSecretBasic(clientSecret),
    {
      execute: local
        ? [oidc.allowInsecureRequests, oidc.enableNonRepudiationChecks]
        : [oidc.enableNonRepudiationChecks],
      [oidc.customFetch]: (address, options) => {
        const target = new URL(address);
        if (target.protocol !== "https:" && !(local && target.origin === url.origin))
          throw Error("Invalid OIDC endpoint");
        return fetch(address, { ...options, redirect: "error" } as RequestInit);
      },
    },
  );
  const auth = new URL(config.serverMetadata().authorization_endpoint ?? "");
  if (auth.protocol !== "https:" && !(local && auth.origin === url.origin))
    throw Error("Invalid authorization endpoint");
  return config;
}

export class BrowserLogin {
  private readonly pending = new Map<
    string,
    { state: string; verifier: string; nonce: string; expires: number }
  >();
  constructor(
    private readonly client: oidc.Configuration,
    private readonly callback: string,
    private readonly nowMillis: () => number = Date.now,
  ) {}
  async start() {
    const now = this.nowMillis();
    for (const [key, txn] of this.pending) if (txn.expires <= now) this.pending.delete(key);
    if (this.pending.size >= 1024) throw Error("Too many pending logins");
    const browser = secret();
    const txn = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      verifier: oidc.randomPKCECodeVerifier(),
      expires: now + 5 * 60_000,
    };
    const url = oidc.buildAuthorizationUrl(this.client, {
      redirect_uri: this.callback,
      scope: "openid profile email groups",
      state: txn.state,
      nonce: txn.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(txn.verifier),
      code_challenge_method: "S256",
      response_type: "code",
    });
    this.pending.set(sha256(browser), txn);
    return { browser, url: url.href };
  }
  async finish(browser: string, url: URL): Promise<TeamIdentity> {
    const key = sha256(browser);
    const txn = this.pending.get(key);
    if (
      !txn ||
      txn.expires <= this.nowMillis() ||
      url.origin + url.pathname !== this.callback ||
      url.searchParams.get("state") !== txn.state
    )
      throw Error("Invalid login transaction");
    this.pending.delete(key);
    const tokens = await oidc.authorizationCodeGrant(this.client, url, {
      expectedState: txn.state,
      expectedNonce: txn.nonce,
      pkceCodeVerifier: txn.verifier,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    const verified = Schema.decodeUnknownSync(claimsProjection)(claims);
    const groups = verified.groups ?? [];
    const name = [claims?.name, claims?.email, claims?.preferred_username].find(
      (s): s is string => typeof s === "string" && s.length > 0,
    );
    return {
      issuer: verified.iss,
      subject: verified.sub,
      name: name ?? verified.sub,
      groups,
    };
  }
}
