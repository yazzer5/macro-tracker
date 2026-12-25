# Macro Tracker

Take a photo of a meal, get calories/protein/carbs/fat/fiber back from Claude's
vision API, and see it logged with a running daily total. Mobile-first,
deployed on Vercel.

## How it fits together

```
app/page.tsx            Mobile UI: photo capture, "just logged" card,
                         today's log + running totals, prev/next day nav.

app/api/meals/route.ts  Thin HTTP layer.
                         POST -> analyzeFood() then saveMeal(), returns the row.
                         GET  -> lists meals in a date range for the log view.

lib/analyzeFood.ts       Pure function: image bytes -> Claude vision call ->
                         validated MealAnalysis JSON. No HTTP/Next.js
                         dependency, so a future Telegram bot webhook can
                         call this directly with whatever image bytes it
                         receives.

lib/saveMeal.ts          Pure function: uploads the photo to Supabase Storage,
                         inserts a row into `meals`. A future Google Sheets
                         sync gets bolted on inside this function (see the
                         comment above the `return`) without touching the
                         vision logic at all.

lib/supabase.ts          Server-side Supabase client (singleton).
lib/types.ts              Shared MealAnalysis / MealRecord types.
```

The split between `analyzeFood` (Claude call) and `saveMeal` (persistence) is
deliberate: both the web upload route and any future integration (Telegram
bot, batch import, etc.) can call them directly without going through an HTTP
round-trip to this app.

## Data

**Supabase Postgres — `meals` table**

| column          | type        |
|-----------------|-------------|
| id              | uuid, pk    |
| created_at      | timestamptz |
| image_url       | text        |
| meal_type       | text (breakfast/lunch/dinner/snack) |
| items           | jsonb       |
| total_calories  | numeric     |
| protein_g       | numeric     |
| carbs_g         | numeric     |
| fat_g           | numeric     |
| fiber_g         | numeric     |
| confidence      | text        |
| notes           | text        |

RLS is enabled with open `select`/`insert` policies — this is a single-user
app with no auth yet. If you add multi-user support later, replace those
policies with per-user ones.

**Supabase Storage — `meal-photos` bucket** (public read, open insert), holds
the uploaded meal photos referenced by `image_url`.

Both were provisioned via Supabase migrations, not by hand.

## Environment variables

Set these in Vercel → Project → Settings → Environment Variables (see
`.env.example` for the shape). Never commit real values.

| var                             | where it's used              |
|----------------------------------|-------------------------------|
| `NEXT_PUBLIC_SUPABASE_URL`       | client + server, Supabase URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`  | client + server, Supabase anon/publishable key |
| `ANTHROPIC_API_KEY`              | server only, Claude vision call |

Reserved for later (not wired up yet, just documented so the pattern is
consistent when they're added):

| var                                  | future use |
|---------------------------------------|------------|
| `TELEGRAM_BOT_TOKEN`                  | Telegram bot webhook handler |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`        | Google Sheets sync |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`  | Google Sheets sync |
| `GOOGLE_SHEETS_ID`                    | Google Sheets sync |

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the real values
npm run dev
```

## Extending later

- **Telegram bot**: add `app/api/telegram/route.ts` as a webhook handler that
  downloads the photo Telegram sends, then calls `analyzeFood()` and
  `saveMeal()` directly — same functions the web UI uses.
- **Google Sheets sync**: add a `syncMealToGoogleSheets()` call inside
  `lib/saveMeal.ts` after the Supabase insert succeeds.
- **Swipe gestures**: the day log currently uses prev/next buttons for
  simplicity; swap in a touch/swipe handler on `.log` in `app/page.tsx` if
  you want gesture navigation without changing any data logic.
