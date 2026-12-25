# Contributing

Bug reports, ideas and pull requests are welcome. For anything large, open an issue first so we can agree on the approach.

1. Fork the repository and create a branch.
2. Run `npm install`, then `npm run dev`. No accounts are needed: the app uses local storage by default.
3. Make the change. Add a test if it affects nutrition maths, AI replies, storage or access rules.
4. Run `npm run typecheck`, `npm test` and `npm run build`.
5. Open a pull request saying what changed and why. Include a screenshot if it's visible.

Storage changes must work in both `lib/storage/local.ts` and `lib/storage/supabase.ts`. Supabase changes also need a new file in `supabase/migrations`; don't edit existing ones.

Never commit API keys, `.env.local`, the `data` folder or personal photos.

## Security problems

Please don't open a public issue. Use **Report a vulnerability** on the repository's Security tab.
