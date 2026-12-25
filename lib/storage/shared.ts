import type { Correction } from "../ai/analyzeMeal";
import type { MealImage } from "../ai/providers";
import { sumNutrients } from "../nutrition";
import type { FoodItem } from "../types";

const EXTENSIONS: Record<MealImage["mimeType"], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export const extensionFor = (mimeType: MealImage["mimeType"]) => EXTENSIONS[mimeType];

/** Identifies an image from its first bytes, ignoring whatever type was claimed. */
export function sniffImage(bytes: Buffer): MealImage | null {
  const ascii = (start: number, end: number) => bytes.toString("latin1", start, end);
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { bytes, mimeType: "image/jpeg" };
  }
  if (ascii(1, 4) === "PNG") return { bytes, mimeType: "image/png" };
  if (ascii(0, 4) === "GIF8") return { bytes, mimeType: "image/gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { bytes, mimeType: "image/webp" };
  return null;
}

export function totalColumns(items: FoodItem[]) {
  const { calories, ...macros } = sumNutrients(items);
  return { total_calories: calories, ...macros };
}

/** Drops edits that left the foods and weights as the AI had them. */
export function realCorrections(rows: Correction[]): Correction[] {
  const key = (items: FoodItem[]) =>
    JSON.stringify(items.map((i) => [i.name, Math.round(i.estimated_grams)]));
  return rows.filter((row) => key(row.before) !== key(row.after));
}
