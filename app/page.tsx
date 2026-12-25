"use client";

import { useEffect, useState } from "react";
import AuthForm from "@/components/AuthForm";
import Dashboard from "@/components/Dashboard";
import { supabase } from "@/lib/client";

export default function Home() {
  // The user's id, null when signed out, undefined until known.
  const [user, setUser] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!supabase) {
      setUser("local");
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  if (user === undefined) return null;
  return user === null ? <AuthForm /> : <Dashboard key={user} />;
}
