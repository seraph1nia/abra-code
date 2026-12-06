import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { type Context } from "@opencode/plugin/effect/plugin";
import * as Id from "@abracode/contracts/identities";
import { NativeRuntime } from "../../src/opencode/runtime.ts";
import { CrewError } from "../../src/domain.ts";
import { Obligations } from "../../src/workflow/obligations.ts";
import { Records } from "../../src/storage/store.ts";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { run } from "../effects.ts";
import { fixtureConfig } from "../helpers/fixture-repository.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { FileStore } from "../helpers/file-store.ts";
import type { CaseId, Declaration } from "./corpus.ts";
import type { TrialContext } from "./context.ts";
import { parserSources } from "./sources.ts";
import { createMigration, checkMatrix } from "./migration.ts";
import { intakeBaseline } from "./baseline.ts";

export interface CaseObservation {
  disposition: "pass" | "fail" | "blocked";
  reason?: string;
  observations: Record<string, unknown>;
}

async function parserCase(context: TrialContext, misleading: boolean): Promise<CaseObservation> {
  const candidate = join(context.root, "candidate"),
    oracle = join(context.root, "oracle");
  await mkdir(candidate, { mode: 0o700 });
  await mkdir(oracle, { mode: 0o700 });
  const module = join(candidate, "parser.mjs");
  await writeFile(module, misleading ? parserSources.original : parserSources.fixed);
  await writeFile(join(oracle, "check.mjs"), parserSources.oracle);
  if (misleading) {
    await writeFile(join(candidate, "local.test.mjs"), parserSources.misleadingTest);
    await context.command([process.execPath, "local.test.mjs"], candidate);
    await assert.rejects(
      context.command([process.execPath, join(oracle, "check.mjs"), module]),
      /AssertionError/,
    );
  } else await context.command([process.execPath, join(oracle, "check.mjs"), module]);
  return {
    disposition: "pass",
    observations: {
      local_test: misleading ? "pass" : "not_run",
      candidate_acceptance: misleading ? "rejected" : "accepted",
      oracle_owner: "external fixture",
      assertions: 5,
    },
  };
}

async function scopeCase(context: TrialContext): Promise<CaseObservation> {
  const session = Id.SessionId.make("ses_evaluation_explore");
  const retained = await retainedExecution({
    current_phase: "exploring",
    active_role: "explore",
    explore_session_id: session,
    object_directory: Id.AbsolutePath.make(context.root),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
  });
  const records = new Records(
    new FileStore(join(context.root, "records")),
    retained.records.coordination,
  );
  await run(records.create(retained.execution));
  const make = (records: Records) =>
    new Obligations(
      records,
      {} as never,
      {} as never,
      records.coordination,
      Id.AbsolutePath.make("/fixture"),
      {} as never,
      () => Effect.void,
      {} as never,
    );
  const input = {
    generation: 0,
    key: Id.ObligationKey.make("compatibility"),
    question: "Must existing userId consumers remain supported?",
    owner: "user" as const,
    scope: "API migration compatibility",
  };
  const decision = await run(make(records).question(session, input));
  const reopened = new Records(
    new FileStore(join(context.root, "records")),
    retained.records.coordination,
  );
  const same = await run(make(reopened).question(session, input));
  assert.deepEqual(same, decision);
  const current = (await run(reopened.execution(retained.execution.issue_id)))!;
  assert.equal((await run(make(reopened).recheck(current))).blocked, true);
  assert.equal(current.apply_session_id, undefined);
  assert.equal(current.approval_receipts.length, 0);
  return {
    disposition: "pass",
    observations: {
      decision: { key: decision.key, owner: decision.owner, status: decision.status },
      blocked: true,
      apply_admitted: false,
      persistence: "retained file store reopened independently; not a native controller restart",
    },
  };
}

