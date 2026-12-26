# Macro Tracker

Take a photo of a meal and get its calories, protein, carbs, fat and fiber. Fix anything the AI got wrong, and track the day against your targets.

You run your own copy, with your own AI key or a model on your own computer. Your meals are saved in your own copy. If you connect an online AI, it receives the photos and descriptions you ask it to estimate, along with your recent corrections.

![The day view: 1,960 of 2,200 kcal eaten, progress bars for protein, carbs, fat and fiber, and a list of four meals with their calories and macros](docs/images/day.png)

## What it does

- Estimates a meal from a photo, a description, or both.
- Lets you correct it: change a weight and the macros follow, edit any number, or tell the AI what it got wrong and have it try again.
- Shows the AI your recent corrections, so it can judge your usual portions better.
- Lets you enter meals by hand, with no AI at all.
- Tracks daily targets for calories, protein, carbs, fat and fiber.
- Works with Claude, OpenAI, OpenRouter, Ollama, LM Studio, or any server with an OpenAI-compatible API.

<p>
  <img src="docs/images/edit-meal.png" width="300" alt="Editing a meal on a phone: each food has a weight, calories and macros that can be changed, with the meal's total above them">
  <img src="docs/images/correct-meal.png" width="300" alt="Further down the same screen: a box to tell the AI what's wrong, a button to estimate again, and the meal's type and time">
</p>

The meals in these screenshots are samples, with drawings instead of photos. The numbers aren't real AI estimates.

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer and [Git](https://git-scm.com).

```bash
git clone https://github.com/yazzer5/macro-tracker.git
cd macro-tracker
npm install
npm run build
npm start
```

Open <http://localhost:3000>, then open Settings (top right) to connect an AI. There is no account to create: meals and photos are saved in the `data` folder.

[Choosing and connecting an AI](docs/ai-providers.md) covers each option step by step, including free local models.

## Two ways to run it

| | On your computer | Supabase |
|---|---|---|
| Best for | Trying it out, full privacy, local models | Using it from your phone anywhere |
| Accounts needed | None | Supabase and a host such as Vercel, both with free plans |
| Login | None, so keep it on your own computer or home network | Email and password |
| Meals are saved | In the `data` folder | In your Supabase project |
| AI is set up | In the app's settings | With environment variables |

The app uses Supabase when its two environment variables are set, and your computer otherwise. [Setting up Supabase](docs/supabase.md) has the full steps.

### Use it from your phone at home

```bash
npm run start:lan
```

Then open `http://<your computer's IP address>:3000` on a phone on the same Wi-Fi. This mode has no login, so anyone on that network can open it. Don't use it on public Wi-Fi or forward the port to the internet.

### Back up or move your data

Stop the app and copy the `data` folder. It also holds the API key saved in Settings, so keep it private.

## How accurate is it?

Treat the numbers as estimates. A photo can't show weight, hidden oil or what is under the sauce, and no model gets around that. These help most:

1. Add what you know. "200 g chicken, one tablespoon of olive oil" beats any photo.
2. Include something of known size, such as a fork or a standard plate.
3. Check the weights after each estimate, and correct the ones that are off.
4. Use a capable model. Small local models misjudge portions more often.

The AI only identifies foods, their weights and their nutrients per 100 g. The app does the arithmetic itself and corrects values that are physically impossible.

The [accuracy benchmark](benchmark/README.md) measures the error on meals whose real weights are known. We'll publish results here once we have them.

This is not medical advice. Don't use it for decisions such as insulin dosing.

## Development

```bash
npm run dev        # start with live reload
npm test           # run the tests
npm run typecheck  # check types
```

| Path | What's there |
|---|---|
| `app/api` | HTTP routes, kept thin |
| `components` | The interface |
| `lib/ai` | The prompt, reply parsing and AI providers |
| `lib/storage` | The `MealStore` interface, with SQLite and Supabase versions |
| `lib/nutrition.ts` | Portion maths and sanity checks |
| `supabase/migrations` | The Supabase database |

See [CONTRIBUTING.md](CONTRIBUTING.md) to help out.

## License

[MIT](LICENSE)
