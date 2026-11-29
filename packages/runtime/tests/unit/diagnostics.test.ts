import * as Id from "@abracode/contracts/identities";
import { domainEffect, run } from "../effects.ts";
import { Effect } from "effect";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { fixture } from "../fixtures.ts";
import { diagnosticText, summarizeContext } from "../../src/opencode/diagnostics.ts";
import { NativeRuntime } from "../../src/opencode/runtime.ts";
import { type Context } from "@opencode/plugin/effect/plugin";
test("native Supervisor model selection uses its actual assistant model rather than the global default", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const ref = { providerID: "openai", id: "supervisor-model", variant: "high" };
  const ctx = {
    session: {
      context: () =>
        domainEffect(
          Effect.sync(() => {
            return [{ type: "assistant", model: ref }];
          }),
        ),
    },
  } as unknown as Context;
  const runtime = new NativeRuntime(ctx, f.config, f.records);
  assert.deepEqual(await run(runtime.supervisorModel(Id.SessionId.make("ses-supervisor"))), ref);
});
test("diagnostic summaries redact credentials, omit response bodies and tool inputs, and bound transcript output", () => {
  const marker = "diagnostics-fixture-secret";
  const error = {
    type: "provider.auth",
    status: 403,
    message: `Rejected Authorization: Bearer ${marker}`,
    response: { body: marker },
  };
  const messages = Array.from({ length: 30 }, (_, i) => ({
    id: `msg_${i}`,
    type: "assistant",
    time: { created: i },
    model: { providerID: "fixture", id: "fixture" },
    content: [
      { type: "text", text: "x".repeat(3000) },
      { type: "tool", name: "write", state: { status: "error", input: { apiKey: marker }, error } },
    ],
    error,
  }));
  const summary = summarizeContext(messages as Parameters<typeof summarizeContext>[0]);
  assert.equal(summary.error?.status, 403);
  assert.equal(summary.recent_messages.length, 12);
  assert.equal(summary.recent_messages[0].text!.length, 1200);
  assert.ok(!JSON.stringify(summary).includes(marker));
  assert.ok(!JSON.stringify(summary).includes("response"));
  assert.ok(!JSON.stringify(summary).includes("input"));
  assert.equal(
    diagnosticText('api_key=another-key password="another-password"'),
    'api_key=[redacted] password="[redacted]"',
  );
  const success = summarizeContext([
    ...messages,
    { id: "msg_idle", type: "idle", time: { created: 31 }, outcome: "succeeded" },
  ] as Parameters<typeof summarizeContext>[0]);
  assert.equal(
    success.error,
    undefined,
    "Old errors must not be reported as a new failure after success",
  );
});

test("adjacent empty native success does not mask failure, while a new execution can recover", () => {
  const failed = {
    id: "msg_failed",
    type: "idle",
    outcome: "failed",
    error: { type: "provider.auth", message: "Provider refused" },
    time: { created: 2 },
  };
  const emptySuccess = {
    id: "msg_empty_success",
    type: "idle",
    outcome: "succeeded",
    time: { created: 3 },
  };
  const messages = [
    { id: "msg_assignment", type: "user", text: "Assignment", time: { created: 1 } },
    failed,
    emptySuccess,
  ];
  const summarize = (items: unknown) =>
    summarizeContext(items as Parameters<typeof summarizeContext>[0]);
  assert.equal(summarize(messages).error?.message, "Provider refused");
  const assistant = {
    id: "msg_recovery",
    type: "assistant",
    model: { providerID: "fixture", id: "fixture" },
    content: [{ type: "text", text: "Recovered the authorized turn" }],
    time: { created: 4 },
  };
  assert.equal(
    summarize([
      ...messages,
      assistant,
      { ...emptySuccess, id: "msg_recovered", time: { created: 5 } },
    ]).error,
    undefined,
  );
  const newInput = {
    id: "msg_retry",
    type: "user",
    text: "Explicit authorized retry",
    time: { created: 4 },
  };
  assert.equal(
    summarize([
      ...messages,
      newInput,
      { ...emptySuccess, id: "msg_new_input_success", time: { created: 5 } },
    ]).error,
    undefined,
  );
});
