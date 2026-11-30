import { constants } from "node:fs";
import { open, realpath, lstat } from "node:fs/promises";
import { resolve } from "node:path";
/** Compare every path component with its canonical spelling. Never follow a replaced final link. */
export async function readOwned(root: string, relative: string, limit: number) {
  const path = resolve(root, relative);
  if (
    (await realpath(root)) !== root ||
    (await realpath(path)) !== path ||
    !path.startsWith(root + "/")
  )
    throw new Error("Evidence must be a regular file inside its assigned directory");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > limit)
      throw new Error("Evidence file is empty, unavailable or exceeds the capture size limit");
    const buffer = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const current = await lstat(path);
    if (
      length !== stat.size ||
      (await realpath(path)) !== path ||
      current.ino !== stat.ino ||
      current.dev !== stat.dev ||
      current.mtimeMs !== stat.mtimeMs
    )
      throw new Error("Evidence changed during capture");
    return buffer.subarray(0, length);
  } finally {
    await file.close();
  }
}
