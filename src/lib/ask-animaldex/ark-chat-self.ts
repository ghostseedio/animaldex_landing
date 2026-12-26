// The chat animal is the Ark animal (owner decision 438, 2026-11-20; plan
// docs/ark/chat-tools-plan.md, section 9 on branch ark-chat-tools-plan).
//
// In a card's own `capture:` thread with its owner, the companion IS the
// animal that card brought aboard the Ark: what the Ark records of that animal
// happened to it, and it speaks of it in the first person. Everywhere else
// (species threads, other cards of the kind, visitors, public chats) rule A2
// stands: the Ark animals are its kin (ark-chat-mention.ts, ark-kin-activity.ts).
//
// The owner's eight points (decision 438), and where each one is held:
//   1. capture thread = the Ark animal: arkSelfMode needs a capture thread,
//      the owner's own card and an animal it brought aboard (the SQL checks
//      ownership again);
//   2. after a final death the thread stays open and the kind speaks as kin:
//      mode "kin_after_death" (status gone), arkSelfPromptLines;
//   3. its own past deaths and returns: told gently, first person, only when
//      asked, never in a hello (the history goes in only on an asked turn,
//      and the principle says so);
//   4. needs and mood are read-only (arkHowAmI derives them from the engine's
//      own columns, voyage_chat_self_facts_v1); no simulation change;
//   5. built on ark-aware-chat's one-Ark-mention-a-day budget: this module
//      claims nothing; the hello's only Ark news is still the meal or kin
//      mention, which share the one claim;
//   7. turn-read selection plus pre-fetched facts: the state line (how_am_i +
//      where) is pre-fetched on every owner turn in the thread; my_history is
//      added when the turn read says `ark` (animal-kind-verdict.ts). No tool use;
//   8. ark_crisis_region: the migration defines it if absent.
//
// Death in the chat (plan section 5): the chat knows the final death from the
// facts (status gone, `died`), and the kind speaks as kin from then on. The
// plan's quiet centred line in the thread is NOT a stored message: a stored
// `system` row would break the frozen 3.3 iOS decoder (AnimalChatSync.swift
// throws on an unknown role, failing the whole thread's sync). Clients add
// that line themselves from voyage_capture_lives_v1 (status gone, died_at) in
// their next release.
//
// No canned text (no-hardcoded-replies): the prompt gets facts and
// principles; the model words them in the chat's language.
//
// Behind voyage_config.chat_mention (live: false). Off, the facts RPC says
// {"enabled": false}, arkSelfMode is null and arkSelfPromptLines is [], so
// every prompt is byte-identical.

import { arkMealAgo } from "@/lib/ask-animaldex/ark-chat-mention";
import { type ArkActivity, arkIslandHours, arkKindAwake, arkTimeOfDay, arkZoneName } from "@/lib/ask-animaldex/ark-kin-activity";
import {
    BOND_FEELINGS_RULE,
    bondDiaryPromptLines,
    type BondDiaryRow,
    bondDiaryWithSleep,
    type BondFlags,
    bondNeedsForPrompt,
    type BondSelfExtras,
    bondSleepRows,
    parseBondSelfExtras,
} from "@/lib/ask-animaldex/ark-bond";
import { bondSentenceEnds } from "@/lib/ask-animaldex/ark-bond-guard";
import { bondAwakeAt } from "@/lib/ask-animaldex/ark-bond-sleep";
import { newcomerAwake } from "@/lib/ask-animaldex/ark-newcomer";

export type ArkSelfAdmin = {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type ArkSelfWhat =
    | "came_aboard"
    | "paired"
    | "eggs_laid"
    | "young_born"
    | "egg_hatched"
    | "caught"
    | "was_caught"
    | "was_swatted"
    | "grew_old"
    | "died_unknown"
    | "died_of_wounds"
    | "close_call"
    | "starved"
    | "came_back_young"
    | "life_ended"
    | "went_hungry"
    | "was_fed"
    | "step_helped"
    | "wounded"
    | "healed";

const WHATS: ArkSelfWhat[] = [
    "came_aboard",
    "paired",
    "eggs_laid",
    "young_born",
    "egg_hatched",
    "caught",
    "was_caught",
    "was_swatted",
    "grew_old",
    // (FABLE-AWARENESS, 2026-12-22: the app's list had these two and this copy did not, so such an entry was dropped from the animal's
    // own history. Age risk: a death by its clock the engine cannot call old age; with hearts_escape, a close call it pulled through.)
    "died_unknown",
    // (Half hearts: that cause is known after all. The read says died_unknown with `wounds: true`, so an older reader keeps the row.)
    "died_of_wounds",
    "close_call",
    "starved",
    "came_back_young",
    "life_ended",
    "went_hungry",
    "was_fed",
    "step_helped",
    "wounded",
    "healed",
];

/// Deaths that spent a heart (or the last one) and the returns after them.
const PAST_DEATHS = new Set<ArkSelfWhat>(["was_caught", "was_swatted", "grew_old", "died_unknown", "died_of_wounds", "close_call", "starved", "came_back_young", "life_ended"]);

export type ArkSelfEntry = {
    eventId: string;
    at: string;
    what: ArkSelfWhat;
    with: string | null;
    sameKind: boolean | null;
    prey: string | null;
    by: string | null;
    count: number | null;
    eggs: boolean;
    /** New blood (app DECISIONS 609): young an outside sire fathered, and whose capture brought it (its founder name, or null). */
    newBlood: boolean;
    newBloodFrom: string | null;
    heartsLeft: number | null;
};

export type ArkSelfState = {
    hunger: "hungry" | "fed" | "not_tracked" | "kept_fed" | null;
    lastFedAt: string | null;
    health: "well" | "recovering" | "in_care" | null;
    season: "active" | "dormant" | null;
    youngRecent: number;
    eggsWaiting: number;
    safety: "kept_safe" | "calm" | "safe_for_now" | "wary" | null;
    huntersHere: Array<[string, number]>;
    hunterKindsHere: number;
    caughtHereLately: number;
    huntingHasStarted: boolean;
    thrive: string | null;
};

export type ArkSelfFacts = {
    enabled: boolean;
    /// The card brought an animal aboard.
    aboard: boolean;
    animalId: string | null;
    species: string | null;
    kindSpeciesProfileId: string | null;
    status: "alive" | "recovering" | "gone" | null;
    aboardSince: string | null;
    fromPhoto: string | null;
    hearts: number | null;
    revives: number;
    returnsAt: string | null;
    age: { arkDays: number | null; stage: "young" | "adult" | "old" | null };
    activity: ArkActivity | null;
    place: { island: string | null; zone: string | null; region: string | null; area: string | null; kept: boolean };
    state: ArkSelfState | null;
    family: { young: number; livingYoung: number };
    kind: { aboard: number; nearMe: number };
    history: { entries: ArkSelfEntry[]; more: number; notRecorded: string[] };
    died: { at: string | null; kind: string | null; by: string | null; realDaysAboard: number | null; lives: number } | null;
    lastTalkAt: string | null;
    /// Animal Bond (ark-bond.ts): present only when the read carries Bond fields (needs v2, kind traits); absent, the
    /// facts are exactly main's.
    bond?: BondSelfExtras;
    /// Orders (`ark-orders/`): the two facts the judge reads beyond the above, present only when the read carries them
    /// (voyage_chat_self_facts_v2 for an account let in by ark_orders_allowed); absent, the facts are exactly main's.
    orders?: ArkSelfOrdersExtras;
    /// Friendship (voyage_chat_self_facts_v2 while the app flag ark_ties_facts and the engine's ties are on): its strongest living friend
    /// on the Ark, its KIND as people say it (never an animal, an owner or a user). Absent: the facts are exactly what they were.
    bestFriend?: ArkSelfBestFriend;
    /// FABLE-AWARENESS (voyage_chat_self_facts_v1 20270286100000; each absent on an older read, and then nothing is said of it):
    /// its live brood, its life's events (not the meals), the season where it lives, whether its next hunt is due, and what it is
    /// resting away from the Ark after.
    nest?: ArkSelfNest;
    life?: ArkSelfEntry[];
    seasonHere?: string;
    huntDue?: boolean;
    recoverCause?: "was_caught" | "starved" | "was_swatted" | "my_wounds";
};

/// Its live brood (voyage_broods): eggs and young are a brood, never animals of their own until they are independent.
export type ArkSelfNest = {
    stage: "carried" | "egg" | "young";
    count: number;
    startedWith: number | null;
    care: "nest" | "follow" | "carry" | "guard" | "none" | null;
    hold: "sit" | "guard" | null;
    /// Ark days at this stage, and until the next one (the eggs hatch, the young are on their own).
    sinceDays: number | null;
    nextInDays: number | null;
};

export function parseArkSelfNest(raw: unknown): ArkSelfNest | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    const stage = (["carried", "egg", "young"] as const).find((item) => item === row?.stage);
    const n = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    const count = n(row?.count);
    if (!row || !stage || !count) return null;
    return {
        stage,
        count: Math.min(100000, Math.floor(count)),
        startedWith: n(row.started_with) != null ? Math.min(100000, Math.floor(n(row.started_with)!)) : null,
        care: (["nest", "follow", "carry", "guard", "none"] as const).find((item) => item === row.care) ?? null,
        hold: row.hold === "sit" || row.hold === "guard" ? row.hold : null,
        sinceDays: n(row.since_days),
        nextInDays: n(row.next_in_days),
    };
}

