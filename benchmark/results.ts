import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Result } from "./score";

/** Reads a results file, keeping one result per meal. An answer beats a failed try. */
export function readResults(file: string): Map<string, Result> {
  const results = new Map<string, Result>();
  for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const result: Result = JSON.parse(line);
    if (result.estimate || !results.get(result.id)?.estimate) results.set(result.id, result);
  }
  return results;
}

/** The versions of the app's code behind the answers. Older files didn't record it, which shows as undefined. */
export function versionsOf(results: Iterable<Result>): Set<string | undefined> {
  return new Set([...results].filter((r) => r.estimate).map((r) => r.version));
}

/**
 * A short hash of the source files that write the prompt, send it and read the answer.
 * Hashing the files rather than the prompt also catches changes to how answers are read.
 * The cost is that editing only a comment counts as a change too.
 */
export function codeVersion(root = path.join(import.meta.dirname, "..")): string {
  // config.ts only picks the AI, and the results file is already named after the model.
  const ai = fs.readdirSync(path.join(root, "lib/ai")).filter((f) => f.endsWith(".ts") && f !== "config.ts");
  const hash = createHash("sha256");
  for (const file of [...ai.sort().map((f) => `lib/ai/${f}`), "lib/nutrition.ts"]) {
    // Windows checkouts may have different line endings for the same code.
    hash.update(`${file}\n${fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n")}\n`);
  }
  return hash.digest("hex").slice(0, 8);
}
