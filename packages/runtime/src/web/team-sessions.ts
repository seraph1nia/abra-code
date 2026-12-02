import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { closeSync, constants, fstatSync, openSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../digest.ts";

export const sessionLifetime = 30 * 60_000;
export const secret = () => randomBytes(32).toString("base64url");
export interface TeamIdentity {
  issuer: string;
  subject: string;
  name: string;
  groups: string[];
}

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
  constructor(directory: string) {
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
  }
  issue(identity: TeamIdentity) {
    const value = secret();
    const expires = Date.now() + sessionLifetime;
    this.db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
    this.db
      .prepare("INSERT INTO sessions VALUES (?, ?, ?)")
      .run(sha256(value), JSON.stringify(identity), expires);
    return value;
  }
  lookup(value: string) {
    const digest = sha256(value);
    const row = this.db
      .prepare("SELECT identity, expires FROM sessions WHERE digest = ? AND expires > ?")
      .get(digest, Date.now());
    return (
      row && {
        digest,
        identity: JSON.parse(String(row.identity)) as TeamIdentity,
        expires: Number(row.expires),
      }
    );
  }
  revoke(digest: string) {
    this.db.prepare("DELETE FROM sessions WHERE digest = ?").run(digest);
  }
  ticket(session: string, host: string, origin: string) {
    const value = secret();
    this.db.prepare("DELETE FROM preview_grants WHERE expires <= ?").run(Date.now());
    this.db
      .prepare(
        "INSERT INTO preview_grants SELECT ?, digest, ?, ?, 1, MIN(expires, ?) FROM sessions WHERE digest = ? AND expires > ?",
      )
      .run(sha256(value), host, origin, Date.now() + 30_000, session, Date.now());
    return value;
  }
  redeem(ticket: string, host: string, origin: string) {
    const value = secret();
    const row = this.db
      .prepare(`UPDATE preview_grants SET digest = ?, ticket = 0,
      expires = (SELECT expires FROM sessions WHERE digest = preview_grants.session)
      WHERE digest = ? AND host = ? AND origin = ? AND ticket = 1 AND expires > ? RETURNING session`)
      .get(sha256(value), sha256(ticket), host, origin, Date.now());
    return row && value;
  }
  viewer(value: string, host: string) {
    const row = this.db
      .prepare(
        "SELECT g.session, MIN(g.expires,s.expires) AS expires FROM preview_grants g JOIN sessions s ON s.digest=g.session WHERE g.digest = ? AND g.host = ? AND g.ticket = 0 AND MIN(g.expires,s.expires) > ?",
      )
      .get(sha256(value), host, Date.now());
    return row && { session: String(row.session), expires: Number(row.expires) };
  }
  close() {
    this.db.close();
  }
}
