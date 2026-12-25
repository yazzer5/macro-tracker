"use client";

import { useState, type FormEvent } from "react";
import { api, messageOf } from "@/lib/client";
import { nowOn, toInputValue } from "@/lib/dates";
import { editableItems, emptyNutrients, scaleNutrients, sumNutrients } from "@/lib/nutrition";
import { NUTRIENT_KEYS, type CompleteFoodItem, type MealRecord, type MealType, type Nutrients } from "@/lib/types";
import Dialog from "./Dialog";
import MealTypePicker from "./MealTypePicker";

type Field = "grams" | keyof Nutrients;

/** A row holds what is typed, plus the portion that weight changes scale from. */
interface FoodRow {
  id: number;
  name: string;
  text: Record<Field, string>;
  base: { grams: number; nutrients: Nutrients };
}

const FIELDS: { key: keyof Nutrients; label: string }[] = [
  { key: "calories", label: "kcal" },
  { key: "protein_g", label: "Protein" },
  { key: "carbs_g", label: "Carbs" },
  { key: "fat_g", label: "Fat" },
  { key: "fiber_g", label: "Fiber" },
];

const amount = (text: string) => Math.max(0, Number(text) || 0);

function readNutrients(text: Record<Field, string>): Nutrients {
  const out = emptyNutrients();
  for (const key of NUTRIENT_KEYS) out[key] = amount(text[key]);
  return out;
}

let nextId = 0;
function toRow(item?: CompleteFoodItem): FoodRow {
  const nutrients = emptyNutrients();
  const text = { grams: item ? String(item.estimated_grams) : "" } as Record<Field, string>;
  for (const key of NUTRIENT_KEYS) {
    nutrients[key] = item?.[key] ?? 0;
    text[key] = item ? String(item[key]) : "";
  }
  return { id: nextId++, name: item?.name ?? "", text, base: { grams: item?.estimated_grams ?? 0, nutrients } };
}

function edit(row: FoodRow, field: Field, value: string): FoodRow {
  const text = { ...row.text, [field]: value };
  const grams = amount(text.grams);
  if (field === "grams" && row.base.grams > 0) {
    if (grams > 0) {
      const scaled = scaleNutrients(row.base.nutrients, row.base.grams, grams);
      for (const key of NUTRIENT_KEYS) text[key] = String(scaled[key]);
    }
    return { ...row, text };
  }
  return { ...row, text, base: { grams, nutrients: readNutrients(text) } };
}

interface Props {
  /** Null when adding a meal by hand. */
  meal: MealRecord | null;
  newMeal: { day: string; type: MealType };
  aiReady: boolean;
  onSaved: (meal: MealRecord) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}

