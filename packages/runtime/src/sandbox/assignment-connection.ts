import { Effect, Exit, Scope, Semaphore } from "effect";
import { Substrate } from "./substrate.ts";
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
    private readonly substrate: Substrate,
  ) {}

  get open() {
    return this.allocation.withPermits(1)(
      Effect.gen({ self: this }, function* () {
        if (this.stopping)
          return yield* new CrewError("SANDBOX_STOPPED", "The assignment is stopping");
        if (!this.client) {
          const { name, assignment } = this.route;
          this.client = yield* this.substrate
            .client({
              name,
              uid: assignment.actor_uid,
              ...(this.route.ax && { ax: this.route.ax }),
            })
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
