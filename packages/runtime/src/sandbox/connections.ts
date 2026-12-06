import { tryDomainValue } from "../effect.ts";
import { Effect, Schedule, Stream } from "effect";
import type { SessionId } from "@abracode/contracts/identities";
import type { OpenCodeClient } from "@opencode/client/effect";
import { CrewError } from "../domain.ts";
import { SandboxAccess } from "./access.ts";
import { Ax } from "./ax.ts";
import type { CodingEnvironment } from "../config/contracts.ts";
import { AssignmentConnection } from "./assignment-connection.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sandboxIdentity, AssignmentResolver, type Route } from "./assignments.ts";
/** Owns active sockets, in-flight calls and native event fibers, never cached authorization. */
export class AssignmentConnections {
  private readonly connections = new Map<SessionId, AssignmentConnection>();
  onEvent?: (session: SessionId, native: boolean) => void;
  constructor(
    readonly resolver: AssignmentResolver,
    readonly access: SandboxAccess,
  ) {}
  tasks = (environment: typeof CodingEnvironment.Type) => new Ax(environment, this.access);
  stopping = (session: SessionId) => !!this.connections.get(session)?.stopping;
  route = (session: SessionId) => this.resolver.route(session);
  get close() {
    return Effect.gen({ self: this }, function* () {
      this.onEvent = undefined;
      for (const connection of this.connections.values()) {
        connection.stopping = true;
        yield* connection.close;
      }
      this.connections.clear();
    });
  }
  get observing() {
    return [...this.connections].filter(([, c]) => c.observing && !c.stopping).map(([id]) => id);
  }
  forget = (session: SessionId) => this.connections.delete(session);
  connection(route: Route) {
    const id = route.assignment.session_id;
    let connection = this.connections.get(id);
    if (!connection) {
      connection = new AssignmentConnection(route, this.tasks(route.environment));
      this.connections.set(id, connection);
    }
    return connection;
  }
  observe = Effect.fn("Sandbox.observe")({ self: this }, function* (route: Route) {
    const connection = yield* tryDomainValue(() => this.connection(route));
    if (connection.observing || connection.stopping || !this.onEvent) return;
    connection.observing = true;
    const id = route.assignment.session_id;
    const listen = Effect.gen({ self: this }, function* () {
      yield* this.resolver.assertActive(route);
      const client = yield* connection.open;
      yield* client.event
        .subscribe({
          types: ["session.idle", "session.tool.called", "rpc.abra-sandbox-worker.pending"],
        })
        .pipe(
          Stream.runForEach((event) =>
            Effect.sync(() => {
              const native =
                event.type === "server.connected" ||
                (event.type === "session.idle" && event.data.sessionID === id);
              if (
                event.type === "server.connected" ||
                event.type === "rpc.abra-sandbox-worker.pending" ||
                ("sessionID" in event.data && event.data.sessionID === id)
              )
                this.onEvent?.(id, native);
            }),
          ),
        );
    }).pipe(Effect.ignore, Effect.repeat(Schedule.spaced("2 seconds")));
    yield* listen.pipe(Effect.forkIn(connection.scope));
  });
  /** Observation/stop of an exact retained actor; never fresh prompt or output authority. */
  withOwnedClient<A>(r: Route, use: (client: OpenCodeClient) => Effect.Effect<A, CrewError>) {
    return Effect.gen({ self: this }, function* () {
      yield* this.resolver.assertOwned(r);
      const connection = yield* tryDomainValue(() => this.connection(r));
      if (
        canonicalJSON(sandboxIdentity(connection.route)) !== canonicalJSON(sandboxIdentity(r)) ||
        canonicalJSON(connection.route.assignment) !== canonicalJSON(r.assignment)
      )
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "The cached connection belongs to a different assignment",
        );
      return yield* connection.requests.withPermits(1)(
        Effect.gen({ self: this }, function* () {
          yield* this.resolver.assertOwned(r);
          const client = yield* connection.open;
          const value = yield* use(client);
          yield* this.resolver.assertOwned(r);
          if (connection.stopping)
            return yield* new CrewError("SANDBOX_STOPPED", "The actor is stopping");
          return value;
        }),
      );
    });
  }
  withClient<A>(r: Route, use: (client: OpenCodeClient) => Effect.Effect<A, CrewError>) {
    return Effect.gen({ self: this }, function* () {
      const assertCurrent = () => this.resolver.assertActive(r);
      const owner = yield* assertCurrent();
      const connection = yield* tryDomainValue(() => this.connection(r));
      if (
        canonicalJSON(sandboxIdentity(connection.route)) !== canonicalJSON(sandboxIdentity(r)) ||
        canonicalJSON(connection.route.assignment) !== canonicalJSON(r.assignment)
      )
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "The cached connection belongs to a different assignment",
        );
      return yield* connection.requests.withPermits(1)(
        Effect.gen({ self: this }, function* () {
          const admitted = yield* assertCurrent();
          if (admitted.active_role !== owner.active_role)
            return yield* new CrewError(
              "SANDBOX_IDENTITY",
              "The active role changed before operation admission",
            );
          const client = yield* connection.open;
          const value = yield* use(client);
          const observed = yield* assertCurrent();
          if (observed.active_role !== owner.active_role)
            return yield* new CrewError(
              "SANDBOX_IDENTITY",
              "The active role changed during operation",
            );
          if (connection.stopping)
            return yield* new CrewError("SANDBOX_STOPPED", "The actor is stopping");
          return value;
        }),
      );
    });
  }
}
