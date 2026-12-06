import { CrewError } from "../../src/domain.ts";
import { setTimeout } from "node:timers/promises";

/** Successful read assertions may wait for a short commit to release, never replay commands. */
export async function nativeObservation<A>(read: () => Promise<A>): Promise<A> {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      return await read();
    } catch (error) {
      const codes = ["OBSERVATION_UNAVAILABLE", "OBSERVATION_CHANGED"];
      const transient =
        (error instanceof CrewError && codes.includes(error.code)) ||
        Boolean(
          error &&
          typeof error === "object" &&
          "type" in error &&
          error.type === "resource_unavailable" &&
          "data" in error &&
          error.data &&
          typeof error.data === "object" &&
          "code" in error.data &&
          typeof error.data.code === "string" &&
          codes.includes(error.data.code),
        );
      if (!transient) throw error;
      if (Date.now() >= deadline)
        throw new Error("Native retained observation stayed unavailable for five seconds", {
          cause: error,
        });
      await setTimeout(50);
    }
  }
}
