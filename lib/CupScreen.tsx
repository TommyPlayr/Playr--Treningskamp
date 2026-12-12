import { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { Animated, AppState, BackHandler, Image, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { cupCapacityAdvice, cupGroups, cupTestTeams228, makeCupTestTeams, planCup, tryCupDayTransfer, type CupFixture, type CupRegistration } from "./cup-plan";
import { decideCupPlan, loadCups, loadCupEntries, loadOrganizerState, loadOrganizerTeams, overrideCupMatch, postCupAnnouncement, registerCupTeam, unlockCupMatch, withdrawCupTeam, type LiveCup, type LiveCupEntry, type OrganizerDecision, type OrganizerState, type OrganizerTeam } from "./cup-live";
import { cupName, cupDate } from "./cup-catalog";
import { adviceBlocks } from "./cup-advice-text";
import { shareCupPdf } from "./cup-pdf";
import { loadCupDayInfo, loadCupDayLink, poolMail, previewTestMail, saveCupDayInfo, type PoolMailPreview, type PoolMailResult } from "./cup-live";
import { matchesForPool, poolGap, poolMinWidth, poolRows } from "./cup-pool-view";
import { regionFields, saveTeamRegion, type TeamRegion } from "./cup-live";
import { pitchLabel } from "../supabase/functions/cup-planner/pitches";
import { poolPlan } from "../supabase/functions/cup-planner/puljer";

const fixtures: CupFixture[] = require("./cup-fixtures-v441.json");
const storageKey = "playr-cup-local-pilot-v441-228";
const labels = ["Cuper", "Meld p\u00e5 lag", "Mine p\u00e5meldinger", "Kampoppsett", "Kapasitet", "Arrang\u00f8r"] as const;
type Page = (typeof labels)[number] | "Lagoversikt" | "Grupper" | "Gruppekamper";
type Team = { id: string; team: string; club: string };
type Group = (typeof cupGroups)[number];
type PublishedPlan = { version: number; teams: CupRegistration[] };
const dayLabel = (day: Group["day"]) => day === "sat" ? "L\u00f8rdag" : "S\u00f8ndag";
const groupLabel = (group: Pick<Group, "day" | "format">) => `${dayLabel(group.day)} \u00b7 ${group.format[0]}-er`;
const liveGroupLabel = (group: LiveCup["groups"][number]) =>
  group.age_years != null
    ? `${group.age_years} \u00e5r \u00b7 ${dayLabel(group.day === "sat" ? "sat" : "sun")} \u00b7 ${group.format[0]}-er`
    : group.code === `${group.day}-${group.format}`
    ? `${dayLabel(group.day === "sat" ? "sat" : "sun")} \u00b7 ${group.format[0]}-er`
    : group.code;
const matchTime = (value: string) => new Date(value).toLocaleString("nb-NO", { timeZone: "Europe/Oslo" });
const matchClock = (value: string) => new Date(value).toLocaleTimeString("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit" });
const groupWording = (text: string) => text.replace(/\bpulje(ne|n|r|oppsett|oversikt|kamper)?\b/gi, (word, suffix = "") =>
  (word[0] === "P" ? "Gruppe" : "gruppe") + suffix.toLowerCase());
const matchDate = (value: string) => new Date(value).toLocaleDateString("nb-NO", {
  timeZone: "Europe/Oslo", weekday: "short", day: "numeric", month: "long", year: "numeric"
});
type CupTheme = { background: string; card: string; cardSoft: string; border: string; text: string; muted: string;
  green: string; greenDark: string; greenLight: string };
const darkTheme: CupTheme = { background: "#07110B", card: "#101C14", cardSoft: "#17281D", border: "#294332",
  text: "#F2F8F1", muted: "#A5B6A8", green: "#2EAA4F", greenDark: "#8DE3A0", greenLight: "#254F32" };
const capacityTransferLabel = (change: NonNullable<NonNullable<OrganizerState["advice"]>["lastCapacityTransfer"]>) => {
  const label = (day: string, format: string) =>
    `${day === "sat" ? "lørdag" : "søndag"} ${format.replace("er", "-er")}`;
  return `${change.places} lagplasser flyttet fra ${label(change.fromDay, change.fromFormat)} til ${label(change.toDay, change.toFormat)}.`;
};
const organizerRefreshMs = 30_000;

export default function CupScreen({ teams, activeTeam, demo, linkedCupId, onCupLinkHandled, theme = darkTheme, light = false }: {
  teams: Team[]; activeTeam: Team; demo: boolean; linkedCupId?: string; onCupLinkHandled?: () => void; theme?: CupTheme; light?: boolean;
}) {
  const style = useMemo(() => makeStyles(theme, light), [theme, light]);
  const [page, setPage] = useState<Page>("Cuper");
  const [organizerEntry, setOrganizerEntry] = useState(0);
  const { width } = useWindowDimensions();
  const [rosterDay, setRosterDay] = useState<"sat" | "sun">("sat");
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [selectedPool, setSelectedPool] = useState<{ group: string; number: number } | null>(null);
  const [poolWidth, setPoolWidth] = useState(0);
  const maxGridWidth = Math.max(1, Math.min(width, 720) - 36);
  const gridWidth = poolWidth ? Math.min(poolWidth, maxGridWidth) : maxGridWidth;
  const scroll = useRef<ScrollView>(null);
  const listOffset = useRef(0);
  const poolReturnOffset = useRef(0);
  const [drawer, setDrawer] = useState(false);
  const [readingAdvice, setReadingAdvice] = useState(false);
  const offset = useRef(new Animated.Value(-270)).current;
  const [items, setItems] = useState<CupRegistration[]>(cupTestTeams228);
  const [published, setPublished] = useState<PublishedPlan | null>(null);
  const [showPublished, setShowPublished] = useState(false);
  const [scenario, setScenario] = useState<{ before: number; after: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [teamId, setTeamId] = useState(activeTeam.id);
  const [shareName, setShareName] = useState(false);
  const [groupIndex, setGroupIndex] = useState(1);
  const [matchDay, setMatchDay] = useState<Group["day"]>("sat");
  const [onlyMine, setOnlyMine] = useState(true);
  const [error, setError] = useState("");
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [cups, setCups] = useState<LiveCup[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [cupId, setCupId] = useState("");
  const [entries, setEntries] = useState<LiveCupEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [mailSelection, setMailPreview] = useState<{ key: string; preview: PoolMailPreview } | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const [mailResult, setMailResult] = useState("");
  const [dayUrl, setDayUrl] = useState("");
  const [editingDayInfo, setEditingDayInfo] = useState(false);
  const [arrivalMinutes, setArrivalMinutes] = useState("30");
  const [pitchMap, setPitchMap] = useState("");
  const [dayInfoSaved, setDayInfoSaved] = useState(false);
  const [organizer, setOrganizer] = useState<OrganizerState | null>(null);
  const [organizerTeams, setOrganizerTeams] = useState<OrganizerTeam[]>([]);
  const [regionEdit, setRegionEdit] = useState<{ id: string; name: string; fields: TeamRegion } | null>(null);
  const [pendingDecision, setPendingDecision] = useState<{ action: OrganizerDecision; revision: number } | null>(null);
  const [editMatch, setEditMatch] = useState<{ code: string; revision: number; pitch: string; baseTime: string; clock: string; note: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [sentAnnouncement, setSentAnnouncement] = useState(false);
  const liveCup = cups.find((cup) => cup.id === cupId);
  const managedCups = cups.filter((cup) => cup.can_manage);
  const publicCups = cups.filter((cup) => cup.public_listing);
  const openCups = publicCups.filter((cup) => cup.registration_open);
  const otherCups = publicCups.filter((cup) => !cup.registration_open);
  const plan = useMemo(() => planCup(fixtures, items), [items]);
  const advice = useMemo(() => cupCapacityAdvice(plan), [plan]);
  const displayedPlan = useMemo(() => showPublished && published ? planCup(fixtures, published.teams) : plan,
    [plan, published, showPublished]);
  const hasDraftChanges = Boolean(published && JSON.stringify(published.teams) !== JSON.stringify(items));
  const availableTeams = teams.length ? teams : [activeTeam];
  const ownIds = new Set(availableTeams.map((team) => team.id));
  const confirmedCount = plan.spots.size;
  const adviceOpen = readingAdvice && !demo && page === "Arrang\u00f8r" && !!liveCup?.can_manage;
  const advisorSummary = organizer?.advice?.summary?.trim();
  const pools = organizer?.draft?.puljer ?? [];
  const openedPool = pools.find((p) => p.group === selectedPool?.group && p.number === selectedPool.number);
  const openedGroup = liveCup?.groups.find((group) => group.code === selectedPool?.group);
  const openedMatches = openedPool && organizer?.draft ? matchesForPool(openedPool, pools, organizer.draft.matches) : null;
  const pdfDraft = organizer?.publishedRevision == null || organizer.publishedRevision !== organizer.draftRevision;
  const mailKey = JSON.stringify([cupId, openedPool?.group, openedPool?.number, organizer?.publishedRevision]);
  const mailPreview = mailSelection?.key === mailKey ? mailSelection.preview : null;
  const testMail = !!liveCup && !liveCup.public_listing && liveCup.id.startsWith("874188b6-190a-47e5-9000-") && pdfDraft;
  const mailAddresses = new Set(mailPreview?.recipients.filter((r) => r.email && r.status === "new").map((r) => r.email));
  useEffect(() => {
    setMailPreview(null);
    setMailResult("");
  }, [cupId, page, selectedPool?.group, selectedPool?.number]);
  useEffect(() => {
    setDayUrl("");
    setEditingDayInfo(false);
    setArrivalMinutes("30");
    setPitchMap("");
    setDayInfoSaved(false);
  }, [cupId]);
  useEffect(() => {
    if (page !== "Grupper" || poolReturnOffset.current <= 0) return;
    const frame = requestAnimationFrame(() => {
      scroll.current?.scrollTo({ y: poolReturnOffset.current, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [page]);
  useEffect(() => {
    if (page !== "Gruppekamper") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setEditMatch(null);
      setPage("Grupper");
      return true;
    });
    return () => back.remove();
  }, [page]);
  useEffect(() => {
    if (!adviceOpen) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setReadingAdvice(false);
      return true;
    });
    return () => back.remove();
  }, [adviceOpen]);
  useEffect(() => setScenario(null), [items]);
  useEffect(() => {
    if (demo) return;
    let active = true;
    loadCups().then((data) => {
      if (!active) return;
      setCups(data);
      setCupId(data[0]?.id ?? "");
      setCatalogLoaded(true);
    }).catch(() => {
      if (active) setError("Cupoversikten er utilgjengelig akkurat n\u00e5.");
    });
    return () => { active = false; };
  }, [demo]);

  useEffect(() => {
    if (demo || !catalogLoaded || !linkedCupId) return;
    const cup = cups.find((candidate) => candidate.id === linkedCupId && candidate.public_listing);
    if (cup) {
      setCupId(cup.id);
      setPage(cup.registration_open ? "Meld p\u00e5 lag" : "Kampoppsett");
    } else {
      setPage("Cuper");
      setError("Denne cupen er ikke tilgjengelig.");
    }
    onCupLinkHandled?.();
  }, [demo, catalogLoaded, linkedCupId, cups, onCupLinkHandled]);

  useEffect(() => {
    if (demo || !cupId) return;
    let active = true;
    setEntries([]);
    setOrganizer(null);
    setOrganizerTeams([]);
    setReadingAdvice(false);
    setRegionEdit(null);
    setRefreshFailed(false);
    setPendingDecision(null);
    setEditMatch(null);
    setExpandedGroup(null);
    setRosterDay("sat");
    setSelectedPool(null);
    setAnnouncement("");
    setSentAnnouncement(false);
    setShareName(false);
    loadCupEntries(cupId).then((data) => {
      if (active) setEntries(data);
    }).catch(() => {
      if (active) setError("Kunne ikke hente p\u00e5meldingene.");
    });
    return () => { active = false; };
  }, [cupId, demo, liveCup?.can_manage]);

  useEffect(() => {
    if (demo || !cupId || !liveCup?.can_manage || busy ||
        (page !== "Arrang\u00f8r" && page !== "Lagoversikt" && page !== "Grupper" && page !== "Gruppekamper")) return;
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (!active || inFlight || (AppState.currentState && AppState.currentState !== "active")) return;
      inFlight = true;
      try {
        const [catalog, state, roster] = await Promise.all([loadCups(), loadOrganizerState(cupId), loadOrganizerTeams(cupId)]);
        if (!active) return;
        setCups(catalog);
        if (!catalog.some((cup) => cup.id === cupId && cup.can_manage) || !state) {
          setOrganizer(null);
          setOrganizerTeams([]);
          setPage("Cuper");
          setDenied(true);
          return;
        }
        setOrganizer(state);
        setOrganizerTeams(roster);
        setRefreshFailed(false);
      } catch {
        if (active) setRefreshFailed(true);
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), organizerRefreshMs);
    const resume = AppState.addEventListener("change", (next) => { if (next === "active") void refresh(); });
    return () => {
      active = false;
      clearInterval(timer);
      resume.remove();
    };
  }, [busy, cupId, demo, liveCup?.can_manage, page]);

  async function saveMatchChange() {
    if (!editMatch || busy || !editMatch.note.trim() || !editMatch.pitch.trim() ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(editMatch.clock)) return;
    const [hour, minute] = editMatch.clock.split(":").map(Number);
    const original = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .format(new Date(editMatch.baseTime)).split(":").map(Number);
    const start = new Date(Date.parse(editMatch.baseTime) + ((hour - original[0]) * 60 + minute - original[1]) * 60_000);
    setBusy(true);
    setError("");
    try {
      const ok = await overrideCupMatch(cupId, editMatch.revision, editMatch.code, editMatch.pitch.trim(), start.toISOString(), editMatch.note);
      if (!ok) {
        setError("Kampen ble ikke flyttet. Sjekk bane, tidspunkt og om utkastet er oppdatert.");
        return;
      }
      setEditMatch(null);
      setOrganizer(await loadOrganizerState(cupId));
    } catch {
      setError("Kunne ikke lagre kampendringen.");
    } finally {
      setBusy(false);
    }
  }

  async function saveRegion() {
    if (!regionEdit || busy || !liveCup?.can_manage) return;
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(Object.entries(regionEdit.fields).map(([key, value]) => [key, value?.trim() || null]));
      await saveTeamRegion(cupId, regionEdit.id, fields);
      setRegionEdit(null);
    } catch {
      setError("Kunne ikke lagre stedsdata.");
    } finally {
      setBusy(false);
    }
  }

  async function releaseLock(match: string) {
    if (!organizer || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!await unlockCupMatch(cupId, organizer.revision, match)) setError("L\u00e5sen kunne ikke fjernes. Oppdater utkastet.");
      setOrganizer(await loadOrganizerState(cupId));
    } catch {
      setError("Kunne ikke fjerne kampl\u00e5sen.");
    } finally {
      setBusy(false);
    }
  }

  async function publishAnnouncement() {
    if (busy || !announcement.trim()) return;
    setBusy(true);
    setError("");
    setSentAnnouncement(false);
    try {
      await postCupAnnouncement(cupId, announcement);
      setAnnouncement("");
      setSentAnnouncement(true);
    } catch {
      setError("Kunne ikke publisere meldingen.");
    } finally {
      setBusy(false);
    }
  }

  async function updateOrganizer(decision?: { action: OrganizerDecision; revision: number }) {
    if (!cupId || busy) return;
    setBusy(true);
    setPendingDecision(null);
    setError("");
    try {
      if (decision && !await decideCupPlan(cupId, decision.revision, decision.action)) {
        setError("Forslaget er ikke lenger gyldig. Sjekk den nye revisjonen.");
      }
      const [state, updatedCups, registered] = await Promise.all([loadOrganizerState(cupId), loadCups(), loadOrganizerTeams(cupId)]);
      setOrganizer(state);
      setCups(updatedCups);
      setOrganizerTeams(registered);
    } catch {
      setError("Kunne ikke oppdatere arrang\u00f8rvisningen.");
    } finally {
      setBusy(false);
    }
  }

  async function changeLiveRegistration(team: string, withdraw = false) {
    if (!liveCup?.registration_open || busy) return;
    setBusy(true);
    setError("");
    try {
      if (withdraw) await withdrawCupTeam(cupId, team);
      else await registerCupTeam(cupId, team, shareName);
      const [updatedCups, updatedEntries] = await Promise.all([loadCups(), loadCupEntries(cupId)]);
      setCups(updatedCups);
      setEntries(updatedEntries);
      setPage("Mine p\u00e5meldinger");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kunne ikke endre p\u00e5meldingen.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (!demo) return;
    AsyncStorage.getItem(storageKey).then((stored) => {
      if (active && stored) {
        const state = JSON.parse(stored) as { items: CupRegistration[]; published: PublishedPlan | null };
        setItems(state.items);
        setPublished(state.published);
      }
    }).catch(() => {
      if (active) setError("Kunne ikke hente lokale testdata.");
    }).finally(() => {
      if (active) setReady(true);
    });
    return () => { active = false; };
  }, [demo]);

  useEffect(() => {
    if (!demo || !ready) return;
    AsyncStorage.setItem(storageKey, JSON.stringify({ items, published })).catch(() => setError("Kunne ikke lagre lokale testdata."));
  }, [demo, items, published, ready]);

  function openMenu() {
    setDrawer(true);
    Animated.timing(offset, { toValue: 0, duration: 180, useNativeDriver: true }).start();
  }

  function closeMenu(next?: Page) {
    if (next === "Arrang\u00f8r") setOrganizerEntry((entry) => entry + 1);
    if (next) setPage(next);
    Animated.timing(offset, { toValue: -270, duration: 180, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setDrawer(false);
    });
  }

  function register() {
    const team = availableTeams.find((candidate) => candidate.id === teamId);
    const group = cupGroups[groupIndex];
    if (!ready || !team || !group) return;
    setItems((current) => current.some((item) => item.id === team.id) ? current : [...current, {
      id: team.id, name: team.team || team.club, day: group.day, format: group.format
    }]);
    setMatchDay(group.day);
    setShowPublished(false);
    setPage("Mine p\u00e5meldinger");
  }

  function loadDemo(uneven: boolean) {
    setItems(uneven ? makeCupTestTeams([42, 92, 42, 32, 20]) : cupTestTeams228);
    setPublished(null);
    setShowPublished(false);
  }

  function publish() {
    if (confirmedCount !== 230) return;
    setPublished((previous) => ({ version: (previous?.version ?? 0) + 1, teams: [...items] }));
    setShowPublished(true);
    setPage("Kampoppsett");
  }

  function button(label: string, action: () => void, selected = false, disabled = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected, disabled }}
      disabled={disabled} onPress={action} style={[style.button, selected && style.selected, disabled && style.disabled]}>
      <Text style={[style.buttonText, selected && style.white]}>{label}</Text>
    </Pressable>;
  }

  function backButton(label: string, action: () => void) {
    return <Pressable accessibilityRole="button" onPress={action} style={[style.button, style.backButton]}>
      <Ionicons name="arrow-back" size={18} color={backInk} />
      <Text style={[style.buttonText, style.backText]}>{label}</Text>
    </Pressable>;
  }

  async function exportPdf(singlePool: boolean) {
    if (sharingPdf || !liveCup?.can_manage || !organizer?.draft || !pools.length ||
      (singlePool && (!openedPool || !openedMatches || openedMatches.ambiguous))) return;
    const chosen = singlePool && openedPool ? [openedPool] : pools;
    const ordered = [...chosen].sort((a, b) => {
      const groupA = liveCup.groups.find((g) => g.code === a.group);
      const groupB = liveCup.groups.find((g) => g.code === b.group);
      return (groupA?.age_years ?? 0) - (groupB?.age_years ?? 0) ||
        (groupA?.day ?? "").localeCompare(groupB?.day ?? "") || a.number - b.number;
    });
    setSharingPdf(true);
    setError("");
    try {
      await shareCupPdf({
        title: cupName(liveCup), organizer: liveCup.organizer_club, dates: cupDate(liveCup),
        draft: pdfDraft, singlePool,
        pools: ordered.map((pool) => {
          const group = liveCup.groups.find((g) => g.code === pool.group);
          return { label: group ? liveGroupLabel(group) : pool.group, number: pool.number, teams: pool.teams,
            matches: singlePool ? openedMatches?.matches : undefined };
        })
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kunne ikke opprette PDF.");
    } finally {
      setSharingPdf(false);
    }
  }

  async function openPoolMail(confirm = false) {
    if (mailBusy || !liveCup?.can_manage || !openedPool || (pdfDraft && !testMail) ||
      (confirm && (testMail || !mailPreview?.enabled))) return;
    setMailBusy(true);
    setError("");
    setMailResult("");
    try {
      if (confirm && mailPreview) {
        setMailPreview(null);
        const result = await poolMail<PoolMailResult>(cupId, openedPool.group, openedPool.number, mailPreview.confirmation);
        setMailResult(`${result.accepted} godtatt av e-posttjenesten · ${result.failed} feilet · ${result.unknown} uavklart`);
      } else {
        const preview = testMail ? await previewTestMail(cupId, openedPool.group, openedPool.number)
          : await poolMail<PoolMailPreview>(cupId, openedPool.group, openedPool.number);
        if (!preview) throw new Error("Fant ingen testmottakere for denne gruppen.");
        setMailPreview({ key: mailKey, preview });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kunne ikke sende PDF.");
    } finally {
      setMailBusy(false);
    }
  }

  async function shareDay(teamId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setDayUrl("");
    try {
      const token = await loadCupDayLink(cupId, teamId);
      if (!token) throw new Error("Laget har ikke et publisert kampprogram.");
      const url = "https://playrmatch.com/min-cupdag/?lag=" + encodeURIComponent(token);
      setDayUrl(url);
      if (Platform.OS !== "web") await Share.share({ message: url });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kunne ikke dele Min cupdag.");
    } finally {
      setBusy(false);
    }
  }

  async function openDayInfo() {
    if (editingDayInfo) { setEditingDayInfo(false); return; }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const info = await loadCupDayInfo(cupId);
      if (!info) throw new Error();
      setArrivalMinutes(String(info.minutes));
      setPitchMap(info.map ?? "");
      setEditingDayInfo(true);
    } catch {
      setError("Kunne ikke hente oppmøtetid og banekart.");
    } finally {
      setBusy(false);
    }
  }

  async function updateDayInfo() {
    if (busy || !/^\d{1,3}$/.test(arrivalMinutes) || Number(arrivalMinutes) > 180 ||
      (pitchMap.trim() && !/^https:\/\/[^\s]+$/.test(pitchMap.trim()))) return;
    setBusy(true);
    setError("");
    try {
      await saveCupDayInfo(cupId, Number(arrivalMinutes), pitchMap);
      setDayInfoSaved(true);
      setEditingDayInfo(false);
    } catch {
      setError("Kunne ikke lagre oppmøtetid og banekart.");
    } finally {
      setBusy(false);
    }
  }

  function selectCup(id: string) {
    if (id === cupId) return;
    setOrganizer(null);
    setOrganizerTeams([]);
    setCupId(id);
  }

  function cupCard(cup: LiveCup, compact = false) {
    const date = cupDate(cup);
    return <Pressable key={cup.id} accessibilityRole="button" disabled={busy}
      style={[style.cupCard, compact && style.compactCup]} onPress={() => {
        selectCup(cup.id);
        if (compact) setPage("Lagoversikt");
        else setPage(cup.registration_open ? "Meld p\u00e5 lag" : "Kampoppsett");
      }}>
      {!compact ? <Text style={style.seats}>{`${cup.confirmed} av ${cup.seats} plasser er tatt`}</Text> : null}
      <View style={style.cupInfo}>
        <Text style={style.subheading}>{cupName(cup)}</Text>
        {cup.organizer_club ? <Text style={style.text}>{`Arrangert av ${cup.organizer_club}`}</Text> : null}
        {compact ? <Text style={style.status}>{`${cup.confirmed} av ${cup.seats} plasser er tatt`}</Text> : null}
        {!compact && cup.age_min != null && cup.age_max != null ? <Text style={style.text}>
          {`Aldersgruppe ${cup.age_min === cup.age_max ? cup.age_min : `${cup.age_min}-${cup.age_max}`} \u00e5r`}
        </Text> : null}
        {!compact && date ? <Text style={style.text}>{date}</Text> : null}
        {!compact && cup.venue_address ? <Text style={style.text}>{`Adresse: ${cup.venue_address}`}</Text> : null}
      </View>
    </Pressable>;
  }

  return <View style={style.screen}>
    <View style={style.top}>
      <Pressable style={style.menu} accessibilityRole="button" accessibilityLabel={"\u00c5pne cupmeny"} onPress={openMenu}>
        <Ionicons name="menu" size={25} color="#fff" />
      </Pressable>
      <View style={style.cupBrand} accessible accessibilityRole="header" accessibilityLabel="Playr Cup">
        <Image source={require("../assets/cup-mascot-left.png")} style={[style.headerMascot, width < 370 && style.narrowMascot]} resizeMode="contain" accessible={false} />
        <View style={style.cupWordmark}>
          <Image source={light ? require("../assets/playr-mark-black-green.png") : require("../assets/playr-mark-white-green.png")}
            style={style.cupMark} resizeMode="contain" accessible={false} />
          <Text style={style.cupWordmarkText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>layr Cup</Text>
        </View>
        <Image source={require("../assets/cup-mascot-right.png")} style={[style.headerMascot, width < 370 && style.narrowMascot]} resizeMode="contain" accessible={false} />
      </View>
      <View style={style.headerBalance} />
    </View>
    <ScrollView key={page === "Arrang\u00f8r" ? `${page}:${organizerEntry}` : page}
      ref={scroll} contentContainerStyle={style.content} scrollEnabled={!adviceOpen}
      onScroll={(event) => { listOffset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={32}
      accessibilityElementsHidden={adviceOpen} importantForAccessibility={adviceOpen ? "no-hide-descendants" : "auto"}>
      {page === "Cuper" ? <>
        <View style={style.cupIntro}>
          <Text accessibilityRole="header" style={style.heading}>Mer enn en fotballcup</Text>
          <Text style={[style.text, style.cupIntroText]}>
            En fotballhelg med nye motstandere og gode opplevelser sammen.
          </Text>
        </View>
        <Image source={require("../assets/cup-football.jpg")} style={style.cupPhoto} resizeMode="cover"
          accessible={false} />
        {demo ? <>
          <Text accessibilityRole="header" style={style.heading}>{"Playr Cup \u00b7 Testcup"}</Text>
          <Text style={style.text}>{confirmedCount} av 230 lag bekreftet</Text>
          <Text style={style.text}>{"216 kamper l\u00f8rdag \u00b7 171 s\u00f8ndag"}</Text>
          {button("Meld p\u00e5 lag", () => setPage("Meld p\u00e5 lag"), true)}
        </> : <>
          <Text accessibilityRole="header" style={style.heading}>Åpne for påmelding</Text>
          {openCups.length ? openCups.map((cup) => cupCard(cup))
            : <Text style={style.text}>Ingen cuper er åpne for påmelding akkurat nå.</Text>}
          {otherCups.length ? <>
            <Text accessibilityRole="header" style={[style.heading, style.otherCupsHeading]}>Andre Playr Cup-arrangementer</Text>
            {otherCups.map((cup) => cupCard(cup))}
          </> : null}
        </>}
      </> : page === "Gruppekamper" ? null : <Text style={style.heading}>{page === "Grupper" ? "Kampoppsett" : page}</Text>}
      {denied ? <Pressable style={style.denied} onPress={() => setDenied(false)}>
        <Text accessibilityRole="alert" style={style.text}>Du har ikke admin tilgang</Text>
      </Pressable> : null}
      {error ? <Text accessibilityRole="alert" style={style.text}>{error}</Text> : null}
      {refreshFailed && (page === "Arrang\u00f8r" || page === "Lagoversikt" || page === "Grupper" || page === "Gruppekamper") ?
        <Text accessibilityRole="alert" style={style.text}>Kunne ikke oppdatere akkurat nå. Viser sist hentede data.</Text> : null}
      {!demo && liveCup && page === "Meld p\u00e5 lag" ? <>
        {backButton("Tilbake til cuper", () => setPage("Cuper"))}
        <Text style={style.subheading}>{cupName(liveCup)}</Text>
        {liveCup.registration_closes_at ? <Text style={style.text}>{`P\u00e5meldingsfrist: ${matchTime(liveCup.registration_closes_at)}`}</Text> : null}
        <Text style={style.text}>Playr Cup tildeler spilledag. Laget må kunne spille enten lørdag eller søndag. 7-er spilles bare søndag.</Text>
        {availableTeams.map((team) => <View key={team.id}>{button(team.team || team.club, () => {
          if (team.id !== teamId) setShareName(false);
          setTeamId(team.id);
        }, team.id === teamId, busy)}</View>)}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: shareName, disabled: busy }} disabled={busy}
          style={[style.row, style.shareOption]} onPress={() => setShareName(!shareName)}>
          <Ionicons name={shareName ? "checkbox-outline" : "square-outline"} size={22} color={theme.greenDark} />
          <Text style={[style.text, style.shareText]}>Tillat at lagsnavnet deles i et velkomstinnlegg på Playrs Facebook-side (valgfritt).</Text>
        </Pressable>
        {button("Bekreft p\u00e5melding", () => void changeLiveRegistration(teamId), true,
          busy || !liveCup.registration_open || !ownIds.has(teamId) || entries.some((entry) => entry.team_id === teamId))}
      </> : null}
      {!demo && liveCup && page === "Mine p\u00e5meldinger" ? <>
        {liveCup.team_announcement ? <View style={style.row}>
          <Text style={style.subheading}>Melding fra arrangøren</Text>
          <Text style={style.text}>{liveCup.team_announcement}</Text>
        </View> : null}
        {entries.map((entry) => <View key={entry.team_id} style={style.row}>
          <Text style={style.subheading}>{availableTeams.find((team) => team.id === entry.team_id)?.team ?? "Lag"}</Text>
          <Text style={style.text}>{`${liveCup.groups.filter((group) => group.code === entry.group_code).map(liveGroupLabel)[0] ?? entry.group_code} \u00b7 ${entry.status === "confirmed" ? "Bekreftet" : "Venteliste"}`}</Text>
          {button("Trekk p\u00e5melding", () => void changeLiveRegistration(entry.team_id, true), false, busy || !liveCup.registration_open)}
          {liveCup.published && entry.status === "confirmed" ? button("Del Min cupdag", () => void shareDay(entry.team_id), false, busy) : null}
        </View>)}
        {dayUrl ? <Text selectable style={style.text}>{dayUrl}</Text> : null}
        {!entries.length ? <Text style={style.text}>{"Ingen p\u00e5meldte lag."}</Text> : null}
      </> : null}
      {!demo && liveCup && page === "Kampoppsett" ? <>
        {backButton("Tilbake til cuper", () => setPage("Cuper"))}
        {button("Oppdater kampoppsett", () => void loadCups().then(setCups).catch(() => setError("Kunne ikke oppdatere kampoppsettet.")))}
        {liveCup.published?.matches.map((match) => <View key={match.match_code} style={style.row}>
          <Text style={style.subheading}>{`${matchTime(match.starts_at)} \u00b7 ${pitchLabel(match.pitch)}`}</Text>
          <Text style={style.text}>{match.home} {"\u2013"} {match.away}</Text>
        </View>)}
        {!liveCup.published ? <Text style={style.text}>Kampoppsettet er under planlegging.</Text> : null}
      </> : null}
      {!demo && liveCup && page === "Kapasitet" ? liveCup.groups.map((group) => <View key={group.code} style={style.row}>
        <Text style={style.subheading}>{liveGroupLabel(group)}</Text>
        <Text style={style.text}>{group.shared_capacity
          ? `${group.confirmed} bekreftet i \u00e5rskullet \u00b7 ${group.available} ledige fellesplasser \u00b7 ${group.waitlist} p\u00e5 venteliste`
          : `${group.confirmed} av ${group.capacity} bekreftet \u00b7 ${group.waitlist} p\u00e5 venteliste`}</Text>
      </View>) : null}
      {!demo && page === "Arrang\u00f8r" && managedCups.length ? <>
        {organizer && liveCup?.can_manage ? <>
        {liveCup ? <Text style={style.subheading}>{cupName(liveCup)}</Text> : null}
        {button("Oppdater utkast", () => void updateOrganizer(), false, busy)}
        {liveCup?.public_listing && organizer.publishAt && organizer.publishedRevision === null
          ? <Text style={style.text}>{`Planlagt publisering: ${matchTime(organizer.publishAt)}`}</Text> : null}
        {liveCup?.public_listing && organizer.publishOverdue ? <Text accessibilityRole="alert" style={style.text}>
          Publiseringstidspunktet er passert. Sjekk om oppsettet er komplett og planleggeren har kjørt.
        </Text> : null}
        {organizer.revision !== organizer.draftRevision ? <Text style={style.text}>Nytt utkast under planlegging.</Text> : null}
        {organizer.advice ? <>
          {advisorSummary ? <Pressable accessibilityRole="button" accessibilityLabel="Les AI-rådet om kapasitet"
            style={[style.button, style.adviceLink]} onPress={() => setReadingAdvice(true)}>
            <Ionicons name="document-text-outline" size={21} color={theme.greenDark} />
            <Text style={[style.buttonText, style.adviceLinkText]}>Les AI-rådet</Text>
            <Ionicons name="chevron-forward" size={19} color={theme.greenDark} />
          </Pressable>
            : <Text style={style.text}>AI-rådgiveren er ikke tilgjengelig. Kapasitetstallene er fortsatt tilgjengelige.</Text>}
          {organizer.advice.teamMessage ? <View style={style.row}>
            <Text style={style.subheading}>Meldingsutkast til lagene</Text>
            <Text selectable style={style.text}>{groupWording(organizer.advice.teamMessage)}</Text>
            {button("Bruk som utkast", () => { setAnnouncement(groupWording(organizer.advice?.teamMessage ?? "")); setSentAnnouncement(false); }, false, busy)}
          </View> : null}
          {!organizer.advice.venuesValidated ? <Text style={style.text}>Banekart eller kampoppsett må kontrolleres.</Text> : null}
          {organizer.advice.issues?.map(({ group, reason }, i) => <Text key={group + i} style={style.text}>
            {liveCup?.groups.find((g) => g.code === group) ? liveGroupLabel(liveCup.groups.find((g) => g.code === group)!) + ": " : ""}
            {groupWording(reason)}
          </Text>)}
          {organizer.advice.recommendations.map(({ from, to, places }) => <Text key={from + ":" + to} style={style.text}>
            {`${from}: ${places} mulige plasser i ${to}. Avklar med lagene f\u00f8rst.`}
          </Text>)}
          {organizer.advice.move ? <View style={style.row}>
            <Text style={style.subheading}>{`Kamp ${organizer.advice.move.from.match_code}`}</Text>
            {[organizer.advice.move.from, organizer.advice.move.to].map((match, i) => <Text key={i} style={style.text}>
              {`${i ? "Til" : "Fra"}: ${matchTime(match.starts_at)} \u00b7 ${pitchLabel(match.pitch)}`}
            </Text>)}
            {button("Godkjenn kampflytting", () => setPendingDecision({ action: "apply_move", revision: organizer.revision }), false, busy)}
          </View> : null}
          {organizer.advice.capacityChange && organizer.publishedRevision === null ? <View style={style.row}>
            <Text style={style.subheading}>Flytt lagplasser</Text>
            <Text style={style.text}>{`${organizer.advice.capacityChange.places} plasser fra ${organizer.advice.capacityChange.from} til ${organizer.advice.capacityChange.to}. Kampene i begge gruppene settes opp p\u00e5 nytt.`}</Text>
            {button("Godkjenn omfordeling", () => setPendingDecision({ action: "apply_capacity", revision: organizer.revision }), false, busy)}
          </View> : null}
          {organizer.advice.lastCapacityTransfer ? <View style={style.row}>
            <Text style={style.subheading}>Siste automatiske kapasitetsendring</Text>
            <Text style={style.text}>{capacityTransferLabel(organizer.advice.lastCapacityTransfer)}</Text>
          </View> : null}
          {button("Publiser kampoppsett", () => setPendingDecision({ action: "publish", revision: organizer.revision }),
            true, busy || !liveCup?.public_listing || !organizer.complete || organizer.publishedRevision !== null)}
          {!liveCup?.public_listing ? <Text style={style.text}>Skjult cup. Kampoppsettet kan ikke publiseres.</Text> : null}
        </> : <Text style={style.text}>Henter arrangørdata...</Text>}
        <View style={style.row}>
          <Text style={style.subheading}>Melding til påmeldte lag</Text>
          <TextInput accessibilityLabel="Melding til lagene" style={style.input} value={announcement}
            onChangeText={setAnnouncement} editable={!busy} maxLength={1200} multiline />
          {button("Publiser melding", () => void publishAnnouncement(), false, busy || !announcement.trim())}
          {sentAnnouncement ? <Text accessibilityRole="alert" style={style.text}>Meldingen er publisert.</Text> : null}
        </View>
        {pendingDecision ? <View style={style.row}>
          <Text style={style.subheading}>{pendingDecision.action === "publish" ? "Publisere kampoppsettet?" : "Endre kampoppsettet?"}</Text>
          {button("Bekreft", () => void updateOrganizer(pendingDecision), true, busy)}
          {button("Avbryt", () => setPendingDecision(null))}
        </View> : null}
        </> : null}
        {liveCup?.can_manage ? <View style={style.row}>
          {button("Oppmøte og banekart", () => void openDayInfo(), false, busy)}
          {editingDayInfo ? <>
            <Text style={style.text}>Oppmøte (minutter før første kamp)</Text>
            <TextInput accessibilityLabel="Minutter før første kamp" style={[style.input, style.regionInput]}
              keyboardType="number-pad" maxLength={3} value={arrivalMinutes} onChangeText={setArrivalMinutes} />
            <Text style={style.text}>Lenke til banekart (HTTPS)</Text>
            <TextInput accessibilityLabel="Lenke til banekart" style={[style.input, style.regionInput]}
              autoCapitalize="none" keyboardType="url" value={pitchMap} onChangeText={setPitchMap} />
            {button("Lagre oppmøte og banekart", () => void updateDayInfo(), true, busy ||
              !/^\d{1,3}$/.test(arrivalMinutes) || Number(arrivalMinutes) > 180 ||
              Boolean(pitchMap.trim() && !/^https:\/\/[^\s]+$/.test(pitchMap.trim())))}
          </> : dayInfoSaved ? <Text style={style.text}>Lagret.</Text> : null}
        </View> : null}
        <Text style={style.subheading}>Mine cuper</Text>
        {managedCups.map((cup) => cupCard(cup, true))}
      </> : null}
      {!demo && liveCup?.can_manage && page === "Lagoversikt" ? <>
        {backButton("Tilbake til arrangør", () => setPage("Arrang\u00f8r"))}
        <Text style={style.subheading}>{cupName(liveCup)}</Text>
        {button("Oppdater lagoversikt", () => void updateOrganizer(), false, busy)}
        {button("Kampoppsett", () => { poolReturnOffset.current = 0; setSelectedPool(null); setPage("Grupper"); }, true)}
        {regionEdit ? <View style={style.row}>
          <Text style={style.subheading}>{regionEdit.name}</Text>
          {(Object.keys(regionFields) as (keyof TeamRegion)[]).map((key) => <View key={key}>
            <Text style={style.text}>{regionFields[key]}</Text>
            <TextInput accessibilityLabel={regionFields[key]} style={[style.input, style.regionInput]}
              maxLength={80} editable={!busy} value={regionEdit.fields[key] ?? ""}
              onChangeText={(value) => setRegionEdit({ ...regionEdit, fields: { ...regionEdit.fields, [key]: value } })} />
          </View>)}
          {button("Lagre stedsdata", () => void saveRegion(), true, busy)}
          {button("Avbryt", () => setRegionEdit(null), false, busy)}
        </View> : null}
        <View style={style.actions}>
          {(["sat", "sun"] as const).map((day) => button(dayLabel(day), () => { setRosterDay(day); setExpandedGroup(null); }, rosterDay === day))}
        </View>
        {liveCup.groups.filter((group) => group.day === rosterDay).map((group) => {
          const registered = organizerTeams.filter((team) => team.group_code === group.code);
          const expanded = expandedGroup === group.code;
          const games = group.format === "3er" ? 4 : 3;
          const { full, missing } = poolPlan(group.confirmed, games);
          return <View key={group.code} style={style.row}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
              onPress={() => setExpandedGroup(expanded ? null : group.code)} style={style.groupHeader}>
              <Text style={style.status}>{`${registered.length} lag`}</Text>
              <View style={style.groupTitle}>
                <Text style={style.subheading}>{liveGroupLabel(group)}</Text>
                <Text style={style.text}>{`${group.confirmed} bekreftet · ${group.waitlist} på venteliste`}</Text>
              </View>
              <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={19} color={theme.greenDark} />
            </Pressable>
            <Text style={style.text}>{group.confirmed === 0
              ? `Ingen lag bekreftet · Mangler ${games + 1} lag til første gruppe`
              : `${full} hele grupper${missing ? ` · Mangler ${missing} lag for at alle skal få ${games} kamper` : ""}`}</Text>
            {expanded ? [true, false].map((confirmed) => {
              const list = registered.filter((team) => team.confirmed === confirmed);
              return <View key={String(confirmed)} style={style.teamList}>
                <Text style={style.subheading}>{confirmed ? "Bekreftede lag" : "Venteliste"}</Text>
                {!list.length ? <Text style={style.text}>Ingen lag.</Text> : null}
                {list.map((team) => <View key={team.entry_number} style={style.teamRow}>
                  <Text style={[style.text, style.teamName]}>{team.name}</Text>
                  {team.team_id && organizer?.publishedRevision === null ? <Pressable accessibilityRole="button"
                    accessibilityLabel={`Rediger stedsdata for ${team.name}`} disabled={busy} style={style.locationButton}
                    onPress={() => setRegionEdit({ id: team.team_id!, name: team.name, fields: team.region ?? {} })}>
                    <Ionicons name="location-outline" size={20} color={theme.greenDark} />
                  </Pressable> : null}
                </View>)}
              </View>;
            }) : null}
          </View>;
        })}
      </> : null}
      {!demo && liveCup?.can_manage && page === "Grupper" ? <>
        {backButton("Tilbake til lagoversikt", () => setPage("Lagoversikt"))}
        {pools.length ? button(pdfDraft ? "Del gruppeutkast som PDF" : "Del gruppeoversikt som PDF",
          () => void exportPdf(false), false, sharingPdf) : null}
        {organizer ? <>
        {button("Oppdater utkast", () => void updateOrganizer(), false, busy)}
        {[...liveCup.groups].sort((a, b) => +(a.format[0]) - +(b.format[0]) ||
          (a.age_years ?? 0) - (b.age_years ?? 0) || a.day.localeCompare(b.day)).map((group) => {
            const groupPools = pools.filter((pool) => pool.group === group.code);
            return <View key={group.code} style={style.row}>
              <Text style={style.subheading}>{`${group.format[0]}-er kamper${group.age_years ? ` - ${group.age_years} år` : ""} · ${dayLabel(group.day === "sat" ? "sat" : "sun")}`}</Text>
              {groupPools.length ? <View style={style.poolGrid} onLayout={(event) => setPoolWidth(event.nativeEvent.layout.width)}>
                  {poolRows(groupPools, gridWidth).map((row) => <View key={row[0].number} style={style.poolRow}>
                    {row.map((pool) => <Pressable key={pool.number} style={[style.pool, { minWidth: poolMinWidth(pool, gridWidth) }]} accessibilityRole="button"
                      accessibilityLabel={`Åpne gruppe ${pool.number}, ${liveGroupLabel(group)}. ${pool.teams.filter(Boolean).join(", ")}`}
                      onPress={() => { poolReturnOffset.current = listOffset.current; setEditMatch(null); setSelectedPool(pool); setPage("Gruppekamper"); }}>
                      <View style={style.poolHeader}>
                        <Text style={style.subheading}>{`Gruppe ${pool.number}`}</Text>
                        <Ionicons name="chevron-forward" size={14} color={theme.greenDark} />
                      </View>
                      {pool.teams.map((team, i) => <Text key={i} accessibilityLabel={team ?? undefined} numberOfLines={1}
                        adjustsFontSizeToFit minimumFontScale={0.8} style={style.poolTeam}>{team}</Text>)}
                      {pool.missing ? <Text style={style.text}>{`Mangler ${pool.missing}`}</Text> : null}
                      {pool.conflicts.slice(0, 4).some(Boolean) ? <Text style={style.text}>Prioritert konflikt</Text> : null}
                      {pool.missingData?.slice(0, 4).some(Boolean) ? <Text style={style.text}>Mangler stedsdata</Text> : null}
                    </Pressable>)}
                  </View>)}
                </View> : <Text style={style.text}>Ingen grupper i utkastet.</Text>}
            </View>;
        })}
        {organizer.publishedRevision === null && Object.keys(organizer.locks).length ? <>
          <Text style={style.subheading}>Manuelle kamplåser</Text>
          {Object.entries(organizer.locks).map(([match, note], i) => <View key={match} style={style.row}>
            <Text style={style.text}>{note}</Text>
            {button(`Fjern l\u00e5s ${i + 1}`, () => void releaseLock(match), false, busy)}
          </View>)}
        </> : null}
        </> : <Text style={style.text}>Henter kampoppsettet...</Text>}
      </> : null}
      {!demo && liveCup?.can_manage && page === "Gruppekamper" ? <>
        {backButton("Tilbake til gruppene", () => { setEditMatch(null); setPage("Grupper"); })}
        <Text accessibilityRole="header" style={style.heading}>{`Gruppe ${selectedPool?.number ?? ""}`}</Text>
        {openedGroup ? <Text style={style.text}>{liveGroupLabel(openedGroup)}</Text> : null}
        {openedMatches?.matches.length ? button(pdfDraft ? "Del kamputkast som PDF" : "Del gruppekamper som PDF",
          () => void exportPdf(true), false, sharingPdf || openedMatches.ambiguous) : null}
        {(!pdfDraft || testMail) && openedPool && openedMatches?.matches.length ? <>
          {!mailPreview ? button(testMail ? "Test mottakerlista" : "Send PDF til lagkontaktene", () => void openPoolMail(), false, mailBusy) : null}
          {mailResult ? <Text accessibilityRole="alert" style={style.text}>{mailResult}</Text> : null}
          {mailPreview ? <View style={style.row}>
            <Text accessibilityRole="header" style={style.subheading}>{testMail ? "Testmottakere (fiktive)" : "Mottakere av publisert kampoppsett"}</Text>
            {!mailPreview.recipients.length ? <Text style={style.text}>Ingen registrerte lagkontakter i denne gruppen.</Text> : null}
            {mailPreview.recipients.map((r, i) => <View key={i} style={style.row}>
              <Text style={style.subheading}>{r.team}</Text>
              <Text selectable style={style.text}>{r.email ?? "Mangler bekreftet e-post"}</Text>
              {r.status !== "new" ? <Text style={style.text}>{({
                accepted: "Allerede godtatt av e-posttjenesten", pending: "Under behandling eller uavklart",
                failed: "Forrige sending feilet", unknown: "Forrige sending må sjekkes"
              })[r.status]}</Text> : null}
            </View>)}
            {!mailPreview.enabled ? <Text style={style.text}>E-postutsending er ikke aktivert.</Text> : null}
            {button(`Bekreft sending til ${mailAddresses.size} e-postadresser`, () => void openPoolMail(true),
              true, mailBusy || !mailPreview.enabled || !mailAddresses.size)}
            {button("Avbryt utsending", () => setMailPreview(null), false, mailBusy)}
          </View> : null}
        </> : null}
        {openedPool?.teams.map((team, i) => <Text key={i} style={style.text}>{team}</Text>)}
        <Text accessibilityRole="header" style={style.subheading}>Kamper</Text>
        {openedMatches?.ambiguous ? <Text style={style.text}>Noen kamper kan ikke kobles sikkert til gruppen før utkastet er oppdatert.</Text> : null}
        {!openedMatches?.matches.length ? <Text style={style.text}>{!organizer?.draft ? "Venter på oppdatert kampoppsett."
          : !openedPool ? "Gruppen finnes ikke lenger i utkastet. Gå tilbake til gruppelisten." : "Ingen kamper i denne gruppen ennå."}</Text> : null}
        {organizer && openedMatches?.matches.map((match) => <View key={match.match_code} style={style.row}>
          <Text style={style.text}>{`${match.home ?? "Ledig lagplass"} mot ${match.away ?? "Ledig lagplass"}`}</Text>
          <Text style={style.subheading}>{`${matchDate(match.starts_at)} · ${matchClock(match.starts_at)}${match.ends_at ? "–" + matchClock(match.ends_at) : ""}`}</Text>
          <Text style={style.text}>{pitchLabel(match.pitch)}{match.sponsor_name ? ` · ${match.sponsor_name}` : ""}</Text>
          {organizer.locks[match.match_code] ? <Text style={style.text}>{`Manuelt l\u00e5st: ${organizer.locks[match.match_code]}`}</Text> : null}
          {editMatch?.code === match.match_code ? <>
            <Text style={style.text}>Banekode</Text>
            <TextInput accessibilityLabel="Banekode" style={style.input} value={editMatch.pitch}
              autoCapitalize="none" editable={!busy} onChangeText={(pitch) => setEditMatch({ ...editMatch, pitch })} />
            <Text style={style.text}>Klokkeslett</Text>
            <TextInput accessibilityLabel="Klokkeslett" style={style.input} value={editMatch.clock}
              maxLength={5} editable={!busy} onChangeText={(clock) => setEditMatch({ ...editMatch, clock })} />
            <Text style={style.text}>Notat</Text>
            <TextInput accessibilityLabel="Notat" style={style.input} value={editMatch.note}
              maxLength={500} editable={!busy} onChangeText={(note) => setEditMatch({ ...editMatch, note })} />
            {button("Lagre og l\u00e5s kamp", () => void saveMatchChange(), true,
              busy || !editMatch.note.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(editMatch.clock))}
            {button("Avbryt", () => setEditMatch(null), false, busy)}
          </> : button("Endre kamp", () => setEditMatch({
            code: match.match_code, revision: organizer.revision, pitch: match.pitch, baseTime: match.starts_at,
            clock: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
              .format(new Date(match.starts_at)), note: organizer.locks[match.match_code] ?? ""
          }), false, busy || organizer.publishedRevision !== null || Date.parse(match.starts_at) <= Date.now())}
        </View>)}
      </> : null}
      {demo && !ready ? <Text style={style.text}>Henter testcupen...</Text> : null}
      {demo && ready && page === "Meld p\u00e5 lag" ? <>
        <Text style={style.subheading}>Lag</Text>
        {availableTeams.map((team) => <View key={team.id}>{button(team.team || team.club, () => setTeamId(team.id), team.id === teamId)}</View>)}
        <Text style={style.subheading}>Dag og spilleform</Text>
        {plan.groups.map((group, i) => button(`${groupLabel(group)} \u00b7 ${group.available ? `${group.available} ledige` : "Venteliste"}`,
          () => setGroupIndex(i), groupIndex === i))}
        {button(items.some((item) => item.id === teamId) ? "Laget er allerede p\u00e5meldt" : "Bekreft p\u00e5melding",
          register, true, items.some((item) => item.id === teamId))}
      </> : null}
      {demo && ready && page === "Mine p\u00e5meldinger" ? <>
        {items.filter((item) => ownIds.has(item.id)).map((item) => <View key={item.id} style={style.row}>
          <Text style={style.subheading}>{item.name}</Text>
          <Text style={style.text}>{`${groupLabel(item)} \u00b7 ${plan.spots.has(item.id) ? "Bekreftet" : "Venteliste"}`}</Text>
          {button("Trekk p\u00e5melding", () => setItems((current) => current.filter((team) => team.id !== item.id)))}
        </View>)}
        {!items.some((item) => ownIds.has(item.id)) ? <Text style={style.text}>{"Ingen p\u00e5meldte lag."}</Text> : null}
      </> : null}
      {demo && ready && page === "Kampoppsett" ? <>
        <Text style={style.text}>{showPublished && published ? `Publisert testoppsett \u00b7 Versjon ${published.version}` : "Utkast \u00b7 Cupmal v4.41"}</Text>
        <View style={style.actions}>
          {button("L\u00f8rdag", () => setMatchDay("sat"), matchDay === "sat")}
          {button("S\u00f8ndag", () => setMatchDay("sun"), matchDay === "sun")}
          {button(onlyMine ? "Vis alle kamper" : "Vis mine kamper", () => setOnlyMine(!onlyMine))}
          {published ? button(showPublished ? "Vis utkast" : "Vis publisert", () => setShowPublished(!showPublished)) : null}
        </View>
        {displayedPlan.matches.filter((match) => match.day === matchDay && (!onlyMine ||
          [match.homeTeam, match.awayTeam].some((team) => team && ownIds.has(team.id)))).map((match) => <View key={match.id} style={style.row}>
            <Text style={style.subheading}>{`${match.start}\u2013${match.end} \u00b7 ${match.pitch}`}</Text>
            <Text style={style.text}>{`${match.homeTeam?.name ?? "Ledig lagplass"} \u2013 ${match.awayTeam?.name ?? "Ledig lagplass"}`}</Text>
          </View>)}
        {onlyMine && !displayedPlan.matches.some((match) => match.day === matchDay &&
          [match.homeTeam, match.awayTeam].some((team) => team && ownIds.has(team.id))) ?
          <Text style={style.text}>Ingen kamper for dine lag denne dagen.</Text> : null}
      </> : null}
      {demo && ready && page === "Kapasitet" ? <>
        <View style={style.actions}>
          {button("Start p\u00e5 nytt med 228 testlag", () => loadDemo(false))}
          {button("Test skjev p\u00e5melding", () => loadDemo(true))}
        </View>
        {button("Publiser testoppsett", publish, true, confirmedCount !== 230 || Boolean(published && !hasDraftChanges))}
        {confirmedCount !== 230 ? <Text style={style.text}>{`${230 - confirmedCount} ledige lagplasser i kampmalen.`}</Text> : null}
        {hasDraftChanges ? <Text style={style.text}>Utkastet har endringer siden publisering.</Text> : null}
        {scenario ? <Text accessibilityRole="alert" style={style.text}>
          {`Simulering: ${scenario.before} til ${scenario.after} bekreftede lag. Eksisterende plasser beholdes.`}
        </Text> : null}
        {advice.map((group) => {
          const alternative = group.alternative;
          return <View key={groupLabel(group)} style={style.row}>
            <Text style={style.subheading}>{groupLabel(group)}</Text>
            <Text style={style.text}>{`${group.confirmed.length} av ${group.capacity} bekreftet \u00b7 ${group.available} ledige \u00b7 ${group.waitlist.length} p\u00e5 venteliste`}</Text>
            {group.status === "waitlist" ? <Text style={style.text}>{alternative
              ? `Vurder ${groupLabel(alternative)} for opptil ${alternative.places} lag. Avklar spilledag med lagene f\u00f8rst.`
              : "Ingen ledige plasser i samme spilleform p\u00e5 den andre dagen."}</Text> : null}
            {alternative ? button("Simuler bytte av spilledag", () => {
              const result = tryCupDayTransfer(fixtures, items, group.day, group.format);
              setScenario(result && { before: result.before, after: result.after });
            }) : null}
          </View>;
        })}
      </> : null}
    </ScrollView>
    {adviceOpen ? <ScrollView style={style.advicePage} contentContainerStyle={[style.content, style.adviceContent]}
      accessibilityViewIsModal>
      {backButton("Tilbake til arrangør", () => setReadingAdvice(false))}
      <Text accessibilityRole="header" style={style.adviceHeading}>Kapasitetsråd</Text>
      {liveCup ? <Text style={style.text}>{cupName(liveCup)}</Text> : null}
      {advisorSummary ? adviceBlocks(groupWording(advisorSummary)).map(({ text, marker }, i) =>
        <View key={i} style={style.adviceParagraph}>
          {marker ? <Text style={style.adviceBody}>{marker}</Text> : null}
          <Text selectable style={[style.adviceBody, style.adviceParagraphText]}>{text}</Text>
        </View>
      ) : <Text style={style.text}>{organizer?.revision !== organizer?.draftRevision
        ? "Nytt råd er under planlegging." : "AI-rådet er ikke tilgjengelig akkurat nå."}</Text>}
    </ScrollView> : null}
    {drawer ? <View style={style.overlay}>
      <Pressable accessibilityLabel="Lukk cupmeny" onPress={() => closeMenu()} style={StyleSheet.absoluteFill} />
      <Animated.View style={[style.drawer, { transform: [{ translateX: offset }] }]}>
        <Text style={style.title}>Playr Cup</Text>
        {(demo ? labels.slice(0, 5) : liveCup?.public_listing ? labels.slice(0, 5) : [labels[0]]).map((label) =>
          button(label, () => { setDenied(false); closeMenu(label); }, page === label))}
        {!demo ? <Pressable accessibilityRole="button" style={[style.button, style.adminButton]}
          onPress={() => {
            const managed = liveCup?.can_manage ? liveCup : managedCups[0];
            if (managed) { setDenied(false); selectCup(managed.id); closeMenu("Arrang\u00f8r"); }
            else { closeMenu(); setDenied(true); }
          }}>
          <Ionicons name={managedCups.length ? "lock-open-outline" : "lock-closed-outline"} size={18} color={theme.greenDark} />
          <Text style={style.buttonText}>Arrangør</Text>
        </Pressable> : null}
      </Animated.View>
    </View> : null}
  </View>;
}

const backInk = "#07110B";
const makeStyles = (theme: CupTheme, light: boolean) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  top: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderBottomColor: theme.border, borderBottomWidth: 1 },
  menu: { width: 44, height: 44, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: theme.green },
  headerBalance: { width: 44 },
  cupBrand: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  cupWordmark: { flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 },
  cupMark: { width: 31, height: 31 },
  cupWordmarkText: { flexShrink: 1, minWidth: 0, marginLeft: -5, fontSize: 24, lineHeight: 30,
    fontWeight: "700", color: theme.text },
  headerMascot: { width: 54, height: 76, flexShrink: 0 },
  narrowMascot: { width: 37, height: 62 },
  title: { fontWeight: "800", fontSize: 22, color: theme.text },
  content: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 10, padding: 18 },
  heading: { fontWeight: "800", fontSize: 20, color: theme.text },
  subheading: { fontWeight: "700", color: theme.text },
  text: { color: theme.muted },
  shareOption: { flexDirection: "row", alignItems: "center", gap: 10 },
  shareText: { flex: 1 },
  cupIntro: { gap: 5 },
  cupIntroText: { fontSize: 15, lineHeight: 22 },
  cupPhoto: { width: "100%", aspectRatio: 2.5, backgroundColor: theme.card, borderRadius: 6, marginBottom: 4 },
  otherCupsHeading: { marginTop: 10 },
  advicePage: { ...StyleSheet.absoluteFill, backgroundColor: theme.background, zIndex: 3 },
  adviceContent: { maxWidth: 620, gap: 14, paddingBottom: 30 },
  adviceHeading: { fontSize: 24, fontWeight: "800", color: theme.text },
  backButton: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "flex-start",
    backgroundColor: theme.green, borderColor: theme.green },
  backText: { color: backInk, flexShrink: 1 },
  adviceLink: { flexDirection: "row", alignItems: "center", gap: 10 },
  adviceLinkText: { flex: 1, fontSize: 16 },
  adviceParagraph: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  adviceParagraphText: { flex: 1, minWidth: 0 },
  adviceBody: { fontSize: 17, lineHeight: 26, color: theme.text },
  input: { minHeight: 92, padding: 10, borderWidth: 1, borderColor: theme.border, borderRadius: 6, backgroundColor: theme.card, color: theme.text },
  regionInput: { minHeight: 44 },
  groupHeader: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12 },
  groupTitle: { flex: 1, minWidth: 0, gap: 4 },
  teamList: { gap: 3, marginTop: 10 },
  teamRow: { minHeight: 32, paddingHorizontal: 10, borderRadius: 4, backgroundColor: theme.card, flexDirection: "row", alignItems: "center", gap: 8 },
  teamName: { flex: 1, minWidth: 0 },
  locationButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  row: { borderTopColor: theme.border, borderTopWidth: 1, paddingVertical: 10, gap: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cupCard: { width: "100%", maxWidth: 600, alignSelf: "center", minHeight: 156, borderWidth: 2,
    borderColor: "#378150", borderRadius: 8, padding: 16, gap: 12, flexDirection: "row", alignItems: "center" },
  compactCup: { minHeight: 66, padding: 12, flexDirection: "column", alignItems: "stretch" },
  seats: { color: theme.greenDark, fontWeight: "700", maxWidth: 94, flexShrink: 1 },
  status: { color: theme.greenDark, fontWeight: "700" },
  cupInfo: { flex: 1, minWidth: 0, gap: 4 },
  denied: { backgroundColor: theme.cardSoft, borderRadius: 6, padding: 10, alignSelf: "flex-start" },
  adminButton: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 8 },
  poolGrid: { gap: poolGap },
  poolRow: { flexDirection: "row", gap: poolGap, alignItems: "stretch" },
  pool: { flex: 1, minWidth: 0, backgroundColor: theme.card, padding: 7, gap: 4, borderWidth: 1, borderColor: "#378150", borderRadius: 4 },
  poolHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2 },
  poolTeam: { color: theme.text, fontSize: 13 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderColor: theme.border, borderWidth: 1, borderRadius: 6 },
  buttonText: { fontWeight: "700", color: theme.text },
  selected: { backgroundColor: light ? theme.greenDark : theme.greenLight, borderColor: light ? theme.greenDark : theme.green },
  disabled: { opacity: 0.55 },
  white: { color: "#fff" },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: "#0005", zIndex: 2 },
  drawer: { width: 264, height: "100%", backgroundColor: theme.card, padding: 16, gap: 10 }
});
