import { NextRequest, NextResponse } from "next/server";
import { analyzeFood } from "@/lib/analyzeFood";
import { saveMeal, MEAL_PHOTOS_BUCKET } from "@/lib/saveMeal";
import { getSupabaseClientForToken, getBearerToken, errorMessage } from "@/lib/supabase";
import { MEAL_TYPES, type MealRecord, type MealType } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour — regenerated on every fetch

async function withSignedUrl(
  supabase: SupabaseClient,
  meal: MealRecord
): Promise<MealRecord> {
  const { data, error } = await supabase.storage
    .from(MEAL_PHOTOS_BUCKET)
    .createSignedUrl(meal.image_url, SIGNED_URL_TTL_SECONDS);
  if (error || !data) return meal;
  return { ...meal, image_url: data.signedUrl };
}

async function withSignedUrls(
  supabase: SupabaseClient,
  meals: MealRecord[]
): Promise<MealRecord[]> {
  if (meals.length === 0) return meals;
  const { data, error } = await supabase.storage
    .from(MEAL_PHOTOS_BUCKET)
    .createSignedUrls(
      meals.map((m) => m.image_url),
      SIGNED_URL_TTL_SECONDS
    );
  if (error || !data) return meals;
  return meals.map((meal, i) => ({
    ...meal,
    image_url: data[i]?.signedUrl ?? meal.image_url,
  }));
}

/**
 * POST /api/meals — upload a meal photo, analyze it with Claude, and save it.
 * Expects multipart/form-data with a "photo" file field, and an
 * Authorization: Bearer <supabase access token> header.
 *
 * This route is a thin HTTP wrapper around analyzeFood() + saveMeal(). A
 * future Telegram bot webhook can call those same two functions directly
 * with an image it receives, without going through this route at all.
 */
export async function POST(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const supabase = getSupabaseClientForToken(token);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const formData = await req.formData();
    const photo = formData.get("photo");
    const mealTypeRaw = formData.get("mealType");

    if (!photo || !(photo instanceof File)) {
      return NextResponse.json({ error: "No photo provided" }, { status: 400 });
    }
    if (typeof mealTypeRaw !== "string" || !MEAL_TYPES.includes(mealTypeRaw as MealType)) {
      return NextResponse.json({ error: "Invalid or missing meal type" }, { status: 400 });
    }
    const mealType = mealTypeRaw as MealType;

    const arrayBuffer = await photo.arrayBuffer();
    const imageBytes = Buffer.from(arrayBuffer);
    const mimeType = photo.type || "image/jpeg";

    const analysis = await analyzeFood(imageBytes, mimeType);
    const meal = await saveMeal({ supabase, userId: user.id, imageBytes, mimeType, analysis, mealType });
    const mealWithUrl = await withSignedUrl(supabase, meal);

    return NextResponse.json({ meal: mealWithUrl });
  } catch (err) {
    console.error("POST /api/meals failed:", err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

/**
 * GET /api/meals?from=<ISO>&to=<ISO> — list the signed-in user's meals in a
 * date range (used for the "today's log" view), newest first.
 */
export async function GET(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const supabase = getSupabaseClientForToken(token);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    if (!from || !to) {
      return NextResponse.json({ error: "Missing from/to query params" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("meals")
      .select("*")
      .gte("created_at", from)
      .lt("created_at", to)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const meals = await withSignedUrls(supabase, (data ?? []) as MealRecord[]);

    return NextResponse.json({ meals });
  } catch (err) {
    console.error("GET /api/meals failed:", err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
