import {
  NUTRIENT_KEYS,
  type CompleteFoodItem,
  type FoodItem,
  type MealRecord,
  type Nutrients,
} from "./types";

export const round1 = (n: number) => Math.round(n * 10) / 10;

export const emptyNutrients = (): Nutrients => ({
  calories: 0,
  protein_g: 0,
  carbs_g: 0,
  fat_g: 0,
  fiber_g: 0,
});

/** Turns values per 100 g into values for a portion. */
export function portionFromPer100g(per100g: Nutrients, grams: number): Nutrients {
  const clean = sanitizePer100g(per100g);
  const out = emptyNutrients();
  for (const key of NUTRIENT_KEYS) out[key] = round1((clean[key] * grams) / 100);
  return out;
}

/**
 * Corrects physically impossible values. 100 g of food can't hold more than
 * 100 g of a macro or about 900 kcal (pure fat), and its calories can't be far
 * below what its own macros add up to. Calories above that sum are left alone,
 * because alcohol has calories that no macro accounts for.
 */
export function sanitizePer100g(n: Nutrients): Nutrients {
  const cap = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  const carbs_g = cap(n.carbs_g, 100);
  const out: Nutrients = {
    calories: cap(n.calories, 900),
    protein_g: cap(n.protein_g, 100),
    carbs_g,
    fat_g: cap(n.fat_g, 100),
    fiber_g: cap(n.fiber_g, carbs_g),
  };
  const netCarbs = out.carbs_g - out.fiber_g;
  const fromMacros = 4 * out.protein_g + 4 * netCarbs + 9 * out.fat_g;
  if (out.calories < fromMacros * 0.75) out.calories = cap(round1(fromMacros), 900);
  return out;
}

export function sumNutrients(items: Partial<Nutrients>[]): Nutrients {
  const total = emptyNutrients();
  for (const item of items) {
    for (const key of NUTRIENT_KEYS) total[key] += item[key] ?? 0;
  }
  for (const key of NUTRIENT_KEYS) total[key] = round1(total[key]);
  return total;
}

/** Rescales a portion's nutrients to a new weight. */
export function scaleNutrients(n: Nutrients, fromGrams: number, toGrams: number): Nutrients {
  if (fromGrams <= 0) return n;
  const out = emptyNutrients();
  for (const key of NUTRIENT_KEYS) out[key] = round1((n[key] * toGrams) / fromGrams);
  return out;
}

export function isComplete(item: FoodItem): item is CompleteFoodItem {
  return NUTRIENT_KEYS.every((key) => typeof item[key] === "number");
}

export function mealNutrients(meal: MealRecord): Nutrients {
  return {
    calories: meal.total_calories,
    protein_g: meal.protein_g,
    carbs_g: meal.carbs_g,
    fat_g: meal.fat_g,
    fiber_g: meal.fiber_g,
  };
}

/**
 * Items ready for the editor. Older meals only stored totals, so there is no
 * honest way to split them per food: those become a single combined row.
 */
export function editableItems(meal: MealRecord): CompleteFoodItem[] {
  if (meal.items.length > 0 && meal.items.every(isComplete)) return meal.items;
  return [
    {
      name: meal.items.map((i) => i.name).join(", ").slice(0, 200) || "Meal",
      estimated_grams: round1(meal.items.reduce((sum, i) => sum + i.estimated_grams, 0)),
      ...mealNutrients(meal),
    },
  ];
}
