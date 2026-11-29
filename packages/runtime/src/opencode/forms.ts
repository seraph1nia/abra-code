import type { Form } from "@opencode/schema/form";
import type { DesignChoices } from "@abracode/contracts/workflow/obligation-summary";
import { ScopeSchema, type ScopeDraft } from "../work/scope.ts";
import { sha256 } from "../digest.ts";
import { nativeDomain, nativeError } from "./native-call.ts";
import { Effect } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import type {
  Commit,
  Fingerprint,
  FormId,
  QuestionIdentity,
  SessionId,
} from "@abracode/contracts/identities";
import { CrewError } from "../domain.ts";
import { decode } from "../decode.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import {
  FinishingAnswerSchema,
  type FinishingAnswer,
  type FinishingTarget,
} from "../workflow/finishing/contracts.ts";

export type QuestionAnswer =
  | { status: "pending" | "cancelled"; answer?: never }
  | { status: "answered"; answer: string };

export type DispositionAnswer =
  | { status: "pending" | "cancelled" }
  | { status: "answered"; answer: FinishingAnswer };

const targetFingerprint = (target: FinishingTarget) => sha256(canonicalJSON(target));

type NativeFormInput = Parameters<OpenCodeClient["session"]["form"]["create"]>[0];

function ensureForm(
  client: OpenCodeClient,
  input: NativeFormInput & { id: FormId },
  conflict: CrewError,
) {
  return Effect.gen(function* () {
    const forms = client.session.form;
    const existing = yield* forms.get({ sessionID: input.sessionID, formID: input.id }).pipe(
      Effect.catchTag("FormNotFoundError", () => Effect.undefined),
      Effect.mapError(nativeError),
    );
    if (!existing) return (yield* nativeDomain(forms).create(input)).id;
    if (
      !Object.entries(input.metadata ?? {}).every(
        ([key, value]) => existing.metadata?.[key] === value,
      )
    )
      return yield* conflict;
    return existing.id;
  });
}

export const requestDisposition = (
  client: OpenCodeClient,
  sessionID: SessionId,
  id: FormId,
  question: string,
  identity: QuestionIdentity,
  target: FinishingTarget,
) => {
  return ensureForm(
    client,
    {
      sessionID,
      id,
      title: question.slice(0, 512),
      metadata: {
        source: "abracode",
        decision_identity: identity,
        finishing_target: targetFingerprint(target),
      },
      fields: [
        {
          key: "action",
          type: "string",
          required: true,
          custom: false,
          default: "defer",
          title: "Choose how to handle this work",
          description:
            "Adopt this exact Git baseline for fresh planning and approval. The offer identifies the recorded candidate and generation. " +
            JSON.stringify(target),
          options: [
            { value: "authorize", label: "Adopt this planning baseline" },
            { value: "reject", label: "Reject this baseline" },
            { value: "defer", label: "Defer and preserve everything" },
          ],
        },
      ],
    },
    new CrewError("DECISION_FORM", "Finishing form belongs to another exact target"),
  );
};

export const readDisposition = (
  client: OpenCodeClient,
  sessionID: SessionId,
  formID: FormId,
  identity: QuestionIdentity,
  target: FinishingTarget,
): Effect.Effect<DispositionAnswer, CrewError> =>
  Effect.gen(function* () {
    const form = yield* nativeDomain(client.session.form).get({ sessionID, formID });
    const fingerprint = targetFingerprint(target);
    if (
      form.metadata?.decision_identity !== identity ||
      form.metadata?.finishing_target !== fingerprint
    )
      return yield* new CrewError("DECISION_FORM", "Finishing answer belongs to another target");
    if (form.state.status !== "answered") return { status: form.state.status };
    const action = yield* decode(
      FinishingAnswerSchema.fields.action,
      form.state.answer.action,
      "Native finishing action",
    );
    const answer = { action };
    return { status: "answered" as const, answer };
  });

export const scopeFields = (scope: ScopeDraft): NativeFormInput["fields"] => [
  {
    key: "goal",
    title: "Goal",
    type: "string",
    required: true,
    minLength: 1,
    maxLength: 8192,
    default: scope.goal,
  },
  {
    key: "acceptance",
    title: "Acceptance criteria",
    type: "multiselect",
    custom: true,
    options: [],
    required: true,
    minItems: 1,
    maxItems: 64,
    default: scope.acceptance,
  },
  {
    key: "constraints",
    title: "Constraints",
    type: "multiselect",
    custom: true,
    options: [],
    maxItems: 64,
    default: scope.constraints,
  },
];

