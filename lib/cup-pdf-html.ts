import { pitchLabel } from "../supabase/functions/cup-planner/pitches";
import { cupBrand } from "../supabase/functions/cup-pool-mail/brand";

type Match = { home: string | null; away: string | null; pitch: string; starts_at: string; ends_at?: string; sponsor_name?: string };
type Pool = { label: string; number: number; teams: (string | null)[]; matches?: Match[] };
export type CupPdf = { title: string; organizer?: string | null; dates?: string | null; draft: boolean; pools: Pool[]; singlePool?: boolean };

const esc = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const oslo = { timeZone: "Europe/Oslo" };
const day = new Intl.DateTimeFormat("nb-NO", { ...oslo, day: "numeric", month: "long", year: "numeric" });
const time = new Intl.DateTimeFormat("nb-NO", { ...oslo, hour: "2-digit", minute: "2-digit" });

export function cupPdfHtml(doc: CupPdf) {
  const sections = doc.pools.map((pool) => `<section>
    <h2>${esc(pool.label)} · Gruppe ${pool.number}</h2>
    <p class="teams">${pool.teams.length ? pool.teams.map((team) => esc(team ?? "Ledig lagplass")).join("<br>") : "Ingen lag."}</p>
    ${pool.matches ? (pool.matches.length ? `<table><thead><tr><th>Dato og tid</th><th>Kamp</th><th>Bane</th></tr></thead><tbody>
      ${pool.matches.map((match) => {
        const start = new Date(match.starts_at);
        const end = match.ends_at ? new Date(match.ends_at) : null;
        return `<tr><td>${esc(day.format(start))}<br>${esc(time.format(start))}${end ? " - " + esc(time.format(end)) : ""}</td>
          <td>${esc(match.home ?? "Ledig lagplass")}<br>mot ${esc(match.away ?? "Ledig lagplass")}</td>
          <td>${esc(pitchLabel(match.pitch))}${match.sponsor_name ? "<br>" + esc(match.sponsor_name) : ""}</td></tr>`;
      }).join("")}</tbody></table>` : "<p>Ingen kamper i denne gruppen.</p>") : ""}
  </section>`).join("");

  return `<!doctype html><html lang="nb"><head><meta charset="utf-8">
  <title>${esc(doc.title)} - ${doc.singlePool ? "Gruppekamper" : "Gruppeoversikt"}</title><style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font: 11pt/1.4 Arial, sans-serif; color: #07110b; overflow-wrap: anywhere;
      -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    header { margin-bottom: 14pt; }
    .brand { background: #07110b; color: #f2f8f1; padding: 10pt 14pt; border-bottom: 2pt solid #294332;
      display: flex; justify-content: space-evenly; align-items: center; gap: 8pt; }
    .wordmark { display: flex; align-items: center; font-size: 26pt; font-weight: bold; white-space: nowrap; }
    .mascot { height: 90pt; width: auto; max-width: 20%; object-fit: contain; }
    .mark { width: 29pt; height: 29pt; margin-right: -4.5pt; object-fit: contain; }
    .event { color: #40564a; padding: 5pt 0; }
    h1 { font-size: 22pt; line-height: 1.15; margin: 6pt 0 0; }
    h2 { font-size: 12pt; margin: 0 0 5pt; break-after: avoid; page-break-after: avoid; }
    p { margin: 3pt 0; }
    .tag { text-transform: uppercase; font-size: 8pt; font-weight: bold; }
    section { border-top: 1px solid #d4e4d8; padding: 9pt 0; }
    .teams { background: #eef7ef; padding: 6pt 9pt; }
    .teams, tr { break-inside: avoid; page-break-inside: avoid; }
    table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 8pt; }
    th, td { text-align: left; vertical-align: top; border-bottom: 1px solid #d5dfd7; padding: 6pt; }
    th:first-child { width: 26%; } th:last-child { width: 25%; }
    th { background: #2eaa4f; color: #07110b; }
    tbody tr:nth-child(odd) { background: #eef7ef; }
    footer { margin-top: 12pt; padding-top: 6pt; border-top: 1px solid #d4e4d8; color: #40564a; font-size: 9pt; }
  </style></head><body><header>
    <div class="brand"><img class="mascot" src="${cupBrand.left.src}" alt="">
    <span class="wordmark" aria-label="Playr Cup"><img class="mark" src="${cupBrand.mark.src}" alt="P">layr Cup</span>
    <img class="mascot" src="${cupBrand.right.src}" alt=""></div><div class="event">
    <p class="tag">${doc.draft ? "Utkast · Ikke endelig kampoppsett" : "Publisert kampoppsett"}</p>
    <h1>${esc(doc.title)}</h1>
    <p>${doc.singlePool ? "Gruppekamper" : "Gruppeoversikt"}</p>
    ${[doc.organizer && "Arrangert av " + doc.organizer, doc.dates].filter((s): s is string => Boolean(s))
      .map((s) => "<p>" + esc(s) + "</p>").join("")}
  </div></header>${sections}<footer>Playr Cup | playrmatch.com</footer></body></html>`;
}
