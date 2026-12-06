import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { Schema } from "effect";
import {
  IdeaReference,
  ThoughtQuery,
  ThoughtSave,
  ThoughtWorkRow,
  type ThoughtWorkQuery,
} from "@abracode/contracts/visibility/thoughts";
import { decodeSync } from "../decode.ts";
import { sha256 } from "../digest.ts";
import { ensure } from "../domain.ts";
import { sqlEffect, runTransaction, type Row } from "./sqlite.ts";

const ideaTags = Schema.fromJsonString(Schema.Array(Schema.String));

function summary(row: Row) {
  return {
    reference: decodeSync(IdeaReference, row, "Idea reference"),
    snippet: String(row.snippet),
    tags: decodeSync(ideaTags, row.tags, "Idea tags"),
    created_at: String(row.created_at),
    updated_at: String(row.created_at),
  };
}
const columns = "name, wording_hash, substr(content,1,512) AS snippet, tags, created_at";
function requireVersion(reference: IdeaReference, row: Row | undefined): asserts row is Row {
  ensure(row, "IDEA_MISSING", "The selected idea is unavailable.");
  ensure(
    row.wording_hash === reference.wording_hash,
    "IDEA_CHANGED",
    "The selected wording changed. Search again and reselect the idea.",
  );
}

/** Synchronous so the issue writer can verify the source in its existing transaction. */
export function verifyIdeaExcerpt(db: DatabaseSync, reference: IdeaReference, excerpt: string) {
  const row = db
    .prepare("SELECT content, wording_hash FROM ideas WHERE name=?")
    .get(reference.name);
  requireVersion(reference, row);
  ensure(
    String(row.content).includes(excerpt),
    "IDEA_EXCERPT",
    "Reselect the exact wording in Ideas.",
  );
}

export class Ideas {
  constructor(private readonly db: DatabaseSync) {}

  save(input: typeof ThoughtSave.Type) {
    return sqlEffect((at) =>
      runTransaction(this.db, () => {
        const { request_id, content } = decodeSync(ThoughtSave, input, "Idea capture");
        const existing = this.db
          .prepare("SELECT name, wording_hash FROM ideas WHERE request_id=?")
          .get(request_id);
        const digest = sha256(content);
        if (existing) {
          ensure(
            existing.wording_hash === digest,
            "IDEA_CONFLICT",
            "This save request belongs to different wording.",
          );
          return decodeSync(IdeaReference, existing, "Saved idea");
        }
        const reference = { name: "ideas/" + randomUUID(), wording_hash: digest };
        const tags = [
          ...new Set(
            Array.from(content.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu), (match) => match[1]),
          ),
        ];
        this.db
          .prepare(
            "INSERT INTO ideas (name,request_id,content,wording_hash,tags,created_at) VALUES (?,?,?,?,?,?)",
          )
          .run(reference.name, request_id, content, digest, JSON.stringify(tags), at);
        return reference;
      }),
    );
  }

  verifyExcerpt(reference: IdeaReference, excerpt: string) {
    return sqlEffect(() => verifyIdeaExcerpt(this.db, reference, excerpt));
  }

  get(ref: IdeaReference) {
    return sqlEffect(() => {
      const row = this.db
        .prepare(`SELECT ${columns}, content FROM ideas WHERE name=?`)
        .get(ref.name);
      requireVersion(ref, row);
      return { ...summary(row), content: String(row.content) };
    });
  }

  list(input: ThoughtQuery) {
    return sqlEffect(() => {
      const { text, tag, from, until, cursor } = decodeSync(ThoughtQuery, input, "Idea search");
      const conditions: string[] = [];
      const args: string[] = [];
      if (text) {
        conditions.push("instr(content, ?) > 0");
        args.push(text);
      }
      if (tag) {
        conditions.push("EXISTS (SELECT 1 FROM json_each(ideas.tags) WHERE value = ?)");
        args.push(tag);
      }
      for (const [day, operator] of [
        [from, ">="],
        [until, "<"],
      ] as const) {
        if (!day) continue;
        const iso = day + "T00:00:00.000Z";
        const ms = Date.parse(iso);
        ensure(
          Number.isFinite(ms) && new Date(ms).toISOString() === iso,
          "IDEA_QUERY",
          "Choose a valid UTC date.",
        );
        conditions.push("created_at " + operator + " ?");
        args.push(iso);
      }
      ensure(!from || !until || from < until, "IDEA_QUERY", "Choose an end date after the start.");
      const filter = sha256(JSON.stringify([text, tag, from, until]));
      if (cursor) {
        const [fingerprint, name, extra] = cursor.split(".");
        const last = name && this.db.prepare("SELECT created_at FROM ideas WHERE name=?").get(name);
        ensure(
          extra === undefined && fingerprint === filter && last,
          "IDEA_CURSOR",
          "Restart the idea search.",
        );
        conditions.push("(created_at,name) < (?,?)");
        args.push(String(last.created_at), name);
      }
      const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
      const rows = this.db
        .prepare(`SELECT ${columns} FROM ideas${where} ORDER BY created_at DESC,name DESC LIMIT 21`)
        .all(...args);
      const entries = rows.slice(0, 20).map(summary);
      return {
        entries,
        next_cursor: rows.length > 20 ? filter + "." + entries[19]!.reference.name : undefined,
      };
    });
  }

  usedInWork(query: typeof ThoughtWorkQuery.Type) {
    return sqlEffect(() =>
      runTransaction(
        this.db,
        () => {
          requireVersion(
            query,
            this.db.prepare("SELECT wording_hash FROM ideas WHERE name=?").get(query.name),
          );
          const rows = this.db
            .prepare(`SELECT id, title, repository_id,
          json_extract(thought_source_json,'$.reference.wording_hash') AS wording_hash
        FROM issues WHERE json_extract(thought_source_json,'$.reference.name')=?
        ORDER BY id LIMIT 21 OFFSET ?`)
            .all(query.name, query.offset ?? 0);
          return {
            entries: rows
              .slice(0, 20)
              .map((row) => decodeSync(ThoughtWorkRow, row, "Idea work row")),
            next_offset: rows.length > 20 ? (query.offset ?? 0) + 20 : undefined,
          };
        },
        false,
      ),
    );
  }
}
