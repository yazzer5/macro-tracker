# Choosing and connecting an AI

The app needs a model that accepts images. Without one you can still enter meals by hand.

When you run the app on your computer, set this up in **Settings**, then select **Save and test connection**. The test uses text only, so log one photo afterwards to check that the model reads images.

You can also set the environment variables shown for each option on your own computer. Settings saved in the app override them. A blank key in Settings keeps the current key, as long as the provider and server address stay the same. A key from the environment isn't copied into the app's database, so you can change it there later. To go back to the environment's settings, select **Clear saved AI settings**.

When you use Supabase, set the environment variables shown for each option instead.

## Claude

1. Create an API key in the [Claude Console](https://platform.claude.com/). It is billed separately from a claude.ai plan.
2. In Settings, choose **Claude** and paste the key.

The default model is `claude-opus-5-6`. `claude-sonnet-5-6` costs about half as much. Any Claude model that supports structured outputs works.

```bash
ANTHROPIC_API_KEY=your-key
AI_MODEL=claude-opus-5-6
```

## Ollama (free, on your computer)

1. Install [Ollama](https://ollama.com/download).
2. Download a model that reads images. The 8B version needs roughly 8 GB of graphics memory; `qwen3-vl:4b-instruct` is lighter and less accurate.

   ```bash
   ollama pull qwen3-vl:8b-instruct
   ```

3. In Settings, choose **Ollama (local)** and enter the model name.

Keep the `-instruct` part of the name. Plain `qwen3-vl:8b` thinks at length first, and in our tests it ran out of room before answering.

If answers are still cut off, raise the context length: set `OLLAMA_CONTEXT_LENGTH=8192` and restart Ollama.

```bash
AI_PROVIDER=openai-compatible
AI_BASE_URL=http://localhost:11434/v1
AI_MODEL=qwen3-vl:8b-instruct
```

`localhost` means the computer the app runs on. A copy hosted on Vercel can't reach Ollama on your PC.

## LM Studio (free, on your computer)

1. Install [LM Studio](https://lmstudio.ai) and download a model marked as supporting vision.
2. Load it and start the local server.
3. In Settings, choose **LM Studio (local)** and enter the model's identifier.

## OpenAI, OpenRouter and others

Choose the provider in Settings, or **Other compatible server** for anything else with a `/chat/completions` endpoint. Enter a model that accepts images and your API key.

```bash
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://openrouter.ai/api/v1
AI_MODEL=the-model-name
AI_API_KEY=your-key
```

## What gets sent

Each estimate sends the provider your photo, your note, and the foods and weights from up to 10 recent corrections. Location data is removed from photos before they leave your browser. With a local model, nothing leaves your computer.
