import { AppError } from "../errors";
import type { AiConfig, AiProvider, AiStatus } from "../types";

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-6";

type Env = Record<string, string | undefined>;

const envProvider = (env: Env) =>
  env.AI_PROVIDER?.trim() || (env.AI_BASE_URL ? "openai-compatible" : "anthropic");

const trimAddress = (url: string) => url.trim().replace(/\/+$/, "");

/** Reads the AI settings from environment variables, or null if none are set. */
export function aiConfigFromEnv(env: Env = process.env): AiConfig | null {
  const provider = envProvider(env);
  if (provider === "anthropic") {
    const apiKey = env.AI_API_KEY || env.ANTHROPIC_API_KEY;
    if (!apiKey) return null;
    return { provider, apiKey, model: env.AI_MODEL || DEFAULT_CLAUDE_MODEL };
  }
  if (provider === "openai-compatible") {
    if (!env.AI_BASE_URL || !env.AI_MODEL) return null;
    return {
      provider,
      baseUrl: trimAddress(env.AI_BASE_URL),
      model: env.AI_MODEL,
      apiKey: env.AI_API_KEY || undefined,
    };
  }
  throw new AppError(`AI_PROVIDER must be "anthropic" or "openai-compatible", not "${provider}".`, 500);
}

const sameServer = (a: AiConfig | null, b: AiConfig) =>
  a?.provider === b.provider && a.baseUrl === b.baseUrl;

/**
 * Fills in the environment's key for saved settings that have none, but only
 * when the environment names the same provider and address. The key is looked
 * up each time rather than saved, so changing it there keeps working.
 */
export function withEnvKey(config: AiConfig, env: Env = process.env): AiConfig {
  // Checking the provider first keeps a mistyped AI_PROVIDER from breaking saved settings.
  if (config.apiKey || envProvider(env) !== config.provider) return config;
  const fromEnv = aiConfigFromEnv(env);
  return sameServer(fromEnv, config) ? { ...config, apiKey: fromEnv?.apiKey } : config;
}

/**
 * Validates settings submitted from the app. A blank key keeps the current one,
 * but only while the provider and address are unchanged, so a key is never
 * sent to a server it wasn't entered for. A key from the environment is left
 * out of the result, and withEnvKey adds it when it's needed.
 */
export function parseAiConfig(input: unknown, saved: AiConfig | null, env: Env = process.env): AiConfig {
  const v = (input ?? {}) as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");

  const provider = text(v.provider) as AiProvider;
  if (provider !== "anthropic" && provider !== "openai-compatible") {
    throw new AppError("Choose an AI provider.");
  }
  const model = text(v.model);
  if (!model) throw new AppError("Enter a model name.");

  let baseUrl: string | undefined;
  if (provider === "openai-compatible") {
    baseUrl = trimAddress(text(v.baseUrl));
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new AppError("Enter the server address, for example http://localhost:11434/v1");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new AppError("The server address must start with http:// or https://");
    }
  }

  const config: AiConfig = { provider, model, baseUrl, apiKey: text(v.apiKey) || undefined };
  if (!config.apiKey && sameServer(saved, config)) config.apiKey = saved?.apiKey;
  if (lacksRequiredKey(withEnvKey(config, env))) throw new AppError("Enter your Anthropic API key.");
  return config;
}

const lacksRequiredKey = (config: AiConfig) => config.provider === "anthropic" && !config.apiKey;

export function describeAi(
  config: AiConfig | null,
  source: "saved" | "env" | null,
  editable: boolean
): AiStatus {
  return {
    ready: config !== null && !lacksRequiredKey(config),
    editable,
    source: config ? source : null,
    provider: config?.provider ?? null,
    model: config?.model ?? null,
    baseUrl: config?.baseUrl ?? null,
    hasKey: Boolean(config?.apiKey),
  };
}
