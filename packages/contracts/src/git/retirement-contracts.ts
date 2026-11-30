import { Schema } from "effect";

export const RetirementSchema = Schema.Struct({ actors: Schema.Literal("confirmed") });
