import { lstat as nodeLstat, realpath as nodeRealpath } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { Effect } from "effect";
import { AbsolutePath, Executable, LockKey } from "@abracode/contracts/identities";
import { CrewError, ensure } from "../domain.ts";
import { tryDomainValue } from "../effect.ts";
import { lstat, mkdir, rename, rm, temporaryDirectory, writeFile } from "../filesystem.ts";
import type { Runner } from "../process.ts";
import { FileLocks } from "../storage/lock.ts";
import { maximumHTMLBytes, reportDirectory, validatePortableHTML } from "./report-build.ts";
import {
  diagramFileLimit,
  evidence,
  io,
  readBoundedText,
  readPreparedBundle,
  rendererSegments,
  type Shell,
} from "./renderer-evidence.ts";

function publish(
  home: AbsolutePath,
  read: (scratch: AbsolutePath) => Effect.Effect<Omit<Shell, "fingerprint">, CrewError>,
) {
  return Effect.gen(function* () {
    const root = yield* reportDirectory(home, rendererSegments);
    const lockRoot = yield* reportDirectory(home, [".abracode", "locks"]);
    const parent = yield* reportDirectory(home, [".abracode", "reports", ".scratch"]);
    return yield* new FileLocks(lockRoot).with(
      LockKey.make("report-renderer-bundle"),
      () =>
        Effect.acquireUseRelease(
          Effect.gen(function* () {
            const directory = yield* temporaryDirectory(parent, "renderer-");
            return { directory, stat: yield* io(() => nodeLstat(directory)) };
          }),
          ({ directory }) =>
            Effect.gen(function* () {
              const assets = yield* read(directory);
              yield* tryDomainValue(validatePortableHTML, assets.html);
              if (assets.html.includes('id="abracode-report-document"'))
                return yield* new CrewError(
                  "REPORT_SHELL",
                  "A renderer viewer cannot contain saved document data",
                );
              const manifest = evidence(assets);
              const staged = join(directory, "bundle");
              const destination = join(root, manifest.fingerprint);
              yield* mkdir(staged);
              for (const [file, contents] of [
                ["index.html", assets.html],
                ["diagram-engine.js", assets.engine],
                ["diagram-host.cjs", assets.host],
                ["manifest.json", JSON.stringify(manifest)],
              ] as const) {
                yield* writeFile(join(staged, file), contents, { flag: "wx", mode: 0o600 });
              }
              yield* io(() => readPreparedBundle(staged, manifest.fingerprint));
              const retained = yield* lstat(destination).pipe(
                Effect.catchIf(
                  (error) => error.code === "ENOENT",
                  () => Effect.undefined,
                ),
              );
              if (retained) yield* io(() => readPreparedBundle(destination, manifest.fingerprint));
              else yield* rename(staged, destination);
              const pointer = join(directory, "current.json");
              yield* writeFile(pointer, JSON.stringify({ fingerprint: manifest.fingerprint }), {
                flag: "wx",
                mode: 0o600,
              });
              yield* rename(pointer, join(root, "current.json"));
              return { directory: destination, fingerprint: manifest.fingerprint };
            }),
          ({ directory, stat }) =>
            io(async () => {
              const current = await nodeLstat(directory);
              ensure(
                current.isDirectory() &&
                  current.dev === stat.dev &&
                  current.ino === stat.ino &&
                  (await nodeRealpath(directory)) === directory &&
                  !relative(parent, directory).startsWith(".."),
                "REPORT_SCRATCH",
                "Renderer scratch ownership changed",
              );
            }).pipe(
              Effect.andThen(rm(directory, { recursive: true, force: false })),
              Effect.catch((error) => Effect.logWarning("Renderer scratch preserved", error.code)),
            ),
        ),
      { waitSeconds: 60 },
    );
  });
}

export const installRenderer = (home: AbsolutePath, bundle: string) =>
  publish(home, () => io(() => readPreparedBundle(resolve(bundle))));

export const prepareRenderer = (home: AbsolutePath, runner: Runner) =>
  publish(home, (directory) =>
    Effect.gen(function* () {
      const config = join(directory, "vite.config.mts");
      const { rendererBuildConfiguration } = yield* io(
        () => import("@abracode/report-export/build"),
      );
      yield* writeFile(config, rendererBuildConfiguration(home, directory));
      yield* runner.run(
        Executable.make(join(home, "node_modules/.bin/vp")),
        ["build", join(home, "apps/report"), "--config", config, "--configLoader", "native"],
        home,
        { NODE_ENV: "production" },
        { deadline_ms: 45000, max_output_bytes: 262144 },
      );
      const output = join(directory, "dist");
      return yield* Effect.all(
        {
          html: readBoundedText(join(output, "index.html"), maximumHTMLBytes),
          engine: readBoundedText(join(output, "diagram-engine.js"), diagramFileLimit),
          host: readBoundedText(join(output, "diagram-host.cjs"), diagramFileLimit),
        },
        { concurrency: "unbounded" },
      );
    }),
  );
