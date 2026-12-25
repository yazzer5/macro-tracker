import { AppError } from "@/lib/errors";
import { route } from "@/lib/server";
import type { MealPatch } from "@/lib/storage/types";
import { parseItems, parseMealTime, parseMealType, readJson } from "@/lib/validation";

type Params = { id: string };

/** PATCH /api/meals/:id changes the type, time or foods of a meal. */
export const PATCH = route<Params>(async (req, { store }, { id }) => {
  const body = await readJson(req);
  const patch: MealPatch = {};
  if (body.meal_type !== undefined) patch.meal_type = parseMealType(body.meal_type);
  if (body.created_at !== undefined) patch.created_at = parseMealTime(body.created_at);
  if (body.items !== undefined) patch.items = parseItems(body.items);
  const meal = await store.update(id, patch);
  if (!meal) throw new AppError("That meal no longer exists.", 404);
  return { meal };
});

/** DELETE /api/meals/:id removes a meal and its photo for good. */
export const DELETE = route<Params>(async (_req, { store }, { id }) => {
  if (!(await store.remove(id))) throw new AppError("That meal no longer exists.", 404);
  return { ok: true };
});
