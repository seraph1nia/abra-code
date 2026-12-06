import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { workDatabase } from "../helpers/work-database.ts";
import { campaignInput } from "../helpers/campaign.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import { canonicalJSON } from "../../src/presentation/identity.ts";
import { sha256 } from "../../src/digest.ts";
import { oracleDigest } from "../../src/work/campaign.ts";
import { run } from "../effects.ts";

test("work reset preserves uncertain campaign custody and clears only an explicitly selected safe graph", async (t) => {
  const f = await workDatabase(t);
  const native = join(f.root, "native.sqlite");
  const db = new DatabaseSync(native);
  t.onTestFinished(() => db.close());
  db.exec("CREATE TABLE kv(key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  db.prepare("INSERT INTO kv VALUES (?,?)").run(
    "unrelated-private-state",
    JSON.stringify({ keep: true }),
  );
  const command = (...extra: string[]) =>
    promisify(execFile)(resolve("node_modules/.bin/tsx"), [
      resolve("packages/runtime/src/cli/reset-work.mts"),
      "--home",
      f.root,
      "--graph",
      f.path,
      "--native",
      native,
      ...extra,
    ]);
  const create = async () => {
    const campaign = await run(f.graph.campaigns.create(campaignInput()));
    const vector = campaign.definition.repositories.map((r) => ({
      ...r,
      tree: Id.GitTree.make("c".repeat(40)),
    }));
    const check = await run(
      f.graph.campaignChecks.prepare(
        campaign.id,
        "expand",
        Id.RequestId.make("reset-fixture"),
        {
          campaign_id: campaign.id,
          stage_key: "expand",
          definition_digest: Id.ContentHash.make(sha256(canonicalJSON(campaign.definition))),
          oracle_digest: Id.ContentHash.make(oracleDigest(campaign.definition.stages[0]!.oracle)),
          vector,
          members: [],
          combinations: [{ key: "legacy", sources: vector }],
        },
        axFixtureEnvironment,
        (op) => Id.AbsolutePath.make(join(f.root, ".abracode/campaigns", op + ".git")),
      ),
    );
    return { campaign, check };
  };
  const idea = await run(
    f.graph.ideas.save({ request_id: Id.RequestId.make("reset-idea"), content: "Keep this idea." }),
  );
  await create();
  await command();
  assert.equal((await run(f.graph.list)).length, 2);
  await command("--apply");
  assert.equal((await run(f.graph.list)).length, 0);
  assert.equal((await run(f.graph.ideas.get(idea))).content, "Keep this idea.");
  assert.equal(
    JSON.parse(
      String(db.prepare("SELECT value FROM kv WHERE key=?").get("unrelated-private-state")!.value),
    ).keep,
    true,
  );
  const second = await create();
  await run(
    f.graph.campaignChecks.update(second.check, () => ({ custody: { state: "provisioning" } })),
  );
  await assert.rejects(command("--apply"), /provisioning is uncertain/);
  assert.equal((await run(f.graph.list)).length, 2);
  assert.equal(
    (await run(f.graph.campaignChecks.get(second.check.operation_id))).custody.state,
    "provisioning",
  );
});