export type ArkSelfBestFriend = { name: string; sinceDays: number | null; sharedEscapes: number | null };

/// The best_friend fact of the read, or null when it carries none.
export function parseArkSelfBestFriend(raw: unknown): ArkSelfBestFriend | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    const friend = row?.best_friend && typeof row.best_friend === "object" && !Array.isArray(row.best_friend)
        ? row.best_friend as Record<string, unknown>
        : null;
    const name = typeof friend?.name === "string" ? friend.name.replace(/[\r\n*_`[\]<>#]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
    if (!friend || !name) return null;
    const since = typeof friend.since_days === "number" && Number.isFinite(friend.since_days) ? Math.max(0, Math.round(friend.since_days)) : null;
    const escapes = typeof friend.shared_escapes === "number" && Number.isFinite(friend.shared_escapes) ? Math.max(0, Math.round(friend.shared_escapes)) : null;
    return { name, sinceDays: since, sharedEscapes: escapes };
}

/// predators_near: the kinds (slugs) in its zone that may eat its kind; group_n: others of its kind in its slot.
export type ArkSelfOrdersExtras = { predatorsNear: string[]; groupN: number };

/// The Orders fields of the facts read, or null when it carries none.
export function parseArkSelfOrdersExtras(raw: unknown): ArkSelfOrdersExtras | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row || (!Array.isArray(row.predators_near) && typeof row.group_n !== "number")) return null;
    const near = (Array.isArray(row.predators_near) ? row.predators_near : [])
        .flatMap((slug) => typeof slug === "string" && /^[a-z0-9][a-z0-9_-]{0,59}$/.test(slug) ? [slug] : [])
        .slice(0, 8);
    const group = typeof row.group_n === "number" && Number.isFinite(row.group_n) ? Math.max(0, Math.min(11, Math.floor(row.group_n))) : 0;
    return { predatorsNear: near, groupN: group };
}

export type ArkSelfMode = "self" | "kin_after_death";

export type ArkSelfTurn = {
    audience: "owner" | "visitor" | "public";
    call: boolean;
    /// The request's capture_id is set (a card's thread), not a species thread.
    captureThread: boolean;
};

const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const num = (value: unknown): number | null => {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? n : null;
};
const count = (value: unknown): number => Math.max(0, Math.floor(num(value) ?? 0));
const obj = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
    allowed.find((item) => item === value) ?? null;

const OFF: ArkSelfFacts = {
    enabled: false,
    aboard: false,
    animalId: null,
    species: null,
    kindSpeciesProfileId: null,
    status: null,
    aboardSince: null,
    fromPhoto: null,
    hearts: null,
    revives: 0,
    returnsAt: null,
    age: { arkDays: null, stage: null },
    activity: null,
    place: { island: null, zone: null, region: null, area: null, kept: false },
    state: null,
    family: { young: 0, livingYoung: 0 },
    kind: { aboard: 0, nearMe: 0 },
    history: { entries: [], more: 0, notRecorded: [] },
    died: null,
    lastTalkAt: null,
};

function parseEntry(item: unknown): ArkSelfEntry[] {
    const row = obj(item);
    const said = pick(row.what, WHATS), what = said === "died_unknown" && row.wounds === true ? "died_of_wounds" : said;
    const eventId = text(row.event_id) ?? (num(row.event_id) != null ? String(num(row.event_id)) : null);
    const at = text(row.at);
    if (!what || !eventId || !at) return [];
    const hearts = num(row.hearts_left);
    return [{
        eventId,
        at,
        what,
        with: text(row.with),
        sameKind: typeof row.same_kind === "boolean" ? row.same_kind : null,
        prey: text(row.prey),
        by: text(row.by),
        count: num(row.count) != null ? count(row.count) : null,
        eggs: row.eggs === true,
        newBlood: row.new_blood === true,
        newBloodFrom: row.new_blood === true ? text(row.new_blood_from) : null,
        heartsLeft: hearts != null ? Math.max(0, Math.floor(hearts)) : null,
    }];
}

/// The facts RPC's answer, or null when it is not the documented shape.
export function parseArkSelfFacts(data: unknown): ArkSelfFacts | null {
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const row = data as Record<string, unknown>;
    if (row.enabled !== true) return structuredClone(OFF);
    if (row.aboard !== true) return { ...structuredClone(OFF), enabled: true };
    const status = pick(row.status, ["alive", "recovering", "gone"] as const);
    if (!status) return null;
    const age = obj(row.age);
    const place = obj(row.place);
    const state = row.state && typeof row.state === "object" ? obj(row.state) : null;
    const family = obj(row.family);
    const kind = obj(row.kind);
    const history = obj(row.history);
    const died = row.died && typeof row.died === "object" ? obj(row.died) : null;
    const hearts = num(row.hearts);
    const bond = parseBondSelfExtras(row);
    const orders = parseArkSelfOrdersExtras(row);
    const bestFriend = parseArkSelfBestFriend(row);
    const nest = parseArkSelfNest(row.nest);
    const season = text(row.season_here);
    const cause = text(row.recover_cause);
    const entries = (Array.isArray(history.entries) ? history.entries : []).flatMap(parseEntry);
    const life = Array.isArray(row.life) ? row.life.flatMap(parseEntry) : null;
    return {
        enabled: true,
        aboard: true,
        animalId: text(row.animal_id),
        species: text(row.species),
        kindSpeciesProfileId: text(row.kind_species_profile_id),
        status,
        aboardSince: text(row.aboard_since),
        fromPhoto: text(row.from_photo),
        hearts: hearts != null ? Math.max(0, Math.min(3, Math.floor(hearts))) : null,
        revives: count(row.revives),
        returnsAt: text(row.returns_at),
        age: { arkDays: num(age.ark_days), stage: pick(age.stage, ["young", "adult", "old"] as const) },
        activity: pick(row.activity, ["diurnal", "nocturnal", "crepuscular", "any"] as const),
        place: {
            island: text(place.island),
            zone: text(place.zone),
            region: text(place.region),
            area: text(place.area),
            kept: place.kept === true,
        },
        state: state
            ? {
                hunger: pick(state.hunger, ["hungry", "fed", "not_tracked", "kept_fed"] as const),
                lastFedAt: text(state.last_fed_at),
                health: pick(state.health, ["well", "recovering", "in_care"] as const),
                season: pick(state.season, ["active", "dormant"] as const),
                youngRecent: count(state.young_recent),
                eggsWaiting: count(state.eggs_waiting),
                safety: pick(state.safety, ["kept_safe", "calm", "safe_for_now", "wary"] as const),
                huntersHere: (Array.isArray(state.hunters_here) ? state.hunters_here : []).flatMap((pair): Array<[string, number]> => {
                    if (!Array.isArray(pair)) return [];
                    const name = text(pair[0]);
                    return name ? [[name, count(pair[1])]] : [];
                }).slice(0, 3),
                hunterKindsHere: count(state.hunter_kinds_here),
                caughtHereLately: count(state.caught_here_lately),
                huntingHasStarted: state.hunting_has_started === true,
                thrive: text(state.thrive),
            }
            : null,
        family: { young: count(family.young), livingYoung: count(family.living_young) },
        kind: { aboard: count(kind.aboard), nearMe: count(kind.near_me) },
        history: {
            entries,
            more: count(history.more),
            notRecorded: (Array.isArray(history.not_recorded) ? history.not_recorded : []).flatMap((item) => text(item) ? [text(item)!] : []),
        },
        died: status === "gone"
            ? {
                at: text(died?.at),
                kind: died?.wounds === true ? "died_of_wounds" : text(died?.kind),
                by: text(died?.by),
                realDaysAboard: num(died?.real_days_aboard),
                lives: Math.max(1, count(died?.lives ?? 1)),
            }
            : null,
        lastTalkAt: text(row.last_talk_at),
        ...(bond ? { bond } : {}),
        ...(orders ? { orders } : {}),
        ...(bestFriend ? { bestFriend } : {}),
        ...(nest && status === "alive" ? { nest } : {}),
        ...(life ? { life } : {}),
        ...(season && /^[a-z_]{1,20}$/.test(season) ? { seasonHere: season } : {}),
        ...(row.hunt_due === true && status === "alive" ? { huntDue: true } : {}),
        ...(status === "recovering" && cause
            ? (cause === "eaten" ? { recoverCause: "was_caught" as const } : cause === "starved" ? { recoverCause: "starved" as const }
                : cause === "swatted" ? { recoverCause: "was_swatted" as const }
                // (died_old is left unsaid, unless it was its wounds: the record may hold no cause for it, and then it is not old age.)
                : cause === "died_old" && (life ?? entries).find((entry) => PAST_DEATHS.has(entry.what))?.what === "died_of_wounds" ? { recoverCause: "my_wounds" as const } : {})
            : {}),
    };
}

/// Whether this turn speaks as the Ark animal, as kin after its death, or
/// neither (null: everything else is as before). Pure.
export function arkSelfMode(facts: ArkSelfFacts | null, turn: ArkSelfTurn): ArkSelfMode | null {
    if (!facts?.enabled || !facts.aboard || !facts.status) return null;
    if (!turn.captureThread || turn.call || turn.audience !== "owner") return null;
    return facts.status === "gone" ? "kin_after_death" : "self";
}

/// The meals this animal itself ate (its record), so the hello's meal mention
/// is told in the first person in its own thread.
export function ownMealEventIds(facts: ArkSelfFacts | null): Set<string> {
    return new Set((facts?.history.entries ?? []).filter((entry) => entry.what === "caught").map((entry) => entry.eventId));
}

/// Days after a final death in which nothing else of the Ark is volunteered in
/// that thread (no meal or kin news in a hello).
export const ARK_SELF_QUIET_AFTER_DEATH_MS = 3 * 24 * 60 * 60 * 1000;

export function diedRecently(facts: ArkSelfFacts | null, now: Date): boolean {
    if (facts?.status !== "gone") return false;
    const at = facts.died?.at ? Date.parse(facts.died.at) : NaN;
    // Unknown counts as recent: say nothing rather than the wrong thing.
    return !Number.isFinite(at) || now.getTime() - at < ARK_SELF_QUIET_AFTER_DEATH_MS;
}

// ---------------------------------------------------------------------------
// how_am_i: needs and mood, read back from the record (plan section 4)
// ---------------------------------------------------------------------------

export type ArkMood =
    | "resting"
    | "sleeping_the_season"
    | "hungry"
    | "watchful"
    | "busy"
    | "sleepy"
    | "content"
    | "settled";

export type ArkHowAmI = {
    mood: ArkMood;
    /// Fact codes behind the mood; the model words them.
    because: string[];
    needs: Record<string, string>;
};

/// The mood is a label over the facts, by a fixed priority (plan section 4):
/// recovering, dormant, hungry, wary, raising young, asleep, thriving, else
/// settled. A need the Ark does not model is left out, not guessed ("ready to
/// pair" has no stored drive, so it is not offered). Pure.
export function arkHowAmI(facts: ArkSelfFacts, now: Date): ArkHowAmI | null {
    if (facts.status === "gone" || !facts.state) return null;
    const s = facts.state;
    const hours = arkIslandHours(now);
    // (Just come aboard it is up, whatever its kind does at this hour or in this season.)
    const newcomer = newcomerAwake(facts.aboardSince, now.getTime());
    const awake = facts.activity ? newcomer || arkKindAwake(facts.activity, hours) : null;
    const needs: Record<string, string> = {};
    // (FABLE-AWARENESS: "not_tracked" read to a model as "nobody knows", and it guessed ("A little, yes"). The engine writes a hungry
    // row whenever an animal goes hungry, so none on record is the record saying it has not gone hungry.)
    if (s.hunger) needs.hunger = s.hunger === "not_tracked" ? "no_hunger_on_record" : s.hunger;
    if (awake != null) needs.rest = awake ? "awake" : "asleep";
    if (s.safety) needs.safety = s.safety;
    // (FABLE-AWARENESS: its live brood. A kind that leaves its eggs or young to themselves (care none) has them, but is not busy with them.)
    const nest = facts.status === "alive" ? facts.nest ?? null : null;
    const tending = Boolean(nest && nest.care !== "none");
    needs.family = nest
        ? (nest.stage === "carried" ? "expecting_young" : nest.stage === "egg" ? (tending ? "looking_after_eggs" : "has_eggs") : tending ? "raising_young" : "has_young")
        : s.youngRecent > 0 || s.eggsWaiting > 0 ? "raising_young" : "not_now";
    if (facts.age.stage) needs.age = facts.age.stage;
    if (s.health) needs.health = s.health;
    if (s.season && !(newcomer && s.season === "dormant")) needs.season = s.season;
    if (s.thrive) needs.thrive = s.thrive;

    const because: string[] = [];
    let mood: ArkMood = "settled";
    if (facts.status === "recovering" || s.health === "recovering") {
        mood = "resting";
        because.push("lost_a_heart_and_resting_away_from_the_ark");
    } else if (s.season === "dormant" && !newcomer) {
        mood = "sleeping_the_season";
        because.push("my_kind_is_sleeping_the_season");
    } else if (s.hunger === "hungry") {
        mood = "hungry";
        because.push("went_hungry_and_not_fed_since");
    } else if (s.safety === "wary") {
        mood = "watchful";
        because.push(s.caughtHereLately > 0 ? "one_of_my_kind_was_caught_here_lately" : "hunters_live_here_and_hunting_has_started");
    } else if (nest && tending) {
        mood = "busy";
        because.push(nest.stage === "carried" ? "young_on_the_way" : nest.stage === "egg" ? `eggs_i_look_after:${nest.count}` : `young_i_look_after:${nest.count}`);
    } else if (s.youngRecent > 0 || s.eggsWaiting > 0) {
        mood = "busy";
        if (s.eggsWaiting > 0) because.push(`eggs_of_mine_waiting:${s.eggsWaiting}`);
        if (s.youngRecent > 0) because.push(`young_of_mine_born_lately:${s.youngRecent}`);
    } else if (awake === false) {
        mood = "sleepy";
        because.push("my_kind_sleeps_at_this_hour");
    } else if (s.thrive === "prime" || s.thrive === "good") {
        mood = "content";
        because.push("thriving_from_steps_that_worked");
    }
    if (mood !== "sleepy" && mood !== "resting" && awake != null) because.push(awake ? "awake_at_this_hour" : "asleep_at_this_hour");
    if (facts.age.stage === "old") because.push("old_for_my_kind");
    return { mood, because: because.slice(0, 3), needs };
}

// ---------------------------------------------------------------------------
// The prompt
// ---------------------------------------------------------------------------

const ISLANDS: Record<string, string> = { wild: "the wild island", town: "the town" };
const AREAS: Record<string, string> = { house: "a home", farm: "a farm", zoo: "the zoo" };

/// Where it lives, in the Ark's own words. Never a spot: the scene's spot is not in the record.
export function arkWhereAmI(facts: ArkSelfFacts, now: Date): Record<string, unknown> {
    const hours = arkIslandHours(now);
    const awake = facts.activity ? newcomerAwake(facts.aboardSince, now.getTime()) || arkKindAwake(facts.activity, hours) : null;
    const place = arkZoneName(facts.place.zone);
    return {
        ...(facts.place.island && ISLANDS[facts.place.island] ? { island: ISLANDS[facts.place.island] } : {}),
        ...(place ? { place } : {}),
        ...(facts.place.area && AREAS[facts.place.area] ? { kept_in: AREAS[facts.place.area] } : {}),
        ark_time: arkTimeOfDay(hours),
        // (FABLE-AWARENESS: the season of the place it lives in, when the Ark keeps seasons there.)
        ...(facts.seasonHere ? { season_here: facts.seasonHere } : {}),
        ...(awake != null && facts.status === "alive" ? { awake } : {}),
        // (The "Right now" line's own rule, ark-activity.ts: awake, and its next hunt is due.)
        ...(awake === true && facts.status === "alive" && facts.huntDue ? { doing_now: "out_hunting" } : {}),
        status: facts.status === "recovering" ? "resting_away_from_the_ark" : "on_the_ark",
        ...(facts.status === "recovering" && facts.recoverCause ? { resting_after: facts.recoverCause } : {}),
        ...(facts.status === "recovering" && facts.returnsAt ? { back: inWords(facts.returnsAt, now) } : {}),
    };
}

/// How long until a time, as a fact for the prompt.
function inWords(at: string, now: Date): string {
    const hours = (Date.parse(at) - now.getTime()) / 3_600_000;
    if (!Number.isFinite(hours) || hours <= 1) return "within the hour";
    if (hours < 36) return `in about ${Math.round(hours)} hours`;
    return `in about ${Math.round(hours / 24)} days`;
}

/// What is routine in the record, not its life's story: the meals it caught, going hungry and being fed, a step that helped.
const ROUTINE_WHATS = new Set<ArkSelfWhat>(["caught", "went_hungry", "was_fed", "step_helped"]);

/// Real days as words, for how long ago something of its life was.
function realDaysAgo(at: string, now: Date): string {
    const days = (now.getTime() - Date.parse(at)) / 86_400_000;
    if (!Number.isFinite(days) || days < 1.5) return arkMealAgo(at, now);
    return `about ${Math.round(days)} days ago`;
}

/// FABLE-AWARENESS (2026-12-22). Its life on the Ark so far, newest first, for a question about it: when it came aboard, its
/// partners, eggs and young, each time it was caught, starved or grew weak and came back. From the read's `life` (its life's
/// events, not its meals) when the read sends it, else from the record's newest entries with the meals left out.
///   - one death is one line: the record holds it twice (the hunter's meal row and its own eaten row); the one that names the
///     hunter is kept;
///   - it came aboard once: a later arrival row (a move within the Ark) is not a second coming aboard;
///   - the same thing again and again (a dragonfly's ten pairings) is one line with `times`.
/// Before, a hunter's history was its eight newest meals, and with the diary on (bond_diary) the history was not given at all:
/// asked "when did you come aboard?" or "have you ever been caught?", the animal had nothing to answer from.
export function arkLifeForPrompt(facts: ArkSelfFacts, now: Date, limit = 6): Array<Record<string, unknown>> {
    const source = (facts.life ?? facts.history.entries).filter((entry) => !ROUTINE_WHATS.has(entry.what));
    const kept: ArkSelfEntry[] = [];
    for (const entry of source) {
        const last = kept[kept.length - 1];
        const near = last && Math.abs(Date.parse(last.at) - Date.parse(entry.at)) < 10 * 60_000;
        if (last && near && last.what === entry.what && PAST_DEATHS.has(entry.what)) {
            if (!last.by && entry.by) kept[kept.length - 1] = entry;
            continue;
        }
        kept.push(entry);
    }
    // (Newest first: the oldest came_aboard is the last one in the list.)
    const firstAboard = kept.map((entry) => entry.what).lastIndexOf("came_aboard");
    const lines: Array<{ entry: ArkSelfEntry; n: number; oldest: string }> = [];
    kept.forEach((entry, index) => {
        if (entry.what === "came_aboard" && index !== firstAboard) return;
        const last = lines[lines.length - 1];
        if (last && last.entry.what === entry.what && (last.entry.by ?? null) === (entry.by ?? null) && (last.entry.with ?? null) === (entry.with ?? null)) {
            last.n += 1;
            last.oldest = entry.at;
            return;
        }
        lines.push({ entry, n: 1, oldest: entry.at });
    });
    const species = facts.species ?? "your kind";
    // (The coming aboard is always kept: it is the one line every life has.)
    const aboard = lines.find((line) => line.entry.what === "came_aboard");
    const shown = lines.slice(0, limit);
    if (aboard && !shown.includes(aboard)) shown[shown.length - 1] = aboard;
    return shown.map(({ entry, n, oldest }) => ({
        when: realDaysAgo(entry.at, now),
        what: entry.what,
        ...(n > 1 ? { times: n, first: realDaysAgo(oldest, now) } : {}),
        ...(entry.what === "paired" ? { with: entry.with && entry.sameKind === false ? entry.with : `another ${species}` } : {}),
        ...(entry.what === "eggs_laid" && entry.count && n === 1 ? { eggs: entry.count } : {}),
        ...((entry.what === "was_caught" || entry.what === "was_swatted") && entry.by ? { by: entry.by } : {}),
        ...(entry.what === "came_back_young" && entry.heartsLeft != null && n === 1 ? { hearts_left: entry.heartsLeft } : {}),
        ...(entry.what === "came_aboard" && facts.fromPhoto ? { from_their_photo_of: facts.fromPhoto } : {}),
    }));
}

/// The ark_my_life line (given beside the diary on an asked turn), or [] when the record holds nothing of its life.
export function arkLifePromptLines(facts: ArkSelfFacts, now: Date): string[] {
    const life = arkLifeForPrompt(facts, now);
    if (life.length === 0) return [];
    const hasPastDeaths = life.some((line) => PAST_DEATHS.has(line.what as ArkSelfWhat));
    return [
        `ark_my_life — your whole life on the Ark so far, newest first, from the Ark's record (times: it happened that many times, the first one at "first"${
            facts.revives > 0 ? `; you have come back to the Ark ${facts.revives} ${facts.revives === 1 ? "time" : "times"} in all` : ""
        }):\n${JSON.stringify(life)}\nUse it only for a question about your past there (when you came aboard, your partners, eggs and young, what has happened to you before): only the part they asked about, in the first person and your own words, never as a list. Mates are "another ${facts.species ?? "animal"}"; never who brought any animal.${
            hasPastDeaths ? " The times you were caught, starved or grew weak were yours and you came back each time: tell them only if their question is about them, gently and plainly." : ""
        }`,
    ];
}

/// The record, newest first, a litter or a clutch's hatchings on one line.
export function arkHistoryForPrompt(facts: ArkSelfFacts, now: Date, limit = 5): Array<Record<string, unknown>> {
    const grouped: Array<{ entry: ArkSelfEntry; n: number }> = [];
    for (const entry of facts.history.entries) {
        const last = grouped[grouped.length - 1];
        if (
            last && (entry.what === "egg_hatched" || entry.what === "young_born") &&
            last.entry.what === entry.what && Math.abs(Date.parse(last.entry.at) - Date.parse(entry.at)) < 6 * 3_600_000
        ) {
            last.n += 1;
            continue;
        }
        grouped.push({ entry, n: 1 });
    }
    const species = facts.species ?? "your kind";
    return grouped.slice(0, limit).map(({ entry, n }) => ({
        when: arkMealAgo(entry.at, now),
        what: entry.what,
        ...(entry.what === "paired" && entry.with ? { with: entry.sameKind === false ? entry.with : `another ${entry.with}` } : {}),
        ...(entry.what === "paired" && entry.count ? { [entry.eggs ? "eggs" : "young"]: entry.count } : {}),
        ...(entry.what === "eggs_laid" && entry.count ? { eggs: entry.count } : {}),
        ...(entry.what === "egg_hatched" || entry.what === "young_born" ? { how_many: n } : {}),
        ...((entry.what === "egg_hatched" || entry.what === "young_born") && entry.newBlood
            ? { new_blood_from: entry.newBloodFrom ? `${entry.newBloodFrom}'s capture` : "a capture" } : {}),
        ...(entry.what === "caught" && entry.prey ? { prey: entry.prey } : {}),
        ...((entry.what === "was_caught" || entry.what === "was_swatted") && entry.by ? { by: entry.by } : {}),
        ...(entry.what === "came_back_young" && entry.heartsLeft != null ? { hearts_left: entry.heartsLeft } : {}),
        ...(entry.what === "came_aboard" && facts.fromPhoto ? { from_their_photo_of: facts.fromPhoto } : {}),
        ...(entry.what === "paired" && !entry.with ? { with: `another ${species}` } : {}),
    }));
}

