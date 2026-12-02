import { readFileSync } from "node:fs";
import { Schema } from "effect";
import { ActorUid } from "@abracode/contracts/primitives";

export const axRelease = Schema.decodeUnknownSync(
  Schema.Struct({
    ax_tag: Schema.String,
    studio_tag: Schema.String,
    ax_server_image: Schema.String,
    runner_image: Schema.String,
    worker_image: Schema.String,
    api_server_image: Schema.String,
    litellm_image: Schema.String,
    runner_volume_image: Schema.String,
    protocol_substrate_tag: Schema.String,
    descriptor_sha256: Schema.String,
    ax_revision: Schema.String,
    substrate_tag: Schema.String,
    substrate_revision: Schema.String,
    qualification_version: Schema.Int,
    intent_version: Schema.Int,
  }),
)(JSON.parse(readFileSync(new URL("./ax-release.json", import.meta.url), "utf8")));
export const AxShared = Schema.Struct({
  name: Schema.String,
  uid: ActorUid,
  spec_hash: Schema.String,
});
export const AxResource = Schema.Struct({
  metadata: Schema.Struct({ name: Schema.String, uid: ActorUid, atespace: Schema.String }),
  spec: Schema.Record(Schema.String, Schema.Json),
});
export const captureAx = (r: typeof AxResource.Type, hash: (v: unknown) => string) => ({
  name: r.metadata.name,
  uid: r.metadata.uid,
  spec_hash: hash(r.spec),
});
export const AxObservation = Schema.Struct({
  key: Schema.String,
  uid: Schema.String,
  hash: Schema.String,
});
export const AxInputs = Schema.Struct({
  principal: Schema.String,
  declarations: Schema.Array(AxObservation).check(Schema.isMinLength(7), Schema.isMaxLength(32)),
});
export const AxQualification = Schema.Struct({
  version: Schema.Literal(axRelease.qualification_version),
  ax_revision: Schema.Literal(axRelease.ax_revision),
  substrate_revision: Schema.Literal(axRelease.substrate_revision),
  installation_uid: ActorUid,
  atespace: Schema.String,
  workspace: AxShared,
  gateway: AxShared,
  verification_gateway: Schema.NullOr(AxShared),
  profile_uid: ActorUid,
  profile: Schema.Literal("memory"),
  launch_contract: Schema.String,
  inputs: AxInputs,
  providers: Schema.Record(Schema.String, Schema.Json),
  workloads: Schema.Struct({ writer: Schema.Boolean, commands: Schema.Boolean }),
});

/** Provider declarations are public configuration; authentication enters through Gateway injection. */
export function publicAxProviders(providers: Readonly<Record<string, Schema.Json>>) {
  const publicValues = (value: Schema.Json): boolean => {
    if (Array.isArray(value)) return value.every(publicValues);
    if (value && typeof value === "object")
      return Object.entries(value).every(
        ([key, item]) =>
          (!(
            typeof item === "string" && /api.?key|token|password|authorization|secret/i.test(key)
          ) ||
            item === "ax-placeholder") &&
          publicValues(item),
      );
    return true;
  };
  return Object.values(providers).every((provider) => {
    if (!provider || typeof provider !== "object" || !("settings" in provider)) return false;
    const settings = provider.settings;
    if (
      !settings ||
      typeof settings !== "object" ||
      !("apiKey" in settings) ||
      !("baseURL" in settings) ||
      settings.apiKey !== "ax-placeholder" ||
      typeof settings.baseURL !== "string"
    )
      return false;
    try {
      const url = new URL(settings.baseURL);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        (!url.port || url.port === "443") &&
        publicValues(provider)
      );
    } catch {
      return false;
    }
  });
}
