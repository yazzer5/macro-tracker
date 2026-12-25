import { describe, expect, it } from "vitest";
import { editableItems, portionFromPer100g, sanitizePer100g, scaleNutrients, sumNutrients } from "../lib/nutrition";
import type { MealRecord } from "../lib/types";

const rice = { calories: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, fiber_g: 0.4 };

describe("portions", () => {
  it("scales values per 100 g to the portion", () => {
    expect(portionFromPer100g(rice, 250)).toEqual({ calories: 325, protein_g: 6.8, carbs_g: 70, fat_g: 0.8, fiber_g: 1 });
  });

  it("rescales a portion and survives a zero starting weight", () => {
    expect(scaleNutrients(rice, 100, 50).calories).toBe(65);
    expect(scaleNutrients(rice, 0, 50)).toEqual(rice);
  });

  it("adds items without floating-point noise and treats missing values as zero", () => {
    expect(sumNutrients([{ protein_g: 0.1 }, { protein_g: 0.2 }, {}]).protein_g).toBe(0.3);
  });
});

describe("impossible values", () => {
  it("raises calories that are far below what the macros add up to", () => {
    expect(sanitizePer100g({ calories: 50, protein_g: 0, carbs_g: 0, fat_g: 100, fiber_g: 0 }).calories).toBe(900);
  });

  it("leaves alcohol alone, whose calories come from no macro", () => {
    const wine = { calories: 85, protein_g: 0.1, carbs_g: 2.6, fat_g: 0, fiber_g: 0 };
    expect(sanitizePer100g(wine)).toEqual(wine);
  });

  it("caps values and never lets fiber exceed carbs", () => {
    expect(sanitizePer100g({ calories: 5000, protein_g: 300, carbs_g: 10, fat_g: -5, fiber_g: 40 })).toEqual({
      calories: 900, protein_g: 100, carbs_g: 10, fat_g: 0, fiber_g: 10,
    });
  });
});

it("combines the items of older meals, which only stored totals", () => {
  const meal = {
    items: [{ name: "Biryani", estimated_grams: 300 }, { name: "Raita", estimated_grams: 60 }],
    total_calories: 650, protein_g: 25, carbs_g: 85, fat_g: 22, fiber_g: 4,
  } as MealRecord;
  expect(editableItems(meal)).toEqual([
    { name: "Biryani, Raita", estimated_grams: 360, calories: 650, protein_g: 25, carbs_g: 85, fat_g: 22, fiber_g: 4 },
  ]);
});
