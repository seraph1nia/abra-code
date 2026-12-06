import type { DatabaseSync } from "node:sqlite";

/** Definitions and evidence only. Ordinary issues remain the work-state authority. */
export function migrateCampaignSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE campaigns (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL UNIQUE,
      request_input TEXT NOT NULL
    );
    CREATE TABLE campaign_stages (
      campaign_id TEXT NOT NULL REFERENCES campaigns(id),
      stage_key TEXT NOT NULL,
      ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 2),
      definition_json TEXT NOT NULL,
      accepted_operation_id TEXT REFERENCES campaign_checks(operation_id),
      PRIMARY KEY(campaign_id, stage_key),
      UNIQUE(campaign_id, ordinal)
    );
    CREATE TABLE campaign_members (
      campaign_id TEXT NOT NULL,
      stage_key TEXT NOT NULL,
      member_key TEXT NOT NULL,
      issue_id TEXT NOT NULL UNIQUE REFERENCES issues(id),
      source_json TEXT NOT NULL,
      PRIMARY KEY(campaign_id, member_key),
      FOREIGN KEY(campaign_id, stage_key) REFERENCES campaign_stages(campaign_id, stage_key)
    );
    CREATE TABLE campaign_checks (
      operation_id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      stage_key TEXT NOT NULL,
      generation INTEGER NOT NULL CHECK(generation >= 0),
      input_hash TEXT NOT NULL,
      input_json TEXT NOT NULL,
      custody_json TEXT NOT NULL,
      result_json TEXT,
      FOREIGN KEY(campaign_id, stage_key) REFERENCES campaign_stages(campaign_id, stage_key),
      UNIQUE(campaign_id, stage_key, generation)
    );
    CREATE INDEX campaign_checks_stage ON campaign_checks(campaign_id, stage_key, generation);
    CREATE TABLE campaign_events (
      sequence INTEGER PRIMARY KEY,
      campaign_id TEXT NOT NULL REFERENCES campaigns(id),
      kind TEXT NOT NULL,
      detail_json TEXT NOT NULL
    );
  `);
}
