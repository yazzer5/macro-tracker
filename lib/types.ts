export interface FoodItem {
  name: string;
  estimated_grams: number;
}

export type Confidence = "high" | "medium" | "low";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

/** The structured result Claude returns for a single food photo. */
export interface MealAnalysis {
  items: FoodItem[];
  total_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  confidence: Confidence;
  notes: string;
}

/** A row from the `meals` table, once analysis + photo have been persisted. */
export interface MealRecord extends MealAnalysis {
  id: string;
  user_id: string;
  created_at: string;
  /** A displayable URL once returned by the API (a signed URL, not a raw storage path). */
  image_url: string;
  /** Which meal of the day the user logged this under. */
  meal_type: MealType;
}
