import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MealAnalysis, MealRecord, MealType } from "./types";

export const MEAL_PHOTOS_BUCKET = "meal-photos";

interface SaveMealInput {
  supabase: SupabaseClient;
  userId: string;
  imageBytes: Buffer;
  mimeType: string;
  analysis: MealAnalysis;
  mealType: MealType;
}

/**
 * Persists a photo + its analysis: uploads the image to Supabase Storage
 * under the owning user's folder, then inserts a row into `meals`. The
 * returned `image_url` is the storage object path, not a displayable URL —
 * the caller (API route) converts it to a signed URL before responding,
 * since the bucket is private. Kept separate from analyzeFood so a future
 * integration (e.g. Google Sheets sync) can be bolted on here — append a
 * call after the insert below — without touching the vision logic.
 */
export async function saveMeal({
  supabase,
  userId,
  imageBytes,
  mimeType,
  analysis,
  mealType,
}: SaveMealInput): Promise<MealRecord> {
  const ext = extensionForMimeType(mimeType);
  const path = `${userId}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(MEAL_PHOTOS_BUCKET)
    .upload(path, imageBytes, { contentType: mimeType, upsert: false });

  if (uploadError) {
    throw new Error(`Failed to upload photo: ${uploadError.message}`);
  }

  const { data, error: insertError } = await supabase
    .from("meals")
    .insert({
      user_id: userId,
      image_url: path,
      meal_type: mealType,
      items: analysis.items,
      total_calories: analysis.total_calories,
      protein_g: analysis.protein_g,
      carbs_g: analysis.carbs_g,
      fat_g: analysis.fat_g,
      fiber_g: analysis.fiber_g,
      confidence: analysis.confidence,
      notes: analysis.notes,
    })
    .select()
    .single();

  if (insertError) {
    throw new Error(`Failed to save meal: ${insertError.message}`);
  }

  // Future: await syncMealToGoogleSheets(data as MealRecord);

  return data as MealRecord;
}

function extensionForMimeType(mimeType: string): string {
  const [, subtype] = mimeType.split("/");
  return subtype && /^[a-z0-9]+$/i.test(subtype) ? subtype : "jpg";
}
