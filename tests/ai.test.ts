import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeMeal, buildPrompt, parseAnalysis, parseCorrection } from "../lib/ai/analyzeMeal";
import { aiConfigFromEnv, describeAi, parseAiConfig, withEnvKey } from "../lib/ai/config";

const reply = JSON.stringify({
  items: [{ name: "Rice", grams: 200, per_100g: { calories: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, fiber_g: 0.4 } }],
  confidence: "medium",
  notes: "Portion is a guess.",
});

describe("reading the AI's reply", () => {
  it("works out portions from values per 100 g", () => {
    const { items, confidence } = parseAnalysis(reply);
    expect(items[0]).toMatchObject({ name: "Rice", estimated_grams: 200, calories: 260, carbs_g: 56 });
    expect(confidence).toBe("medium");
  });

  it("copes with thinking tags, code fences and chatter from small models", () => {
    const messy = `<think>maybe {"items":[]}</think>Here you go:\n\`\`\`json\n${reply}\n\`\`\``;
    expect(parseAnalysis(messy).items).toHaveLength(1);
  });

  it("keeps the weight of each food when the total disagrees", () => {
    const withTotal = JSON.stringify({ total_grams: 120, ...JSON.parse(reply) });
    expect(parseAnalysis(withTotal)).toEqual(parseAnalysis(reply));
  });

  it("rejects replies with missing numbers instead of logging zeros", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => parseAnalysis('{"items":[{"name":"Rice","grams":200}]}')).toThrow(/expected format/);
    expect(() => parseAnalysis("I can't help with that")).toThrow(/expected format/);
  });
});

describe("applying a correction", () => {
  const zero = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 };
  const chicken = { name: "Chicken", estimated_grams: 200, ...zero, calories: 330 };
  const rice = { name: "Rice", estimated_grams: 90, ...zero, calories: 117 };
  const change = (replaces: number, name: string) => ({ replaces, name, grams: 200, per_100g: { ...zero, calories: 140 } });
  const apply = (items: unknown[], removed: number[] = []) =>
    parseCorrection(JSON.stringify({ items, removed, confidence: "high", notes: "" }), [chicken, rice]).items;

  it("replaces the wrong food and leaves the others untouched", () => {
    const items = apply([change(1, "Tofu")]);
    expect(items.map((i) => i.name)).toEqual(["Tofu", "Rice"]);
    expect(items[0].calories).toBe(280);
    expect(items[1]).toBe(rice);
  });

  it("adds missing foods and removes ones that weren't eaten", () => {
    expect(apply([change(0, "Beans")], [2]).map((i) => i.name)).toEqual(["Chicken", "Beans"]);
  });

  it("says so when nothing changed", () => {
    expect(() => apply([])).toThrow(/didn't change anything/);
  });
});

describe("the prompt", () => {
  it("includes the note and past corrections", () => {
    const prompt = buildPrompt({
      note: "cooked in butter",
      history: [{ before: [{ name: "Rice", estimated_grams: 150 }], after: [{ name: "Rice", estimated_grams: 220 }] }],
    });
    expect(prompt).toContain("cooked in butter");
    expect(prompt).toContain("Rice (150 g) -> Rice (220 g)");
  });

  it("corrects from the logged meal, not the first description, so edits aren't undone", () => {
    const rice = { name: "Rice", estimated_grams: 90, calories: 117, protein_g: 2.5, carbs_g: 25, fat_g: 0.3, fiber_g: 0 };
    const prompt = buildPrompt({ note: "180 g rice", revision: { previous: [rice], correction: "it was brown rice" } });
    expect(prompt).toContain("Rice: 90 g, 117 kcal");
    expect(prompt).toContain("it was brown rice");
    expect(prompt).not.toContain("180 g");
  });
});

