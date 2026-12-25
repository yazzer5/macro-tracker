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
export type Result = { id: string; seconds: number; items?: string } & (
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

/** The range the error would likely fall in with a different sample of meals (95%, by resampling). */
export function errorRange(pairs: { truth: number; estimate: number }[], rounds = 2000): [number, number] {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const errors = Array.from({ length: rounds }, () =>
    score(pairs.map(() => pairs[Math.floor(random() * pairs.length)])).error
  ).sort((a, b) => a - b);
  return [errors[Math.floor(rounds * 0.025)], errors[Math.floor(rounds * 0.975)]];
}
