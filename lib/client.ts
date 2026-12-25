"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Null in local mode, where there is no login. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

/** Calls this app's API, adding the login if there is one. */
export async function api<T>(path: string, init: { method?: string; json?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const session = (await supabase?.auth.getSession())?.data.session;
  if (session) headers.Authorization = `Bearer ${session.access_token}`;
  if (init.json !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers,
      body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
    });
  } catch {
    throw new Error("Couldn't reach the app. Check your connection.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `The request failed (${res.status}).`);
  return data as T;
}

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

const MAX_DIMENSION = 1600;

/** Shrinks a photo before upload. Redrawing it also drops location data. */
export async function preparePhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Your browser can't open that photo. Try a JPEG or PNG.");
  }
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
  if (!blob) throw new Error("That photo couldn't be prepared for upload.");
  return blob;
}