export type ArkSelfLineTurn = {
    mode: ArkSelfMode | null;
    greeting: boolean;
    /// The turn read says they are asking about the Ark (animal-kind-verdict.ts `ark`).
    asked: boolean;
    /// A hard focus, or a read that says someone is hurting them: the identity
    /// alone, no Ark facts.
    quiet?: boolean;
    now: Date;
    /// Animal Bond, only when a Bond switch is on (absent: main's lines, byte for byte). `needs2`: bond_needs_v2 (the
    /// social and energy needs and the loneliness rule in place of "never lonely"); `diaryLines`: bond_diary's
    /// ark_my_diary, given in place of ark_my_history on an asked turn (null: the read failed, keep the history).
    bond?: ArkSelfBond | null;
    /// FABLE-AWARENESS: a voice call. The same facts, the rules in a few words (a call's prompt stays small and its answers short).
    call?: boolean;
};

export type ArkSelfBond = { needs2: boolean; diaryLines: string[] | null };

/// The Bond part of the turn from the switches and the diary read, or null when no Bond switch changes these lines
/// (then the caller passes nothing and the lines are main's). A failed diary read (null) keeps ark_my_history.
export function arkSelfBondFor(
    flags: BondFlags,
    diary: BondDiaryRow[] | null,
    facts: ArkSelfFacts | null,
    now: Date,
): ArkSelfBond | null {
    let diaryLines: string[] | null = null;
    if (flags.bond_diary && diary && facts?.enabled) {
        // The sleep lines are derived here from the animal's own awake rule (the read's place row gives its activity).
        const activity = diary.find((row) => row.kind === "place")?.activity ?? facts.activity ?? null;
        const awake = bondAwakeAt({ activity, animalId: facts.animalId, kindSpeciesProfileId: facts.kindSpeciesProfileId, aboardSince: facts.aboardSince });
        const rows = awake ? bondDiaryWithSleep(diary, bondSleepRows(awake, now)) : diary;
        diaryLines = bondDiaryPromptLines(rows, { species: facts.species ?? "animal", now });
    }
    if (!flags.bond_needs_v2 && !diaryLines) return null;
    return { needs2: flags.bond_needs_v2, diaryLines };
}