export default function MealDialog({ meal, newMeal, aiReady, onSaved, onDeleted, onClose }: Props) {
  const [type, setType] = useState<MealType>(meal?.meal_type ?? newMeal.type);
  const [when, setWhen] = useState(() => toInputValue(meal?.created_at ?? nowOn(newMeal.day)));
  const [savedWhen, setSavedWhen] = useState(meal ? when : "");
  const [rows, setRows] = useState<FoodRow[]>(() => (meal ? editableItems(meal).map(toRow) : [toRow()]));
  const [itemsChanged, setItemsChanged] = useState(!meal);
  const [correction, setCorrection] = useState("");
  const [notes, setNotes] = useState(meal?.notes ?? "");
  const [busy, setBusy] = useState<"" | "save" | "ai" | "delete">("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  const total = sumNutrients(rows.map((r) => readNutrients(r.text)));

  function changeRows(update: (rows: FoodRow[]) => FoodRow[]) {
    setRows(update);
    setItemsChanged(true);
  }

  async function run(kind: "save" | "ai" | "delete", action: () => Promise<void>) {
    setBusy(kind);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy("");
  }

  async function store(): Promise<MealRecord> {
    const items = rows.map((r) => ({
      name: r.name,
      estimated_grams: amount(r.text.grams),
      ...readNutrients(r.text),
    }));
    // Only send the time if it changed, because the input drops the seconds.
    const timeChanged = when !== savedWhen;
    if (timeChanged && new Date(when) > new Date()) {
      throw new Error("A meal can't be in the future. Choose an earlier time.");
    }
    const res = await api<{ meal: MealRecord }>(meal ? `/api/meals/${meal.id}` : "/api/meals", {
      method: meal ? "PATCH" : "POST",
      json: {
        meal_type: type,
        ...(timeChanged ? { created_at: new Date(when).toISOString() } : {}),
        ...(itemsChanged ? { items } : {}),
      },
    });
    setSavedWhen(when);
    onSaved(res.meal);
    return res.meal;
  }

  function save(e: FormEvent) {
    e.preventDefault();
    void run("save", async () => {
      await store();
      onClose();
    });
  }

  const reestimate = () =>
    run("ai", async () => {
      // Save edits first, so the AI starts from what is on screen.
      await store();
      const res = await api<{ meal: MealRecord }>(`/api/meals/${meal!.id}/reestimate`, {
        method: "POST",
        json: { correction },
      });
      onSaved(res.meal);
      setRows(editableItems(res.meal).map(toRow));
      setItemsChanged(false);
      setNotes(res.meal.notes);
      setCorrection("");
    });

  const remove = () =>
    run("delete", async () => {
      await api(`/api/meals/${meal!.id}`, { method: "DELETE" });
      onDeleted(meal!.id);
      onClose();
    });

  return (
    <Dialog title={meal ? "Edit meal" : "Enter a meal"} onClose={onClose} busy={busy !== ""}>
      <form onSubmit={save} className="stack">
        {meal?.photo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={meal.photo_url} alt="Your meal" className="photo-preview" />
        )}

        <p className="dialog-total">
          <strong>{Math.round(total.calories).toLocaleString()}</strong> kcal
          <span className="protein_g">{Math.round(total.protein_g)} g protein</span>
          <span className="carbs_g">{Math.round(total.carbs_g)} g carbs</span>
          <span className="fat_g">{Math.round(total.fat_g)} g fat</span>
        </p>

        <fieldset className="foods" disabled={busy !== ""}>
          <legend>Foods</legend>
          {rows.map((row) => (
            <div className="food" key={row.id}>
              <div className="food-main">
                <input
                  aria-label="Food name"
                  value={row.name}
                  required
                  maxLength={200}
                  placeholder="Food"
                  onChange={(e) =>
                    changeRows((all) => all.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r)))
                  }
                />
                <label className="grams">
                  <input
                    aria-label={`Weight of ${row.name || "food"} in grams`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={row.text.grams}
                    onChange={(e) =>
                      changeRows((all) => all.map((r) => (r.id === row.id ? edit(r, "grams", e.target.value) : r)))
                    }
                  />
                  g
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${row.name || "food"}`}
                  disabled={rows.length === 1}
                  onClick={() => changeRows((all) => all.filter((r) => r.id !== row.id))}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              <div className="food-nutrients">
                {FIELDS.map(({ key, label }) => (
                  <label key={key}>
                    <span>{label}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={row.text[key]}
                      onChange={(e) =>
                        changeRows((all) => all.map((r) => (r.id === row.id ? edit(r, key, e.target.value) : r)))
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="link" onClick={() => changeRows((all) => [...all, toRow()])}>
            Add a food
          </button>
        </fieldset>

        {notes && <p className="notice">{notes}</p>}

        {meal && aiReady && (
          <div className="field">
            <label htmlFor="correction">Tell the AI what’s wrong</label>
            <textarea
              id="correction"
              rows={2}
              maxLength={1000}
              value={correction}
              disabled={busy !== ""}
              onChange={(e) => setCorrection(e.target.value)}
              placeholder="That’s tofu, not chicken, and I only ate half the rice"
            />
            <button
              type="button"
              className="button"
              disabled={busy !== "" || !correction.trim()}
              onClick={reestimate}
            >
              {busy === "ai" ? "Estimating…" : "Estimate again"}
            </button>
          </div>
        )}

        <MealTypePicker value={type} onChange={setType} disabled={busy !== ""} />
        <label className="field">
          <span>Eaten at</span>
          <input
            type="datetime-local"
            value={when}
            required
            disabled={busy !== ""}
            onChange={(e) => setWhen(e.target.value)}
          />
        </label>

        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy !== ""}>
          {busy === "save" ? "Saving…" : "Save meal"}
        </button>
        {meal &&
          (confirmDelete ? (
            <div className="confirm">
              <p>Delete this meal{meal.photo_url ? " and its photo" : ""}? This can’t be undone.</p>
              <div className="row">
                <button type="button" className="button" onClick={() => setConfirmDelete(false)} disabled={busy !== ""}>
                  Keep it
                </button>
                <button type="button" className="button danger" onClick={remove} disabled={busy !== ""}>
                  {busy === "delete" ? "Deleting…" : "Delete meal"}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="link danger" onClick={() => setConfirmDelete(true)} disabled={busy !== ""}>
              Delete meal
            </button>
          ))}
      </form>
    </Dialog>
  );
}
