const pad = (n: number) => String(n).padStart(2, "0");

/** A day as YYYY-MM-DD in the user's own time zone. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function dayStart(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(day: string, days: number): string {
  const d = dayStart(day);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

/** The current time of day, placed on the given day. */
export function nowOn(day: string): string {
  const now = new Date();
  const d = dayStart(day);
  d.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
  return d.toISOString();
}

/** The value format of a datetime-local input. */
export function toInputValue(iso: string): string {
  const d = new Date(iso);
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
