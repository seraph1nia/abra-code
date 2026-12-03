import { Effect, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse as Response } from "effect/http";
import { NodeHttpServerRequest } from "@effect/platform-node";
import { sha256 } from "../digest.ts";
import { BrowserLogin, callbackPath } from "./team-auth.ts";
import { cookieValue, sessionLifetime, SessionToken, TeamSessions } from "./team-sessions.ts";
import type { WebBackend } from "./contracts.ts";

export interface TeamWorkspace {
  name: string;
  group: string;
  backend: WebBackend;
  sessions: TeamSessions;
}
const sessionCookie = "__Host-abra-session";
const transactionCookie = "__Host-abra-login";
const cookie = (
  response: Response.HttpServerResponse,
  name: string,
  value: string,
  maxAge: number,
) =>
  Response.setCookieUnsafe(response, name, value, {
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge,
  } as const);
const denied = () => Response.text("Sign-in failed. Return to Abra to try again.", { status: 403 });
const signedOut = () =>
  Response.html(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to Abra</title><style>body{margin:0;min-height:100dvh;display:grid;place-items:center;font:1rem system-ui;color:#22252a;background:#fafafa}main{padding:2rem}h1{font-size:2rem}a{display:inline-block;padding:.7rem 1rem;background:#22252a;color:white;border-radius:.5rem;text-decoration:none}</style><main><h1>AbraCode</h1><a href="/auth/login">Sign in with Dex</a></main></html>`,
  );
const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export class TeamAccess {
  private readonly active = new Map<string, Set<() => void>>();
  constructor(
    readonly teams: TeamWorkspace[],
    private readonly login: Pick<BrowserLogin, "start" | "finish">,
  ) {
    if (
      new Set(teams.map((t) => t.name)).size !== teams.length ||
      new Set(teams.map((t) => t.group)).size !== teams.length ||
      new Set(teams.map((t) => t.backend.sessionID)).size !== teams.length
    )
      throw Error("Duplicate team, group or management session");
  }
  session(header: string | undefined) {
    const value = cookieValue(header, sessionCookie);
    if (!Schema.is(SessionToken)(value)) return;
    for (const team of this.teams) {
      const row = team.sessions.lookup(value);
      if (row) return { ...row, team, tag: sha256("document:" + row.digest) };
    }
    return;
  }
  observe(
    session: NonNullable<ReturnType<TeamAccess["session"]>>,
    request: HttpServerRequest.HttpServerRequest,
  ) {
    const response = NodeHttpServerRequest.toServerResponse(request);
    const close = () => response.destroy();
    const active = this.active.get(session.digest) ?? new Set<() => void>();
    this.active.set(session.digest, active);
    active.add(close);
    const timer = setTimeout(close, session.team.sessions.remainingMillis(session.expires));
    response.once("close", () => {
      clearTimeout(timer);
      active.delete(close);
      if (!active.size) this.active.delete(session.digest);
    });
  }
  revoke(session: NonNullable<ReturnType<TeamAccess["session"]>>) {
    session.team.sessions.revoke(session.digest);
    for (const close of this.active.get(session.digest) ?? []) close();
  }
  route(request: HttpServerRequest.HttpServerRequest, url: URL) {
    return Effect.gen({ self: this }, function* () {
      const session = this.session(request.headers.cookie);
      if (url.pathname === "/auth/login" && request.method === "GET") {
        const start = yield* Effect.tryPromise(() => this.login.start()).pipe(Effect.option);
        if (start._tag === "None") return denied();
        return cookie(
          Response.redirect(start.value.url),
          transactionCookie,
          start.value.browser,
          300_000,
        );
      }
      if (url.pathname === callbackPath && request.method === "GET") {
        const browser = cookieValue(request.headers.cookie, transactionCookie);
        if (!browser) return denied();
        const identity = yield* Effect.tryPromise(() => this.login.finish(browser, url)).pipe(
          Effect.option,
        );
        const clear = (response: Response.HttpServerResponse) =>
          cookie(response, transactionCookie, "", 0);
        if (identity._tag === "None") return clear(denied());
        const teams = this.teams.filter((t) => identity.value.groups.includes(t.group));
        if (session) this.revoke(session);
        if (teams.length !== 1)
          return clear(
            cookie(
              Response.text("This account does not belong to one configured workspace.", {
                status: 403,
              }),
              sessionCookie,
              "",
              0,
            ),
          );
        const value = teams[0]!.sessions.issue(identity.value);
        // Commit a document at the verified origin before the next navigation. A 302
        // chain retains the provider's cross-site fetch metadata on the landing GET.
        return clear(
          cookie(
            Response.html(
              '<!doctype html><title>Signed in</title><script src="/assets/team-return.js"></script><a href="/">Continue to Abra</a>',
            ),
            sessionCookie,
            value,
            sessionLifetime,
          ),
        );
      }
      if (url.pathname === "/auth/session" && request.method === "GET")
        return Response.jsonUnsafe(
          session
            ? {
                name: session.identity.name,
                team: session.team.name,
                expires: session.expires,
                tag: session.tag,
              }
            : null,
        );
      if (url.pathname === "/auth/logout" && request.method === "POST") {
        if (session && request.headers["x-abra-document"] !== session.tag)
          return Response.empty({ status: 401 });
        if (session) this.revoke(session);
        return cookie(Response.redirect("/", { status: 303 }), sessionCookie, "", 0);
      }
      if (url.pathname.startsWith("/auth/")) return Response.empty({ status: 404 });
      if (!session)
        return request.method === "GET" && !/^\/(?:api|assets|catalog)(?:\/|$)/.test(url.pathname)
          ? signedOut()
          : Response.empty({ status: 401 });
      const tag = request.headers["x-abra-document"];
      if ((tag !== undefined || request.method === "POST") && tag !== session.tag)
        return Response.empty({ status: 401 });
      return session;
    });
  }
}

export function teamDocument(
  html: string,
  session: NonNullable<ReturnType<TeamAccess["session"]>>,
) {
  return html
    .replace(
      "<head>",
      `<head><meta name="abra-session" content="${session.tag}" data-expires="${session.expires}"><script src="/assets/team-session.js"></script>`,
    )
    .replace(
      "<body>",
      () =>
        `<body><header class="team-account" aria-label="Signed-in account"><span>${escapeHtml(session.identity.name)} · ${escapeHtml(session.team.name)}</span> <form method="post" action="/auth/logout"><button type="submit">Sign out</button></form></header>`,
    );
}
