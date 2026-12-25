import { analyzeMeal } from "@/lib/ai/analyzeMeal";
import { AppError } from "@/lib/errors";
import { editableItems } from "@/lib/nutrition";
import { requireAi, route } from "@/lib/server";
import { parseText, readJson } from "@/lib/validation";

export const maxDuration = 300;

/** POST /api/meals/:id/reestimate asks the AI again, given what the user says it got wrong. */
export const POST = route<{ id: string }>(async (req, ctx, { id }) => {
  const correction = parseText((await readJson(req)).correction);
  if (!correction) throw new AppError("Say what's wrong with the estimate.");
  const config = requireAi(ctx);

  const current = await ctx.store.get(id);
  if (!current) throw new AppError("That meal no longer exists.", 404);
  const photo = await ctx.store.photo(id);

  const analysis = await analyzeMeal(config, {
    image: photo ?? undefined,
    revision: { previous: editableItems(current), correction },
  });
  if (analysis.items.length === 0) {
    throw new AppError("That would leave no food in the meal, so nothing was changed. You can delete the meal instead.", 422);
  }
  const meal = await ctx.store.update(id, analysis);
  if (!meal) throw new AppError("That meal no longer exists.", 404);
  return { meal };
});
