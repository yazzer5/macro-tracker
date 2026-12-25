import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { aiConfigFromEnv, describeAi, withEnvKey } from "./ai/config";
import { AppError } from "./errors";
import { assertLocalRequest } from "./localAccess";
import { LocalStore } from "./storage/local";
import { SupabaseStore } from "./storage/supabase";
import type { MealStore } from "./storage/types";
import type { AiConfig, AiStatus } from "./types";

/** Supabase is used when it's configured. Otherwise everything stays on this computer. */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Kept on globalThis so hot reloads in development don't reopen the database.
const globals = globalThis as { macroTrackerStore?: LocalStore };

function localStore(): LocalStore {
  globals.macroTrackerStore ??= new LocalStore(
    path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || "data")
  );
  return globals.macroTrackerStore;
}

export interface Context {
  store: MealStore;
  /** Set only in local mode, where settings can be saved from the app. */
  local: LocalStore | null;
}

async function openContext(req: Request): Promise<Context> {
  if (!supabaseUrl || !supabaseKey) {
    if (process.env.VERCEL) {
      throw new AppError(
        "This deployment needs Supabase, because files saved on Vercel don't last. See docs/supabase.md.",
        503
      );
    }
    assertLocalRequest(req.headers, process.env.ALLOWED_HOSTS);
    const local = localStore();
    return { store: local, local };
  }
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new AppError("Sign in to continue.", 401);
  const client = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new AppError("Your session has ended. Sign in again.", 401);
  return { store: new SupabaseStore(client, data.user.id), local: null };
}

/** Wraps a route: works out who is asking and turns errors into JSON. */
export function route<P>(
  handler: (req: Request, ctx: Context, params: P) => Promise<Response | object>
) {
  return async (req: Request, { params }: { params: Promise<P> }) => {
    try {
      const result = await handler(req, await openContext(req), await params);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (err) {
      if (err instanceof AppError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      console.error(`${req.method} ${new URL(req.url).pathname} failed:`, err);
      return NextResponse.json(
        { error: "Something went wrong. The server log has the details." },
        { status: 500 }
      );
    }
  };
}

/** Settings saved in the app win over environment variables, which can still supply the key. */
export function currentAi({ local }: Context): { config: AiConfig | null; status: AiStatus } {
  const saved = local?.getAiConfig() ?? null;
  const config = saved ? withEnvKey(saved) : aiConfigFromEnv();
  return { config, status: describeAi(config, saved ? "saved" : "env", local !== null) };
}

export function requireAi(ctx: Context): AiConfig {
  const { config, status } = currentAi(ctx);
  if (!config || !status.ready) throw new AppError("Connect an AI in Settings first, or enter the meal yourself.", 409);
  return config;
}
