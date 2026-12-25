import Anthropic from "@anthropic-ai/sdk";
import type { FoodItem, MealAnalysis } from "./types";

const MODEL = "claude-sonnet-5";

const SYSTEM_PROMPT = `You are a nutrition-estimation engine embedded in a macro-tracking app. A user (training for muscle building, so protein accuracy matters most, but calories/carbs/fat/fiber all matter too) has submitted a photo of a meal. Your job is to identify the food and return accurate macro estimates.

Work through this internally, step by step, before producing output:
1. Identify every distinct food item visible in the photo (including sauces, oils, dressings, and drinks — they carry real calories).
2. For each item, estimate its weight/volume in grams. Use any size reference visible in the frame to calibrate — plate diameter (a standard dinner plate is ~27cm), utensils (a standard fork is ~19cm, tablespoon ~15ml), cups, cans, hands, or other known objects. If no reliable reference is visible, estimate from typical restaurant/home portion sizes for that food, and say so in "notes".
3. Convert each item's estimated grams to calories, protein, carbs, fat, and fiber using standard nutrition data (USDA-style values per 100g for that food), then sum across items for the meal totals.
4. Default to conservative, realistic portion estimates rather than optimistic ones — e.g. if a portion could plausibly be 150-250g, lean toward 180-200g rather than assuming the largest reasonable portion. Do not round obviously partial/small portions up to "generous" ones.
5. Assess your own confidence honestly:
   - "high": food is clearly visible, well-lit, unobscured, and there's a usable size reference.
   - "medium": food is identifiable but portion size is a rough guess, or lighting/angle is imperfect.
   - "low": food is partially obscured, poorly lit, mixed/blended so components can't be distinguished, or there's no size reference at all and the dish size is genuinely ambiguous.
   Never silently guess through ambiguity — if confidence is medium or low, say exactly why in "notes" (e.g. "no size reference visible, estimate may be off", "sauce partially obscures portion size").

Output requirements — read carefully:
- Respond with ONLY a single raw JSON object. No prose, no explanation, no markdown code fences, no leading/trailing text of any kind.
- The JSON object must match exactly this shape:

{
  "items": [
    { "name": string, "estimated_grams": number }
  ],
  "total_calories": number,
  "protein_g": number,
  "carbs_g": number,
  "fat_g": number,
  "fiber_g": number,
  "confidence": "high" | "medium" | "low",
  "notes": string
}

- All numeric fields are numbers (not strings), rounded to whole numbers except grams which may have one decimal place.
- "items" must list every distinct food/drink identified, each with its own estimated_grams.
- "notes" is always present (use "" only if there is genuinely nothing worth flagging — for medium/low confidence it must explain why).
- If the image contains no identifiable food at all, return items: [] and all macro fields as 0, confidence: "low", and explain in notes.`;

/**
 * Sends a food photo to Claude's vision API and returns structured macro
 * estimates. Deliberately independent of HTTP/Next.js so it can be reused
 * by any future entry point (e.g. a Telegram bot webhook handler) that has
 * raw image bytes.
 */
export async function analyzeFood(
  imageBytes: Buffer,
  mimeType: string
): Promise<MealAnalysis> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("Missing ANTHROPIC_API_KEY env var");
  }

  const anthropic = new Anthropic({ apiKey });
  const base64Image = imageBytes.toString("base64");
  const mediaType = normalizeMimeType(mimeType);

  const message = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 4096,
    output_config: { effort: "medium" },
    system: [
      {
        type: "text",
        text: SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType,
              data: base64Image,
            },
          },
          {
            type: "text",
            text: "Analyze this meal photo and return the macros JSON as instructed.",
          },
        ],
      },
    ],
  });

  const textBlock = message.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Claude response contained no text content");
  }

  return parseAnalysis(textBlock.text);
}

function normalizeMimeType(
  mimeType: string
): "image/jpeg" | "image/png" | "image/webp" | "image/gif" {
  switch (mimeType) {
    case "image/png":
    case "image/webp":
    case "image/gif":
      return mimeType;
    default:
      return "image/jpeg";
  }
}

function parseAnalysis(raw: string): MealAnalysis {
  // Claude is instructed to return raw JSON only, but strip stray code
  // fences defensively in case a response includes them anyway.
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    console.error("Claude returned non-JSON output:", cleaned);
    throw new Error(`Claude returned non-JSON output: ${cleaned.slice(0, 200)}`);
  }

  const normalized = normalizeAnalysis(parsed);
  if (!normalized) {
    console.error("Claude's JSON did not match the expected macro schema:", cleaned);
    throw new Error(
      `Claude's JSON did not match the expected macro schema: ${cleaned.slice(0, 500)}`
    );
  }

  return normalized;
}

/**
 * Coerces a parsed response into MealAnalysis, tolerating minor deviations
 * (numbers sent as strings, a missing/empty notes field) rather than
 * rejecting the whole analysis outright. Returns null if the shape is too
 * far off to salvage.
 */
function normalizeAnalysis(value: unknown): MealAnalysis | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;

  const toNumber = (x: unknown): number | null => {
    if (typeof x === "number" && Number.isFinite(x)) return x;
    if (typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x))) return Number(x);
    return null;
  };

  if (!Array.isArray(v.items)) return null;
  const items = v.items.map((item) => {
    if (typeof item !== "object" || item === null) return null;
    const i = item as Record<string, unknown>;
    const grams = toNumber(i.estimated_grams);
    if (typeof i.name !== "string" || grams === null) return null;
    return { name: i.name, estimated_grams: grams };
  });
  if (items.some((i) => i === null)) return null;

  const total_calories = toNumber(v.total_calories);
  const protein_g = toNumber(v.protein_g);
  const carbs_g = toNumber(v.carbs_g);
  const fat_g = toNumber(v.fat_g);
  const fiber_g = toNumber(v.fiber_g);

  if (
    total_calories === null ||
    protein_g === null ||
    carbs_g === null ||
    fat_g === null ||
    fiber_g === null
  ) {
    return null;
  }

  if (v.confidence !== "high" && v.confidence !== "medium" && v.confidence !== "low") {
    return null;
  }

  return {
    items: items as FoodItem[],
    total_calories,
    protein_g,
    carbs_g,
    fat_g,
    fiber_g,
    confidence: v.confidence,
    notes: typeof v.notes === "string" ? v.notes : "",
  };
}
