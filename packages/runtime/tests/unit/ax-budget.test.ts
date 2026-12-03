import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test, vi } from "vite-plus/test";
import { createClient, createRouterTransport, ConnectError, Code } from "@connectrpc/connect";
import { AX } from "@abracode/ax/protocol/pkg/apis/v1alpha1/ax_pb";
import { TaskOperations, axOperationDuration, AxBoundaryDefect } from "@abracode/ax/tasks";
import { TestClock } from "effect/testing";
import { Effect, Metric, Scope, Exit } from "effect";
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
  const operations = new TaskOperations(axFixtureEnvironment, async () => {
    await gate;
    return api;
  });
  const invoke = async () => ++calls;
  const expired = operations.within((operation) => operation.call("getTask", invoke), {
    timeout: 25,
  });
  const independent = operations.within((operation) => operation.call("getTask", invoke), {
    timeout: 1000,
  });
  await assert.rejects(expired, { code: "AX_OPERATION_UNCERTAIN" });
  release();
  await delay(0);
  assert.equal(await independent, 1);
  assert.equal(calls, 1);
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
  const pending = operations.within((operation) => operation.get("original"), {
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
        budget.call("getTask", async () => {
          calls++;
          queueMicrotask(() => controller.abort());
          throw new ConnectError("unavailable", Code.Unavailable);
        }),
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
        await budget.call("getTask", async () => {
          calls++;
          await delay(20);
        });
        await budget.call("resumeTask", async (_api, options) => {
          calls++;
          signal = options.signal;
          await new Promise<void>((_resolve, reject) =>
            options.signal!.addEventListener(
              "abort",
              () => reject(new ConnectError("lost reply", Code.Canceled)),
              { once: true },
            ),
          );
        });
        await budget.call("getTask", async () => {
          calls++;
        });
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
    operations.within((operation) => operation.listActorStates(), { timeout: 50 }),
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
    operations.within((operation) =>
      operation.call("getTask", async () => {
        attempts++;
        throw defect;
      }),
    ),
    (error) => error instanceof AxBoundaryDefect && error.cause === defect,
  );
  assert.equal(attempts, 1);
  const result = await Effect.runPromiseExit(
    sandboxIO(() =>
      operations.within((operation) =>
        operation.call("getTask", async () => {
          throw defect;
        }),
      ),
    ),
  );
  assert.equal(result._tag, "Failure");
  if (result._tag === "Failure")
    assert.ok(
      result.cause.reasons.some((reason) => reason._tag === "Die" && reason.defect === defect),
    );
});

for (const ending of ["expiry", "cancellation"]) {
  for (const stalled of ["acquisition", "RPC"]) {
    test(`late ${stalled} cannot advance nested work after ${ending}`, async () => {
      let release!: () => void;
      let start!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const started = new Promise<void>((resolve) => {
        start = resolve;
      });
      const operations = new TaskOperations(axFixtureEnvironment, async () => {
        if (stalled === "acquisition") {
          start();
          await gate;
        }
        return api;
      });
      const owner = new AbortController();
      let dispatched = 0;
      let advanced = 0;
      const pending = operations.within(
        async (operation) => {
          await operation.call("resumeTask", async () => {
            dispatched++;
            start();
            await gate;
          });
          await operation.call("getTask", async () => {
            advanced++;
          });
        },
        { timeout: ending === "expiry" ? 25 : 1000, signal: owner.signal },
      );
      await started;
      if (ending === "cancellation") owner.abort();
      await assert.rejects(pending);
      release();
      await delay(0);
      assert.equal(dispatched, stalled === "acquisition" ? 0 : 1);
      assert.equal(advanced, 0);
    });
  }
}

test("an escaped executor cannot dispatch after its action completes", async () => {
  const operations = new TaskOperations(axFixtureEnvironment, async () => api);
  const escaped = await operations.within(async (operation) => operation);
  let calls = 0;
  await assert.rejects(
    escaped.call("createTask", async () => {
      calls++;
    }),
    { code: "AX_OPERATION_UNCERTAIN" },
  );
  assert.equal(calls, 0);
});

test("nested retries consume the supplied elapsed Clock even if wall time moves backward", async (t) => {
  const scope = Scope.makeUnsafe();
  t.onTestFinished(() => Effect.runPromise(Scope.close(scope, Exit.void)));
  const clock = await Effect.runPromise(
    Effect.provideService(TestClock.make(), Scope.Scope, scope),
  );
  const operations = new TaskOperations(axFixtureEnvironment, async () => api, clock);
  let calls = 0;
  const wall = vi.spyOn(Date, "now").mockReturnValue(-100000);
  try {
    await assert.rejects(
      operations.within(
        async (operation) => {
          await operation.call("getTask", async () => {
            calls++;
            await Effect.runPromise(clock.adjust(600));
            throw new ConnectError("unavailable", Code.Unavailable);
          });
        },
        { timeout: 1000 },
      ),
      { code: "AX_OPERATION_UNCERTAIN" },
    );
    assert.equal(calls, 1);
  } finally {
    wall.mockRestore();
  }
});
