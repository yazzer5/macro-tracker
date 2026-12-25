/**
 * Compares two saved runs on the meals both answered. Doesn't call any AI.
 *
 *   npm run benchmark:compare -- <before>.jsonl <after>.jsonl
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { readResults, versionsOf } from "./results";
import { atTrueWeight, compare, MEASURES, pct, signed, type Meal, type Totals } from "./score";

const { positionals: files } = parseArgs({ allowPositionals: true });
if (files.length !== 2) throw new Error("Give two results files: the run to compare against, then the new one.");
const meals: Meal[] = JSON.parse(fs.readFileSync(path.join(path.dirname(files[0]), "meals.json"), "utf8"));
const [before, after] = files.map(readResults);

const both = meals.flatMap(({ id, truth }) => {
  const [a, b] = [before.get(id)?.estimate, after.get(id)?.estimate];
  return a && b ? [{ truth, before: a, after: b }] : [];
});
if (both.length === 0) throw new Error("The two runs have no answered meals in common.");

console.log(`Before: ${path.basename(files[0])}\nAfter:  ${path.basename(files[1])}\n`);
console.log(`Compared on the ${both.length} meals both answered.`);
const ids = new Set(meals.map((m) => m.id));
[before, after].forEach((run, i) => {
  const name = ["Before", "After"][i];
  const results = [...run.values()].filter((r) => ids.has(r.id));
  const answered = results.filter((r) => r.estimate).length;
  const failed = results.length - answered;
  if (answered > both.length || failed) {
    console.log(`${name}: ${answered - both.length} more answered but not compared, ${failed} failed.`);
  }
  if (versionsOf(run.values()).size > 1) {
    console.log(`Warning: "${name}" mixes answers from different versions of the prompt or code.`);
  }
});

function row(label: string, pick: (estimate: Totals, truth: Totals) => number | null, key: keyof Totals): string {
  const triples = both.flatMap(({ truth, before, after }) => {
    const [a, b] = [pick(before, truth), pick(after, truth)];
    return a === null || b === null ? [] : [{ truth: truth[key], before: a, after: b }];
  });
  if (triples.length === 0) return `| ${label} | n/a | n/a | n/a | n/a |`;
  const c = compare(triples);
  const points = (x: number) => {
    const rounded = Math.round(x * 1000) / 10;
    return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
  };
  return (
    `| ${label} | ${pct(c.before.error)} → ${pct(c.after.error)} | ${signed(c.before.bias)} → ${signed(c.after.bias)} ` +
    `| ${points(c.change)} (${points(c.range[0])} to ${points(c.range[1])}) | ${c.verdict} |`
  );
}

console.log(
  [
    "",
    "| | Average error | Leans | Change in error, in points | Verdict |",
    "|---|---|---|---|---|",
    ...MEASURES.map((key) => row(key, (estimate) => estimate[key], key)),
    row("calories, had the weight been right", (estimate, truth) => atTrueWeight(estimate, truth), "calories"),
  ].join("\n")
);
