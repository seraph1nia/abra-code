import { Effect } from "effect";
import { type AbsolutePath, Commit, GitTree } from "@abracode/contracts/identities";
import { decode } from "../decode.ts";
import type { Git } from "./repository.ts";

export const resolveCommit = (
  git: Pick<Git, "run">,
  path: AbsolutePath,
  ref: string,
  source = "Git commit",
) =>
  git
    .run(path, ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`])
    .pipe(Effect.flatMap((value) => decode(Commit, value, source)));

export const resolveTree = (
  git: Pick<Git, "run">,
  path: AbsolutePath,
  ref: string,
  source = "Git tree",
) =>
  git
    .run(path, ["rev-parse", "--verify", "--end-of-options", `${ref}^{tree}`])
    .pipe(Effect.flatMap((value) => decode(GitTree, value, source)));
