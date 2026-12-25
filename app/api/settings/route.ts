import { parseAiConfig } from "@/lib/ai/config";
import { AppError } from "@/lib/errors";
import { currentAi, route, type Context } from "@/lib/server";
import type { SettingsResponse } from "@/lib/types";
import { parseTargets, readJson } from "@/lib/validation";

async function describe(ctx: Context): Promise<SettingsResponse> {
  return { targets: await ctx.store.getTargets(), ai: currentAi(ctx).status };
}

export const GET = route((_req, ctx) => describe(ctx));

/** PUT /api/settings saves targets, and in local mode the AI connection. `ai: null` clears it. */
export const PUT = route(async (req, ctx) => {
  const body = await readJson(req);
  if (body.ai !== undefined) {
    if (!ctx.local) {
      throw new AppError("On a deployed copy, the AI is set with environment variables.", 403);
    }
    if (body.ai === null) ctx.local.clearAiConfig();
    else ctx.local.saveAiConfig(parseAiConfig(body.ai, ctx.local.getAiConfig()));
  }
  if (body.targets !== undefined) await ctx.store.saveTargets(parseTargets(body.targets));
  return describe(ctx);
});
