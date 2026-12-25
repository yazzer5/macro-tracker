import { MEAL_TYPES, type MealRecord, type MealType } from "@/lib/types";

interface MealCardProps {
  meal: MealRecord;
  compact?: boolean;
  onMealTypeChange?: (mealId: string, mealType: MealType) => void;
}

export default function MealCard({ meal, compact, onMealTypeChange }: MealCardProps) {
  const time = new Date(meal.created_at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const itemNames = meal.items?.map((i) => i.name).join(", ") || "Unrecognized food";

  return (
    <div className={`meal-card${compact ? " compact" : ""}`}>
      <div className="meal-card-header">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={meal.image_url} alt={itemNames} className="meal-thumb" />
        <div className="meal-card-info">
          <div className="meal-time">
            {onMealTypeChange ? (
              <select
                className={`meal-type-badge meal-type-select meal-type-${meal.meal_type}`}
                value={meal.meal_type}
                onChange={(e) => onMealTypeChange(meal.id, e.target.value as MealType)}
                aria-label="Meal type"
              >
                {MEAL_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            ) : (
              <span className={`meal-type-badge meal-type-${meal.meal_type}`}>
                {meal.meal_type}
              </span>
            )}{" "}
            {time}
          </div>
          <div className="meal-items">{itemNames}</div>
        </div>
      </div>
      <div className="macro-row">
        <span>{Math.round(meal.total_calories)} kcal</span>
        <span>{Math.round(meal.protein_g)}g protein</span>
        <span>{Math.round(meal.carbs_g)}g carbs</span>
        <span>{Math.round(meal.fat_g)}g fat</span>
      </div>
      {meal.confidence !== "high" && (
        <div className={`confidence confidence-${meal.confidence}`}>
          {meal.confidence} confidence — {meal.notes}
        </div>
      )}
    </div>
  );
}
