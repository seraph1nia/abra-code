import { Data } from "effect";
import { ErrorCode } from "./identities.ts";

export class CrewError extends Data.Error<{
  code: ErrorCode;
  message: string;
  details?: unknown;
}> {
  readonly _tag:
    | "CrewError"
    | "WorkflowError"
    | "StorageError"
    | "GitError"
    | "NativeAccessError"
    | "WorkGraphError"
    | "ConfigurationError" = "CrewError";
  override get name() {
    return this._tag;
  }
  static from(this: void, cause: unknown): CrewError {
    if (cause instanceof CrewError) return cause;
    const rawCode =
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      typeof cause.code === "string"
        ? cause.code.trim()
        : "";
    const code = rawCode.length > 0 ? rawCode : "UNEXPECTED";
    const message =
      typeof cause === "object" &&
      cause !== null &&
      "message" in cause &&
      typeof cause.message === "string"
        ? cause.message
        : String(cause);
    return new CrewError(code, message, cause);
  }
  constructor(code: string, message: string, details?: unknown) {
    super({ code: ErrorCode.make(code), message, details });
  }
}
