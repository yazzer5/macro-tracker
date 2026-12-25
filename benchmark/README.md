# Accuracy benchmark

This measures how far off the app's estimates are, on meals whose real weights are known. It runs the same code and prompt as the app.

## Run it

```bash
npm run benchmark:fetch -- --split tune --count 50
npm run benchmark -- benchmark/data/nutrition5k-tune --limit 10
```

Set the AI with the variables in [.env.example](../.env.example), in your terminal or in `.env.local`. With a paid AI, every meal costs one request, so start with a small `--limit`. Results are saved as they arrive: running it again carries on where it stopped, and tries failed meals again.

After changing the prompt or the analysis code, give the run a new `--name`. Otherwise it reuses the old answers.

## The meals

The meals come from [Nutrition5k](https://github.com/google-research-datasets/Nutrition5k) by Google Research, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Plates were weighed as each food was added, and mixed dishes were split into ingredients using their recipes. We skip plates under 100 g or 100 kcal, and plates whose labelled calories differ from their own macros by more than 20%, because those labels are wrong (the dataset's "fish" entry is one cause). The photos aren't kept in this repository.

- **`tune`** is for improving the app. Look at it as much as you like.
- **`test`** is only for published results. Tuning the app against it would make its numbers meaningless.

## Test your own meals

Photograph each plate, weigh each food, and work out the totals from the labels or USDA data. Then make a folder with the photos and a `meals.json`:

```json
[
  {
    "id": "monday-lunch",
    "photo": "monday-lunch.jpg",
    "truth": { "grams": 410, "calories": 620, "protein_g": 48, "carbs_g": 61, "fat_g": 18 }
  }
]
```

Add `"note"` to test a photo together with what you'd type.

## Reading the results

- **Average error** is the total error as a share of the true total. The range shows how much it could move with a different sample of meals.
- **Leans** shows whether it guesses high (+) or low (-) overall.
- **Typical meal** is the error of the middle meal, half being better and half worse.
- **Always guessing the middle meal** is the score for giving the same answer every time without looking. An AI that can't beat it isn't seeing portions.

## Limits

- Nutrition5k is Californian cafeteria food, photographed from straight above. Phone photos at home may do better or worse.
- Some of the true weight can't be seen, such as oil in a dressing. No AI will get to zero error.
- The dataset is public, so an AI may have seen some of it in training. Meals you weigh yourself don't have that problem.
