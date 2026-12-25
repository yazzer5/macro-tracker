import { analyzeMeal } from "@/lib/ai/analyzeMeal";
import { AppError } from "@/lib/errors";
import { requireAi, route } from "@/lib/server";

export const maxDuration = 300;

/** POST /api/settings/test runs a small text-only estimate to check the AI connection. */
export const POST = route(async (_req, ctx) => {
  const { items } = await analyzeMeal(requireAi(ctx), { note: "One medium banana, 120 g without the peel" });
  if (items.length === 0) throw new AppError("The AI answered, but didn't return any food.", 502);
  return { name: items[0].name, calories: items[0].calories };
});
