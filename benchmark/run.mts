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
import { codeVersion, readResults, versionsOf } from "./results";
import { errorRange, MEASURES, median, pct, score, signed, splitCalories, type Meal, type Result } from "./score";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    limit: { type: "string" },
    /** Names the run, so results from different prompts are kept apart. */
    name: { type: "string", default: "default" },
    /** Requests at a time. Normally 4, or 1 for a model on your own computer or network. */
    parallel: { type: "string" },
  },
});

function wholeNumber(name: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`--${name} must be a whole number above 0`);
  return Number(value);
}
const limit = wholeNumber("limit", values.limit);

const dir = positionals[0];
if (!dir) throw new Error("Say which folder of meals to test, for example benchmark/data/nutrition5k-tune");
const config = aiConfigFromEnv();
if (!config) throw new Error("No AI is set up. Set the AI variables described in .env.example.");

// A local model answers one request at a time, so extra ones only wait, and the wait counts as answering time.
const isLocal =
  config.baseUrl !== undefined &&
  /^(localhost|\[::1\]|(127|10|192\.168)\.[\d.]+)$/.test(new URL(config.baseUrl).hostname);
const parallel = wholeNumber("parallel", values.parallel) ?? (isLocal ? 1 : 4);

const all: Meal[] = JSON.parse(fs.readFileSync(path.join(dir, "meals.json"), "utf8"));
const meals = all.slice(0, limit);

// Each answer is saved as it arrives, so a stopped run carries on without paying twice.
const safe = (s: string) => s.replace(/[^\w.-]+/g, "_");
const file = path.join(dir, `results-${safe(config.model)}-${safe(values.name)}.jsonl`);
const done = fs.existsSync(file) ? readResults(file) : new Map<string, Result>();

// Answers from another prompt would be mixed in without anyone noticing.
const version = codeVersion();
const saved = versionsOf(done.values());
if ([...saved].some((v) => v !== undefined && v !== version)) {
  throw new Error(
    `The prompt or analysis code has changed since the answers in ${file} were saved. ` +
      `Give this run its own name, for example --name ${version}`
  );
}

async function test(meal: Meal): Promise<Result> {
  const start = Date.now();
  const seconds = () => Math.round((Date.now() - start) / 100) / 10;
  try {
    const image = sniffImage(fs.readFileSync(path.join(dir, meal.photo)));
    if (!image) throw new Error(`${meal.photo} isn't a supported image`);
    const { items } = await analyzeMeal(config!, { image, note: meal.note });
    const { fiber_g: _, ...totals } = sumNutrients(items);
    const grams = items.reduce((g, i) => g + i.estimated_grams, 0);
    return {
      id: meal.id,
      seconds: seconds(),
      version,
      items: items.map((i) => `${i.name} (${i.estimated_grams} g)`).join(", "),
      estimate: { grams, ...totals },
    };
  } catch (err) {
    return { id: meal.id, seconds: seconds(), version, error: err instanceof Error ? err.message : String(err) };
  }
}

const waiting = meals.filter((m) => !done.get(m.id)?.estimate);
console.log(`${config.model}: ${meals.length} meals, ${waiting.length} still to test`);
const queue = [...waiting];
await Promise.all(
  Array.from({ length: parallel }, async () => {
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

const notes: string[] = [];
if (answered.length < meals.length) {
  notes.push("The averages leave out the unanswered meals, so use benchmark:compare to set this run against another.");
}
if (saved.has(undefined)) {
  notes.push(
    "Some or all answers were saved before the benchmark recorded the prompt's version. " +
      "They may come from an older prompt. To test the current one, use a new --name."
  );
}
const split = splitCalories(answered);
const splitRow = (label: string, s: typeof split.actual) => `| ${label} | ${pct(s.error)} | ${signed(s.bias)} |`;
const report = [
  `## ${config.model}`,
  "",
  `Answered ${answered.length} of ${meals.length} meals, typically in ${median(answered.map((a) => a.seconds))} s.`,
  ...notes.flatMap((note) => ["", note]),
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
  ...(split.count > 0
    ? [
        "",
        `Where the calorie error comes from, on the ${split.count} meals given a weight:`,
        "",
        "| Calories | Average error | Leans |",
        "|---|---|---|",
        splitRow("as estimated", split.actual),
        splitRow("had the weight been right", split.rightWeight),
        splitRow("had the calories per gram been right", split.rightDensity),
      ]
    : []),
].join("\n");
fs.writeFileSync(file.replace(/\.jsonl$/, ".md"), report + "\n");
console.log(`\n${report}`);
