import { Effect, Schema } from "effect";
import { Tool } from "@opencode/schema/tool";
import type { ToolEditor } from "@opencode/plugin/effect/tool";
import { strictInput, toToolError } from "./tool-boundary.ts";
import { digest, canonicalJson } from "./contracts.ts";
export type ToolAuthorization = (
  descriptor: {
    readonly id: string;
    readonly revision: string;
    readonly action: "read";
    readonly schema_digest: string;
  },
  context: Pick<Tool.Context, "sessionID" | "agent" | "messageID" | "id">,
) => Effect.Effect<void, Tool.Error>;
export interface CustomTool {
  readonly id: string;
  readonly revision: string;
  readonly action: "read";
  readonly schema_digest: string;
  readonly input: Schema.Constraint;
  readonly output: Schema.Constraint;
  readonly register: (editor: ToolEditor, authorize: ToolAuthorization) => void;
}
/** Type parameters remain inside this closure, rather than casting handlers at registration. */
export const customTool = <I, O, E>(options: {
  readonly id: string;
  readonly revision: string;
  readonly description: string;
  readonly action: "read";
  readonly input: Schema.Codec<I, unknown>;
  readonly output: Schema.Codec<O, unknown>;
  readonly run: (input: NoInfer<I>, context: Tool.Context) => Effect.Effect<NoInfer<O>, E>;
}): CustomTool => {
  const schema_digest =
    Schema.isSchema(options.input) && Schema.isSchema(options.output)
      ? digest(
          canonicalJson({
            input: Schema.toJsonSchemaDocument(options.input),
            output: Schema.toJsonSchemaDocument(Schema.toType(options.output)),
            encoded_output: Schema.toJsonSchemaDocument(options.output),
          }),
        )
      : "";
  return {
    id: options.id,
    revision: options.revision,
    action: options.action,
    schema_digest,
    input: options.input,
    output: options.output,
    register: (editor, authorize) =>
      editor.add({
        name: options.id,
        description: options.description,
        input: strictInput(options.input),
        output: options.output,
        options: { permission: "read", codemode: false },
        execute: (input, context) =>
          authorize({ ...options, schema_digest }, context).pipe(
            Effect.andThen(Effect.suspend(() => options.run(input, context))),
            Effect.flatMap((value) =>
              Schema.decodeUnknownEffect(Schema.toType(options.output))(value),
            ),
            Effect.map((output) => ({ output, content: JSON.stringify(output) })),
            Effect.mapError((error) => {
              const detail =
                error instanceof Tool.Error
                  ? error.message
                  : error instanceof Error
                    ? error.message
                    : typeof error === "string"
                      ? error
                      : undefined;
              return toToolError(
                "AGENT_TOOL",
                detail
                  ? `Custom tool ${options.id} failed: ${detail}`
                  : `Custom tool ${options.id} failed`,
                undefined,
                error instanceof Tool.Error && typeof error.metadata?.reason === "string"
                  ? error.metadata.reason
                  : undefined,
              );
            }),
          ),
      }),
  };
};
export const describeTool = ({ id, revision, action, schema_digest }: CustomTool) => ({
  id,
  revision,
  action,
  schema_digest,
});
