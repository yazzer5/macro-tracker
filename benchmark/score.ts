export const MEASURES = ["grams", "calories", "protein_g", "carbs_g", "fat_g"] as const;
export type Measure = (typeof MEASURES)[number];
export type Totals = Record<Measure, number>;

/** One photographed meal with its weighed values. */
export interface Meal {
  id: string;
  /** Path to the photo, relative to the file listing the meals. */
  photo: string;
  /** What a user would have typed with the photo. Leave out to test the photo alone. */
  note?: string;
  truth: Totals;
}

/** The AI's answer for one meal, or why there wasn't one. */
export type Result = {
  id: string;
  seconds: number;
  items?: string;
  /** Which version of the app's code gave the answer. Missing in older files. */
  version?: string;
} & (
  | { estimate: Totals; error?: undefined }
  | { estimate?: undefined; error: string }
);

export interface Score {
  /** Total error divided by the total of the true values, so tiny meals don't dominate. */
  error: number;
  /** Above zero means it guesses high overall, below zero low. */
  bias: number;
  /** The error of a typical (median) meal. */
  typical: number;
  /** Share of meals within 20% of the true value. */
  within20: number;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function score(pairs: { truth: number; estimate: number }[]): Score {
  const total = sum(pairs.map((p) => p.truth));
  const share = pairs.map((p) => {
    const off = Math.abs(p.estimate - p.truth);
    return p.truth > 0 ? off / p.truth : off > 0 ? Infinity : 0;
  });
  return {
    error: sum(pairs.map((p) => Math.abs(p.estimate - p.truth))) / total,
    bias: sum(pairs.map((p) => p.estimate - p.truth)) / total,
    typical: median(share),
    within20: share.filter((s) => s <= 0.2).length / pairs.length,
  };
}

/** Recalculates a figure on random samples of the meals and gives the range holding 95% of the results. */
function resampledRange<T>(meals: T[], figure: (sample: T[]) => number, rounds = 2000): [number, number] {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const figures = Array.from({ length: rounds }, () =>
    figure(meals.map(() => meals[Math.floor(random() * meals.length)]))
  ).sort((a, b) => a - b);
  return [figures[Math.floor(rounds * 0.025)], figures[Math.floor(rounds * 0.975)]];
}

/** The range the error would likely fall in with a different sample of meals. */
export function errorRange(pairs: { truth: number; estimate: number }[]): [number, number] {
  return resampledRange(pairs, (sample) => score(sample).error);
}

/** With fewer meals than this, resampling makes chance differences look certain. */
const FEWEST_TO_JUDGE = 10;

/** Compares two runs on the same meals. Each sample keeps a meal's two answers together. */
export function compare(meals: { truth: number; before: number; after: number }[]) {
  const scores = (sample: typeof meals) => ({
    before: score(sample.map((m) => ({ truth: m.truth, estimate: m.before }))),
    after: score(sample.map((m) => ({ truth: m.truth, estimate: m.after }))),
  });
  const difference = (s: ReturnType<typeof scores>) => s.after.error - s.before.error;
  const overall = scores(meals);
  const range = resampledRange(meals, (sample) => difference(scores(sample)));
  const verdict =
    meals.length < FEWEST_TO_JUDGE
      ? "too few meals to tell"
      : range[1] < 0
        ? "clearly better"
        : range[0] > 0
          ? "clearly worse"
          : "could be chance";
  return { ...overall, change: difference(overall), range, verdict };
}

/**
 * The calories if the AI had got the weight right, leaving only its error in calories per gram.
 * Null when it gave no weight, because then it has no calories per gram either.
 */
export function atTrueWeight(estimate: Totals, truth: Totals): number | null {
  return estimate.grams > 0 ? (estimate.calories / estimate.grams) * truth.grams : null;
}

/** Splits the calorie error into its two causes, on the meals where the AI gave a weight. */
export function splitCalories(meals: { truth: Totals; estimate: Totals }[]) {
  const usable = meals.filter((m) => m.estimate.grams > 0 && m.truth.grams > 0);
  const scored = (calories: (m: (typeof meals)[number]) => number) =>
    score(usable.map((m) => ({ truth: m.truth.calories, estimate: calories(m) })));
  return {
    count: usable.length,
    actual: scored((m) => m.estimate.calories),
    rightWeight: scored((m) => atTrueWeight(m.estimate, m.truth)!),
    rightDensity: scored((m) => (m.truth.calories / m.truth.grams) * m.estimate.grams),
  };
}

export const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "n/a");
export const signed = (x: number) => (Math.round(x * 100) > 0 ? "+" : "") + pct(x);