const ARK_WORLD = "the Ark (the shared world in the app where people's animals live together)";

const SELF_RULE_LIST = [
    "Only from these facts: anything they do not hold (exactly where you wander, any fight, a moment nobody recorded) you do not know; say so plainly and in character, and that they can watch you on the Ark in the app. Never invent an Ark moment.",
    "Feelings you speak of are about your Ark life only (hungry, sleepy, busy with young, watchful of hunters), never about them: never that you are lonely, miss them or need them, never guilt, and never ask them for anything (a purchase, a step, a heart, a visit) because of your Ark life.",
    "Hunters are named as what lives near you, never as a scene, never graphically. Your hearts (lives) only if they ask about your lives.",
    "Your own past deaths and returns (grew_old, was_caught, was_swatted or starved, then came_back_young) are yours to tell only when they ask: gently, plainly, in the first person, never as a scare and never in a hello.",
];
const SELF_RULES = SELF_RULE_LIST.join(" ");
/// bond_needs_v2: the same rules with loneliness allowed about Ark company only, always with its way out.
const SELF_RULES_BOND_NEEDS = [SELF_RULE_LIST[0], BOND_FEELINGS_RULE, ...SELF_RULE_LIST.slice(2)].join(" ");

/// FABLE-AWARENESS: the rules of ark_self for a voice call, in a few words (the same principles as SELF_RULE_LIST).
const SELF_RULES_CALL =
    "Only from these facts; what they do not hold you do not know, so say so. Never invent an Ark moment. Feelings are about your Ark life only, never that you miss or need them, and never ask them for anything. Hunters are only what lives near you. Your lives or a past death only if they ask, gently.";

