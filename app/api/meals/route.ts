import { analyzeMeal } from "@/lib/ai/analyzeMeal";
import { AppError } from "@/lib/errors";
import { requireAi, route } from "@/lib/server";
import { sniffImage } from "@/lib/storage/shared";
import { parseDate, parseItems, parseMealTime, parseMealType, parseText, readJson } from "@/lib/validation";

export const maxDuration = 300;

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** GET /api/meals?from=&to= lists meals in a time range, newest first. */
export const GET = route(async (req, { store }) => {
  const query = new URL(req.url).searchParams;
  return { meals: await store.list(parseDate(query.get("from")), parseDate(query.get("to"))) };
});

/**
 * POST /api/meals adds a meal.
 * - Form data with a photo, a note, or both: the AI estimates it.
 * - JSON with items: saved exactly as entered.
 */
export const POST = route(async (req, ctx) => {
  if (req.headers.get("content-type")?.includes("application/json")) {
    const body = await readJson(req);
    const meal = await ctx.store.create({
      created_at: parseMealTime(body.created_at),
      meal_type: parseMealType(body.meal_type),
      items: parseItems(body.items),
      confidence: null,
      notes: "",
      user_note: "",
      ai_items: null,
    });
    return { meal };
  }

  const form = await req.formData().catch(() => {
    throw new AppError("The request wasn't valid form data.");
  });
  const created_at = parseMealTime(form.get("created_at"));
  const meal_type = parseMealType(form.get("meal_type"));
  const user_note = parseText(form.get("note"));
  const file = form.get("photo");

  let photo;
  if (file instanceof File) {
    if (file.size > MAX_PHOTO_BYTES) throw new AppError("That photo is over 10 MB.", 413);
    photo = sniffImage(Buffer.from(await file.arrayBuffer())) ?? undefined;
    if (!photo) throw new AppError("Use a JPEG, PNG, WebP or GIF photo.", 415);
  }
  if (!photo && !user_note) throw new AppError("Add a photo or describe the meal.");

  const config = requireAi(ctx);
  const history = await ctx.store.corrections(10);
  const analysis = await analyzeMeal(config, { image: photo, note: user_note, history });
  if (analysis.items.length === 0) {
    throw new AppError(analysis.notes || "No food was found. Try a clearer photo or a description.", 422);
  }

  const meal = await ctx.store.create({
    ...analysis,
    created_at,
    meal_type,
    user_note,
    ai_items: analysis.items,
    photo,
  });
  return { meal };
});
