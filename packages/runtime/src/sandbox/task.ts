import { Effect, type Schema } from "effect";
import { sha256Json } from "../digest.ts";
import { CrewError } from "../domain.ts";
import type { AxCustody } from "../storage/contracts.ts";
import type { ActorUid, AxProfileUid } from "@abracode/contracts/identities";
import { AxBoundaryDefect } from "@abracode/ax/tasks";

type IdentityValue =
  | Schema.Json
  | readonly IdentityValue[]
  | { readonly [key: string]: IdentityValue | undefined };
export type ProvisionIdentity = Readonly<Record<string, IdentityValue | undefined>>;
export const actorName = (identity: ProvisionIdentity) =>
  "abra-" + sha256Json(identity).slice(0, 44);
export type WorkerConfiguration = {
  readonly agent?: Readonly<
    Record<
      string,
      {
        readonly description: string;
        readonly mode: string;
        readonly prompt?: string;
        readonly permissions?: readonly {
          readonly action: string;
          readonly resource: string;
          readonly effect: "allow" | "deny" | "ask";
        }[];
      }
    >
  >;
};
/** Native actor UID binds worker RPC; AX custody binds resource lifecycle. */
export type ActorIdentity = {
  readonly name: string;
  readonly uid: ActorUid;
  readonly ax: typeof AxCustody.Type;
  readonly profile_uid: AxProfileUid;
};
export type RetainedActor = ActorIdentity;
// Public compatibility value required by OpenCode's stock Basic-auth protocol.
// This is not a secret or an authorization source. The qualified mTLS route
// authenticates the controller; workers cannot reach another Task's native port.
export const nativeProtocolMarker = "ax-native-platform";
export const sandboxIO = <A>(f: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({
    try: f,
    catch: (error) =>
      error instanceof CrewError || error instanceof AxBoundaryDefect
        ? error
        : new CrewError(
            "AX_UNAVAILABLE",
            "The captured AX operation could not be observed; preserve custody and inspect the original Task",
          ),
  }).pipe(Effect.catchTag("AxBoundaryDefect", (error) => Effect.die(error.cause)));
