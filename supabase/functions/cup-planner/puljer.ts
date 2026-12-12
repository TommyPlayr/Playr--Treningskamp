export const conflictFields = ["club", "postcode", "city", "municipality", "sports_district",
  "county", "postal_area", "country", "national_region"] as const;
type Region = Partial<Record<(typeof conflictFields)[number], string | null>>;

export function poolPlan(count: number, games: 3 | 4) {
  const allowed = [4, 5, 6].filter((size) => size > games && size * games % 2 === 0);
  const plans: (number[] | undefined)[] = [[]];
  for (let n = 1; n <= count + 6; n++) {
    for (const size of allowed) {
      const smaller = plans[n - size];
      if (!smaller) continue;
      const next = [...smaller, size].sort((a, b) => a - b);
      const previous = plans[n];
      const preference = (sizes: number[]) =>
        sizes.filter((x) => x === 6).length * (count + 7) + sizes.filter((x) => x === 5).length;
      if (!previous || preference(next) < preference(previous)) plans[n] = next;
    }
  }
  const complete = plans[count];
  let fitted = count;
  while (!plans[fitted]) fitted--;
  let target = count;
  while (!plans[target]) target++;
  const sizes = [...plans[fitted]!];
  const remainder = count - fitted;
  if (remainder) sizes.push(remainder);
  return { sizes, complete: !!complete, full: plans[fitted]!.length, missing: target - count };
}

export function makePuljer<T>(teams: T[], limits: number[], region: (team: T) => Region) {
  if (limits.reduce((sum, size) => sum + size, 0) !== teams.length) throw new Error("Pool sizes do not fit registrations");
  const values = teams.map((team) => conflictFields.map((field) => region(team)[field]?.trim().toLowerCase()));
  // Base weights keep one higher-priority collision ahead of all lower-priority collisions in a pool.
  const score = (a: number, b: number) => values[a].reduce((sum, value, i) =>
    sum + (value && value === values[b][i] ? 16 ** (values[a].length - i - 1) : 0), 0);
  const bins = limits.map(() => [] as number[]);
  const order = teams.map((_, i) => i).sort((a, b) => {
    const count = (x: number) => values.filter((v) => v[0] && v[0] === values[x][0]).length;
    return count(b) - count(a) || a - b;
  });
  const cost = (team: number, bin: number[]) => bin.reduce((total, other) => total + score(team, other), 0);
  for (const team of order) {
    const bin = bins.filter((b, i) => b.length < limits[i]).sort((a, b) => cost(team, a) - cost(team, b) || a.length - b.length)[0];
    bin.push(team);
  }
  // Improve the greedy assignment without changing pool sizes.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < bins.length; i++) for (let j = i + 1; j < bins.length; j++) {
      const a = bins[i], b = bins[j];
      for (let m = 0; m < a.length; m++) for (let n = 0; n < b.length; n++) {
        const x = a[m], y = b[n], ar = a.filter((_, k) => k !== m), br = b.filter((_, k) => k !== n);
        if (cost(y, ar) + cost(x, br) < cost(x, ar) + cost(y, br)) [a[m], b[n]] = [y, x];
      }
    }
  }
  return bins.map((bin) => ({
    members: bin.map((i) => teams[i]),
    missingData: conflictFields.map((_, i) => bin.filter((a) => !values[a][i]).length),
    conflicts: conflictFields.map((_, i) => bin.reduce((total, a, j) => total +
      bin.slice(j + 1).filter((b) => values[a][i] && values[a][i] === values[b][i]).length, 0))
  }));
}
