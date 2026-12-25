# Accuracy benchmark

This measures how far off the app's estimates are, on meals whose real weights are known. It runs the same code and prompt as the app.

## Run it

```bash
npm run benchmark:fetch -- --split tune --count 50
npm run benchmark -- benchmark/data/nutrition5k-tune --limit 10
```

Set the AI with the variables in [.env.example](../.env.example), in your terminal or in `.env.local`. With a paid AI, every meal costs one request, so start with a small `--limit`. Results are saved as they arrive: running it again carries on where it stopped, and tries failed meals again.

It sends 4 requests at a time, or 1 to an AI on your own computer or network. Change that with `--parallel`.

After changing the prompt or the analysis code, give the run a new `--name`. Each answer is saved with a short version of that code, and the benchmark stops rather than mix two versions. Results saved before versions were recorded still work, with a warning, but **they are reused as they are** unless you give a new name.

## Compare two runs

```bash
npm run benchmark -- benchmark/data/nutrition5k-tune --name new-prompt
npm run benchmark:compare -- benchmark/data/nutrition5k-tune/results-MODEL-default.jsonl benchmark/data/nutrition5k-tune/results-MODEL-new-prompt.jsonl
```

This uses the saved answers, so it calls no AI. Put the older run first. It needs the `meals.json` in the same folder, and only counts meals both runs answered, because a run that failed on the hard meals would otherwise look better than it is.

The change is in percentage points, and below zero is better. Its range comes from resampling the meals. If the whole range is on one side of zero, the change is called clear; if not, it could be chance. With several rows, one can look clear by luck, so decide beforehand which one matters most, usually calories.

## The meals

The meals come from [Nutrition5k](https://github.com/google-research-datasets/Nutrition5k) by Google Research, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Plates were weighed as each food was added, and mixed dishes were split into ingredients using their recipes. We skip plates under 100 g, over 1500 g or under 100 kcal, and plates whose labelled calories differ from their own macros by more than 20%, because those labels are wrong (the dataset's "fish" entry is one cause). The photos aren't kept in this repository.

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
- **Where the calorie error comes from** recalculates the calories twice: with the true weight and the AI's calories per gram, then the other way round. If the error drops most with the weight right, portion size is the bigger problem. If it drops most with the calories per gram right, the foods or their values are. The two don't add up to the actual error, because they can cancel out. Meals where the AI gave no weight are left out.

## Limits

- Nutrition5k is Californian cafeteria food, photographed from straight above. Phone photos at home may do better or worse.
- Some of the true weight can't be seen, such as oil in a dressing. No AI will get to zero error.
- The dataset is public, so an AI may have seen some of it in training. Meals you weigh yourself don't have that problem.
