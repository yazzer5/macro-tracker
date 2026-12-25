import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertLocalRequest } from "../lib/localAccess";
import { LocalStore } from "../lib/storage/local";
import type { NewMeal } from "../lib/storage/types";

const rice = { name: "Rice", estimated_grams: 200, calories: 260, protein_g: 5.4, carbs_g: 56, fat_g: 0.6, fiber_g: 0.8 };
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const meal = (extra: Partial<NewMeal> = {}): NewMeal => ({
  created_at: "2026-01-02T12:00:00.000Z",
  meal_type: "lunch",
  items: [rice],
  confidence: "high",
  notes: "",
  user_note: "",
  ai_items: [rice],
  ...extra,
});

describe("local storage", () => {
  let dir: string;
  let store: LocalStore;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "macro-tracker-"));
    store = new LocalStore(dir);
  });
  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true });
  });

  it("lists meals in a range with totals from their items", async () => {
    await store.create(meal());
    await store.create(meal({ created_at: "2026-01-03T00:00:00.000Z" }));
    const listed = await store.list("2026-01-02T00:00:00.000Z", "2026-01-03T00:00:00.000Z");
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ total_calories: 260, protein_g: 5.4, edited: false, photo_url: null });
    expect(listed[0]).not.toHaveProperty("ai_items");
  });

  it("recalculates totals on edit and remembers the correction", async () => {
    const { id } = await store.create(meal());
    expect(await store.update(id, { meal_type: "dinner" })).toMatchObject({ meal_type: "dinner", edited: false });
    expect(await store.corrections(10)).toEqual([]);

    const bigger = { ...rice, estimated_grams: 300, calories: 390 };
    expect(await store.update(id, { items: [bigger] })).toMatchObject({ total_calories: 390, edited: true });
    expect(await store.corrections(10)).toEqual([{ before: [rice], after: [bigger] }]);
  });

  it("clears the saved AI settings and keeps the targets", async () => {
    await store.saveTargets({ calories: 2000 });
    store.saveAiConfig({ provider: "anthropic", model: "m", apiKey: "k" });
    store.clearAiConfig();
    expect(store.getAiConfig()).toBeNull();
    expect(await store.getTargets()).toEqual({ calories: 2000 });
  });

  it("stores a photo and deletes it with the meal", async () => {
    const { id, photo_url } = await store.create(meal({ photo: { bytes: jpeg, mimeType: "image/jpeg" } }));
    expect(photo_url).toBe(`/api/meals/${id}/photo`);
    expect((await store.photo(id))?.bytes.equals(jpeg)).toBe(true);
    expect(await store.remove(id)).toBe(true);
    expect(fs.readdirSync(path.join(dir, "photos"))).toEqual([]);
    expect(await store.remove(id)).toBe(false);
  });

  it("leaves no photo behind when a meal can't be saved", async () => {
    const broken = meal({ photo: { bytes: jpeg, mimeType: "image/jpeg" }, notes: null as unknown as string });
    await expect(store.create(broken)).rejects.toThrow();
    expect(fs.readdirSync(path.join(dir, "photos"))).toEqual([]);
  });

  it("deletes a meal even if its photo can't be deleted", async () => {
    const { id } = await store.create(meal({ photo: { bytes: jpeg, mimeType: "image/jpeg" } }));
    const file = path.join(dir, "photos", `${id}.jpg`);
    fs.rmSync(file);
    fs.mkdirSync(file); // A folder can't be removed like a file, which stands in for a locked photo.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await store.remove(id)).toBe(true);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    expect(await store.get(id)).toBeNull();
  });

  it("keeps settings after a restart", async () => {
    await store.saveTargets({ calories: 2400 });
    store.close();
    store = new LocalStore(dir);
    expect(await store.getTargets()).toEqual({ calories: 2400 });
  });
});

describe("who can use local mode", () => {
  const check = (headers: Record<string, string>, allowed?: string) => () => assertLocalRequest(new Headers(headers), allowed);

  it("allows this computer and private networks", () => {
    for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000", "192.168.1.20:3000", "10.0.0.5"]) {
      expect(check({ host, "sec-fetch-site": "same-origin" })).not.toThrow();
    }
  });

  it("refuses other websites, public addresses and rebound domains", () => {
    expect(check({ host: "localhost:3000", "sec-fetch-site": "cross-site" })).toThrow();
    expect(check({ host: "evil.example" })).toThrow();
    expect(check({ host: "172.32.0.1" })).toThrow();
    expect(check({ host: "192.168.1.20.evil.example" })).toThrow();
    expect(check({})).toThrow();
  });

  it("refuses other websites on network addresses, where browsers send only an origin", () => {
    const host = "192.168.1.20:3000";
    expect(check({ host, origin: "http://192.168.1.20:3000" })).not.toThrow();
    for (const origin of ["https://evil.example", "http://192.168.1.20:8080", "null"]) {
      expect(check({ host, origin })).toThrow();
    }
    expect(check({ host: "localhost:3000", origin: "https://tracker.home" }, "tracker.home")).not.toThrow();
  });

  it("allows hosts the user added", () => {
    expect(check({ host: "tracker.home:3000" }, "nas.home, tracker.home")).not.toThrow();
  });
});
