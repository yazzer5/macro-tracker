import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { codeVersion, readResults, versionsOf } from "../benchmark/results";
import { atTrueWeight, compare, errorRange, score, splitCalories, type Totals } from "../benchmark/score";

it("scores error, direction and typical meal", () => {
  const s = score([
    { truth: 100, estimate: 110 },
    { truth: 200, estimate: 100 },
    { truth: 700, estimate: 700 },
  ]);
  expect(s.error).toBeCloseTo(0.11);
  expect(s.bias).toBeCloseTo(-0.09);
  expect(s.typical).toBeCloseTo(0.1);
  expect(s.within20).toBeCloseTo(2 / 3);
});

it("gives a range around the error that is the same every time", () => {
  const pairs = Array.from({ length: 30 }, (_, i) => ({ truth: 100 + i, estimate: 100 + ((i * 37) % 60) }));
  const [low, high] = errorRange(pairs);
  expect(low).toBeLessThan(score(pairs).error);
  expect(high).toBeGreaterThan(score(pairs).error);
  expect(errorRange(pairs)).toEqual([low, high]);
});

const totals = (grams: number, calories: number): Totals => ({ grams, calories, protein_g: 0, carbs_g: 0, fat_g: 0 });

it("tells a clear change from one that could be chance", () => {
  const meals = Array.from({ length: 50 }, (_, i) => {
    const truth = 300 + i * 5;
    const off = i % 2 ? 90 : -90;
    return { truth, before: truth + off, better: truth + off / 3, noise: truth + (i % 3 ? off * 1.3 : off * 0.5) };
  });
  const against = (after: "before" | "better" | "noise") =>
    compare(meals.map((m) => ({ truth: m.truth, before: m.before, after: m[after] })));

  const better = against("better");
  expect(better.verdict).toBe("clearly better");
  expect(better.change).toBeCloseTo(better.after.error - better.before.error);
  expect(better.range[0]).toBeLessThanOrEqual(better.change);
  expect(better.range[1]).toBeGreaterThanOrEqual(better.change);
  expect(against("noise").verdict).toBe("could be chance");
  expect(against("before")).toMatchObject({ change: 0, range: [0, 0], verdict: "could be chance" });
  expect(compare(meals.map((m) => ({ truth: m.truth, before: m.better, after: m.before }))).verdict).toBe(
    "clearly worse"
  );
});

it("won't call a change clear on a handful of meals", () => {
  expect(compare([{ truth: 100, before: 150, after: 110 }]).verdict).toBe("too few meals to tell");
});

it("splits the calorie error into weight and calories per gram", () => {
  // Half the weight at the right density, then the right weight at double the density.
  const split = splitCalories([
    { truth: totals(200, 400), estimate: totals(100, 200) },
    { truth: totals(200, 400), estimate: totals(200, 800) },
    { truth: totals(200, 400), estimate: totals(0, 0) },
  ]);
  expect(split.count).toBe(2);
  expect(split.actual.error).toBeCloseTo(600 / 800);
  expect(split.rightWeight.error).toBeCloseTo(400 / 800);
  expect(split.rightDensity.error).toBeCloseTo(200 / 800);
  expect(atTrueWeight(totals(0, 0), totals(200, 400))).toBeNull();
});

it("reads results files from before versions were recorded, and keeps answers over failures", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "benchmark-")), "results.jsonl");
  const lines = [
    { id: "a", seconds: 1, error: "timeout" },
    { id: "a", seconds: 2, estimate: totals(1, 1) },
    { id: "b", seconds: 1, version: "abc", estimate: totals(2, 2) },
    { id: "b", seconds: 1, version: "def", error: "timeout" },
  ];
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l) + "\n").join(""));
  const results = readResults(file);
  expect(results.get("a")?.estimate?.grams).toBe(1);
  expect(results.get("b")?.estimate?.grams).toBe(2);
  expect(versionsOf(results.values())).toEqual(new Set([undefined, "abc"]));
});

it("changes the version with the prompt or analysis code, but not with line endings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "benchmark-"));
  fs.mkdirSync(path.join(root, "lib/ai"), { recursive: true });
  const write = (file: string, text: string) => fs.writeFileSync(path.join(root, "lib", file), text);
  write("ai/analyzeMeal.ts", "prompt\none\n");
  write("nutrition.ts", "sums\n");
  const first = codeVersion(root);
  write("ai/analyzeMeal.ts", "prompt\r\none\r\n");
  write("ai/config.ts", "settings\n");
  expect(codeVersion(root)).toBe(first);
  write("ai/analyzeMeal.ts", "prompt\ntwo\n");
  const second = codeVersion(root);
  expect(second).not.toBe(first);
  write("nutrition.ts", "other sums\n");
  expect(codeVersion(root)).not.toBe(second);
});
