import { retainedExecution } from "../helpers/retained-execution.ts";
import { CampaignGuards } from "../../src/workflow/campaign-guards.ts";
import { CrewError } from "../../src/domain.ts";
import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { Effect } from "effect";
import { join } from "node:path";
import * as Id from "@abracode/contracts/identities";
import { run } from "../effects.ts";
import { fixture } from "../fixtures.ts";
import { campaignInput } from "../helpers/campaign.ts";
import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import { canonicalJSON } from "../../src/presentation/identity.ts";
import { sha256 } from "../../src/digest.ts";
import { oracleDigest } from "../../src/work/campaign.ts";
import { buildCampaignComposite } from "../../src/sandbox/campaign-composite.ts";
import { campaignTaskIdentity, type CheckpointInput } from "../../src/work/campaign-check.ts";
import { actorName } from "../../src/sandbox/task.ts";

test("command checkpoint persistence fences identities, history and cancellation; composite is an immutable parentless artifact", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const repositories = await run(f.records.projects);
  const api = repositories.find((p) => p.id === "api")!,
    frontend = repositories.find((p) => p.id === "frontend")!;
  const definition = campaignInput({
    api: await run(f.git.head(api.path)),
    frontend: await run(f.git.head(frontend.path)),
  });
  const campaign = await run(f.work.campaigns.create(definition));
  // Storage/composition fixture only: these initial sources make no delivered-member claim.
  const vector = await Promise.all(
    campaign.definition.repositories.map(async (source) => ({
      ...source,
      tree: Id.GitTree.make(
        await run(
          f.git.run(repositories.find((p) => p.id === source.repository_id)!.path, [
            "rev-parse",
            source.head + "^{tree}",
          ]),
        ),
      ),
    })),
  );
  const input: typeof CheckpointInput.Type = {
    campaign_id: campaign.id,
    stage_key: "expand",
    definition_digest: Id.ContentHash.make(sha256(canonicalJSON(campaign.definition))),
    oracle_digest: Id.ContentHash.make(oracleDigest(campaign.definition.stages[0]!.oracle)),
    vector,
    members: [],
    combinations: [{ key: "legacy", sources: vector }],
  };
  const path = (op: Id.OperationId) => Id.AbsolutePath.make(join(f.root, "checks", op + ".git"));
  const prepare = (request: string, value = input) =>
    f.work.campaignChecks.prepare(
      campaign.id,
      "expand",
      Id.RequestId.make(request),
      value,
      axFixtureEnvironment,
      path,
    );
  let check = await run(prepare("first"));
  assert.deepEqual(await run(prepare("first")), check);
  await assert.rejects(run(prepare("first", { ...input, members: [vector[0]!] })), {
    code: "REQUEST_REBIND",
  });
  await assert.rejects(run(prepare("second")), { code: "CAMPAIGN_CHECK_BUSY" });
  await assert.rejects(run(f.work.campaignChecks.accept(check, check.input_hash)), {
    code: "CAMPAIGN_CHECK_INCOMPLETE",
  });
  const composite = await run(buildCampaignComposite(f.git, f.records, campaign, check));
  assert.equal(await run(f.git.run(composite.directory, ["rev-list", "--count", "HEAD"])), "1");
  assert.equal(
    await run(f.git.run(composite.directory, ["show", "HEAD:oracle/check.mjs"])),
    definition.stages[0]!.oracle.files[0]!.content.trim(),
  );
  for (const source of vector)
    assert.equal(
      await run(
        f.git.run(composite.directory, ["rev-parse", `HEAD:cases/legacy/${source.repository_id}`]),
      ),
      source.tree,
    );
  check = await run(f.work.campaignChecks.update(check, () => ({ custody: { composite } })));
  assert.deepEqual(await run(buildCampaignComposite(f.git, f.records, campaign, check)), composite);
  const actor = axFixtureTask(actorName(campaignTaskIdentity(check)));
  check = await run(
    f.work.campaignChecks.update(check, () => ({ custody: { state: "active", actor } })),
  );
  await assert.rejects(
    run(
      f.work.campaignChecks.update(check, () => ({
        custody: { actor: axFixtureTask(actor.name) },
      })),
    ),
    { code: "CAMPAIGN_CHECK_IDENTITY" },
  );
  await assert.rejects(
    run(f.work.campaignChecks.update(check, () => ({ custody: { state: "prepared" } }))),
    { code: "CAMPAIGN_CHECK_IDENTITY" },
  );
  check = await run(f.work.campaignChecks.requestStop(check.operation_id));
  check = await run(
    f.work.campaignChecks.update(check, () => ({
      custody: { stop_requested: undefined, state: "retired" },
    })),
  );
  assert.equal(check.custody.stop_requested, true);
  assert.deepEqual(await run(f.work.campaignChecks.requestStop(check.operation_id)), check);
  await assert.rejects(run(f.work.campaignChecks.accept(check, check.input_hash)), {
    code: "CAMPAIGN_CHECK_INCOMPLETE",
  });
  assert.equal((await run(prepare("second"))).generation, 1);
  assert.equal(f.runtime.creates, 0);
  assert.equal(f.runtime.prompts, 0);
});

