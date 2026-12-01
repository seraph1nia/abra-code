import { sandboxIdentity } from "./assignments.ts";
import { Effect, Exit, Scope, Semaphore } from "effect";
import { Ax } from "./ax.ts";
import type { Route } from "./assignments.ts";
import type { OpenCodeClient } from "@opencode/client/effect";
import { CrewError } from "../domain.ts";

/** Owns pooled sockets and the event stream for one retained role assignment. */
export class AssignmentConnection {
  readonly scope = Scope.makeUnsafe();
  readonly requests = Semaphore.makeUnsafe(32);
  private readonly allocation = Semaphore.makeUnsafe(1);
  private client?: OpenCodeClient;
  stopping = false;
  observing = false;

  constructor(
    readonly route: Route,
    private readonly tasks: Ax,
  ) {}

  get open() {
    return this.allocation.withPermits(1)(
      Effect.gen({ self: this }, function* () {
        if (this.stopping)
          return yield* new CrewError("SANDBOX_STOPPED", "The assignment is stopping");
        if (!this.client) {
          this.client = yield* this.tasks
            .client(sandboxIdentity(this.route))
            .pipe(Scope.provide(this.scope));
        }
        return this.client;
      }),
    );
  }

  get close() {
    return Scope.close(this.scope, Exit.void);
  }
}
