import type { Plugin } from "@opencode/plugin";
import { Schema } from "effect";
import { canonicalJson } from "@abracode/contracts/canonical-json";
import {
  CampaignCheckIdentity,
  CampaignCommand,
} from "@abracode/contracts/workflow/campaign-check";
import { claimWorkerMode } from "./worker-ownership.ts";
import { CommandReceipt } from "@abracode/contracts/workflow/worker-channel";
import { retainedCommandChecks } from "./sandbox-check.ts";
import { checkoutSource, inspectWorkspace } from "./sandbox-git.ts";

/** No prompt, report or issue workflow authority is exposed by this owner. */
export function campaignChecks(
  ctx: Pick<Plugin.Context, "storage"> & {
    location: Pick<Plugin.Context["location"], "directory">;
  },
) {
  const decode = Schema.decodeUnknownSync(CampaignCheckIdentity, { onExcessProperty: "error" });
  const key = "campaign-check/identity";
  const assertBound = async (raw: unknown) => {
    const identity = decode(raw);
    if (
      (await ctx.storage.get("worker-mode")) !== "campaign-check" ||
      canonicalJson(identity) !== canonicalJson(decode(await ctx.storage.get(key)))
    )
      throw Error("Campaign check identity changed");
    return identity;
  };
  const check = retainedCommandChecks(
    ctx,
    Schema.decodeUnknownSync(CampaignCommand, { onExcessProperty: "error" }),
    async (c) => {
      const identity = await assertBound(c.identity);
      if (c.head !== identity.head) throw Error("Campaign check source changed");
    },
    "campaign-check/commands/",
  );
  return {
    bind: async (raw: unknown) => {
      const identity = decode(raw);
      return claimWorkerMode(ctx.storage, "campaign-check", async () => {
        const previous = await ctx.storage.get(key);
        if (previous !== undefined && canonicalJson(previous) !== canonicalJson(identity))
          throw Error("Campaign check identity changed");
        if (previous === undefined) await ctx.storage.set(key, identity);
        return identity;
      });
    },
    source: async (input: { identity: CampaignCheckIdentity; data: string }) => {
      const identity = await assertBound(input.identity);
      await checkoutSource(ctx.location.directory, identity.head, input.data);
      const workspace = await inspectWorkspace(
        ctx.location.directory,
        identity.head,
        undefined,
        true,
      );
      if (!workspace.clean) throw Error("Campaign check source import is not clean");
      return { head: identity.head };
    },
    check: async (raw: unknown) => Schema.decodeUnknownSync(CommandReceipt)(await check(raw)),
    inventory: async () => ({ version: 1 as const }),
    close: () => check.close(),
  };
}
