import { supabase } from "./supabase";

export type LiveCup = {
  id: string;
  title: string;
  can_manage: boolean;
  public_listing: boolean;
  organizer_club: string | null;
  venue_address: string | null;
  first_day: string | null;
  last_day: string | null;
  age_min: number | null;
  age_max: number | null;
  seats: number;
  confirmed: number;
  registration_open: boolean;
  registration_closes_at: string | null;
  team_announcement: string | null;
  groups: Array<{ code: string; day: string; format: string; age_years: number | null; capacity: number; confirmed: number;
    available: number; waitlist: number; shared_capacity: boolean }>;
  published: null | { revision: number; matches: Array<{ match_code: string; pitch: string; starts_at: string; home: string; away: string }> };
};
export type LiveCupEntry = { team_id: string; group_code: string; status: "confirmed" | "waitlist" };
export const regionFields = {
  postcode: "Postnummer", city: "By", municipality: "Kommune", sports_district: "Idrettskrets",
  county: "Fylke", postal_area: "Postnummeromr\u00e5de", country: "Land", national_region: "Landsregion"
} as const;
export type TeamRegion = Partial<Record<keyof typeof regionFields, string | null>>;
export type OrganizerTeam = { entry_number: number; group_code: string; name: string; confirmed: boolean;
  team_id: string | null; region: TeamRegion | null };
type Match = NonNullable<LiveCup["published"]>["matches"][number];
type Placement = Pick<Match, "pitch" | "starts_at" | "match_code">;
export type OrganizerState = {
  revision: number;
  draftRevision: number | null;
  publishedRevision: number | null;
  publishAt: string | null;
  publishOverdue: boolean;
  complete: boolean;
  locks: Record<string, string>;
  draft: null | { matches: Array<Placement & { group_code?: string; pool_number?: number; ends_at?: string; sponsor_name?: string; home: string | null; away: string | null }>;
    puljer?: { group: string; number: number; teams: (string | null)[]; missing: number; conflicts: number[]; missingData?: number[] }[] };
  advice: null | {
    status: string;
    summary: string | null;
    teamMessage: string | null;
    venuesValidated: boolean;
    issues?: { group: string; reason: string }[];
    recommendations: { from: string; to: string; places: number }[];
    move: null | { from: Placement; to: Placement };
    capacityChange: null | { from: string; to: string; places: number; replacements: Placement[] };
    lastCapacityTransfer?: null | { fromDay: string; fromFormat: string; toDay: string; toFormat: string; places: number; at: string };
  };
};
export type OrganizerDecision = "apply_move" | "apply_capacity" | "publish";

async function rpc<T>(name: string, params?: Record<string, string | number | boolean | TeamRegion | null>) {
  if (!supabase) throw new Error("Cupen er utilgjengelig.");
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw new Error(error.message);
  return data as T;
}

export const loadCups = () => rpc<LiveCup[]>("cup_catalog");
export const loadOrganizerTeams = (cupId: string) =>
  rpc<OrganizerTeam[]>("cup_organizer_teams", { target_cup: cupId });
export const saveTeamRegion = (cupId: string, teamId: string, fields: TeamRegion) =>
  rpc<void>("cup_set_team_region", { target_cup: cupId, target_team: teamId, fields });
export const loadCupEntries = (cupId: string) =>
  rpc<LiveCupEntry[]>("cup_my_registrations", { target_cup: cupId });
export const loadCupDayLink = (cupId: string, teamId: string) =>
  rpc<string | null>("cup_my_day_link", { target_cup: cupId, target_team: teamId });
export const saveCupDayInfo = (cupId: string, minutes: number, map: string) =>
  rpc<void>("cup_set_day_info", { target_cup: cupId, minutes_before: minutes, map_url: map });
export const loadCupDayInfo = (cupId: string) =>
  rpc<{ minutes: number; map: string | null } | null>("cup_day_info", { target_cup: cupId });
export const previewTestMail = (cupId: string, group: string, pool: number) =>
  rpc<PoolMailPreview | null>("cup_preview_test_mail", { target_cup: cupId, target_group: group, target_pool: pool });
export const registerCupTeam = (cupId: string, teamId: string, shareName: boolean) =>
  rpc<"confirmed" | "waitlist">("cup_register_with_sharing", {
    target_cup: cupId, target_group: null, target_team: teamId, share_name: shareName
  });
export const withdrawCupTeam = (cupId: string, teamId: string) =>
  rpc<void>("cup_withdraw", { target_cup: cupId, target_team: teamId });
export const loadOrganizerState = (cupId: string) =>
  rpc<OrganizerState | null>("cup_organizer_state", { target_cup: cupId });
export const decideCupPlan = (cupId: string, revision: number, decision: OrganizerDecision) =>
  rpc<boolean>("cup_organizer_decide", { target_cup: cupId, expected_revision: revision, decision });
export const postCupAnnouncement = (cupId: string, message: string) =>
  rpc<void>("cup_post_announcement", { target_cup: cupId, message });
export const overrideCupMatch = (cupId: string, revision: number, match: string, pitch: string, start: string, note: string) =>
  rpc<boolean>("cup_override_match", { target_cup: cupId, expected_revision: revision, target_match: match,
    new_pitch: pitch, new_start: start, note });
export const unlockCupMatch = (cupId: string, revision: number, match: string) =>
  rpc<boolean>("cup_unlock_match", { target_cup: cupId, expected_revision: revision, target_match: match });

export type PoolMailPreview = { confirmation: string; enabled: boolean;
  recipients: { team: string; email: string | null; status: "new" | "accepted" | "pending" | "failed" | "unknown" }[] };
export type PoolMailResult = { accepted: number; failed: number; unknown: number };
export async function poolMail<T>(cupId: string, group: string, pool: number, confirmation?: string) {
  if (!supabase) throw new Error("Cupen er utilgjengelig.");
  const { data, error } = await supabase.functions.invoke("cup-pool-mail", {
    body: { action: confirmation ? "send" : "preview", cupId, group, pool, confirmation }
  });
  if (error) {
    const response = "context" in error ? error.context : null;
    const body = response instanceof Response ? await response.json().catch(() => null) : null;
    throw new Error(body?.message ?? "Kunne ikke kontakte e-posttjenesten. Sjekk mottakerstatus før du prøver igjen.");
  }
  return data as T;
}
