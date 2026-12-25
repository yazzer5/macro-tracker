import { AppError } from "../errors";
import { portionFromPer100g, round1 } from "../nutrition";
import {
  NUTRIENT_KEYS,
  type AiConfig,
  type CompleteFoodItem,
  type FoodItem,
  type MealAnalysis,
  type Nutrients,
} from "../types";
import { callModel, type MealImage } from "./providers";

/** A past estimate and what the user changed it to. */
export interface Correction {
  before: FoodItem[];
  after: FoodItem[];
}

export interface AnalyzeInput {
  image?: MealImage;
  /** What the user said about the meal, such as weights or cooking method. */
  note?: string;
  /** Set when correcting a logged meal. The note and history are then left out. */
  revision?: { previous: CompleteFoodItem[]; correction: string };
  /** Recent corrections to other meals. */
  history?: Correction[];
}

const SYSTEM_PROMPT = `You estimate the nutrition of a meal for a macro-tracking app, from a photo, a description, or both.

For each distinct food or drink the user is having:
1. Identify it as specifically as you can, including how it was prepared ("chicken thigh, skin on, roasted" rather than "chicken"). List sauces, dressings, spreads and drinks as their own items. If a food was clearly cooked in oil or butter, list that fat as its own item with a realistic amount, unless its values already include it.
2. Estimate its edible weight in grams as served. Leave out bones, shells and peel. Judge size from things in the frame: a dinner plate is about 27 cm across, a fork about 19 cm long, a tablespoon holds 15 ml. Consider the depth and density of the food, not only the area it covers. Raw leafy greens are mostly air: a loose cup weighs only 20 to 30 g. Judge each food by what is there instead of assuming a standard serving; a garnish or a few bites can weigh under 20 g.
3. Give its nutrients per 100 g in the state it is eaten (cooked values for cooked food), using standard food-composition data. Total carbohydrate includes fiber.

The app multiplies weights by per-100 g values itself, so do not work out nutrient totals.

Rules:
- Facts from the user (weights, ingredients, brands, how much was eaten) override what you see.
- Give your best single estimate of the most likely portion. Don't lean high or low.
- Leave out food that clearly belongs to someone else at the table, and mention it in the notes.
- Confidence is "high" when the food is clear and its size can be judged, "medium" when the portion is a rough guess, and "low" when the food is hidden, blended or hard to identify.
- Notes are one or two short sentences for the user, saying what is most uncertain and what detail would help. Leave them empty if nothing is worth saying.
- If there is no food, return an empty items list, "low" confidence, and say so in the notes.`;

// Judging the whole meal first is meant to stop the weight from growing with the number of
// foods listed. These instructions are only for new estimates: a correction has no total, and
// must not drop logged foods just because they can't be seen.
const ESTIMATE_FORMAT = `Before listing the foods, judge "total_grams": the edible weight of everything the user is having, food and drink together. Judge it from how much of the plate, bowl or glass is filled and how deep, or from the description. Then split that weight among the foods, so that their grams add up to about the total. Weights the user gave stay exactly as given, and the total must fit them.

From a photo, list only foods you can see or the user mentioned, plus any cooking fat. Don't add sides or toppings because they usually come with such a meal. If you can't tell what a food is, describe what you see instead of guessing a specific dish.

Reply with only a JSON object in this form:
{"total_grams":0,"items":[{"name":"","grams":0,"per_100g":{"calories":0,"protein_g":0,"carbs_g":0,"fat_g":0,"fiber_g":0}}],"confidence":"high","notes":""}`;

const CORRECTION_FORMAT = `You are correcting a meal that is already logged as a numbered list of foods. Return only what changes; the app keeps every other food as it is.
- In "items", put each food that is wrong, as it should be, with "replaces" set to its number. For a food that was missing, set "replaces" to 0.
- In "removed", put the number of each food the user says they didn't have. Example: if they didn't have food 2, reply with "items":[] and "removed":[2].

Reply with only a JSON object in this form:
{"items":[{"replaces":1,"name":"","grams":0,"per_100g":{"calories":0,"protein_g":0,"carbs_g":0,"fat_g":0,"fiber_g":0}}],"removed":[],"confidence":"high","notes":""}`;

const number = { type: "number" };
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const food = {
  name: { type: "string" },
  grams: number,
  per_100g: object(Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, number]))),
};
const verdict = {
  confidence: { type: "string", enum: ["high", "medium", "low"] },
  notes: { type: "string" },
};
// The total comes first because models write the keys in this order. It only guides the split:
// the app uses the weights of the foods, some of which may be the user's own.
const ESTIMATE_SCHEMA = object({ total_grams: number, items: { type: "array", items: object(food) }, ...verdict });
const CORRECTION_SCHEMA = object({
  items: { type: "array", items: object({ replaces: { type: "integer" }, ...food }) },
  removed: { type: "array", items: { type: "integer" } },
  ...verdict,
});

