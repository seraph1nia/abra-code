import type { AbsolutePath } from "@abracode/contracts/identities";
import { isAbsolute, relative, sep } from "node:path";

export function within(parent: AbsolutePath, child: AbsolutePath) {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}
export const documentLimit = 64 * 1024;
