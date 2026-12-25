import { mealNutrients, sumNutrients } from "@/lib/nutrition";
import type { MealRecord, Nutrients, Targets } from "@/lib/types";

const MACROS: { key: keyof Nutrients; label: string }[] = [
  { key: "protein_g", label: "Protein" },
  { key: "carbs_g", label: "Carbs" },
  { key: "fat_g", label: "Fat" },
  { key: "fiber_g", label: "Fiber" },
];

const whole = (n: number) => Math.round(n).toLocaleString();

function Bar({ value, target, label }: { value: number; target?: number; label: string }) {
  if (!target) return null;
  return (
    <div
      className="bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={Math.round(value)}
    >
      <span style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
    </div>
  );
}

interface Props {
  meals: MealRecord[];
  targets: Targets;
  onSetTargets: () => void;
}

export default function DaySummary({ meals, targets, onSetTargets }: Props) {
  const total = sumNutrients(meals.map(mealNutrients));
  // Taken from the rounded total, so eaten and left add up to the target on screen.
  const left = targets.calories ? targets.calories - Math.round(total.calories) : null;

  return (
    <section className="summary" aria-label="Day totals">
      <div className="calories">
        <p className="calories-value">
          <strong>{whole(total.calories)}</strong>
          <span>{targets.calories ? `/ ${whole(targets.calories)} kcal` : "kcal"}</span>
        </p>
        {left !== null && (
          <p className={left < 0 ? "calories-left over" : "calories-left"}>
            <strong>{whole(Math.abs(left))}</strong> {left < 0 ? "over" : "left"}
          </p>
        )}
        <Bar value={total.calories} target={targets.calories} label="Calories" />
      </div>
      <dl className="macros">
        {MACROS.map(({ key, label }) => (
          <div key={key} className={`macro ${key}`}>
            <dt>{label}</dt>
            <dd>
              <strong>{whole(total[key])}</strong>
              <span>{targets[key] ? `/ ${whole(targets[key])} g` : "g"}</span>
            </dd>
            <Bar value={total[key]} target={targets[key]} label={label} />
          </div>
        ))}
      </dl>
      {Object.keys(targets).length === 0 && (
        <button type="button" className="link" onClick={onSetTargets}>
          Set daily targets
        </button>
      )}
    </section>
  );
}