export async function analyzeMeal(config: AiConfig, input: AnalyzeInput): Promise<MealAnalysis> {
  const { image, revision } = input;
  const raw = await callModel(config, {
    system: `${SYSTEM_PROMPT}\n\n${revision ? CORRECTION_FORMAT : ESTIMATE_FORMAT}`,
    text: buildPrompt(input),
    image,
    schema: revision ? CORRECTION_SCHEMA : ESTIMATE_SCHEMA,
  });
  return revision ? parseCorrection(raw, revision.previous) : parseAnalysis(raw);
}

const listItems = (items: FoodItem[]) =>
  items.map((i) => `${i.name} (${round1(i.estimated_grams)} g)`).join(", ") || "nothing";

function describePortion(item: CompleteFoodItem): string {
  return (
    `${item.name}: ${round1(item.estimated_grams)} g, ${item.calories} kcal, ${item.protein_g} g protein, ${item.carbs_g} g carbs, ` +
    `${item.fat_g} g fat, ${item.fiber_g} g fiber`
  );
}

export function buildPrompt({ image, note, revision, history }: AnalyzeInput): string {
  // A correction starts from the logged meal alone. The first description is already reflected
  // in it, and repeating it makes models undo edits the user made since.
  if (revision) {
    return [
      `Correct this logged meal${image ? ", shown in the photo" : ""}.`,
      `Logged now, for the whole portion of each food:\n` +
        revision.previous.map((item, i) => `${i + 1}. ${describePortion(item)}`).join("\n"),
      `The user says this is wrong with it:\n${revision.correction}`,
    ].join("\n\n");
  }

  const parts = [image ? "Estimate the meal in this photo." : "Estimate this meal from its description."];
  if (note) parts.push(`What the user said about it:\n${note}`);
  if (history?.length) {
    parts.push(
      `This user corrected some of your earlier estimates of other meals. Use them only to judge ` +
        `their usual foods and portions. They say nothing about what is in this meal.\n` +
        history.map((c) => `- ${listItems(c.before)} -> ${listItems(c.after)}`).join("\n")
    );
  }
  return parts.join("\n\n");
}

export function parseAnalysis(raw: string): MealAnalysis {
  const data = readReply(raw);
  return { items: data.items.map((entry) => readFood(entry, raw)), ...readVerdict(data) };
}

/** Applies the changes to the logged foods. Foods the model didn't mention stay exactly as they were. */
export function parseCorrection(raw: string, previous: CompleteFoodItem[]): MealAnalysis {
  const data = readReply(raw);
  const replacements = new Map<number, CompleteFoodItem[]>();
  const added: CompleteFoodItem[] = [];
  for (const entry of data.items) {
    const number = toNumber(entry?.replaces) ?? 0;
    const item = readFood(entry, raw);
    if (previous[number - 1]) replacements.set(number, [...(replacements.get(number) ?? []), item]);
    else added.push(item);
  }
  const removed = new Set(Array.isArray(data.removed) ? data.removed.map(toNumber) : []);
  if (replacements.size + added.length + removed.size === 0) {
    throw new AppError("The AI didn't change anything. Try saying it another way, or edit the foods yourself.", 422);
  }
  const kept = previous.flatMap((item, i) => replacements.get(i + 1) ?? (removed.has(i + 1) ? [] : [item]));
  return { items: [...kept, ...added], ...readVerdict(data) };
}

type Json = Record<string, unknown>;

/** Finds the JSON in a reply, tolerating what smaller models tend to add around it. */
function readReply(raw: string): Json & { items: Json[] } {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "");
  let data: Json;
  try {
    data = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    throw unreadable(raw);
  }
  if (!Array.isArray(data.items)) throw unreadable(raw);
  return data as Json & { items: Json[] };
}

function readFood(entry: Json | null, raw: string): CompleteFoodItem {
  const per100g = (entry?.per_100g ?? {}) as Json;
  const grams = toNumber(entry?.grams);
  const name = typeof entry?.name === "string" ? entry.name.trim().slice(0, 200) : "";
  const nutrients = {} as Nutrients;
  for (const key of NUTRIENT_KEYS) {
    const value = toNumber(per100g[key]);
    if (value === null) throw unreadable(raw);
    nutrients[key] = value;
  }
  if (!name || grams === null || grams < 0) throw unreadable(raw);
  return { name, estimated_grams: round1(grams), ...portionFromPer100g(nutrients, grams) };
}

function readVerdict({ confidence, notes }: Json): Pick<MealAnalysis, "confidence" | "notes"> {
  return {
    confidence: confidence === "high" || confidence === "medium" ? confidence : "low",
    notes: typeof notes === "string" ? notes.trim() : "",
  };
}

function toNumber(x: unknown): number | null {
  const n = typeof x === "string" && x.trim() ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function unreadable(raw: string): AppError {
  console.error("Unreadable AI reply:", raw.slice(0, 1000));
  return new AppError(
    "The AI's answer wasn't in the expected format. Try again, or use a more capable model.",
    502
  );
}