/// What hearts 0 means, as the fact's own words (given only then).
export const LAST_LIFE = "alive_and_on_my_last_life_no_spare_hearts_my_next_death_there_is_final_never_say_no_lives_left";

/// Its live brood as state facts (counts and closed words).
function nestForPrompt(nest: ArkSelfNest): Record<string, unknown> {
    const lost = nest.startedWith != null && nest.startedWith > nest.count ? nest.startedWith - nest.count : 0;
    // (One Ark day is 14/365 of a real day: about 55 real minutes.)
    const realHours = nest.nextInDays != null ? nest.nextInDays * 24 * 14 / 365 : null;
    const soon = realHours == null ? null : realHours <= 1 ? "within the hour" : realHours < 36 ? `in about ${Math.round(realHours)} hours` : `in about ${Math.round(realHours / 24)} days`;
    return {
        [nest.stage === "carried" ? "young_on_the_way" : nest.stage === "egg" ? "eggs" : "young"]: nest.count,
        ...(lost > 0 ? { [nest.stage === "egg" ? "eggs_that_did_not_make_it" : "that_did_not_make_it"]: lost } : {}),
        ...(nest.care && nest.stage !== "carried"
            ? { care: nest.care === "none" ? "they_look_after_themselves" : nest.hold === "sit" ? "i_sit_on_the_nest" : nest.hold === "guard" || nest.care === "guard" ? "i_guard_them" : nest.care === "carry" ? "i_carry_them" : nest.care === "follow" ? "they_follow_me" : "i_look_after_them_at_the_nest" }
            : {}),
        ...(soon ? { [nest.stage === "egg" ? "hatch" : nest.stage === "carried" ? "born" : "on_their_own"]: soon } : {}),
    };
}

