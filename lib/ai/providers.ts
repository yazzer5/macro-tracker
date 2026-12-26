import Anthropic from "@anthropic-ai/sdk";
import { AppError } from "../errors";
import type { AiConfig } from "../types";

export interface MealImage {
  bytes: Buffer;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
}

export interface ModelRequest {
  system: string;
  text: string;
  image?: MealImage;
  schema: Record<string, unknown>;
}

const TIMEOUT_MS = 280_000;

/** Sends one request to whichever AI is configured and returns its raw text. */
export function callModel(config: AiConfig, request: ModelRequest): Promise<string> {
  return config.provider === "anthropic"
    ? callAnthropic(config, request)
    : callOpenAiCompatible(config, request);
}

async function callAnthropic(config: AiConfig, req: ModelRequest): Promise<string> {
  const client = new Anthropic({ apiKey: config.apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  // The effort setting doesn't exist on these older models and is an error there.
  const supportsEffort = !/haiku-4|sonnet-4-5/.test(config.model);

  const content: Anthropic.ContentBlockParam[] = [];
  if (req.image) {
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: req.image.mimeType,
        data: req.image.bytes.toString("base64"),
      },
    });
  }
  content.push({ type: "text", text: req.text });

  let message: Anthropic.Message;
  try {
    message = await client.messages.create({
      model: config.model,
      max_tokens: 16000,
      system: req.system,
      output_config: {
        ...(supportsEffort ? { effort: "medium" as const } : {}),
        format: { type: "json_schema", schema: req.schema },
      },
      messages: [{ role: "user", content }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new AppError("Anthropic rejected the API key. Check it in your AI settings.", 502);
    }
    if (err instanceof Anthropic.NotFoundError) {
      throw new AppError(`Anthropic has no model called "${config.model}".`, 502);
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new AppError("Anthropic's rate limit was reached. Try again in a minute.", 429);
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new AppError("Couldn't reach Anthropic. Check your connection.", 502);
    }
    if (err instanceof Anthropic.APIError) {
      throw new AppError(`Anthropic returned an error: ${err.message}`, 502);
    }
    throw err;
  }

  if (message.stop_reason !== "end_turn") {
    throw new AppError(`The AI didn't finish its answer (${message.stop_reason}). Try again.`, 502);
  }
  return message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

/**
 * Covers any server with an OpenAI-style /chat/completions endpoint: OpenAI,
 * OpenRouter, Ollama, LM Studio, llama.cpp, vLLM and others.
 */
async function callOpenAiCompatible(config: AiConfig, req: ModelRequest): Promise<string> {
  const url = `${config.baseUrl?.replace(/\/+$/, "")}/chat/completions`;
  const content: unknown[] = [{ type: "text", text: req.text }];
  if (req.image) {
    const data = req.image.bytes.toString("base64");
    content.push({
      type: "image_url",
      image_url: { url: `data:${req.image.mimeType};base64,${data}` },
    });
  }
  const body = {
    model: config.model,
    messages: [
      { role: "system", content: req.system },
      { role: "user", content },
    ],
  };
  const send = async (payload: object) => {
    try {
      return await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new AppError("The AI took too long to answer. A smaller model may help.", 504);
      }
      throw new AppError(`Couldn't reach the AI server at ${config.baseUrl}. Is it running?`, 502);
    }
  };

  let res = await send({
    ...body,
    response_format: {
      type: "json_schema",
      json_schema: { name: "meal", strict: true, schema: req.schema },
    },
  });
  // Some servers don't support schemas. The prompt also describes the format,
  // so ask again without one.
  if (res.status === 400 || res.status === 422) res = await send(body);

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    if (res.status === 401 || res.status === 403) {
      throw new AppError("The AI server rejected the API key. Check it in your AI settings.", 502);
    }
    throw new AppError(`The AI server returned an error (${res.status}): ${detail}`, 502);
  }

  const data = await res.json().catch(() => null);
  const choice = data?.choices?.[0];
  if (choice?.finish_reason === "length") {
    throw new AppError(
      "The AI ran out of room before finishing its answer. Use a model that doesn't think first, or raise its context length.",
      502
    );
  }
  const text = choice?.message?.content;
  if (typeof text !== "string" || !text.trim()) {
    throw new AppError("The AI server sent back an empty answer.", 502);
  }
  return text;
}