test("postflight diagnostics retain the first source fault when cleanup later observes revoked clearance", async () => {
  const f = await retainedExecution({
    campaign_source: {
      campaign_id: Id.CampaignId.make("postflight-fixture"),
      member_key: "contract",
      checkpoint: "migrate",
      repository_id: Id.RepositoryId.make("api"),
      head: Id.Commit.make("a".repeat(40)),
      ref: "refs/heads/expand",
      checkpoint_hash: Id.ContentHash.make("b".repeat(64)),
    },
  });
  const guards = new CampaignGuards(f.records, {} as never, {} as never);
  guards.beforePublication = () =>
    Effect.fail(new CrewError("CAMPAIGN_STALE", "The exact predecessor ref moved after preflight"));
  const first = await run(guards.afterPublication(f.execution));
  assert.equal(first.campaign_stale?.code, "CAMPAIGN_STALE");
  guards.beforePublication = () =>
    Effect.fail(new CrewError("CAMPAIGN_CHECK_REQUIRED", "Clearance was revoked"));
  const cleanup = await run(guards.afterPublication(first));
  assert.deepEqual(cleanup.campaign_stale, first.campaign_stale);
  assert.equal(cleanup.revision, first.revision);
  guards.beforePublication = () => Effect.void;
  assert.deepEqual(
    (await run(guards.afterPublication(cleanup))).campaign_stale,
    first.campaign_stale,
  );
});

test("missing stage clearance refuses admission and publication without invalidating valid predecessor checkpoints", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const campaign = await run(f.work.campaigns.create(campaignInput()));
  const issue = campaign.members[1]!.issue_id;
  const retained = await retainedExecution({ issue_id: issue });
  let fault = new CrewError("CAMPAIGN_CHECK_REQUIRED", "The later stage has no accepted check");
  const observations = {
    base: () => Effect.fail(fault),
    assertExecution: () => Effect.fail(fault),
  };
  const guards = new CampaignGuards(f.records, f.work, observations as never);
  const invalidate = vi.spyOn(f.work.campaignChecks, "invalidate");
  t.onTestFinished(() => invalidate.mockRestore());
  for (const effect of [
    guards.admissionBase(issue),
    guards.beforeAdmission(retained.execution),
    guards.beforePublication(retained.execution),
  ])
    await assert.rejects(run(effect), { code: "CAMPAIGN_CHECK_REQUIRED" });
  assert.equal(invalidate.mock.calls.length, 0);
  fault = new CrewError("CAMPAIGN_STALE", "A preserved source ref moved");
  await assert.rejects(run(guards.admissionBase(issue)), { code: "CAMPAIGN_STALE" });
  assert.deepEqual(
    invalidate.mock.calls.map((call) => call[1]),
    ["expand", "migrate"],
  );
});