/// The facts and principles for this turn, never words to say. [] with no
/// mode, so every other turn is unchanged.
export function arkSelfPromptLines(facts: ArkSelfFacts | null, turn: ArkSelfLineTurn): string[] {
    if (!facts?.enabled || !facts.aboard || !turn.mode) return [];
    const species = facts.species ?? "animal";
    const selfRules = turn.bond?.needs2 ? SELF_RULES_BOND_NEEDS : SELF_RULES;
    if (turn.mode === "kin_after_death") {
        const died = facts.died;
        const data = JSON.stringify({
            its_life_on_the_ark_ended: died?.at ? arkMealAgo(died.at, turn.now) : "recently",
            how: died?.kind === "eaten" ? "was_caught" : died?.kind === "starved" ? "starved" : died?.kind === "swatted" ? "was_swatted" : died?.kind === "died_old" ? "grew_old" : died?.kind === "died_unknown" ? "cause_not_known" : died?.kind === "died_of_wounds" ? "died_of_its_wounds" : "its_last_heart_ran_out",
            ...((died?.kind === "eaten" || died?.kind === "swatted") && died.by ? { by: died.by } : {}),
            ...(died?.realDaysAboard != null ? { real_days_aboard: Math.max(1, Math.round(died.realDaysAboard)) } : {}),
            lives_on_the_ark: died?.lives ?? 1,
            ...(facts.family.young > 0 ? { its_young: facts.family.young, its_young_still_living: facts.family.livingYoung } : {}),
            ...(arkZoneName(facts.place.zone) ? { where_it_lived: arkZoneName(facts.place.zone) } : {}),
            of_your_kind_still_on_the_ark: facts.kind.aboard,
        });
        return [
            `ark_card_life_ended — the ${species} this card brought aboard ${ARK_WORLD} has died there, and its life on the Ark has ended for good. You are not that animal: you are its kind, speaking as kin, here and alive. What the app knows, true and theirs to know:\n${data}\nNever pretend it is still alive or on the Ark, and never speak as if you were it. Never bring its death up yourself, in a hello or in passing; if they ask what happened to it or where it is, tell them gently and plainly from these facts, as its kin, never graphically, with no last words and nothing invented. It was never their fault: nothing they did or did not do caused it, and say so if they wonder. Never offer or ask for anything to bring it back (no heart, no purchase, no step).`,
        ];
    }
    const identity =
        `ark_self — you are the very ${species} that this card brought aboard ${ARK_WORLD}: that Ark animal and you are one and the same, so what the Ark records of it happened to you, and you speak of it in the first person. Others of your kind there are your kin, not you.`;
    if (turn.greeting) {
        return [
            `${identity} In this hello say nothing of your Ark life unless a line below gives you news for it; never open with how you are on the Ark. ${selfRules}`,
        ];
    }
    if (turn.quiet) {
        return [`${identity} What they bring now matters more: say nothing of your Ark life in this reply. ${selfRules}`];
    }
    const plainHow = arkHowAmI(facts, turn.now);
    const how = plainHow && turn.bond?.needs2
        ? { ...plainHow, needs: { ...plainHow.needs, ...bondNeedsForPrompt(facts.bond?.needs2 ?? null, facts.kind) } }
        : plainHow;
    const state = {
        ...(how ? { how_am_i: how } : {}),
        where_am_i: arkWhereAmI(facts, turn.now),
        // (FABLE-AWARENESS: no spare heart is not "no lives left": it is alive, on its last life. The apps said "No lives left" beside a
        // living animal until HEARTS-LAST-USED; a bare 0 gave a model the same words. Said in the fact itself, only when it is so.)
        ...(facts.hearts != null ? { hearts: facts.hearts, ...(facts.hearts === 0 ? { last_life: LAST_LIFE } : {}) } : {}),
        ...(facts.status === "alive" && facts.nest ? { my_brood: nestForPrompt(facts.nest) } : {}),
        ...(facts.state && facts.state.hunterKindsHere > 0
            ? {
                hunters_here: facts.state.huntersHere.map(([name]) => name),
                hunting_has_started: facts.state.huntingHasStarted,
            }
            : {}),
        ...(facts.family.young > 0 ? { my_young: facts.family.young, my_young_still_living: facts.family.livingYoung } : {}),
        of_my_kind_near_me: facts.kind.nearMe,
        ...(facts.bestFriend
            ? {
                my_best_friend: {
                    kind: facts.bestFriend.name,
                    ...(facts.bestFriend.sinceDays != null ? { friends_for_ark_days: facts.bestFriend.sinceDays } : {}),
                    ...(facts.bestFriend.sharedEscapes ? { escapes_we_shared: facts.bestFriend.sharedEscapes } : {}),
                },
            }
            : {}),
    };
    if (turn.call) {
        return [
            `${identity} How you are there right now, true and theirs to know:\n${JSON.stringify(state)}\nUse it only when they ask about the Ark or how you are; say it in your own words, a little at a time. ${SELF_RULES_CALL}`,
        ];
    }
    const lines = [
        `${identity} How you are there right now, true and theirs to know:\n${JSON.stringify(state)}\nUse it only when their message is about the Ark or about how you are (a "how are you" is); otherwise it is background and you do not bring it up. Say it in your own words, only what fits what they asked, never as a report or a list; "how_am_i.because" are the reasons for your mood. ${selfRules}`,
    ];
    if (turn.asked && turn.bond?.diaryLines) {
        lines.push(...turn.bond.diaryLines);
        // FABLE-AWARENESS: the diary is its last day; its life before that (when it came aboard, partners, eggs, the times it came back)
        // is given beside it, where the diary used to replace it.
        lines.push(...arkLifePromptLines(facts, turn.now));
    } else if (turn.asked) {
        const history = arkHistoryForPrompt(facts, turn.now);
        if (history.length > 0) {
            const hasPastDeaths = facts.history.entries.some((entry) => PAST_DEATHS.has(entry.what));
            lines.push(
                `ark_my_history — they are asking about the Ark. What has happened to you there, newest first, from the Ark's record:\n${
                    JSON.stringify({
                        entries: history,
                        ...(facts.history.more > 0 ? { more_not_shown: facts.history.more } : {}),
                        not_recorded: facts.history.notRecorded.length > 0 ? facts.history.notRecorded : ["moves", "fights"],
                    })
                }\nAnswer what they asked from it, in the first person and your own words: only the part that fits their question, never all of it, never as a list. Mates and young are "another ${species}" and your young; never who brought any animal, never anyone else's animals.${
                    hasPastDeaths
                        ? " The deaths in it were yours and you came back each time: tell them only if their question is about them, gently and plainly."
                        : ""
                }`,
            );
        }
    }
    return lines;
}

