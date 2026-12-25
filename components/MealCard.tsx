import type { MealRecord } from "@/lib/types";

export default function MealCard({ meal, onOpen }: { meal: MealRecord; onOpen: () => void }) {
  const names = meal.items.map((i) => i.name).join(", ") || "Meal";
  const time = new Date(meal.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const unsure = !meal.edited && (meal.confidence === "low" || meal.confidence === "medium");

  return (
    <button type="button" className="meal" onClick={onOpen}>
      {meal.photo_url ? (
        // Photos come from this app or a signed link, so next/image adds nothing.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={meal.photo_url} alt="" className="meal-photo" />
      ) : (
        <span className="meal-photo empty" aria-hidden="true">
          {meal.meal_type[0]}
        </span>
      )}
      <span className="meal-body">
        <span className="meal-meta">
          <span className="meal-type">{meal.meal_type}</span> {time}
          {unsure && <span className="tag">Check portions</span>}
        </span>
        <span className="meal-name">{names}</span>
        <span className="meal-macros">
          <span className="protein_g">{Math.round(meal.protein_g)} g protein</span>
          <span className="carbs_g">{Math.round(meal.carbs_g)} g carbs</span>
          <span className="fat_g">{Math.round(meal.fat_g)} g fat</span>
        </span>
      </span>
      <span className="meal-calories">
        <strong>{Math.round(meal.total_calories).toLocaleString()}</strong> kcal
      </span>
    </button>
  );
}
