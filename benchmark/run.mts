/**
 * Runs the app's own photo analysis on weighed meals and reports how far off it is.
 *
 *   npm run benchmark -- benchmark/data/nutrition5k-tune --limit 10
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { analyzeMeal } from "../lib/ai/analyzeMeal";
import { aiConfigFromEnv } from "../lib/ai/config";
import { sumNutrients } from "../lib/nutrition";
import { sniffImage } from "../lib/storage/shared";
import { errorRange, MEASURES, median, score, type Meal, type Result } from "./score";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    limit: { type: "string" },
    /** Names the run, so results from different prompts are kept apart. */
    name: { type: "string", default: "default" },
    /** Requests at a time. Use 1 for a model on your own computer. */
    parallel: { type: "string", default: "4" },
  },
});

const dir = positionals[0];
if (!dir) throw new Error("Say which folder of meals to test, for example benchmark/data/nutrition5k-tune");
const config = aiConfigFromEnv();
if (!config) throw new Error("No AI is set up. Set the AI variables described in .env.example.");

const all: Meal[] = JSON.parse(fs.readFileSync(path.join(dir, "meals.json"), "utf8"));
const meals = all.slice(0, values.limit ? Number(values.limit) : undefined);

// Each answer is saved as it arrives, so a stopped run carries on without paying twice.
const safe = (s: string) => s.replace(/[^\w.-]+/g, "_");
const file = path.join(dir, `results-${safe(config.model)}-${safe(values.name)}.jsonl`);
const done = new Map<string, Result>();
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const result: Result = JSON.parse(line);
    if (result.estimate) done.set(result.id, result);
  }
}

async function test(meal: Meal): Promise<Result> {
  const bytes = fs.readFileSync(path.join(dir, meal.photo));
  const image = sniffImage(bytes);
  if (!image) throw new Error(`${meal.photo} isn't a supported image`);
  const start = Date.now();
  const seconds = () => Math.round((Date.now() - start) / 100) / 10;
  try {
    const { items } = await analyzeMeal(config!, { image, note: meal.note });
    const { fiber_g: _, ...totals } = sumNutrients(items);
    const grams = items.reduce((g, i) => g + i.estimated_grams, 0);
    return {
      id: meal.id,
      seconds: seconds(),
      items: items.map((i) => `${i.name} (${i.estimated_grams} g)`).join(", "),
      estimate: { grams, ...totals },
    };
  } catch (err) {
    return { id: meal.id, seconds: seconds(), error: err instanceof Error ? err.message : String(err) };
  }
}

const waiting = meals.filter((m) => !done.has(m.id));
console.log(`${config.model}: ${meals.length} meals, ${waiting.length} still to test`);
const queue = [...waiting];
await Promise.all(
  Array.from({ length: Number(values.parallel) }, async () => {
    for (let meal = queue.shift(); meal; meal = queue.shift()) {
      const result = await test(meal);
      done.set(meal.id, result);
      fs.appendFileSync(file, JSON.stringify(result) + "\n");
      const { truth } = meal;
      console.log(
        result.estimate
          ? `${meal.id}  ${Math.round(result.estimate.calories)} kcal (really ${Math.round(truth.calories)}), ` +
              `${Math.round(result.estimate.grams)} g (really ${Math.round(truth.grams)})`
          : `${meal.id}  failed: ${result.error}`
      );
    }
  })
);

const answered = meals.flatMap((meal) => {
  const result = done.get(meal.id);
  return result?.estimate ? [{ truth: meal.truth, estimate: result.estimate, seconds: result.seconds }] : [];
});
if (answered.length === 0) throw new Error("No meal got an answer.");

const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "n/a");
const signed = (x: number) => (x > 0 ? "+" : "") + pct(x);
const report = [
  `## ${config.model}`,
  "",
  `Answered ${answered.length} of ${meals.length} meals, typically in ${median(answered.map((a) => a.seconds))} s.`,
  "",
  "| | Average error | Leans | Typical meal | Within 20% | Always guessing the middle meal |",
  "|---|---|---|---|---|---|",
  ...MEASURES.map((key) => {
    const pairs = answered.map((a) => ({ truth: a.truth[key], estimate: a.estimate[key] }));
    const s = score(pairs);
    const [low, high] = errorRange(pairs);
    const middle = median(pairs.map((p) => p.truth));
    const blind = score(pairs.map((p) => ({ truth: p.truth, estimate: middle })));
    return `| ${key} | ${pct(s.error)} (${pct(low)} to ${pct(high)}) | ${signed(s.bias)} | ${pct(s.typical)} | ${pct(s.within20)} | ${pct(blind.error)} |`;
  }),
].join("\n");
fs.writeFileSync(file.replace(/\.jsonl$/, ".md"), report + "\n");
console.log(`\n${report}`);
