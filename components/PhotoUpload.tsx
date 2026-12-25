"use client";

import { useState } from "react";
import { MEAL_TYPES, type MealType } from "@/lib/types";

interface PhotoUploadProps {
  onPhoto: (blob: Blob, mealType: MealType) => void;
  disabled?: boolean;
}

/** A reasonable default meal type based on the time of day. */
function defaultMealType(): MealType {
  const hour = new Date().getHours();
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}

const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
};

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;

/** Downscales/recompresses a phone-camera photo client-side before upload. */
async function compressImage(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    return blob ?? file;
  } catch {
    // If compression fails for any reason (unsupported format, etc.), fall
    // back to uploading the original file rather than blocking the user.
    return file;
  }
}

export default function PhotoUpload({ onPhoto, disabled }: PhotoUploadProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mealType, setMealType] = useState<MealType>(defaultMealType);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPreviewUrl(URL.createObjectURL(file));
    const compressed = await compressImage(file);
    onPhoto(compressed, mealType);
  }

  return (
    <div className="upload">
      <div className="meal-type-row" role="radiogroup" aria-label="Meal type">
        {MEAL_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={mealType === type}
            className={`meal-type-button${mealType === type ? " selected" : ""}`}
            onClick={() => setMealType(type)}
            disabled={disabled}
          >
            {MEAL_TYPE_LABELS[type]}
          </button>
        ))}
      </div>
      <div className="upload-row">
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleChange}
          disabled={disabled}
          id="photo-input-camera"
          className="upload-input"
        />
        <label
          htmlFor="photo-input-camera"
          className={`upload-button${disabled ? " disabled" : ""}`}
        >
          {disabled ? "Analyzing…" : "📷 Take photo"}
        </label>

        <input
          type="file"
          accept="image/*"
          onChange={handleChange}
          disabled={disabled}
          id="photo-input-library"
          className="upload-input"
        />
        <label
          htmlFor="photo-input-library"
          className={`upload-button upload-button-secondary${disabled ? " disabled" : ""}`}
        >
          {disabled ? "Analyzing…" : "🖼️ Choose photo"}
        </label>
      </div>
      {previewUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previewUrl} alt="Selected meal preview" className="preview" />
      )}
    </div>
  );
}
