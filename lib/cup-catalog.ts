import type { LiveCup } from "./cup-live";

const date = (value: string) => new Date(value + "T12:00:00Z");
const short = (value: string) => date(value).toLocaleDateString("nb-NO", { day: "numeric", month: "long", timeZone: "UTC" });
export function cupDate(cup: LiveCup) {
  if (!cup.first_day) return null;
  const thursday = date(cup.first_day);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - (thursday.getUTCDay() + 6) % 7);
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  return `Uke ${week}, ${short(cup.first_day)}${cup.last_day && cup.first_day !== cup.last_day ? " – " + short(cup.last_day) : ""}`;
}

export const cupName = (cup: LiveCup) => cup.title;
