import type { Execution } from "../../domain.ts";
export const activeSynchronization = (e: Execution) => {
  const attempt = e.finishing?.synchronization?.at(-1);
  return attempt && !["published", "failed"].includes(attempt.stage) ? attempt : undefined;
};
