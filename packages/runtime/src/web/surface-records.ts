import { collectDiagrams } from "@abracode/contracts/presentation/diagrams";
import { presentationHash } from "../presentation/identity.ts";
import type { UnavailableSurfaceSchema } from "@abracode/contracts/web/workspace-wire";
import type { SurfaceRecord } from "./contracts.ts";

export function compactSurface(entry: SurfaceRecord | typeof UnavailableSurfaceSchema.Type) {
  return "unavailable" in entry
    ? entry
    : {
        surface_id: entry.surface.createSurface.surfaceId,
        revision: entry.revision,
        at: entry.at,
        ...(entry.history ? { history: entry.history } : {}),
      };
}

export function observedSurface<R extends SurfaceRecord>(
  record: R,
  verifiedHash?: SurfaceRecord["surface_hash"],
) {
  return collectDiagrams(record.surface.createSurface.components).length
    ? { ...record, surface_hash: verifiedHash ?? presentationHash(record.surface) }
    : record;
}
