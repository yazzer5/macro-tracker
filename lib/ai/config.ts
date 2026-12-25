import { AppError } from "../errors";
import type { AiConfig, AiProvider, AiStatus } from "../types";

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-6";

type Env = Record<string, string | undefined>;

/** Reads the AI settings from environment variables, or null if none are set. */
export function aiConfigFromEnv(env: Env = process.env): AiConfig | null {
  const provider = env.AI_PROVIDER?.trim() || (env.AI_BASE_URL ? "openai-compatible" : "anthropic");
  if (provider === "anthropic") {
    const apiKey = env.AI_API_KEY || env.ANTHROPIC_API_KEY;
    if (!apiKey) return null;
    return { provider, apiKey, model: env.AI_MODEL || DEFAULT_CLAUDE_MODEL };
  }
  if (provider === "openai-compatible") {
    if (!env.AI_BASE_URL || !env.AI_MODEL) return null;
    return {
      provider,
      baseUrl: env.AI_BASE_URL,
      model: env.AI_MODEL,
      apiKey: env.AI_API_KEY || undefined,
    };
  }
  throw new AppError(`AI_PROVIDER must be "anthropic" or "openai-compatible", not "${provider}".`, 500);
}

/**
 * Validates settings submitted from the app. A blank key keeps the saved one,
 * but only while the provider and address are unchanged, so a key is never
 * sent to a server it wasn't entered for.
 */
export function parseAiConfig(input: unknown, saved: AiConfig | null): AiConfig {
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
    baseUrl = text(v.baseUrl).replace(/\/+$/, "");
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

  const sameServer = saved?.provider === provider && saved.baseUrl === baseUrl;
  const apiKey = text(v.apiKey) || (sameServer ? saved?.apiKey : undefined);
  if (provider === "anthropic" && !apiKey) throw new AppError("Enter your Anthropic API key.");

  return { provider, model, baseUrl, apiKey };
}

export function describeAi(
  config: AiConfig | null,
  source: "saved" | "env" | null,
  editable: boolean
): AiStatus {
  return {
    ready: config !== null,
    editable,
    source: config ? source : null,
    provider: config?.provider ?? null,
    model: config?.model ?? null,
    baseUrl: config?.baseUrl ?? null,
    hasKey: Boolean(config?.apiKey),
  };
}
