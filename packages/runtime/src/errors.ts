import { CrewError } from "@abracode/contracts/errors";
export { CrewError } from "@abracode/contracts/errors";
export class WorkflowError extends CrewError {
  override readonly _tag = "WorkflowError" as const;
}

/** Explicit command-origin refusal safe to return to a verified current worker.
 * Unmarked domain/transport errors and defects must retain their own semantics. */
export class WorkerReportRefusal extends WorkflowError {
  constructor(
    code: string,
    message: string,
    readonly action = "Inspect the report input and scoped evidence before submitting a corrected tool call.",
  ) {
    super(code, message);
  }
}

export class StorageError extends CrewError {
  override readonly _tag = "StorageError" as const;
}

export class GitError extends CrewError {
  override readonly _tag = "GitError" as const;
}

export class NativeAccessError extends CrewError {
  override readonly _tag = "NativeAccessError" as const;
}

export class WorkGraphError extends CrewError {
  override readonly _tag = "WorkGraphError" as const;
}

export class ConfigurationError extends CrewError {
  override readonly _tag = "ConfigurationError" as const;
}
