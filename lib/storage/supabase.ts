import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Correction } from "../ai/analyzeMeal";
import type { MealImage } from "../ai/providers";
import type { MealRecord, Targets } from "../types";
import { extensionFor, realCorrections, sniffImage, totalColumns } from "./shared";
import type { MealPatch, MealStore, NewMeal } from "./types";

const BUCKET = "meal-photos";
const SIGNED_URL_SECONDS = 60 * 60;

type Row = Record<string, unknown> & { image_url: string | null };

/**
 * Keeps meals in the user's Supabase project. The client carries the user's
 * own token, so row-level security limits every query to their data.
 */
export class SupabaseStore implements MealStore {
  constructor(
    private readonly db: SupabaseClient,
    private readonly userId: string
  ) {}

  async list(from: string, to: string) {
    const { data, error } = await this.db
      .from("meals")
      .select("*")
      .gte("created_at", from)
      .lt("created_at", to)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return this.toMeals(data as Row[]);
  }

  async get(id: string) {
    const row = await this.row(id);
    return row ? (await this.toMeals([row]))[0] : null;
  }

  async create(meal: NewMeal) {
    const { photo, ...fields } = meal;
    let photoPath: string | null = null;
    if (photo) {
      const day = meal.created_at.slice(0, 10);
      photoPath = `${this.userId}/${day}/${randomUUID()}.${extensionFor(photo.mimeType)}`;
      const { error } = await this.db.storage
        .from(BUCKET)
        .upload(photoPath, photo.bytes, { contentType: photo.mimeType });
      if (error) throw error;
    }
    const { data, error } = await this.db
      .from("meals")
      .insert({ ...fields, ...totalColumns(meal.items), user_id: this.userId, image_url: photoPath })
      .select()
      .single();
    if (error) {
      if (photoPath) await this.db.storage.from(BUCKET).remove([photoPath]);
      throw error;
    }
    return (await this.toMeals([data as Row]))[0];
  }

  async update(id: string, patch: MealPatch) {
    const values = patch.items
      ? { ...patch, ...totalColumns(patch.items), edited: true }
      : { ...patch };
    if (Object.keys(values).length === 0) return this.get(id);
    const { data, error } = await this.db.from("meals").update(values).eq("id", id).select().maybeSingle();
    if (error) throw error;
    return data ? (await this.toMeals([data as Row]))[0] : null;
  }

  async remove(id: string) {
    const { data, error } = await this.db.from("meals").delete().eq("id", id).select().maybeSingle();
    if (error) throw error;
    if (!data) return false;
    const photoPath = (data as Row).image_url;
    if (photoPath) {
      const { error: photoError } = await this.db.storage.from(BUCKET).remove([photoPath]);
      if (photoError) console.error("Meal deleted, but its photo wasn't:", photoError);
    }
    return true;
  }

  async photo(id: string): Promise<MealImage | null> {
    const photoPath = (await this.row(id))?.image_url;
    if (!photoPath) return null;
    const { data, error } = await this.db.storage.from(BUCKET).download(photoPath);
    if (error) throw error;
    return sniffImage(Buffer.from(await data.arrayBuffer()));
  }

  async corrections(limit: number) {
    const { data, error } = await this.db
      .from("meals")
      .select("ai_items, items")
      .eq("edited", true)
      .not("ai_items", "is", null)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return realCorrections(data.map((r): Correction => ({ before: r.ai_items, after: r.items })));
  }

  async getTargets(): Promise<Targets> {
    const { data, error } = await this.db.from("user_settings").select("targets").maybeSingle();
    if (error) throw error;
    return data?.targets ?? {};
  }

  async saveTargets(targets: Targets) {
    const { error } = await this.db
      .from("user_settings")
      .upsert({ user_id: this.userId, targets, updated_at: new Date().toISOString() });
    if (error) throw error;
  }

  private async row(id: string): Promise<Row | null> {
    const { data, error } = await this.db.from("meals").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data as Row | null;
  }

  /** The bucket is private, so photos are shown through short-lived links. */
  private async toMeals(rows: Row[]): Promise<MealRecord[]> {
    const paths = rows.flatMap((r) => (r.image_url ? [r.image_url] : []));
    const urls = new Map<string, string>();
    if (paths.length > 0) {
      const { data, error } = await this.db.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
      if (error) console.error("Couldn't create photo links:", error);
      for (const entry of data ?? []) {
        if (entry.path && entry.signedUrl) urls.set(entry.path, entry.signedUrl);
      }
    }
    return rows.map(({ image_url, user_id: _userId, ai_items: _aiItems, ...row }) => ({
      ...row,
      notes: row.notes ?? "",
      user_note: row.user_note ?? "",
      photo_url: image_url ? (urls.get(image_url) ?? null) : null,
    })) as MealRecord[];
  }
}
