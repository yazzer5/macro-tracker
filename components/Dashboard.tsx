"use client";

import { useEffect, useRef, useState } from "react";
import { api, messageOf, supabase } from "@/lib/client";
import { addDays, dayKey, dayStart } from "@/lib/dates";
import type { MealRecord, MealType, SettingsResponse } from "@/lib/types";
import AddMealDialog from "./AddMealDialog";
import DaySummary from "./DaySummary";
import MealCard from "./MealCard";
import MealDialog from "./MealDialog";
import { mealTypeForNow } from "./MealTypePicker";
import SettingsDialog from "./SettingsDialog";

type Open = { kind: "add" } | { kind: "settings" } | { kind: "manual"; type: MealType } | { kind: "meal"; meal: MealRecord };

const MIN_REFRESH_MS = 5_000;

async function fetchMeals(day: string) {
  const query = new URLSearchParams({
    from: dayStart(day).toISOString(),
    to: dayStart(addDays(day, 1)).toISOString(),
  });
  return (await api<{ meals: MealRecord[] }>(`/api/meals?${query}`)).meals;
}

function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  const date = dayStart(day);
  const sameYear = date.getFullYear() === dayStart(today).getFullYear();
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export default function Dashboard() {
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [day, setDay] = useState(today);
  const [meals, setMeals] = useState<MealRecord[] | null>(null);
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState("");
  const [settingsError, setSettingsError] = useState("");
  /** Counts meals saved or deleted here, so a list requested earlier isn't shown over them. */
  const changes = useRef(0);

  // Moves on to the new day when the app is left open past midnight.
  useEffect(() => {
    const check = () => {
      const now = dayKey(new Date());
      if (now === today) return;
      setToday(now);
      setDay((shown) => (shown === today ? now : shown));
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [today]);

  // Loads the day's meals, and again when the user comes back to the tab, because
  // photo links expire and meals may have been added on another device.
  useEffect(() => {
    let current = true;
    let started = 0;
    let shown = 0;
    let startedAt = 0;

    async function load() {
      const id = ++started;
      startedAt = Date.now();
      try {
        let loaded: MealRecord[];
        let seen: number;
        do {
          // Ask again if a meal was changed here meanwhile, as the answer may predate it.
          seen = changes.current;
          loaded = await fetchMeals(day);
        } while (current && seen !== changes.current);
        if (!current || id < shown) return;
        shown = id;
        setMeals(loaded);
        setError("");
      } catch (err) {
        // A failed refresh leaves the meals already shown alone.
        if (current && !shown) setError(messageOf(err));
      }
    }

    function refresh() {
      const elapsed = Date.now() - startedAt;
      const justLoaded = elapsed >= 0 && elapsed < MIN_REFRESH_MS;
      if (document.visibilityState === "visible" && !justLoaded) void load();
    }

    setMeals(null);
    setError("");
    void load();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [day]);

  useEffect(() => {
    api<SettingsResponse>("/api/settings").then(setSettings, (err) => setSettingsError(messageOf(err)));
  }, []);

  /** Puts a new or changed meal in the list, or drops it if it moved to another day. */
  function showMeal(meal: MealRecord) {
    changes.current++;
    setMeals((all) => {
      const others = (all ?? []).filter((m) => m.id !== meal.id);
      if (dayKey(new Date(meal.created_at)) !== day) return others;
      return [...others, meal].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    });
  }

  function dropMeal(id: string) {
    changes.current++;
    setMeals((all) => all?.filter((m) => m.id !== id) ?? null);
  }

  const aiReady = settings?.ai.ready ?? false;
  const close = () => setOpen(null);

  return (
    <div className="app">
      <header className="top">
        <h1 className="wordmark">Macro Tracker</h1>
        <button type="button" className="icon-button" onClick={() => setOpen({ kind: "settings" })} disabled={!settings} aria-label="Settings">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
            <circle cx="16" cy="7" r="2.6" />
            <circle cx="8" cy="17" r="2.6" />
          </svg>
        </button>
        {supabase && (
          <button type="button" className="link" onClick={() => supabase!.auth.signOut()}>
            Sign out
          </button>
        )}
      </header>

      <main className="board">
        <div className="side">
          <nav className="day" aria-label="Day">
            <button type="button" className="icon-button" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <label className="day-label">
              <span>{dayLabel(day, today)}</span>
              <input
                type="date"
                value={day}
                max={today}
                aria-label="Choose a day"
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => e.target.value && setDay(e.target.value > today ? today : e.target.value)}
              />
            </label>
            <button type="button" className="icon-button" onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Next day">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </nav>
          <DaySummary meals={meals ?? []} targets={settings?.targets ?? {}} onSetTargets={() => setOpen({ kind: "settings" })} />
          <div className="log-button">
            <button type="button" className="button primary" onClick={() => setOpen({ kind: "add" })} disabled={!settings}>
              Log a meal
            </button>
          </div>
        </div>

        <section className="log" aria-label="Meals">
          {settingsError && (
            <p className="error" role="alert">
              Settings didn’t load, so meals can’t be logged. Reload the page to try again. {settingsError}
            </p>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          {!meals && !error && <p className="quiet">Loading meals…</p>}
          {meals?.length === 0 && (
            <div className="empty-day">
              <p>Nothing logged {day === today ? "yet today" : "on this day"}.</p>
              {settings && !aiReady && (
                <button type="button" className="link" onClick={() => setOpen({ kind: "settings" })}>
                  Connect an AI to log meals from photos
                </button>
              )}
            </div>
          )}
          {meals?.map((meal) => (
            <MealCard key={meal.id} meal={meal} onOpen={() => setOpen({ kind: "meal", meal })} />
          ))}
        </section>
      </main>

      {open?.kind === "add" && (
        <AddMealDialog
          day={day}
          aiReady={aiReady}
          onAdded={(meal) => {
            showMeal(meal);
            setOpen({ kind: "meal", meal });
          }}
          onManual={(type) => setOpen({ kind: "manual", type })}
          onOpenSettings={() => setOpen({ kind: "settings" })}
          onClose={close}
        />
      )}
      {(open?.kind === "meal" || open?.kind === "manual") && (
        <MealDialog
          key={open.kind === "meal" ? open.meal.id : "new"}
          meal={open.kind === "meal" ? open.meal : null}
          newMeal={{ day, type: open.kind === "manual" ? open.type : mealTypeForNow() }}
          aiReady={aiReady}
          onSaved={showMeal}
          onDeleted={dropMeal}
          onClose={close}
        />
      )}
      {open?.kind === "settings" && settings && (
        <SettingsDialog settings={settings} onSaved={setSettings} onClose={close} />
      )}
    </div>
  );
}
