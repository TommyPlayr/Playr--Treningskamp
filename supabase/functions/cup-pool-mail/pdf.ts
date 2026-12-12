import { jsPDF } from "npm:jspdf@4.2.1";
import { pitchLabel } from "../cup-planner/pitches.ts";
import { cupBrand } from "./brand.ts";

const green = "#2EAA4F";
const ink = "#07110B";
const muted = "#40564A";
const pale = "#EEF7EF";
const stroke = "#D4E4D8";
const oslo = { timeZone: "Europe/Oslo" };
const date = new Intl.DateTimeFormat("nb-NO", { ...oslo, day: "numeric", month: "long", year: "numeric" });
const clock = new Intl.DateTimeFormat("nb-NO", { ...oslo, hour: "2-digit", minute: "2-digit" });

export type PoolDocument = { title: string; organizer?: string;
  pool: { number: number; teams: string[] };
  matches: { starts_at: string; ends_at: string; home: string; away: string; pitch: string; sponsor_name?: string }[];
};

export function poolPdf(plan: PoolDocument, group: string, test = false) {
  const doc = new jsPDF({ format: "a4", compress: true });
  const [, day, format, age] = /^(sat|sun)-(3er|5er|7er)-(\d+)$/.exec(group) ?? [];
  const label = format && age ? `${day === "sat" ? "Lørdag" : "Søndag"} | ${age} år | ${format[0]}-er` : group;
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 500);
  const wrap = (value: string, width: number, size: number, bold = false): string[] => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.splitTextToSize(clean(value), width);
  };
  const write = (lines: string[], x: number, y: number, size: number, bold = false, color = ink) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(color);
    lines.forEach((line, i) => doc.text(line, x, y + i * size * 0.42));
  };
  const line = (s: string, x: number, y: number, size: number, bold = false, color = ink) => write([s], x, y, size, bold, color);
  const fill = (color: string, x: number, y: number, w: number, h: number) => { doc.setFillColor(color).rect(x, y, w, h, "F"); };
  const header = (first: boolean) => {
    const height = first ? 50 : 25;
    fill(ink, 14, 14, 182, height);
    const img = (asset: keyof typeof cupBrand, x: number, y: number, h: number) => {
      const {src, width, height} = cupBrand[asset];
      doc.addImage(src, "PNG", x, y, h * width / height, h, asset, "FAST");
    };
    const scale = first ? 1 : 0.58;
    img("left", first ? 35 : 65, first ? 18 : 15.5, 40 * scale);
    img("right", first ? 158 : 135, first ? 18 : 15.5, 40 * scale);
    const fontSize = first ? 24 : 14;
    doc.setFont("helvetica", "bold").setFontSize(fontSize);
    const markSize = 16 * scale;
    const markAdvance = markSize * 0.84;
    const start = 105 - (markAdvance + doc.getTextWidth("layr Cup")) / 2;
    img("mark", start, 14 + (height - markSize) / 2, markSize);
    line("layr Cup", start + markAdvance, 14 + height / 2 + fontSize * 0.12, fontSize, true, "#FFFFFF");
    fill("#294332", 14, 14 + height - 0.5, 182, 0.5);
    const statusY = 14 + height + 7;
    line(test ? "FIKTIV TEST" : "PUBLISERT KAMPOPPSETT", 14, statusY, 8, true, muted);
    const titleSize = first ? 17 : 12;
    const title = wrap(plan.title, 182, titleSize, true);
    write(title, 14, statusY + 7, titleSize, true);
    return statusY + 12 + title.length * titleSize * 0.42;
  };
  let y = header(true);
  line(`GRUPPE ${plan.pool.number}`, 14, y, 14, true);
  line(label, 14, y + 6, 10, false, muted);
  y += 12;
  if (plan.organizer) {
    const parts = wrap("Arrangert av " + plan.organizer, 182, 9);
    write(parts, 14, y, 9, false, muted);
    y += parts.length * 3.78 + 1;
  }
  y += 4;
  line("Lag i gruppen", 14, y, 12, true);
  y += 4;
  const teams = plan.pool.teams.map((team) => wrap(team ?? "Ledig lagplass", 81, 10));
  for (let i = 0; i < teams.length; i += 2) {
    const height = Math.max(teams[i].length, teams[i + 1]?.length ?? 0) * 4.2 + 4;
    fill(pale, 14, y, 182, height);
    write(teams[i], 18, y + 5, 10);
    if (teams[i + 1]) write(teams[i + 1], 108, y + 5, 10);
    y += height + 1;
  }
  const tableHead = () => {
    if (y > 237) { doc.addPage(); y = header(false); }
    line(`Gruppe ${plan.pool.number} | Kamper`, 14, y, 12, true);
    y += 4;
    fill(green, 14, y, 182, 8);
    line("Dato og tid", 18, y + 5.5, 9, true);
    line("Kamp", 62, y + 5.5, 9, true);
    line("Bane", 151, y + 5.5, 9, true);
    y += 8;
  };
  y += 8;
  tableHead();
  for (const [i, m] of plan.matches.entries()) {
    const left = [date.format(new Date(m.starts_at)), `${clock.format(new Date(m.starts_at))} - ${clock.format(new Date(m.ends_at))}`];
    const middle = [...wrap(m.home ?? "Ledig lagplass", 83, 10, true), ...wrap("mot " + (m.away ?? "Ledig lagplass"), 83, 10, true)];
    const right = [...wrap(pitchLabel(m.pitch), 41, 9), ...(m.sponsor_name ? wrap(m.sponsor_name, 41, 9) : [])];
    const height = Math.max(14, left.length * 3.78 + 4, middle.length * 4.2 + 4, right.length * 3.78 + 4);
    if (y + height > 274) { doc.addPage(); y = header(false); tableHead(); }
    if (i % 2 === 0) fill(pale, 14, y, 182, height);
    write(left, 18, y + 5, 9, false, muted);
    write(middle, 62, y + 5, 10, true);
    write(right, 151, y + 5, 9);
    y += height;
    doc.setDrawColor(stroke).setLineWidth(0.2).line(14, y, 196, y);
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(stroke).line(14, 281, 196, 281);
    line("Playr Cup | playrmatch.com", 14, 287, 8, true, muted);
    line(`Side ${page} av ${pages}`, 176, 287, 8, false, muted);
  }
  return doc.output("datauristring").split(",")[1];
}
