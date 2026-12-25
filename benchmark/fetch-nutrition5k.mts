/**
 * Downloads a sample of Nutrition5k (Google Research, CC BY 4.0): cafeteria plates
 * whose ingredients were weighed one by one.
 *
 *   npm run benchmark:fetch -- --split tune --count 50
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Meal } from "./score";

const SOURCE = "https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset";
// "tune" is for improving the app. "test" is only for the results we publish.
const SPLITS: Record<string, string> = { tune: "depth_train_ids.txt", test: "depth_test_ids.txt" };

const { values } = parseArgs({
  options: { split: { type: "string", default: "tune" }, count: { type: "string", default: "50" } },
});
const split = values.split;
const count = Number(values.count);
if (!SPLITS[split]) throw new Error('--split must be "tune" or "test"');
if (!Number.isInteger(count) || count < 1) throw new Error("--count must be a whole number above 0");

async function download(file: string): Promise<Buffer> {
  const res = await fetch(`${SOURCE}/${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function readDishes(csv: string): Map<string, Meal["truth"]> {
  const dishes = new Map<string, Meal["truth"]>();
  for (const line of csv.split("\n")) {
    const [id, calories, grams, fat, carbs, protein] = line.split(",");
    if (!id?.startsWith("dish_")) continue;
    dishes.set(id, {
      grams: Number(grams),
      calories: Number(calories),
      protein_g: Number(protein),
      carbs_g: Number(carbs),
      fat_g: Number(fat),
    });
  }
  return dishes;
}

/** Skips nearly empty plates, and labels whose calories contradict their own macros. */
function usable(t: Meal["truth"]): boolean {
  if (t.grams < 100 || t.grams > 1500 || t.calories < 100) return false;
  const fromMacros = 4 * t.protein_g + 4 * t.carbs_g + 9 * t.fat_g;
  return Math.abs(fromMacros - t.calories) <= 0.2 * t.calories;
}

const [ids, cafe1, cafe2] = await Promise.all([
  download(`dish_ids/splits/${SPLITS[split]}`),
  download("metadata/dish_metadata_cafe1.csv"),
  download("metadata/dish_metadata_cafe2.csv"),
]);
const dishes = readDishes(`${cafe1}\n${cafe2}`);

// Hashing the id gives a fixed random order, so everyone tests the same plates
// and a bigger sample always contains the smaller one.
const order = (id: string) => createHash("sha256").update(id).digest("hex");
const queue = ids
  .toString()
  .split(/\s+/)
  .filter((id) => {
    const t = dishes.get(id);
    return t && usable(t);
  })
  .sort((a, b) => (order(a) < order(b) ? -1 : 1));

const dir = path.join(import.meta.dirname, "data", `nutrition5k-${split}`);
fs.mkdirSync(dir, { recursive: true });

const chosen = queue.slice(0, count);
const meals: Meal[] = [];
for (let i = 0; i < chosen.length; i += 8) {
  await Promise.all(
    chosen.slice(i, i + 8).map(async (id) => {
      const photo = path.join(dir, `${id}.png`);
      if (!fs.existsSync(photo)) fs.writeFileSync(photo, await download(`imagery/realsense_overhead/${id}/rgb.png`));
    })
  );
}
for (const id of chosen) meals.push({ id, photo: `${id}.png`, truth: dishes.get(id)! });
fs.writeFileSync(path.join(dir, "meals.json"), JSON.stringify(meals, null, 2));
console.log(`${meals.length} meals saved in ${path.relative(process.cwd(), dir)}`);
