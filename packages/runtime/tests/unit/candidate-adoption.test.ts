import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { git, temporaryGit, sourceBundle } from "@abracode/agents/git-transfer";
import { checkoutSource, candidateBundle } from "@abracode/agents/sandbox-git";
import { adoptCandidate } from "../../src/sandbox/adoption.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";

test("typed candidate adoption retains exact objects once and refuses foreign bindings before importing", async () => {
  await temporaryGit(async (root) => {
    const seed = join(root, "seed"),
      objects = join(root, "objects.git"),
      writer = join(root, "writer");
    await Promise.all([mkdir(seed), mkdir(objects), mkdir(writer)]);
    await git(seed, "init", "-q");
    await writeFile(join(seed, "source.txt"), "before\n");
    await git(seed, "add", ".");
    await git(
      seed,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-qm",
      "Base",
    );
    const base = Id.Commit.make(await git(seed, "rev-parse", "HEAD"));
    await git(objects, "init", "--bare", "-q");
    await git(objects, "fetch", "--no-tags", seed, base);
    await checkoutSource(writer, base, await sourceBundle(objects, base));
    assert.equal(await git(writer, "remote"), "");
    await assert.rejects(candidateBundle(writer, base), /unchanged base/);
    await writeFile(join(writer, "source.txt"), "locally committed\n");
    await git(writer, "add", "source.txt");
    await git(writer, "commit", "-qm", "Worker checkpoint");
    const localCommit = await git(writer, "rev-parse", "HEAD");
    await writeFile(join(writer, "source.txt"), "after\n");
    await writeFile(join(writer, "proof.txt"), "remaining untracked proof\n");
    const unrelated = await git(
      writer,
      "commit-tree",
      await git(writer, "rev-parse", "HEAD^{tree}"),
      "-m",
      "Unrelated root",
    );
    await assert.rejects(candidateBundle(writer, unrelated));
    const bundle = await candidateBundle(writer, base);
    const contract = { goal: "Change source", acceptance: ["Source changes"], constraints: [] };
    const scope = {
      schema_version: 1 as const,
      revision: 1,
      contract,
      fingerprint: scopeIdentity(1, contract),
    };
    const f = await retainedExecution({
      workflow_policy: "lightweight-fix",
      current_phase: "applying",
      active_role: "apply",
      base_commit: base,
      target_branch: Id.BranchName.make("main"),
      object_directory: Id.AbsolutePath.make(objects),
      scope,
      plan_fingerprint: scope.fingerprint,
      apply_session_id: Id.SessionId.make("ses_apply"),
      prompt_id: Id.MessageId.make("msg_apply"),
    });
    const assignment = {
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: 0,
      actor_uid: Id.ActorUid.make(randomUUID()),
      role: "apply" as const,
      session_id: f.execution.apply_session_id!,
      prompt_id: f.execution.prompt_id!,
    };
    const route: Route = {
      name: "writer",
      profile_uid: Id.AxProfileUid.make(randomUUID()),
      ax: axFixtureTask().ax,
      assignment,
      environment: axFixtureEnvironment,
    };
    const e = await Effect.runPromise(
      f.records.commitOwned(f.execution, { sandbox_actor: { current: route, earlier: [] } }),
    );
    await assert.rejects(
      Effect.runPromise(
        adoptCandidate(f.records, e, assignment, () =>
          Effect.succeed({
            ...bundle,
            assignment: { ...assignment, actor_uid: Id.ActorUid.make(randomUUID()) },
          }),
        ),
      ),
      /another base or assignment/,
    );
    // An old image can stage its screenshots before returning a candidate. The
    // controller must preserve/refuse that content even without an actor guard.
    const scratch = join(writer, ".abracode/browser", assignment.session_id);
    await mkdir(scratch, { recursive: true });
    await writeFile(join(scratch, "screen.png"), "Legacy screenshot");
    const contaminated = await candidateBundle(writer, base);
    await assert.rejects(
      Effect.runPromise(
        adoptCandidate(f.records, e, assignment, () =>
          Effect.succeed({ ...contaminated, assignment }),
        ),
      ),
      /Legacy browser evidence dirties/,
    );
    assert.equal(
      (await f.records.execution(e.issue_id).pipe(Effect.runPromise))!.sandbox_actor?.candidate,
      undefined,
    );
    const { readFile, rm } = await import("node:fs/promises");
    assert.equal(await readFile(join(scratch, "screen.png"), "utf8"), "Legacy screenshot");
    // Explicit operator recovery, rather than product-side deletion.
    await rm(scratch, { recursive: true });
    let offers = 0;
    const receive = () => {
      offers++;
      return Effect.succeed({ ...bundle, assignment });
    };
    const adopted = await Effect.runPromise(adoptCandidate(f.records, e, assignment, receive));
    assert.equal(adopted.sandbox_actor!.candidate!.head, bundle.head);
    await git(objects, "merge-base", "--is-ancestor", localCommit, bundle.head);
    assert.equal(await git(objects, "show", bundle.head + ":source.txt"), "after");
    assert.equal(
      await git(objects, "show", bundle.head + ":proof.txt"),
      "remaining untracked proof",
    );
    assert.equal(
      await git(objects, "rev-parse", "refs/abra/candidates/" + assignment.session_id),
      bundle.head,
    );
    await Effect.runPromise(adoptCandidate(f.records, adopted, assignment, receive));
    assert.equal(offers, 1);
    assert.equal(await git(objects, "rev-parse", "--is-bare-repository"), "true");
  });
});
