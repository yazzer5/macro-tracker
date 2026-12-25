"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import AuthForm from "@/components/AuthForm";
import PhotoUpload from "@/components/PhotoUpload";
import MealCard from "@/components/MealCard";
import DailyTotals from "@/components/DailyTotals";
import type { MealRecord, MealType } from "@/lib/types";

function dayBounds(offsetDays: number) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() + offsetDays);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const label = start.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return { start, end, label };
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  if (!sessionLoaded) {
    return (
      <main className="page">
        <p className="status">Loading…</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="page">
        <AuthForm />
      </main>
    );
  }

  return <Dashboard accessToken={session.access_token} userEmail={session.user.email ?? ""} />;
}

function Dashboard({ accessToken, userEmail }: { accessToken: string; userEmail: string }) {
  const [dayOffset, setDayOffset] = useState(0);
  const [meals, setMeals] = useState<MealRecord[]>([]);
  const [loadingLog, setLoadingLog] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<MealRecord | null>(null);

  const { start, end, label } = dayBounds(dayOffset);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const loadDay = useCallback(async () => {
    setLoadingLog(true);
    try {
      const res = await fetch(`/api/meals?from=${startIso}&to=${endIso}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load meals");
      setMeals(data.meals ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load meals for this day.");
    } finally {
      setLoadingLog(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startIso, endIso, accessToken]);

  useEffect(() => {
    loadDay();
  }, [loadDay]);

  async function handlePhoto(blob: Blob, mealType: MealType) {
    setAnalyzing(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("photo", blob, "meal.jpg");
      formData.append("mealType", mealType);

      const res = await fetch("/api/meals", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");

      setLastResult(data.meal);
      if (dayOffset === 0) {
        setMeals((prev) => [data.meal, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSignOut() {
    await getSupabaseBrowserClient().auth.signOut();
  }

  async function handleMealTypeChange(mealId: string, mealType: MealType) {
    const prevMeals = meals;
    setMeals((cur) => cur.map((m) => (m.id === mealId ? { ...m, meal_type: mealType } : m)));
    setLastResult((cur) => (cur?.id === mealId ? { ...cur, meal_type: mealType } : cur));
    try {
      const res = await fetch(`/api/meals/${mealId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mealType }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update meal type");
      }
    } catch (err) {
      setMeals(prevMeals);
      setError(err instanceof Error ? err.message : "Couldn't update meal type");
    }
  }

  return (
    <main className="page">
      <div className="header-row">
        <h1>Macro Tracker</h1>
        <button className="signout" onClick={handleSignOut} title={userEmail}>
          Sign out
        </button>
      </div>

      <PhotoUpload onPhoto={handlePhoto} disabled={analyzing} />
      {analyzing && <p className="status">Analyzing photo…</p>}
      {error && <p className="error">{error}</p>}

      {lastResult && (
        <section className="latest">
          <h2>Just logged</h2>
          <MealCard meal={lastResult} onMealTypeChange={handleMealTypeChange} />
        </section>
      )}

      <section className="log">
        <div className="day-nav">
          <button onClick={() => setDayOffset((d) => d - 1)} aria-label="Previous day">
            &larr;
          </button>
          <span>{dayOffset === 0 ? "Today" : label}</span>
          <button
            onClick={() => setDayOffset((d) => Math.min(0, d + 1))}
            disabled={dayOffset >= 0}
            aria-label="Next day"
          >
            &rarr;
          </button>
        </div>

        <DailyTotals meals={meals} />

        {loadingLog ? (
          <p className="status">Loading…</p>
        ) : meals.length === 0 ? (
          <p className="status">No meals logged this day.</p>
        ) : (
          <ul className="meal-list">
            {meals.map((meal) => (
              <li key={meal.id}>
                <MealCard meal={meal} compact onMealTypeChange={handleMealTypeChange} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
