"use client";

import { useState, type FormEvent } from "react";
import { api, messageOf } from "@/lib/client";
import { NUTRIENT_KEYS, type AiProvider, type AiStatus, type Nutrients, type SettingsResponse } from "@/lib/types";
import Dialog from "./Dialog";

const TARGETS: { key: keyof Nutrients; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
];

interface Preset {
  id: string;
  label: string;
  provider: AiProvider;
  baseUrl: string;
  model: string;
  key: "required" | "optional";
}

const PRESETS: Preset[] = [
  { id: "claude", label: "Claude", provider: "anthropic", baseUrl: "", model: "claude-opus-5-6", key: "required" },
  { id: "openai", label: "OpenAI", provider: "openai-compatible", baseUrl: "https://api.openai.com/v1", model: "", key: "required" },
  { id: "openrouter", label: "OpenRouter", provider: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1", model: "", key: "required" },
  { id: "ollama", label: "Ollama (local)", provider: "openai-compatible", baseUrl: "http://localhost:11434/v1", model: "qwen3-vl:8b-instruct", key: "optional" },
  { id: "lmstudio", label: "LM Studio (local)", provider: "openai-compatible", baseUrl: "http://localhost:1234/v1", model: "", key: "optional" },
  { id: "other", label: "Other compatible server", provider: "openai-compatible", baseUrl: "", model: "", key: "optional" },
];

function presetFor(ai: AiStatus): Preset {
  if (!ai.provider) return PRESETS[0];
  return (
    PRESETS.find((p) => p.provider === ai.provider && p.baseUrl === (ai.baseUrl ?? "")) ?? PRESETS.at(-1)!
  );
}

interface Props {
  settings: SettingsResponse;
  onSaved: (settings: SettingsResponse) => void;
  onClose: () => void;
}

export default function SettingsDialog({ settings, onSaved, onClose }: Props) {
  const { ai } = settings;
  const [targets, setTargets] = useState(() =>
    Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, String(settings.targets[key] ?? "")]))
  );
  const [preset, setPreset] = useState(() => presetFor(ai));
  const [model, setModel] = useState(ai.model ?? preset.model);
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl ?? preset.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [aiChanged, setAiChanged] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "test" | "clear">("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const keepsKey = ai.hasKey && ai.provider === preset.provider && (ai.baseUrl ?? "") === baseUrl;

  function choosePreset(id: string) {
    const next = PRESETS.find((p) => p.id === id)!;
    setPreset(next);
    setModel(next.model);
    setBaseUrl(next.baseUrl);
    setApiKey("");
    setAiChanged(true);
  }

  async function save(): Promise<SettingsResponse> {
    const saved = await api<SettingsResponse>("/api/settings", {
      method: "PUT",
      json: {
        targets: Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, Number(targets[key]) || 0])),
        ...(ai.editable && aiChanged ? { ai: { provider: preset.provider, model, baseUrl, apiKey } } : {}),
      },
    });
    onSaved(saved);
    setApiKey("");
    setAiChanged(false);
    return saved;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy("save");
    setMessage(null);
    try {
      await save();
      onClose();
    } catch (err) {
      setMessage({ ok: false, text: messageOf(err) });
      setBusy("");
    }
  }

  async function test() {
    setBusy("test");
    setMessage(null);
    try {
      await save();
      const result = await api<{ name: string; calories: number }>("/api/settings/test", { method: "POST" });
      setMessage({
        ok: true,
        text: `Connected. It put a 120 g banana at ${Math.round(result.calories)} kcal (about 107 is right).`,
      });
    } catch (err) {
      setMessage({ ok: false, text: messageOf(err) });
    }
    setBusy("");
  }

  async function clearAi() {
    setBusy("clear");
    setMessage(null);
    try {
      const cleared = await api<SettingsResponse>("/api/settings", { method: "PUT", json: { ai: null } });
      onSaved(cleared);
      const next = presetFor(cleared.ai);
      setPreset(next);
      setModel(cleared.ai.model ?? next.model);
      setBaseUrl(cleared.ai.baseUrl ?? next.baseUrl);
      setApiKey("");
      setAiChanged(false);
      setConfirmClear(false);
      setMessage({
        ok: true,
        text: cleared.ai.ready
          ? `Cleared. Using ${cleared.ai.model} from the environment variables.`
          : "Cleared. No AI is connected.",
      });
    } catch (err) {
      setMessage({ ok: false, text: messageOf(err) });
    }
    setBusy("");
  }

  const changeAi = (set: (value: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setAiChanged(true);
  };

  return (
    <Dialog title="Settings" onClose={onClose} busy={busy !== ""}>
      <form onSubmit={submit} className="stack">
        <fieldset className="stack" disabled={busy !== ""}>
          <legend>Daily targets</legend>
          <div className="target-grid">
            {TARGETS.map(({ key, label, unit }) => (
              <label className="field" key={key}>
                <span>
                  {label} ({unit})
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="any"
                  value={targets[key]}
                  placeholder="None"
                  onChange={(e) => setTargets((t) => ({ ...t, [key]: e.target.value }))}
                />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="stack" disabled={busy !== ""}>
          <legend>AI for estimates</legend>
          {ai.editable ? (
            <>
              <label className="field">
                <span>Provider</span>
                <select value={preset.id} onChange={(e) => choosePreset(e.target.value)}>
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              {preset.provider === "openai-compatible" && (
                <label className="field">
                  <span>Server address</span>
                  <input type="url" value={baseUrl} onChange={changeAi(setBaseUrl)} placeholder="https://…/v1" />
                </label>
              )}
              <label className="field">
                <span>Model</span>
                <input value={model} onChange={changeAi(setModel)} autoComplete="off" spellCheck={false} />
                <small>It has to accept images to read photos.</small>
              </label>
              <label className="field">
                <span>API key{preset.key === "optional" ? " (if the server needs one)" : ""}</span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={changeAi(setApiKey)}
                  autoComplete="off"
                  placeholder={keepsKey ? "Already set. Leave blank to keep it" : ""}
                />
                <small>A key entered here is stored on the computer running this app, and sent only to the provider above.</small>
              </label>
            </>
          ) : (
            <p className="notice">
              {ai.ready ? `Using ${ai.model}.` : "No AI is connected."} On a deployed copy, change this with
              environment variables. The setup guide lists them.
            </p>
          )}
          <button type="button" className="button" onClick={test} disabled={!ai.editable && !ai.ready}>
            {busy === "test" ? "Testing…" : ai.editable ? "Save and test connection" : "Test connection"}
          </button>
          {ai.editable &&
            ai.source === "saved" &&
            (confirmClear ? (
              <div className="confirm">
                <p>Clear the saved AI settings, including any saved key? Environment variables are used instead, if set.</p>
                <div className="row">
                  <button type="button" className="button" onClick={() => setConfirmClear(false)}>
                    Keep them
                  </button>
                  <button type="button" className="button danger" onClick={clearAi}>
                    {busy === "clear" ? "Clearing…" : "Clear settings"}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="link danger" onClick={() => setConfirmClear(true)}>
                Clear saved AI settings
              </button>
            ))}
        </fieldset>

        {message && (
          <p className={message.ok ? "success" : "error"} role={message.ok ? "status" : "alert"}>
            {message.text}
          </p>
        )}
        <button className="button primary" disabled={busy !== ""}>
          {busy === "save" ? "Saving…" : "Save settings"}
        </button>
      </form>
    </Dialog>
  );
}
