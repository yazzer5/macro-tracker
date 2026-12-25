import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { Correction } from "../ai/analyzeMeal";
import type { MealImage } from "../ai/providers";
import type { AiConfig, MealRecord, Targets } from "../types";
import { extensionFor, realCorrections, sniffImage, totalColumns } from "./shared";
import type { MealPatch, MealStore, NewMeal } from "./types";

const SCHEMA = `
create table if not exists meals (
  id text primary key,
  created_at text not null,
  meal_type text not null,
  photo_file text,
  items text not null,
  total_calories real not null,
  protein_g real not null,
  carbs_g real not null,
  fat_g real not null,
  fiber_g real not null,
  confidence text,
  notes text not null,
  user_note text not null,
  ai_items text,
  edited integer not null default 0
);
create index if not exists meals_created_at on meals (created_at);
create table if not exists settings (key text primary key, value text not null);
`;

type Row = Record<string, unknown>;

/** Keeps meals in a SQLite file and photos in a folder, all under one directory. */
export class LocalStore implements MealStore {
  private readonly db: DatabaseSync;
  private readonly photoDir: string;

  constructor(dir: string) {
    this.photoDir = path.join(/* turbopackIgnore: true */ dir, "photos");
    // The folder holds the saved API key, so other accounts on this computer can't open it.
    fs.mkdirSync(this.photoDir, { recursive: true, mode: 0o700 });
    // Loaded this way because bundlers don't all recognise node:sqlite yet.
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    this.db = new DatabaseSync(path.join(/* turbopackIgnore: true */ dir, "macro-tracker.db"));
    this.db.exec(SCHEMA);
  }

  close() {
    this.db.close();
  }

  async list(from: string, to: string) {
    return this.db
      .prepare("select * from meals where created_at >= ? and created_at < ? order by created_at desc")
      .all(from, to)
      .map((row) => toMeal(row as Row));
  }

  async get(id: string) {
    const row = this.row(id);
    return row ? toMeal(row) : null;
  }

  async create(meal: NewMeal) {
    const id = randomUUID();
    let photoFile: string | null = null;
    if (meal.photo) photoFile = `${id}.${extensionFor(meal.photo.mimeType)}`;
    const values: Record<string, SQLInputValue> = {
      id,
      created_at: meal.created_at,
      meal_type: meal.meal_type,
      photo_file: photoFile,
      items: JSON.stringify(meal.items),
      ...totalColumns(meal.items),
      confidence: meal.confidence,
      notes: meal.notes,
      user_note: meal.user_note,
      ai_items: meal.ai_items && JSON.stringify(meal.ai_items),
    };
    const columns = Object.keys(values);
    try {
      if (meal.photo && photoFile) fs.writeFileSync(this.photoPath(photoFile), meal.photo.bytes);
      this.db
        .prepare(`insert into meals (${columns.join(", ")}) values (${columns.map(() => "?").join(", ")})`)
        .run(...Object.values(values));
    } catch (err) {
      if (photoFile) this.removePhoto(photoFile);
      throw err;
    }
    return toMeal(this.row(id)!);
  }

  async update(id: string, patch: MealPatch) {
    const { items, ...rest } = patch;
    const values: Record<string, SQLInputValue> = { ...rest };
    if (items) Object.assign(values, { items: JSON.stringify(items), ...totalColumns(items), edited: 1 });
    const columns = Object.keys(values);
    if (columns.length > 0) {
      this.db
        .prepare(`update meals set ${columns.map((c) => `${c} = ?`).join(", ")} where id = ?`)
        .run(...Object.values(values), id);
    }
    return this.get(id);
  }

  async remove(id: string) {
    const row = this.row(id);
    if (!row) return false;
    this.db.prepare("delete from meals where id = ?").run(id);
    if (row.photo_file) this.removePhoto(String(row.photo_file));
    return true;
  }

  async photo(id: string): Promise<MealImage | null> {
    const file = this.row(id)?.photo_file;
    if (!file) return null;
    const fullPath = this.photoPath(String(file));
    return fs.existsSync(fullPath) ? sniffImage(fs.readFileSync(fullPath)) : null;
  }

  async corrections(limit: number) {
    const rows = this.db
      .prepare(
        "select ai_items, items from meals where edited = 1 and ai_items is not null order by created_at desc limit ?"
      )
      .all(limit) as Row[];
    return realCorrections(
      rows.map((r): Correction => ({
        before: JSON.parse(String(r.ai_items)),
        after: JSON.parse(String(r.items)),
      }))
    );
  }

  async getTargets() {
    return this.setting<Targets>("targets") ?? {};
  }

  async saveTargets(targets: Targets) {
    this.saveSetting("targets", targets);
  }

  getAiConfig() {
    return this.setting<AiConfig>("ai");
  }

  saveAiConfig(config: AiConfig) {
    this.saveSetting("ai", config);
  }

  clearAiConfig() {
    this.db.prepare("delete from settings where key = 'ai'").run();
  }

  private photoPath(file: string) {
    return path.join(/* turbopackIgnore: true */ this.photoDir, file);
  }

  /** The meal itself is already gone or was never saved, so a stuck file is only logged. */
  private removePhoto(file: string) {
    try {
      fs.rmSync(this.photoPath(file), { force: true });
    } catch (err) {
      console.error("Couldn't delete a photo:", err);
    }
  }

  private row(id: string) {
    return this.db.prepare("select * from meals where id = ?").get(id) as Row | undefined;
  }

  private setting<T>(key: string): T | null {
    const row = this.db.prepare("select value from settings where key = ?").get(key) as Row | undefined;
    return row ? JSON.parse(String(row.value)) : null;
  }

  private saveSetting(key: string, value: unknown) {
    this.db
      .prepare("insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value")
      .run(key, JSON.stringify(value));
  }
}

function toMeal(row: Row): MealRecord {
  const { photo_file, ai_items: _aiItems, ...rest } = row;
  return {
    ...rest,
    items: JSON.parse(String(row.items)),
    edited: row.edited === 1,
    photo_url: photo_file ? `/api/meals/${row.id}/photo` : null,
  } as MealRecord;
}
