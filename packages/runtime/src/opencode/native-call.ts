/* oxlint-disable effecttsgo/any-unknown-in-error-context -- Single adapter boundary normalizing @opencode/plugin's unknown error channel to CrewError. */
import { Effect, Stream, type Scope } from "effect";
import type {
  EventSubscribeInput,
  EventSubscribeOutput,
  SelectedEvent,
} from "@opencode/client/effect/api";
import type { Context } from "@opencode/plugin/effect/plugin";
import type { RpcHandlers, RpcRegistration } from "@opencode/plugin/effect/rpc";
import type { Rpc } from "@opencode/schema/rpc";
import { CrewError } from "../domain.ts";

export function nativeError(cause: unknown): CrewError {
  if (cause instanceof CrewError || !cause || typeof cause !== "object")
    return CrewError.from(cause);
  // Preserve the actionable identity failure through the SDK and HTTP transport envelopes.
  if ("cause" in cause && cause.cause && typeof cause.cause === "object") {
    const http = cause.cause;
    if (
      "reason" in http &&
      http.reason &&
      typeof http.reason === "object" &&
      "cause" in http.reason &&
      http.reason.cause instanceof CrewError
    )
      return http.reason.cause;
  }
  const tag = "_tag" in cause ? cause._tag : undefined;
  const type = "type" in cause ? cause.type : undefined;
  const data = "data" in cause ? cause.data : undefined;
  const fallback = CrewError.from(cause);
  const message =
    fallback.message ||
    (data && typeof data === "object" && "message" in data && typeof data.message === "string"
      ? data.message
      : undefined) ||
    (typeof tag === "string"
      ? tag
      : typeof type === "string"
        ? type
        : "The OpenCode service did not return a diagnostic");
  if (
    typeof type === "string" &&
    data &&
    typeof data === "object" &&
    "code" in data &&
    typeof data.code === "string"
  )
    return new CrewError(data.code, message, cause);
  if (tag === "SessionNotFoundError" || tag === "Session.NotFoundError")
    return new CrewError("SESSION_NOT_FOUND", "Native session is unavailable", cause);
  if (typeof tag === "string" || typeof type === "string")
    return new CrewError("NATIVE_UNAVAILABLE", message, cause);
  return fallback;
}

type EventType = NonNullable<EventSubscribeInput["types"]>[number];

type NormalizedDomain<T> = {
  readonly [K in keyof T]: T[K] extends (
    ...args: infer Args
  ) => Effect.Effect<infer A, unknown, infer R>
    ? (...args: Args) => Effect.Effect<A, CrewError, R>
    : T[K] extends (...args: infer Args) => Stream.Stream<infer A, unknown, infer R>
      ? (...args: Args) => Stream.Stream<A, CrewError, R>
      : T[K];
};

// All consumers of one native domain share its adapter and its normalized methods.
const domains = new WeakMap<object, object>();
export function nativeDomain<T extends object>(domain: T): NormalizedDomain<T> {
  let adapter = domains.get(domain);
  if (!adapter) {
    const methods = new Map<PropertyKey, unknown>();
    adapter = new Proxy(domain, {
      get(target, prop, receiver) {
        if (methods.has(prop)) return methods.get(prop);
        const value: unknown = Reflect.get(target, prop, receiver);
        if (typeof value !== "function") return value;
        const method = (...args: unknown[]) => {
          const result: unknown = Reflect.apply(value, target, args);
          if (Effect.isEffect(result)) return result.pipe(Effect.mapError(nativeError));
          if (Stream.isStream(result)) return result.pipe(Stream.mapError(nativeError));
          return result;
        };
        methods.set(prop, method);
        return method;
      },
    });
    domains.set(domain, adapter);
  }
  return adapter as NormalizedDomain<T>;
}

/** Typed adapter for @opencode/plugin session methods with CrewError error channel. */
export const nativeSession = (ctx: Context) => nativeDomain(ctx.session);

/** Typed adapter for @opencode/plugin event.subscribe preserving event-type narrowing. */
export const nativeEventSubscribe = <Type extends EventType = EventType>(
  ctx: Context,
  input?: { readonly types?: ReadonlyArray<Type> },
): Stream.Stream<SelectedEvent<EventSubscribeOutput, Type>, CrewError> =>
  ctx.event.subscribe(input).pipe(Stream.mapError(nativeError));

/** Typed adapter for @opencode/plugin rpc.register with normalized registration & event emit. */
export const nativeRpcRegister = <const D extends Rpc.Definition>(
  ctx: Context,
  definition: D,
  handlers: RpcHandlers<NoInfer<D>>,
): Effect.Effect<
  Omit<RpcRegistration<D>, "events"> & {
    readonly events: {
      readonly emit: (...args: Rpc.EventInput<D>) => Effect.Effect<void, CrewError>;
    };
  },
  CrewError,
  Scope.Scope
> =>
  ctx.rpc.register(definition, handlers).pipe(
    Effect.map((registration) => ({
      ...registration,
      events: {
        emit: (...args: Rpc.EventInput<D>) =>
          registration.events.emit(...args).pipe(Effect.mapError(nativeError)),
      },
    })),
    Effect.mapError(nativeError),
  );

/** Invoke a function returning an Effect<A, unknown, R> and normalize its error channel. */
export const nativeInvoke = <Args extends readonly unknown[], A, R>(
  fn: (...args: Args) => Effect.Effect<A, unknown, R>,
  ...args: Args
): Effect.Effect<A, CrewError, R> => fn(...args).pipe(Effect.mapError(nativeError));
