type Pool = { group: string; number: number; teams: (string | null)[] };
type Match = { group_code?: string; pool_number?: number; home: string | null; away: string | null; starts_at: string };

export function matchesForPool<T extends Match>(pool: Pool, peers: Pool[], matches: T[]) {
  const names = new Set(pool.teams.filter(Boolean));
  const unique = (name: string | null) => name && names.has(name) &&
    peers.filter((p) => p.group === pool.group).reduce((count, p) =>
      count + p.teams.filter((team) => team === name).length, 0) === 1;
  const groupMatches = matches.filter((m) => m.group_code === pool.group);
  return {
    matches: groupMatches.filter((m) => m.pool_number != null ? m.pool_number === pool.number : unique(m.home) && unique(m.away))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
    ambiguous: groupMatches.some((m) => m.pool_number == null && names.has(m.home) && names.has(m.away) && (!unique(m.home) || !unique(m.away)))
  };
}

export const poolGap = 8;
export function poolMinWidth(pool: Pool, width: number) {
  return Math.min(width, Math.max(Math.min(90, (width - 2 * poolGap) / 3),
    ...pool.teams.map((name) => Array.from(name ?? "").reduce((sum, char) =>
      sum + (/[MWÆØ@&]/u.test(char) ? 11 : /[iIlj. ,]/u.test(char) ? 4 : 7), 16))));
}

export function poolRows<T extends Pool>(pools: T[], width: number) {
  const rows: T[][] = [];
  let used = 0;
  for (const pool of pools) {
    const need = poolMinWidth(pool, width);
    const last = rows.at(-1);
    if (!last || last.length >= 3 || used + poolGap + need > width + 0.01) {
      rows.push([pool]);
      used = need;
    } else {
      last.push(pool);
      used += poolGap + need;
    }
  }
  return rows;
}