export function designFields(choices: DesignChoices): NativeFormInput["fields"] {
  const field = (choice: DesignChoices[number], i: number): NativeFormInput["fields"][number] => ({
    key: "choice_" + (i + 1),
    type: "string",
    required: true,
    custom: true,
    minLength: 1,
    maxLength: 512,
    pattern: ".*\\S.*",
    title: choice.question,
    description: "Recommended: " + choice.recommended + ". " + choice.reason,
    default: choice.recommended,
    options: [choice.recommended, ...choice.alternatives].map((value) => ({ value, label: value })),
  });
  return [field(choices[0]!, 0), ...choices.slice(1).map((choice, i) => field(choice, i + 1))];
}

export const requestQuestion = (
  client: OpenCodeClient,
  session: SessionId,
  id: FormId,
  question: string,
  identity: QuestionIdentity,
  scope?: ScopeDraft,
  choices?: DesignChoices,
) =>
  ensureForm(
    client,
    {
      sessionID: session,
      id,
      title: question.slice(0, 512),
      metadata: {
        source: "abracode",
        decision_identity: identity,
        ...(choices && { design_choices: sha256(canonicalJSON(choices)) }),
      },
      fields: choices
        ? designFields(choices)
        : scope
          ? scopeFields(scope)
          : [
              {
                key: "answer",
                type: "string",
                required: true,
                minLength: 1,
                maxLength: 8192,
                title: "Answer this question",
              },
            ],
    },
    new CrewError("DECISION_FORM", "Form belongs to another question"),
  );

export const encodeDesignAnswers = Effect.fn("NativeForm.encodeDesignAnswers")(function* (
  fields: readonly Form.Field[],
  values: Form.Answer,
) {
  const answers = [];
  if (Object.keys(values).length !== fields.length)
    return yield* new CrewError("DECISION_ANSWER", "Answer each question in this batch");
  for (const field of fields) {
    const value = values[field.key];
    if (typeof value !== "string" || !value.trim() || value.length > 512)
      return yield* new CrewError("DECISION_ANSWER", "Answer each design question");
    answers.push({ question: field.title, answer: value.trim() });
  }
  const answer = JSON.stringify(answers);
  if (answer.length > 8192)
    return yield* new CrewError(
      "DECISION_ANSWER",
      "Shorten the design answers to fit 8192 characters",
    );
  return answer;
});

export const readQuestionAnswer = (
  client: OpenCodeClient,
  session: SessionId,
  id: FormId,
): Effect.Effect<QuestionAnswer, CrewError> =>
  Effect.gen(function* () {
    const form = yield* nativeDomain(client.session.form).get({
      sessionID: session,
      formID: id,
    });
    if (form.state.status === "cancelled") return { status: "cancelled" as const };
    if (form.state.status !== "answered") return { status: "pending" as const };
    const values = form.state.answer;
    if (form.metadata?.design_choices) {
      const answer = yield* encodeDesignAnswers(form.fields, values);
      return { status: "answered" as const, answer };
    }
    const answer =
      form.fields.some((field) => field.key === "goal") &&
      String(form.metadata?.decision_identity).endsWith(":scope-contract")
        ? JSON.stringify(
            yield* decode(
              ScopeSchema,
              {
                goal: values.goal,
                acceptance: values.acceptance,
                constraints: values.constraints ?? [],
              },
              "short scope",
            ),
          )
        : values.answer;
    if (typeof answer !== "string" || !(answer.length > 0) || !(answer.length <= 8192))
      return yield* new CrewError("DECISION_ANSWER", "Invalid native question answer");
    return { status: "answered" as const, answer };
  });

export const requestApproval = (
  client: OpenCodeClient,
  sessionID: SessionId,
  id: FormId,
  title: string,
  fingerprint: Fingerprint | Commit,
) =>
  ensureForm(
    client,
    {
      sessionID,
      id,
      title,
      metadata: { source: "abracode", fingerprint },
      fields: [
        {
          key: "authorize",
          type: "boolean",
          required: true,
          title: "Authorize this exact checkpoint",
          default: false,
        },
      ],
    },
    new CrewError("APPROVAL_FORM", "Existing native form belongs to another checkpoint"),
  );

export const readApproval = (
  client: OpenCodeClient,
  sessionID: SessionId,
  formID: FormId,
): Effect.Effect<"pending" | "approved" | "rejected", CrewError> =>
  Effect.gen(function* () {
    const f = yield* nativeDomain(client.session.form).get({
      sessionID,
      formID,
    });
    return f.state.status === "answered"
      ? f.state.answer.authorize === true
        ? "approved"
        : "rejected"
      : f.state.status === "cancelled"
        ? "rejected"
        : "pending";
  });