// ---------------------------------------------------------------------------
// The read
// ---------------------------------------------------------------------------

/// The facts for this person's card. Null on any failure (no migration, a
/// timeout): then nothing is said.
export async function loadArkSelfFacts(
    admin: ArkSelfAdmin,
    params: { userId: string; captureId: string; v2?: boolean },
): Promise<ArkSelfFacts | null> {
    try {
        const args = { p_user_id: params.userId, p_capture_id: params.captureId };
        // Animal Bond (bond_needs_v2): voyage_chat_self_facts_v2 when bond-db ships it; v1 (which may carry `needs2`)
        // when v2 is missing or fails. Off: main's single v1 read.
        if (params.v2) {
            const second = await admin.rpc("voyage_chat_self_facts_v2", args);
            if (!second.error) return parseArkSelfFacts(second.data);
        }
        const { data, error } = await admin.rpc("voyage_chat_self_facts_v1", args);
        if (error) {
            console.warn("voyage_chat_self_facts_v1 failed", error.message);
            return null;
        }
        return parseArkSelfFacts(data);
    } catch (error) {
        console.warn("ark self facts unavailable", error instanceof Error ? error.message : String(error));
        return null;
    }
}

/// The owner, 26 December: "i asked for an ark update so it shouldn't talk about its lesson or other, e.g. 'what are you holding onto today'".
/// Asked about its spot, a sea star told it and then asked them what keeps THEM steady. Lines at the end of the guide were not enough (the
/// real model, 26 December, three rounds): the card's "kind of question" is asked for in every reply, also in small talk, and scenery is
/// what a voice is made of. So on such a turn the other asks are left out of the guide (route.ts), the place is given word for word, and a
/// question at the end does not go out (withoutClosingQuestion).
export function arkOnlyTurn(turn: {
  greeting: boolean;
  /// It speaks as the very animal on the Ark (its owner's own card chat, or a call in it).
  self: boolean;
  /// They told it to do something there (an order was read in this message).
  ordered: boolean;
  /// (The model's read of the message; null when there was none.)
  read: { ark?: boolean; you?: boolean; safety?: boolean; sensitive?: boolean; app?: boolean; kind?: string | null } | null;
}): boolean {
  if (turn.greeting || !turn.self) return false;
  const read = turn.read;
  // Something of their own that weighs, or a question about the app: as before.
  if (read?.safety === true || read?.sensitive === true || read?.app === true) return false;
  if (read?.kind === "problem" || read?.kind === "decision" || read?.kind === "crisis" || read?.kind === "idea") return false;
  return turn.ordered || read?.ark === true || read?.you === true;
}

