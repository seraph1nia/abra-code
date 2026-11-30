import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { run } from "../effects.ts";
import { decode } from "../../src/decode.ts";
import { MessageBody } from "@abracode/contracts/workflow/message-contracts";

test("steering payload size is bounded by bytes", async () => {
  await run(decode(MessageBody, "x".repeat(8192), "message"));
  await assert.rejects(run(decode(MessageBody, "é".repeat(4097), "message")));
});
