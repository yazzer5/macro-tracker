import { MEAL_TYPES, type MealRecord } from "@/lib/types";

function sumMacros(meals: MealRecord[]) {
  return meals.reduce(
    (acc, m) => ({
      calories: acc.calories + (m.total_calories ?? 0),
      protein: acc.protein + (m.protein_g ?? 0),
      carbs: acc.carbs + (m.carbs_g ?? 0),
      fat: acc.fat + (m.fat_g ?? 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
}

export default function DailyTotals({ meals }: { meals: MealRecord[] }) {
  const totals = sumMacros(meals);

  const byType = MEAL_TYPES.filter((type) => meals.some((m) => m.meal_type === type)).map(
    (type) => ({ type, ...sumMacros(meals.filter((m) => m.meal_type === type)) })
  );

  return (
    <div>
      <div className="totals">
        <div className="totals-item">
          <strong>{Math.round(totals.calories)}</strong>
          <span>kcal</span>
        </div>
        <div className="totals-item">
          <strong>{Math.round(totals.protein)}g</strong>
          <span>protein</span>
        </div>
        <div className="totals-item">
          <strong>{Math.round(totals.carbs)}g</strong>
          <span>carbs</span>
        </div>
        <div className="totals-item">
          <strong>{Math.round(totals.fat)}g</strong>
          <span>fat</span>
        </div>
      </div>

      {byType.length > 0 && (
        <div className="totals-breakdown">
          {byType.map((group) => (
            <div className="totals-breakdown-row" key={group.type}>
              <span className={`meal-type-badge meal-type-${group.type}`}>{group.type}</span>
              <span className="totals-breakdown-macros">
                {Math.round(group.calories)} kcal · {Math.round(group.protein)}g P ·{" "}
                {Math.round(group.carbs)}g C · {Math.round(group.fat)}g F
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
