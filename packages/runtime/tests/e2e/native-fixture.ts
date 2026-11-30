import { test } from "vite-plus/test";
import { startNativeHarness, type NativeOptions } from "./native-harness.ts";
import { companionJourneys } from "./journeys/companions.ts";
import { runSelectedJourney } from "./journeys/selected.ts";
export function nativeTest(name: string, options?: NativeOptions) {
  test(name, { timeout: options?.timeout ?? 600000 }, async (t) => {
    const h = await startNativeHarness(t, options);
    const companions = companionJourneys(h);
    if (await runSelectedJourney(h, companions)) return;
    throw new Error("Unknown verification journey: " + h.journey);
  });
}
