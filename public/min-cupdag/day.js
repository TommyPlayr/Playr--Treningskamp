const status = document.getElementById("status");
const token = new URLSearchParams(location.search).get("lag") ?? "";
const format = new Intl.DateTimeFormat("nb-NO", {
  timeZone: "Europe/Oslo", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit"
});
const put = (id, value) => { document.getElementById(id).textContent = value ?? ""; };
async function load() {
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(token)) {
    status.textContent = "Denne laglenken er ikke gyldig.";
    return;
  }
  try {
    const testPage = /^\/min-cupdag-test\/?$/.test(location.pathname);
    const url = testPage
      ? new URL("/api/min-cupdag-test", location.origin)
      : new URL("https://fxkcxtpxrmgzurdopqvc.supabase.co/functions/v1/cup-day");
    url.searchParams.set("lag", token);
    const response = await fetch(url, { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
    if (response.status === 404) { status.textContent = "Kampoppsettet er ikke tilgjengelig for denne laglenken."; return; }
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data.matches) || !data.matches.length) throw new Error();
    put("team", data.team);
    put("cup", data.title);
    put("arrival", format.format(new Date(data.arrival)));
    put("address", data.address);
    const list = document.getElementById("matches");
    for (const match of data.matches) {
      const row = document.createElement("tr");
      const pitch = /^(3|5|7)er-0?([1-8])$/.exec(match.pitch);
      const label = pitch ? pitch[1] + "-er bane " + pitch[2] : match.pitch;
      for (const value of [
        format.format(new Date(match.startsAt)), match.opponent, [label, match.sponsor].filter(Boolean).join(" · ")
      ]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      list.append(row);
    }
    let map;
    try { map = new URL(data.map); } catch { /* The club may not have added a map yet. */ }
    if (map?.protocol === "https:") {
      const link = document.createElement("a");
      link.href = map.href;
      link.textContent = "Åpne banekart";
      document.getElementById("map").append(link);
    } else put("map", "Banekart er ikke lagt ut ennå.");
    status.hidden = true;
    document.getElementById("programme").hidden = false;
  } catch {
    status.textContent = "Kunne ikke hente programmet akkurat nå. Prøv å laste siden på nytt.";
  }
}
void load();
