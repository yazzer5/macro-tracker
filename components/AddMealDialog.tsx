"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { api, messageOf, preparePhoto } from "@/lib/client";
import { nowOn } from "@/lib/dates";
import type { MealRecord, MealType } from "@/lib/types";
import Dialog from "./Dialog";
import MealTypePicker, { mealTypeForNow } from "./MealTypePicker";

interface Props {
  day: string;
  aiReady: boolean;
  onAdded: (meal: MealRecord) => void;
  onManual: (type: MealType) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export default function AddMealDialog({ day, aiReady, onAdded, onManual, onOpenSettings, onClose }: Props) {
  const [type, setType] = useState<MealType>(mealTypeForNow);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  async function choosePhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      const blob = await preparePhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData();
    if (photo) form.append("photo", photo.blob, "meal.jpg");
    form.append("note", note);
    form.append("meal_type", type);
    form.append("created_at", nowOn(day));
    try {
      const { meal } = await api<{ meal: MealRecord }>("/api/meals", { method: "POST", form });
      onAdded(meal);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Log a meal" onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="stack">
        <MealTypePicker value={type} onChange={setType} disabled={busy} />

        {aiReady ? (
          <>
            {photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo.url} alt="The meal you chose" className="photo-preview" />
            )}
            <div className="row">
              <label className={busy ? "button disabled" : "button"}>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={choosePhoto}
                  disabled={busy}
                  className="sr-only"
                />
                Take photo
              </label>
              <label className={busy ? "button disabled" : "button"}>
                <input type="file" accept="image/*" onChange={choosePhoto} disabled={busy} className="sr-only" />
                {photo ? "Change photo" : "Choose photo"}
              </label>
            </div>
            <label className="field">
              <span>{photo ? "What the photo can’t show" : "Or describe it"}</span>
              <textarea
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={busy}
                placeholder="200 g chicken breast, cooked in a tablespoon of olive oil"
              />
              <small>Weights, brands and cooking fat improve the estimate most.</small>
            </label>
          </>
        ) : (
          <div className="notice">
            <p>Connect an AI to estimate meals from a photo or description.</p>
            <button type="button" className="link" onClick={onOpenSettings}>
              Open settings
            </button>
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {aiReady && (
          <button className="button primary" disabled={busy || (!photo && !note.trim())}>
            {busy ? "Estimating…" : "Estimate meal"}
          </button>
        )}
        <button type="button" className="link" onClick={() => onManual(type)} disabled={busy}>
          Enter it myself
        </button>
      </form>
    </Dialog>
  );
}
