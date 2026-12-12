export const standardPitches = {
  sat: { "3er": 4, "5er": 8, "7er": 0 },
  sun: { "3er": 4, "5er": 4, "7er": 2 }
} as const;

export function pitchLabel(pitch: string) {
  const parsed = /^(3|5|7)er-0?([1-8])$/.exec(pitch);
  return parsed ? `${parsed[1]}-er bane ${parsed[2]}` : pitch;
}

export function hasStandardPitches(venues: { day: string; pitch: string; formats: string[] }[]) {
  if (!Array.isArray(venues)) return false;
  return Object.entries(standardPitches).every(([day, formats]) =>
    Object.entries(formats).every(([format, count]) => {
      const pitches = venues.filter((venue) => venue?.day === day &&
        Array.isArray(venue.formats) && venue.pitch?.startsWith(format + "-") && venue.formats.includes(format));
      return pitches.length === count && Array.from({ length: count }, (_, i) => format + "-" + String(i + 1).padStart(2, "0"))
        .every((name) => pitches.some((venue) => venue.pitch === name));
    })) && venues.length === 22;
}
