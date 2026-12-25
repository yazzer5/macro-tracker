export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

export type Confidence = "high" | "medium" | "low";

export interface Nutrients {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}
export const NUTRIENT_KEYS = ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g"] as const;

/**
 * One food in a meal, with nutrients for the whole portion (not per 100 g).
 * Meals logged before per-item nutrients existed only have a name and weight.
 */
export interface FoodItem extends Partial<Nutrients> {
  name: string;
  estimated_grams: number;
}
export type CompleteFoodItem = FoodItem & Nutrients;

/** What the AI step returns for a photo or description. */
export interface MealAnalysis {
  items: CompleteFoodItem[];
  confidence: Confidence;
  notes: string;
}

/** A meal as the API returns it. */
export interface MealRecord {
  id: string;
  created_at: string;
  meal_type: MealType;
  items: FoodItem[];
  total_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  /** Null for meals typed in by hand. */
  confidence: Confidence | null;
  notes: string;
  /** What the user told the AI alongside the photo. */
  user_note: string;
  edited: boolean;
  photo_url: string | null;
}

/** Daily goals. A missing value means no goal is set for it. */
export type Targets = Partial<Nutrients>;

export type AiProvider = "anthropic" | "openai-compatible";

export interface AiConfig {
  provider: AiProvider;
  model: string;
  apiKey?: string;
  baseUrl?: string;
}

/** AI settings as sent to the browser. Never contains the key itself. */
export interface AiStatus {
  ready: boolean;
  /** True in local mode, where settings can be saved from the app. */
  editable: boolean;
  source: "saved" | "env" | null;
  provider: AiProvider | null;
  model: string | null;
  baseUrl: string | null;
  hasKey: boolean;
}

export interface SettingsResponse {
  targets: Targets;
  ai: AiStatus;
}
