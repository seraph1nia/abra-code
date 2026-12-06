import { Effect, Schema } from "effect";
import { join, dirname } from "node:path";
import { AbsolutePath, Commit, GitTree } from "@abracode/contracts/identities";
import { mkdir, realpath, writeFile, scopedTemporaryDirectory } from "../filesystem.ts";
import type { Git } from "../git/repository.ts";
import type { Records } from "../storage/store.ts";
import type { CampaignRecord } from "../work/campaign-repository.ts";
import type { CampaignCheckRecord } from "../work/campaign-check.ts";
import { WorkflowError } from "../errors.ts";
import { decode } from "../decode.ts";
import { canonicalJSON } from "../presentation/identity.ts";

/** Construct a parentless Git artifact by index composition. Repository code never runs on the controller. */
export const buildCampaignComposite = Effect.fn("Campaign.buildComposite")(function* (
  git: Git,
  records: Records,
  campaign: CampaignRecord,
  check: CampaignCheckRecord,
) {
  const directory = check.custody.artifact_path;
  const run = (args: string[]) =>
    git.run(
      directory,
      [
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "init.templateDir=",
        "-c",
        "commit.gpgSign=false",
        ...args,
      ],
      { deadline_ms: 30000, max_output_bytes: 1048576 },
    );
  if (check.custody.composite) {
    const retained = check.custody.composite;
    if (
      retained.directory !== directory ||
      (yield* realpath(directory)) !== directory ||
      (yield* run(["rev-parse", "--verify", "HEAD"])) !== retained.head ||
      (yield* run(["rev-parse", "HEAD^{tree}"])) !== retained.tree
    )
      return yield* new WorkflowError(
        "CAMPAIGN_CHECK_SOURCE",
        "Retained compatibility artifact changed; preserve it for inspection",
      );
    return retained;
  }
  yield* mkdir(dirname(directory), { recursive: true, mode: 0o700 });
  if ((yield* realpath(dirname(directory))) !== dirname(directory))
    return yield* new WorkflowError(
      "CAMPAIGN_CHECK_SOURCE",
      "Compatibility artifact parent is redirected",
    );
  yield* mkdir(directory, { mode: 0o700 });
  yield* run(["init", "--bare", "--quiet"]);
  yield* run(["read-tree", "--empty"]);
  let bytes = 0;
  const format = Schema.Array(
    Schema.Tuple([
      Schema.Literals(["100644", "100755"]),
      Schema.String.check(Schema.isPattern(/^[0-9]{1,12}$/)),
    ]),
  );
  const cases: Array<{
    key: string;
    repositories: Array<{ repository_id: string; path: string; head: string; tree: string }>;
  }> = [];
  for (const combination of check.input.combinations) {
    const repositories: Array<{ repository_id: string; path: string; head: string; tree: string }> =
      [];
    for (const source of combination.sources) {
      const project = yield* records.project(source.repository_id);
      if (!project)
        return yield* new WorkflowError(
          "CAMPAIGN_SCOPE",
          "Compatibility repository is unavailable",
        );
      yield* git.validate(project);
      const e = source.member ? yield* records.execution(source.member.issue_id) : undefined;
      const from = source.member ? e?.object_directory : project.path;
      if (!from)
        return yield* new WorkflowError(
          "CAMPAIGN_CHECK_SOURCE",
          "Delivered source objects are unavailable",
        );
      yield* run(["fetch", "--depth=1", "--no-tags", "--no-write-fetch-head", from, source.head]);
      const listing = yield* run([
        "ls-tree",
        "-r",
        "--format=%(objectmode)\t%(objectsize)",
        source.head,
      ]);
      const files = yield* decode(
        format,
        listing ? listing.split("\n").map((line) => line.split("\t")) : [],
        "Composite regular files and byte lengths",
      );
      bytes += files.reduce((sum, [, size]) => sum + Number(size), 0);
      if (bytes > 64 * 1024 * 1024)
        return yield* new WorkflowError("CAMPAIGN_CHECK_LIMIT", "Composed source exceeds 64 MiB");
      const path = `cases/${combination.key}/${source.repository_id}`;
      yield* run(["read-tree", "-i", `--prefix=${path}/`, source.head]);
      repositories.push({
        repository_id: source.repository_id,
        path,
        head: source.head,
        tree: source.tree,
      });
    }
    cases.push({ key: combination.key, repositories });
  }
  const stage = campaign.definition.stages.find((s) => s.key === check.stage_key)!;
  yield* Effect.scoped(
    Effect.gen(function* () {
      const scratch = yield* scopedTemporaryDirectory("abra-campaign-oracle-");
      const files = [
        ...stage.oracle.files,
        {
          path: "manifest.json",
          content:
            canonicalJSON({
              version: 1,
              campaign_id: campaign.id,
              stage: check.stage_key,
              input_hash: check.input_hash,
              cases,
            }) + "\n",
        },
      ];
      for (const [index, file] of files.entries()) {
        bytes += Buffer.byteLength(file.content);
        if (bytes > 64 * 1024 * 1024)
          return yield* new WorkflowError(
            "CAMPAIGN_CHECK_LIMIT",
            "Composed source and oracle exceed 64 MiB",
          );
        const input = AbsolutePath.make(join(scratch, String(index)));
        yield* writeFile(input, file.content, { mode: 0o600, flag: "wx" });
        const blob = yield* run(["hash-object", "-w", input]);
        yield* run(["update-index", "--add", "--cacheinfo", `100644,${blob},${file.path}`]);
      }
    }),
  );
  const tree = yield* decode(GitTree, yield* run(["write-tree"]), "Composite Git tree");
  const head = yield* decode(
    Commit,
    yield* run([
      "-c",
      "user.name=AbraCode",
      "-c",
      "user.email=campaign@localhost",
      "commit-tree",
      tree,
      "-m",
      `Campaign check ${check.operation_id}`,
    ]),
    "Composite Git commit",
  );
  yield* run(["update-ref", "refs/heads/approved", head]);
  yield* run(["symbolic-ref", "HEAD", "refs/heads/approved"]);
  return { directory, head, tree };
});
