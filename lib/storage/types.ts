import type { Correction } from "../ai/analyzeMeal";
import type { MealImage } from "../ai/providers";
import type { Confidence, FoodItem, MealRecord, MealType, Targets } from "../types";

export interface NewMeal {
  created_at: string;
  meal_type: MealType;
  items: FoodItem[];
  confidence: Confidence | null;
  notes: string;
  user_note: string;
  /** The AI's own first answer, kept so later corrections can be compared with it. */
  ai_items: FoodItem[] | null;
  photo?: MealImage;
}

export interface MealPatch {
  created_at?: string;
  meal_type?: MealType;
  items?: FoodItem[];
  confidence?: Confidence;
  notes?: string;
}

/** Everything the app needs from a database. Totals always follow from items. */
export interface MealStore {
  list(from: string, to: string): Promise<MealRecord[]>;
  get(id: string): Promise<MealRecord | null>;
  create(meal: NewMeal): Promise<MealRecord>;
  /** Changing the items marks the meal as edited. */
  update(id: string, patch: MealPatch): Promise<MealRecord | null>;
  remove(id: string): Promise<boolean>;
  photo(id: string): Promise<MealImage | null>;
  corrections(limit: number): Promise<Correction[]>;
  getTargets(): Promise<Targets>;
  saveTargets(targets: Targets): Promise<void>;
}
