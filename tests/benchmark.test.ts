import { expect, it } from "vitest";
import { errorRange, score } from "../benchmark/score";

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
