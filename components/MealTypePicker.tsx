import { MEAL_TYPES, type MealType } from "@/lib/types";

interface Props {
  value: MealType;
  onChange: (value: MealType) => void;
  disabled?: boolean;
}

export default function MealTypePicker({ value, onChange, disabled }: Props) {
  return (
    <fieldset className="segments" disabled={disabled}>
      <legend className="sr-only">Meal type</legend>
      {MEAL_TYPES.map((type) => (
        <label key={type}>
          <input type="radio" name="meal-type" checked={value === type} onChange={() => onChange(type)} />
          <span>{type}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function mealTypeForNow(): MealType {
  const hour = new Date().getHours();
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}
