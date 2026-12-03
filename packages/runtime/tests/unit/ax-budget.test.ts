import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test, vi } from "vite-plus/test";
import { createClient, createRouterTransport, ConnectError, Code } from "@connectrpc/connect";
import { AX } from "@abracode/ax/protocol/pkg/apis/v1alpha1/ax_pb";
import { TaskOperations, axOperationDuration, AxBoundaryDefect } from "@abracode/ax/tasks";
import { Effect, Metric } from "effect";
import { sandboxIO } from "../../src/sandbox/task.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";

const api = createClient(
  AX,
  createRouterTransport(() => {}),
);

test("budget detaches stalled acquisition, refuses late dispatch and permits independent recovery", async () => {
  const before = await Effect.runPromise(Metric.value(axOperationDuration));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  let acquire = async () => {
    await gate;
    return api;
  };
  const operations = new TaskOperations(axFixtureEnvironment, () => acquire());
  const invoke = async () => ++calls;
  await assert.rejects(operations.call("getTask", invoke, 25), { code: "AX_OPERATION_UNCERTAIN" });
  release();
  await delay(0);
  assert.equal(calls, 0);
  acquire = async () => api;
  assert.equal(await operations.call("getTask", invoke, 1000), 1);
  const after = await Effect.runPromise(Metric.value(axOperationDuration));
  assert.equal(after.count, before.count + 2);
  assert.ok(after.sum >= before.sum && after.min >= 0);
});

test("cancellation reaches an active generated read RPC without replay", async () => {
  let started!: () => void;
  let canceled!: () => void;
  const active = new Promise<void>((resolve) => {
    started = resolve;
  });
  const stopped = new Promise<void>((resolve) => {
    canceled = resolve;
  });
  let calls = 0;
  const api = createClient(
    AX,
    createRouterTransport((router) =>
      router.service(AX, {
        getTask: (_input, context) =>
          new Promise((_resolve, reject) => {
            calls++;
            context.signal.addEventListener(
              "abort",
              () => {
                canceled();
                reject(new ConnectError("canceled", Code.Canceled));
              },
              { once: true },
            );
            started();
          }),
      }),
    ),
  );
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  const controller = new AbortController();
  const pending = operations.within((budget) => operations.get("original", budget), {
    signal: controller.signal,
  });
  await active;
  controller.abort();
  await assert.rejects(pending);
  await stopped;
  assert.equal(calls, 1);
});

test("canceling a read backoff stops retries even when wall time moves backward", async () => {
  const controller = new AbortController();
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  let calls = 0;
  const clock = vi.spyOn(Date, "now").mockReturnValue(0);
  try {
    const pending = operations.within(
      (budget) =>
        operations.call(
          "getTask",
          async () => {
            calls++;
            queueMicrotask(() => controller.abort());
            throw new ConnectError("unavailable", Code.Unavailable);
          },
          budget,
        ),
      { signal: controller.signal },
    );
    await assert.rejects(pending);
    assert.equal(calls, 1);
  } finally {
    clock.mockRestore();
  }
});

test("nested calls share the original deadline and a dispatched mutation is never replayed", async () => {
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  let calls = 0;
  let signal: AbortSignal | undefined;
  await assert.rejects(
    operations.within(
      async (budget) => {
        await operations.call(
          "getTask",
          async () => {
            calls++;
            await delay(20);
          },
          budget,
        );
        await operations.call(
          "resumeTask",
          async (_api, options) => {
            calls++;
            signal = options.signal;
            await new Promise<void>((_resolve, reject) =>
              options.signal!.addEventListener(
                "abort",
                () => reject(new ConnectError("lost reply", Code.Canceled)),
                { once: true },
              ),
            );
          },
          budget,
        );
        await operations.call(
          "getTask",
          async () => {
            calls++;
          },
          budget,
        );
      },
      { timeout: 75 },
    ),
    { code: "AX_OPERATION_UNCERTAIN" },
  );
  assert.equal(calls, 2);
  assert.equal(signal?.aborted, true);
});

test("paginated inventory cannot reset its observation budget", async () => {
  let pages = 0;
  let canceled = false;
  const api = createClient(
    AX,
    createRouterTransport((router) =>
      router.service(AX, {
        listTasks: async (_input, context) => {
          pages++;
          if (pages === 1) return { tasks: [], nextPageToken: "second" };
          return new Promise((_resolve, reject) =>
            context.signal.addEventListener(
              "abort",
              () => {
                canceled = true;
                reject(new ConnectError("deadline", Code.Canceled));
              },
              { once: true },
            ),
          );
        },
      }),
    ),
  );
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  await assert.rejects(
    operations.within((budget) => operations.listActorStates(budget), { timeout: 50 }),
    { code: "AX_OPERATION_UNCERTAIN" },
  );
  assert.equal(pages, 2);
  assert.equal(canceled, true);
});

test("unexpected invocation defects are not reclassified or retried as transport waits", async () => {
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  let attempts = 0;
  const defect = Error("unexpected invocation");
  await assert.rejects(
    operations.call("getTask", async () => {
      attempts++;
      throw defect;
    }),
    (error) => error instanceof AxBoundaryDefect && error.cause === defect,
  );
  assert.equal(attempts, 1);
  const result = await Effect.runPromiseExit(
    sandboxIO(() =>
      operations.call("getTask", async () => {
        throw defect;
      }),
    ),
  );
  assert.equal(result._tag, "Failure");
  if (result._tag === "Failure")
    assert.ok(
      result.cause.reasons.some((reason) => reason._tag === "Die" && reason.defect === defect),
    );
});

test("a late uncooperative RPC result cannot advance its expired operation", async () => {
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let advanced = false;
  await assert.rejects(
    operations.within(
      async (budget) => {
        await operations.call(
          "createTask",
          async () => {
            await gate;
            return 1;
          },
          budget,
        );
        advanced = true;
      },
      { timeout: 25 },
    ),
    { code: "AX_OPERATION_UNCERTAIN" },
  );
  release();
  await delay(0);
  assert.equal(advanced, false);
});
