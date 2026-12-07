import { captureRegularFile, captureText } from "@abracode/report-renderer/renderer-cache";
import { ContentHash } from "@abracode/contracts/identities";
import { Effect, Schema } from "effect";
import { CrewError } from "../domain.ts";
export {
  PointerJSON,
  readPreparedBundle,
  rendererSegments,
  diagramFileLimit,
  evidence,
} from "@abracode/report-renderer/renderer-cache";

export type Shell = { fingerprint: ContentHash; html: string; engine: string; host: string };
export const io = <A>(read: () => Promise<A>) =>
  Effect.tryPromise({ try: read, catch: CrewError.from });

export function decodeShellJSON<A>(
  codec: Schema.Codec<A, string>,
  text: string,
  message: string,
): Effect.Effect<A, CrewError> {
  return Schema.decodeEffect(codec, { reportInput: false })(text).pipe(
    Effect.mapError(() => new CrewError("REPORT_SHELL", message)),
  );
}

export const readBounded = (path: string, maximum: number) =>
  io(() => captureRegularFile(path, maximum)).pipe(Effect.map((file) => file.buffer));
export const readBoundedText = (path: string, maximum: number) =>
  io(() => captureText(path, maximum));
