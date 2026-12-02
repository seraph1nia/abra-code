import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Schema } from "effect";
import { WebSubmissionId } from "@abracode/contracts/identities";
import {
  capturedMessageText,
  originalMessageText,
  selectedQuestion,
  thoughtSubmission,
  selectionMarker,
  thoughtMarker,
  thoughtSubmissionMarker,
  CapturedSelectionSchema,
} from "@abracode/contracts/web/captured-message-text";
import { ThoughtReference } from "@abracode/contracts/visibility/thoughts";

test("captured message formatting preserves retained text and combined selections", () => {
  const request = WebSubmissionId.make("submission-one");
  const capture = Schema.decodeSync(CapturedSelectionSchema)({
    selection: {
      kind: "plan",
      issue_id: "abra-one",
      file: "proposal.md",
      generation: 1,
      hash: "a".repeat(64),
      start: 1,
      end: 2,
    },
    excerpt: "Captured source",
  });
  const thought = Schema.decodeSync(ThoughtReference)({
    instance: "https://memos.test",
    account: "users/one",
    name: "memos/one",
    wording_hash: "a".repeat(64),
  });
  for (const selected of [undefined, capture]) {
    for (const referenced of [undefined, thought]) {
      const expected =
        "Question" +
        (selected ? selectionMarker + JSON.stringify({ request_id: request, ...capture }) : "") +
        (referenced
          ? thoughtSubmissionMarker + request + thoughtMarker + JSON.stringify(thought)
          : "");
      const text = capturedMessageText("Question", request, selected, referenced);
      assert.equal(text, expected);
      assert.equal(originalMessageText(text), "Question");
      assert.deepEqual(
        selectedQuestion(text),
        selected && { text: "Question", request_id: request, ...capture },
      );
      assert.equal(thoughtSubmission(text), referenced && request);
    }
  }
  assert.equal(selectedQuestion("Question" + selectionMarker + "{"), undefined);
  assert.equal(thoughtSubmission("Question" + thoughtSubmissionMarker + "broken"), undefined);
  assert.equal(originalMessageText("User wording" + selectionMarker + "malformed"), "User wording");
});
