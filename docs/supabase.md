# Setting up Supabase

This gives you a private copy with a login that you can open from any device. It takes about 15 minutes. The free plans of Supabase and Vercel are enough for one person.

## 1. Create the database

1. Sign up at [supabase.com](https://supabase.com) and create a project. Save the database password.
2. Copy the project's reference: the part before `.supabase.co` in its address.
3. In the `macro-tracker` folder, create the tables:

   ```bash
   npx supabase login
   npx supabase link --project-ref your-project-ref
   npx supabase db push
   ```

If you'd rather not use the command line, open the **SQL Editor** in the dashboard and run each file in `supabase/migrations`, in order of file name.

## 2. Turn off sign-ups and create your user

**Don't skip this.** While sign-ups are on, strangers can create accounts and spend your AI credit.

1. Under **Authentication**, open the sign-in settings and turn off **Allow new users to sign up**.
2. Under **Authentication > Users**, add a user with your email and a strong password. Choose to confirm it automatically.

Add a user the same way for anyone you want to share with. Each person sees only their own meals, and all estimates use your AI key.

## 3. Collect your settings

From the project's **API keys** page, copy the **publishable** key. Never use the secret or `service_role` key here.

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://your-project-ref.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The publishable key |
| `ANTHROPIC_API_KEY` | Your key, or the variables for [another provider](ai-providers.md) |

The Supabase values are meant to be public. The AI key is not: only the server reads it.

## 4. Try it on your computer

Copy `.env.example` to `.env.local`. Fill in those values, removing the `# ` in front of each one you use, then:

```bash
npm run build
npm start
```

Open <http://localhost:3000> and sign in.

## 5. Put it online with Vercel

1. Fork this repository on GitHub.
2. At [vercel.com](https://vercel.com), add a new project and import your fork.
3. Add the variables from step 3 before deploying.
4. Deploy, open the address and sign in. On a phone, add it to your home screen.

## Good to know

- Supabase pauses free projects after about a week with little activity. You can resume one from the dashboard, and your data is kept.
- To update, pull the latest code and run `npx supabase db push` **before** deploying it.
- Meals saved on your computer don't move to Supabase automatically.
