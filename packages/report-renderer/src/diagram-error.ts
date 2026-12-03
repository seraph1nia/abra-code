export type DiagramFailure =
  | "syntax"
  | "forbidden"
  | "limit"
  | "timeout"
  | "unavailable"
  | "render";

/** Preserved explicitly across the isolated renderer's JSON boundary. */
export class DiagramError extends Error {
  constructor(
    readonly reason: DiagramFailure,
    message: string,
  ) {
    super(message);
    this.name = "DiagramError";
  }
}
export type DiagramRenderResult =
  | { svg: string }
  | { error: { reason: DiagramFailure; message: string } };
export function rendered(result: DiagramRenderResult): string {
  if ("error" in result) throw new DiagramError(result.error.reason, result.error.message);
  return result.svg;
}
