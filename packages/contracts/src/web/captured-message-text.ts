import { Schema } from "effect";
import { WebSubmissionId } from "../identities.ts";
import { ThoughtReference } from "../visibility/thoughts.ts";
import { WorkSelectionSchema } from "./resources.ts";

export const CapturedSelectionSchema = Schema.Struct({
  selection: WorkSelectionSchema,
  excerpt: Schema.String.check(Schema.isMaxLength(8192)),
});
export const selectionMarker = "\n\nSelected work (captured source)\n";
export const thoughtMarker = "\n\nSelected personal thought (resolve with abra_thought_get)\n";
export const thoughtSubmissionMarker = "\n\nAbra thought submission: ";
export function thoughtSubmission(text: string): WebSubmissionId | undefined {
  const index = text.lastIndexOf(thoughtSubmissionMarker);
  if (index < 0) return;
  const end = text.indexOf(thoughtMarker, index + thoughtSubmissionMarker.length);
  if (end < 0) return;
  const id = text.slice(index + thoughtSubmissionMarker.length, end);
  return Schema.is(WebSubmissionId)(id) ? id : undefined;
}
export function selectedQuestion(text: string) {
  const index = text.lastIndexOf(selectionMarker);
  if (index < 0) return;
  try {
    const source = Schema.decodeUnknownSync(
      Schema.Struct({
        request_id: WebSubmissionId,
        ...CapturedSelectionSchema.fields,
      }),
    )(
      JSON.parse(
        text
          .slice(index + selectionMarker.length)
          .split(thoughtSubmissionMarker)[0]
          .split(thoughtMarker)[0],
      ),
    );
    return { text: text.slice(0, index), ...source };
  } catch {
    return;
  }
}

export function capturedMessageText(
  text: string,
  request: WebSubmissionId,
  capture?: typeof CapturedSelectionSchema.Type,
  thought?: ThoughtReference,
) {
  const selected = capture
    ? text + selectionMarker + JSON.stringify({ request_id: request, ...capture })
    : text;
  return thought
    ? selected + thoughtSubmissionMarker + request + thoughtMarker + JSON.stringify(thought)
    : selected;
}

export const originalMessageText = (text: string) =>
  text.split(selectionMarker)[0]!.split(thoughtSubmissionMarker)[0]!;
