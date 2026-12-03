import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { closeSync, constants, fstatSync, openSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../digest.ts";
import { Schema } from "effect";

const opaqueToken = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{43}$/));
export const SessionToken = opaqueToken.pipe(Schema.brand("abracode/TeamSessionToken"));
export type SessionToken = typeof SessionToken.Type;
export const SessionDigest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)).pipe(
  Schema.brand("abracode/TeamSessionDigest"),
);
export type SessionDigest = typeof SessionDigest.Type;
export const PreviewTicket = opaqueToken.pipe(Schema.brand("abracode/PreviewTicket"));
export type PreviewTicket = typeof PreviewTicket.Type;
export const PreviewViewerToken = opaqueToken.pipe(Schema.brand("abracode/PreviewViewerToken"));
export type PreviewViewerToken = typeof PreviewViewerToken.Type;

export const sessionLifetime = 30 * 60_000;
export const secret = () => randomBytes(32).toString("base64url");
export const TeamIdentity = Schema.Struct({
  issuer: Schema.NonEmptyString,
  subject: Schema.NonEmptyString,
  name: Schema.String,
  groups: Schema.Array(Schema.String),
});
export type TeamIdentity = typeof TeamIdentity.Type;
const decodeIdentity = Schema.decodeUnknownSync(Schema.fromJsonString(TeamIdentity));
const expiry = Schema.Number.check(
  Schema.isFinite(),
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(0),
);
const sessionRow = Schema.Struct({ identity: Schema.String, expires: expiry });
const viewerRow = Schema.Struct({ session: SessionDigest, expires: expiry });

export function cookieValue(header: string | undefined, name: string) {
  const values = (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + "="));
  return values.length === 1 ? values[0]!.slice(name.length + 1) : undefined;
}

/** One private database per team. Foreign keys revoke every derived preview grant. */
export class TeamSessions {
  readonly db: DatabaseSync;
  constructor(
    directory: string,
    private readonly nowMillis: () => number = Date.now,
  ) {
    const file = join(directory, "sessions.sqlite");
    const fd = openSync(file, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600);
    try {
      const st = fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || (st.mode & 0o077) !== 0)
        throw Error("Session storage must be a private regular file");
    } finally {
      closeSync(fd);
    }
    this.db = new DatabaseSync(file);
    try {
      this.db.exec(`
      PRAGMA busy_timeout=2000;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS sessions (
        digest TEXT PRIMARY KEY, identity TEXT NOT NULL, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS preview_grants (
        digest TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
        host TEXT NOT NULL, origin TEXT NOT NULL, ticket INTEGER NOT NULL, expires INTEGER NOT NULL
      );
      `);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  issue(identity: TeamIdentity) {
    const value = SessionToken.make(secret());
    const now = this.nowMillis();
    const expires = now + sessionLifetime;
    this.db.prepare("DELETE FROM sessions WHERE expires <= ?").run(now);
    this.db
      .prepare("INSERT INTO sessions VALUES (?, ?, ?)")
      .run(sha256(value), JSON.stringify(identity), expires);
    return value;
  }
  lookup(value: SessionToken) {
    const digest = SessionDigest.make(sha256(value));
    const row = this.db
      .prepare("SELECT identity, expires FROM sessions WHERE digest = ? AND expires > ?")
      .get(digest, this.nowMillis());
    if (!row) return undefined;
    try {
      const { identity, expires } = Schema.decodeUnknownSync(sessionRow)(row);
      return { digest, identity: decodeIdentity(identity), expires };
    } catch {
      this.revoke(digest);
      return undefined;
    }
  }
  revoke(digest: SessionDigest) {
    this.db.prepare("DELETE FROM sessions WHERE digest = ?").run(digest);
  }
  ticket(session: SessionDigest, host: string, origin: string) {
    const value = PreviewTicket.make(secret());
    const now = this.nowMillis();
    this.db.prepare("DELETE FROM preview_grants WHERE expires <= ?").run(now);
    this.db
      .prepare(
        "INSERT INTO preview_grants SELECT ?, digest, ?, ?, 1, MIN(expires, ?) FROM sessions WHERE digest = ? AND expires > ?",
      )
      .run(sha256(value), host, origin, now + 30_000, session, now);
    return value;
  }
  redeem(ticket: PreviewTicket, host: string, origin: string) {
    const value = PreviewViewerToken.make(secret());
    const row = this.db
      .prepare(`UPDATE preview_grants SET digest = ?, ticket = 0,
      expires = (SELECT expires FROM sessions WHERE digest = preview_grants.session)
      WHERE digest = ? AND host = ? AND origin = ? AND ticket = 1 AND expires > ? RETURNING session`)
      .get(sha256(value), sha256(ticket), host, origin, this.nowMillis());
    return row && value;
  }
  viewer(value: PreviewViewerToken, host: string) {
    const row = this.db
      .prepare(
        "SELECT g.session, MIN(g.expires,s.expires) AS expires FROM preview_grants g JOIN sessions s ON s.digest=g.session WHERE g.digest = ? AND g.host = ? AND g.ticket = 0 AND MIN(g.expires,s.expires) > ?",
      )
      .get(sha256(value), host, this.nowMillis());
    if (!row) return undefined;
    try {
      return Schema.decodeUnknownSync(viewerRow)(row);
    } catch {
      return undefined;
    }
  }
  close() {
    this.db.close();
  }
  remainingMillis(expires: number) {
    return Math.max(0, expires - this.nowMillis());
  }
}
