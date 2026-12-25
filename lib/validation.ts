import { AppError } from "./errors";
import {
  MEAL_TYPES,
  NUTRIENT_KEYS,
  type CompleteFoodItem,
  type MealType,
  type Nutrients,
  type Targets,
} from "./types";

const MAX_ITEMS = 50;
const MAX_VALUE = 20_000;
/** How far a device's clock may run ahead of the server's. */
const CLOCK_MARGIN_MS = 15 * 60_000;

export function parseMealType(value: unknown): MealType {
  if (!MEAL_TYPES.includes(value as MealType)) {
    throw new AppError("Choose breakfast, lunch, dinner or snack.");
  }
  return value as MealType;
}

export function parseDate(value: unknown): string {
  const date = new Date(typeof value === "string" ? value : NaN);
  if (Number.isNaN(date.getTime())) throw new AppError("That date isn't valid.");
  return date.toISOString();
}

/** When a meal was eaten. Days are hidden until they start, so a meal dated ahead would seem lost. */
export function parseMealTime(value: unknown): string {
  const time = parseDate(value);
  if (Date.parse(time) > Date.now() + CLOCK_MARGIN_MS) {
    throw new AppError("A meal can't be in the future. If the time looks right, check this device's clock.");
  }
  return time;
}

export function parseText(value: unknown, max = 1000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseAmount(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > MAX_VALUE) {
    throw new AppError(`${label} must be a number from 0 to ${MAX_VALUE}.`);
  }
  return value;
}

export function parseItems(value: unknown): CompleteFoodItem[] {
  if (!Array.isArray(value) || value.length === 0) throw new AppError("Add at least one food.");
  if (value.length > MAX_ITEMS) throw new AppError(`A meal can have up to ${MAX_ITEMS} foods.`);
  return value.map((entry) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const name = parseText(item.name, 200);
    if (!name) throw new AppError("Every food needs a name.");
    const nutrients = {} as Nutrients;
    for (const key of NUTRIENT_KEYS) nutrients[key] = parseAmount(item[key], `Nutrition for ${name}`);
    return { name, estimated_grams: parseAmount(item.estimated_grams, `The weight of ${name}`), ...nutrients };
  });
}

/** Zero or missing means "no target". */
export function parseTargets(value: unknown): Targets {
  const input = (value ?? {}) as Record<string, unknown>;
  const targets: Targets = {};
  for (const key of NUTRIENT_KEYS) {
    if (input[key]) targets[key] = parseAmount(input[key], "Each target");
  }
  return targets;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (typeof body !== "object" || body === null) throw new AppError("The request wasn't valid JSON.");
  return body;
}