describe("AI settings", () => {
  it("reads environment variables", () => {
    expect(aiConfigFromEnv({})).toBeNull();
    expect(aiConfigFromEnv({ ANTHROPIC_API_KEY: "k" })).toMatchObject({ provider: "anthropic", apiKey: "k" });
    expect(aiConfigFromEnv({ AI_BASE_URL: "http://x/v1", AI_MODEL: "m" })).toMatchObject({ provider: "openai-compatible" });
  });

  it("keeps a saved key only for the server it was entered for", () => {
    const saved = parseAiConfig({ provider: "openai-compatible", baseUrl: "https://a.test/v1/", model: "m", apiKey: "secret" }, null);
    expect(parseAiConfig({ ...saved, model: "n", apiKey: "" }, saved).apiKey).toBe("secret");
    expect(parseAiConfig({ ...saved, baseUrl: "https://b.test/v1", apiKey: "" }, saved).apiKey).toBeUndefined();
  });

  it("keeps using the environment's key when only the model changes, without saving it", () => {
    const env = { AI_BASE_URL: "https://a.test/v1/", AI_MODEL: "m", AI_API_KEY: "secret" };
    const current = aiConfigFromEnv(env)!;
    const saved = parseAiConfig({ ...current, model: "n", apiKey: "" }, null, env);
    expect(saved).toMatchObject({ model: "n", apiKey: undefined });
    expect(withEnvKey(saved, env)).toMatchObject({ model: "n", apiKey: "secret" });
    expect(withEnvKey(saved, { ...env, AI_API_KEY: "rotated" }).apiKey).toBe("rotated");
    expect(withEnvKey({ ...saved, apiKey: "own" }, env).apiKey).toBe("own");
  });

  it("uses the environment's key only for the server it was entered for", () => {
    const env = { AI_BASE_URL: "https://a.test/v1", AI_MODEL: "m", AI_API_KEY: "secret" };
    const other = parseAiConfig({ provider: "openai-compatible", baseUrl: "https://b.test/v1", model: "m", apiKey: "" }, null, env);
    expect(withEnvKey(other, env).apiKey).toBeUndefined();
    expect(withEnvKey(other, { ANTHROPIC_API_KEY: "secret" }).apiKey).toBeUndefined();
    expect(withEnvKey(other, { AI_PROVIDER: "typo", AI_API_KEY: "secret" }).apiKey).toBeUndefined();
    expect(() => parseAiConfig({ provider: "anthropic", model: "m", apiKey: "" }, null, env)).toThrow(/Anthropic API key/);
  });

  it("doesn't ask for the Anthropic key again when the environment has it", () => {
    const env = { ANTHROPIC_API_KEY: "secret" };
    const saved = parseAiConfig({ provider: "anthropic", model: "m", apiKey: "" }, null, env);
    expect(saved.apiKey).toBeUndefined();
    expect(withEnvKey(saved, env).apiKey).toBe("secret");
    expect(describeAi(withEnvKey(saved, {}), "saved", true)).toMatchObject({ ready: false, hasKey: false });
  });

  it("never sends the key to the browser", () => {
    const status = describeAi({ provider: "anthropic", model: "m", apiKey: "secret" }, "saved", true);
    expect(JSON.stringify(status)).not.toContain("secret");
    expect(status.hasKey).toBe(true);
  });
});

describe("OpenAI-compatible servers", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  async function serve(handler: (body: any) => { status: number; body: unknown }) {
    const seen: any[] = [];
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        const body = JSON.parse(raw);
        seen.push({ url: req.url, auth: req.headers.authorization, body });
        const out = handler(body);
        res.writeHead(out.status, { "Content-Type": "application/json" }).end(JSON.stringify(out.body));
      });
    });
    await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
    const port = (server.address() as AddressInfo).port;
    return { seen, config: { provider: "openai-compatible" as const, baseUrl: `http://127.0.0.1:${port}/v1`, model: "m", apiKey: "k" } };
  }
  const answer = { status: 200, body: { choices: [{ message: { content: reply } }] } };

  it("sends the photo and key", async () => {
    const { seen, config } = await serve(() => answer);
    const result = await analyzeMeal(config, { image: { bytes: Buffer.from("img"), mimeType: "image/png" } });
    expect(result.items).toHaveLength(1);
    expect(seen[0]).toMatchObject({ url: "/v1/chat/completions", auth: "Bearer k" });
    expect(seen[0].body.messages[1].content[1].image_url.url).toBe("data:image/png;base64,aW1n");
  });

  it("asks for the meal's total weight before its foods, but not in a correction", async () => {
    const correction = { choices: [{ message: { content: '{"items":[],"removed":[1]}' } }] };
    const { seen, config } = await serve((b) =>
      b.response_format.json_schema.schema.properties.removed ? { status: 200, body: correction } : answer
    );
    const { items } = await analyzeMeal(config, { note: "rice" });
    await analyzeMeal(config, { revision: { previous: items, correction: "I didn't have rice" } });
    const [estimate, revision] = seen.map((s) => s.body.response_format.json_schema.schema);
    expect(Object.keys(estimate.properties).slice(0, 2)).toEqual(["total_grams", "items"]);
    expect(estimate.required).toEqual(Object.keys(estimate.properties));
    expect(revision.properties).not.toHaveProperty("total_grams");
    expect(seen[1].body.messages[0].content).not.toContain("total_grams");
  });

  it("asks again without a schema when the server doesn't support one", async () => {
    const { seen, config } = await serve((b) => (b.response_format ? { status: 400, body: {} } : answer));
    await analyzeMeal(config, { note: "rice" });
    expect(seen).toHaveLength(2);
    expect(seen[1].body.messages[0].content).toContain('{"total_grams":0,"items":');
  });

  it("explains when the AI ran out of room", async () => {
    const { config } = await serve(() => ({
      status: 200,
      body: { choices: [{ finish_reason: "length", message: { content: "" } }] },
    }));
    await expect(analyzeMeal(config, { note: "rice" })).rejects.toThrow(/ran out of room/);
  });

  it("explains when the server isn't running", async () => {
    const config = { provider: "openai-compatible" as const, baseUrl: "http://127.0.0.1:1/v1", model: "m" };
    await expect(analyzeMeal(config, { note: "rice" })).rejects.toThrow(/Is it running/);
  });
});