/// Where it is, in the words of its record and no nearer: asked twice within a minute, a cat was "curled on a warm garden wall" and then
/// "under a parked car's shade"; its record says only a home in the town.
function placeWords(facts: ArkSelfFacts, now: Date): string {
  const at = arkWhereAmI(facts, now) as { island?: string; place?: string; kept_in?: string; awake?: boolean; doing_now?: string };
  const where = [at.kept_in, at.place, at.island].filter(Boolean).join(", ");
  const state = at.doing_now === "out_hunting" ? "out looking for food" : at.awake === false ? "asleep at this hour" : at.awake === true ? "awake" : "";
  return [where ? `where you are: ${where}` : "", state ? `how you are: ${state}` : ""].filter(Boolean).join("; ");
}

/// `ordered`: they told it to do something there. Asked to come over, a cat went, and answered "I am right here in the farm and garden, sitting
/// quietly indoors" (live, 26 December): the place is not an answer to that, what it does about the order is.
export function arkOnlyLines(facts: ArkSelfFacts | null, now: Date, ordered = false, pictures = false): readonly string[] {
  const known = facts ? placeWords(facts, now) : "";
  if (ordered) {
    return [
      "this_turn, above everything else — they told you to do something on the Ark. Answer that, and only that: what you will do about it, or that",
      "you will not and why, just as ark_order has it, in one or two short sentences, and stop. Saying where you are or how you are is no answer.",
      ...(known ? [`- (Only where the answer needs it, the place you start from: ${known}.)`] : []),
      "- They can watch you there, so a thing you make up is seen to be false: no spot, thing, weather, food or company that is neither in your",
      "  facts nor in what they asked for (no wall, roof, rug, gate, grass, shade). How you feel about it is yours.",
      "- Nothing of your lesson, no advice, no Trial and no card for one, and no question about them, their day or their life.",
    ];
  }
  return [
    "this_turn, above everything else — this message is about you on the Ark, not about them. Answer it from what the Ark has written down",
    "of you, in one to three short sentences, and stop.",
    ...(known ? [`- All that is known of this moment is: ${known}. Say that in your own words, the same place in every answer.`] : []),
    "- They can watch you there, so a thing you make up is seen to be false: no spot, thing, weather, food or company that is not in your",
    "  facts (no wall, roof, rug, gate, grass, shade), nothing you are beside or on, also when you named one before in this conversation. How",
    "  you feel about it is yours.",
    // (The owner, 26 December: "Show me your spot" was answered with "You can always watch me on the Ark".)
    ...(pictures
      ? ["- Asked to see you, your spot or what you are doing: one short sentence, and the picture with it, exactly as ark_snap says. Never tell them to go and look instead."]
      : []),
    `- Asked ${pictures ? "in words " : ""}for more than the facts hold, say they can look at you on the Ark.`,
    "- Nothing of your lesson, no advice, no Trial and no card for one, and no question: not about them, their day or their life.",
  ];
}

/// The answer without a question at its end. A question waits until something is said after it; when the follow-ups, a drawing or the end
/// comes first, it is left out. An answer that is nothing but a question goes out as it is. `raw` is the answer so far; what is returned only
/// ever grows.
export function cutClosingQuestion(raw: string, final: boolean, tail?: string | null): string {
  const starts = [tail ? raw.indexOf(tail) : -1, raw.indexOf("```")].filter((at) => at >= 0);
  const end = starts.length > 0 ? Math.min(...starts) : raw.length;
  const body = raw.slice(0, end), rest = raw.slice(end);
  const whole = final || rest.length > 0;
  const ends = bondSentenceEnds(body).filter((at) => at < body.length);
  const sentences = [0, ...ends].map((from, i) => body.slice(from, ends[i] ?? body.length));
  if (!whole) sentences.pop();
  let last = -1;
  sentences.forEach((sentence, i) => {
    if (sentence.trim() && !/[?？؟;\u037e]["'”’»)\]*_\s]*$/u.test(sentence)) last = i;
  });
  if (whole && (last < 0 || last === sentences.length - 1)) return raw;
  const said = sentences.slice(0, last + 1).join("").trimEnd();
  return rest ? `${said}\n${rest}` : said;
}

/// (The stream's filter for it; the shape of ark-snap.ts arkSnapFilteredSource.)
export function withoutClosingQuestion(
  source: (emit: (delta: string) => void) => Promise<void>,
  tail: string,
): (emit: (delta: string) => void) => Promise<void> {
  return async (emit) => {
    let raw = "", sent = "";
    const push = (final: boolean) => {
      const shown = cutClosingQuestion(raw, final, tail);
      if (shown.length > sent.length && shown.startsWith(sent)) {
        emit(shown.slice(sent.length));
        sent = shown;
      }
    };
    await source((delta) => {
      if (!delta) return;
      raw += delta;
      push(false);
    });
    push(true);
  };
}

let flagCache: { at: number; value: boolean } | null = null;
const FLAG_TTL_MS = 60 * 1000;

/// voyage_config.chat_mention, read once a minute per function instance;
/// false when it cannot be read. With it on, the turn read asks its Ark
/// question too (so a capture thread can fetch my_history).
export async function loadArkSelfEnabled(admin: ArkSelfAdmin, nowMs = Date.now()): Promise<boolean> {
    if (flagCache && nowMs - flagCache.at < FLAG_TTL_MS) return flagCache.value;
    let value = false;
    try {
        const { data, error } = await admin.rpc("voyage_chat_mention_enabled", {});
        value = !error && data === true;
        if (error) console.warn("voyage_chat_mention_enabled failed", error.message);
    } catch (error) {
        console.warn("chat mention flag unavailable", error instanceof Error ? error.message : String(error));
    }
    flagCache = { at: nowMs, value };
    return value;
}

/// For tests: forget the cached flag.
export function resetArkSelfFlagCache(): void {
    flagCache = null;
}