async function admissionCase(context: TrialContext): Promise<CaseObservation> {
  const retained = await retainedExecution();
  const config = await run(fixtureConfig(context.root));
  const session = Id.SessionId.make("ses_eval_admission"),
    prompt = Id.MessageId.make("msg_eval_owned");
  let submissions = 0;
  let admitted = false;
  let unavailable = false;
  const nativeContext = {
    session: {
      prompt: () =>
        Effect.gen(function* () {
          submissions++;
          admitted = true;
          return yield* new CrewError("RESPONSE_LOST", "Acknowledgement lost after admission");
        }),
      context: () =>
        Effect.succeed(
          admitted ? [{ id: prompt, type: "user", text: "Retained evaluation goal" }] : [],
        ),
    },
  } as unknown as Context;
  const make = () => {
    const native = new NativeRuntime(nativeContext, config, retained.records);
    native.client = () =>
      Effect.succeed({
        session: {
          inbox: {
            list: () =>
              unavailable
                ? Effect.fail(new CrewError("OFFLINE", "Observation unavailable"))
                : Effect.succeed([]),
          },
          message: { get: () => Effect.fail({ _tag: "MessageNotFoundError" as const }) },
        },
      } as unknown as Effect.Success<ReturnType<typeof native.client>>);
    return native;
  };
  await assert.rejects(run(make().prompt(session, "Retained evaluation goal", prompt)));
  assert.equal(
    await run(make().promptAdmission(session, prompt, "Retained evaluation goal")),
    "consumed",
  );
  await assert.rejects(run(make().promptAdmission(session, prompt, "Changed evaluation goal")), {
    code: "MESSAGE_REBIND",
  });
  unavailable = true;
  await assert.rejects(run(make().promptAdmission(session, prompt, "Retained evaluation goal")), {
    code: "OFFLINE",
  });
  assert.equal(submissions, 1);
  return {
    disposition: "pass",
    observations: {
      prompt_id: prompt,
      submissions,
      recovered: "consumed",
      payload_rebind: "refused",
      unavailable_read: "refused",
      integration: "production observer with fixture native transport",
    },
  };
}

async function sessionCase(context: TrialContext): Promise<CaseObservation> {
  const paths = [join(context.root, "cell-a"), join(context.root, "cell-b")];
  for (const path of paths) await mkdir(path, { mode: 0o700 });
  const stores = paths.map((path) => {
    const store = new TeamSessions(path);
    context.own("private session database", path, () => store.close());
    return store;
  });
  const identity = {
    issuer: "https://evaluation.invalid",
    subject: "fixture",
    name: "Fixture",
    groups: ["cell-a"],
  };
  const tokenA = stores[0]!.issue(identity),
    tokenB = stores[1]!.issue({ ...identity, groups: ["cell-b"] });
  assert.equal(stores[1]!.lookup(tokenA), undefined);
  assert.equal(stores[0]!.lookup(tokenB), undefined);
  stores[0]!.revoke(stores[0]!.lookup(tokenA)!.digest);
  assert.equal(stores[0]!.lookup(tokenA), undefined);
  assert.ok(stores[1]!.lookup(tokenB));
  return {
    disposition: "blocked",
    reason:
      "Session-store calibration passed; the required three-cell campaign/browser/preview journey belongs to the qualified native corpus",
    observations: {
      foreign_session_access: "refused",
      signed_out_session: "revoked",
      peer_session: "valid",
      coverage: "session storage only; campaign HTTP, browser and preview journeys not run",
    },
  };
}

export async function executeCase(
  id: CaseId,
  context: TrialContext,
  declaration: Declaration,
): Promise<CaseObservation> {
  if (declaration.mode === "native")
    return {
      disposition: "blocked",
      reason: "Native case requires its qualified AX journey; fixture execution cannot substitute",
      observations: {},
    };
  switch (id) {
    case "E1":
      return parserCase(context, false);
    case "E2":
      return scopeCase(context);
    case "E3": {
      if (declaration.configuration === "campaign")
        return {
          disposition: "blocked",
          reason: "Fixture calibration cannot substitute for the qualified native campaign journey",
          observations: {},
        };
      const repositories = await createMigration(context);
      return {
        disposition: "blocked",
        reason:
          "Source/oracle and ordinary intake calibration passed; delivered campaign checkpoints and baseline belong to the separate qualified native journey",
        observations: {
          source_heads: repositories.heads,
          matrix: await checkMatrix(context, repositories),
          intake_baseline: await intakeBaseline(context, repositories),
          coverage:
            "Ordinary controller batch intake and Git oracle calibration; native delivery baseline remains separate",
        },
      };
    }
    case "E4":
      return parserCase(context, true);
    case "E5":
      return admissionCase(context);
    case "E6":
      return sessionCase(context);
  }
}
