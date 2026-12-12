export type CupDay = "sat" | "sun";
export type CupFormat = "3er" | "5er" | "7er";
export type CupFixture = {
  id: string;
  day: CupDay;
  start: string;
  end: string;
  pitch: string;
  home: string;
  away: string;
  format: CupFormat;
};
export type CupRegistration = {
  id: string;
  name: string;
  day: CupDay;
  format: CupFormat;
};

export const cupGroups = [
  { day: "sat", format: "3er", capacity: 42 },
  { day: "sat", format: "5er", capacity: 88 },
  { day: "sun", format: "3er", capacity: 42 },
  { day: "sun", format: "5er", capacity: 38 },
  { day: "sun", format: "7er", capacity: 20 }
] as const;

export function makeCupTestTeams(counts: readonly number[]): CupRegistration[] {
  return cupGroups.flatMap((group, index) =>
    Array.from({ length: counts[index] }, (_, i) => ({
      day: group.day, format: group.format,
      id: `demo-${index}-${i + 1}`,
      name: `Testlag ${group.format[0]}-${index + 1}-${i + 1}`
    }))
  );
}

export const cupTestTeams228 = makeCupTestTeams([42, 87, 42, 37, 20]);

export function planCup(fixtures: CupFixture[], registrations: CupRegistration[]) {
  const assigned = new Map<string, CupRegistration>();
  const spots = new Map<string, string>();
  const groups = cupGroups.map((group) => {
    const teams = registrations.filter((team) => team.day === group.day && team.format === group.format);
    const confirmed = teams.slice(0, group.capacity);
    const waitlist = teams.slice(group.capacity);
    confirmed.forEach((team, index) => {
      const spot = `${group.day}:${group.format.toUpperCase()}-${String(index + 1).padStart(2, "0")}`;
      assigned.set(spot, team);
      spots.set(team.id, spot);
    });
    return { ...group, confirmed, waitlist, available: group.capacity - confirmed.length };
  });
  const matches = fixtures.map((match) => ({
    ...match,
    homeTeam: assigned.get(`${match.day}:${match.home}`),
    awayTeam: assigned.get(`${match.day}:${match.away}`)
  }));
  return { groups, matches, spots };
}

export function cupCapacityAdvice(plan: ReturnType<typeof planCup>) {
  return plan.groups.map((group) => {
    const alternative = plan.groups.find((other) =>
      other.day !== group.day && other.format === group.format && other.available > 0);
    return {
      ...group,
      status: group.waitlist.length ? "waitlist" : group.available === 0 ? "full" : "open",
      alternative: group.waitlist.length && alternative
        ? { day: alternative.day, format: alternative.format, places: Math.min(group.waitlist.length, alternative.available) }
        : null
    };
  });
}

export function tryCupDayTransfer(
  fixtures: CupFixture[],
  registrations: CupRegistration[],
  day: CupDay,
  format: CupFormat
) {
  const original = planCup(fixtures, registrations);
  const suggestion = cupCapacityAdvice(original).find((group) => group.day === day && group.format === format);
  if (!suggestion?.alternative) return null;
  const { day: targetDay, places } = suggestion.alternative;
  const moveIds = new Set(suggestion.waitlist.slice(0, places).map((team) => team.id));
  // Add transfers after the target day's existing registrations to preserve their queue order.
  const proposed = [
    ...registrations.filter((team) => !moveIds.has(team.id)),
    ...registrations.filter((team) => moveIds.has(team.id)).map((team) => ({ ...team, day: targetDay }))
  ];
  const updated = planCup(fixtures, proposed);
  if (!Array.from(original.spots).every(([id, spot]) => updated.spots.get(id) === spot)) return null;
  return { registrations: proposed, before: original.spots.size, after: updated.spots.size };
}
