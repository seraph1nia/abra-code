import { join } from "node:path";
import { Effect } from "effect";
import type { AbsolutePath } from "@abracode/contracts/identities";
import { CrewError } from "../domain.ts";
import { tryDomainValue } from "../effect.ts";
import { reportDirectory, validatePortableHTML } from "./report-build.ts";
import {
  decodeShellJSON,
  io,
  PointerJSON,
  readBoundedText,
  readPreparedBundle,
  rendererSegments,
} from "./renderer-evidence.ts";
export type { Shell } from "./renderer-evidence.ts";

/** Capture one verified bundle. An installation can switch its pointer during an export. */
export const acquireRenderer = (home: AbsolutePath) =>
  Effect.gen(function* () {
    const root = yield* reportDirectory(home, rendererSegments);
    const raw = yield* readBoundedText(join(root, "current.json"), 4096);
    const { fingerprint } = yield* decodeShellJSON(
      PointerJSON,
      raw,
      "Invalid installed renderer pointer. Install a verified renderer or run pnpm report:prepare.",
    );
    const shell = yield* io(() => readPreparedBundle(join(root, fingerprint), fingerprint));
    yield* tryDomainValue(validatePortableHTML, shell.html);
    return shell;
  }).pipe(
    Effect.catchIf(
      (error) => error.code === "ENOENT",
      () =>
        Effect.fail(
          new CrewError(
            "REPORT_SHELL",
            "A complete portable renderer must be installed. Run pnpm report:install or pnpm report:prepare.",
          ),
        ),
    ),
  );
