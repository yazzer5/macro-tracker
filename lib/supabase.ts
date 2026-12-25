import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client scoped to a single request's user.
 *
 * Pass the access token from the `Authorization: Bearer <token>` header the
 * client sends. RLS policies on `meals` and the `meal-photos` bucket key off
 * `auth.uid()`, so requests must carry a valid user token to read/write
 * anything — there is no more "open" anon access.
 */
export function getSupabaseClientForToken(accessToken: string | null): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY env vars"
    );
  }

  return createClient(url, anonKey, {
    auth: { persistSession: false },
    global: accessToken
      ? { headers: { Authorization: `Bearer ${accessToken}` } }
      : undefined,
  });
}

/** Extracts the bearer token from a Next.js Request's Authorization header. */
export function getBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

/**
 * Extracts a readable message from anything a catch block might see —
 * including Supabase's PostgrestError, which carries a `message` string but
 * isn't an `Error` instance, so `err instanceof Error` alone misses it.
 */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return "Unknown error";
}
