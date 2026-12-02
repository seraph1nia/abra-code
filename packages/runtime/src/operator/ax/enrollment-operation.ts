import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Schema } from "effect";
import { sha256Json } from "../../digest.ts";
import { axDeclarationContent } from "../../sandbox/ax-observations.ts";
import { privateJson, readPrivateJson } from "../../sandbox/credential-material.ts";
import type { NativeObject } from "./operator-native.ts";

const Step = Schema.Struct({
  desired: Schema.String,
  before: Schema.NullOr(Schema.String),
  expected: Schema.String,
  uid: Schema.optional(Schema.String),
  complete: Schema.Boolean,
});
const Operation = Schema.Struct({
  version: Schema.Literal(2),
  id: Schema.String,
  owner: Schema.String,
  installation: Schema.String,
  recipe: Schema.String,
  complete: Schema.Boolean,
  steps: Schema.Record(Schema.String, Step),
});
type Step = { -readonly [K in keyof typeof Step.Type]: (typeof Step.Type)[K] };
type Operation = Omit<typeof Operation.Type, "steps" | "complete"> & {
  complete: boolean;
  steps: Record<string, Step>;
};

/** Hash operative content; scheduling a fixed Pod does not change its authored recipe. */
export function enrollmentContent(value: NativeObject) {
  const content = axDeclarationContent(value);
  if (
    value.kind === "Pod" &&
    content.spec &&
    typeof content.spec === "object" &&
    !Array.isArray(content.spec)
  ) {
    const { nodeName: _node, ...spec } = content.spec as Record<string, unknown>;
    content.spec = spec;
  }
  if (value.kind === "Namespace" && content.labels && typeof content.labels === "object") {
    const labels = { ...(content.labels as Record<string, unknown>) };
    delete labels["abra.code/enrollment-operation"];
    content.labels = labels;
  }
  if (value.kind === "Service" && content.spec && typeof content.spec === "object") {
    const { clusterIP: _ip, clusterIPs: _ips, ...spec } = content.spec as Record<string, unknown>;
    content.spec = spec;
  }
  return sha256Json(content);
}

/** One private operation ledger, under the installation's exclusive enrollment lock.
 * Persist intent before writes. An uncertain native creation requires retained absence
 * evidence as well as an exact definition; captured UIDs never rebind. */
export class EnrollmentOperation {
  private constructor(
    readonly state: string,
    readonly value: Operation,
  ) {}
  static async open(state: string, owner: string, installation: string, recipe: string) {
    const path = join(state, "client/enrollment-operation.json");
    const raw = await readPrivateJson(path);
    if (raw !== undefined) {
      const old = Schema.decodeUnknownSync(Operation)(raw);
      if (old.owner !== owner || old.installation !== installation)
        throw Error("Enrollment operation belongs to another owner or installation");
      if (old.recipe !== recipe || old.complete) {
        if (!old.complete)
          throw Error("Unfinished enrollment has another recipe; preserve its pending operation");
        await privateJson(join(state, "client/enrollment-operations", old.id + ".json"), old);
        return new EnrollmentOperation(state, {
          ...old,
          id: randomUUID(),
          recipe,
          complete: false,
          steps: structuredClone(
            Object.fromEntries(
              Object.entries(old.steps).filter(([key]) => !key.startsWith("private/")),
            ),
          ),
        });
      }
      return new EnrollmentOperation(state, { ...old, steps: structuredClone(old.steps) });
    }
    return new EnrollmentOperation(state, {
      version: 2,
      id: randomUUID(),
      owner,
      installation,
      recipe,
      complete: false,
      steps: {},
    });
  }
  save() {
    return privateJson(join(this.state, "client/enrollment-operation.json"), this.value);
  }
  step(key: string) {
    return this.value.steps[key];
  }
  async prepare(
    key: string,
    desired: string,
    before: string | null,
    expected: string,
    uid?: string,
  ) {
    const old = this.step(key);
    if (old) {
      if (old.desired !== desired || (old.uid && uid && old.uid !== uid))
        throw Error("Enrollment resource identity/definition conflict: " + key);
      if (!old.uid && uid) {
        old.uid = uid;
        await this.save();
      }
      return old;
    }
    const step: Step = { desired, before, expected, uid, complete: false };
    this.value.steps[key] = step;
    this.value.complete = false;
    await this.save();
    return step;
  }
  async observed(key: string, actual: string, uid?: string) {
    const step = this.step(key);
    if (!step || actual !== step.expected || (step.uid && step.uid !== uid))
      throw Error("Enrollment postcondition or captured UID differs: " + key);
    step.uid ??= uid;
    step.complete = true;
    await this.save();
  }
}
