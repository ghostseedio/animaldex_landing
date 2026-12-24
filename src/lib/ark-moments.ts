/**
 * Ark moments in Discover, phase 1 (AnimalDex migration 20261202110000_ark_moments.sql; design
 * docs/ark/audits/ark-moments/README.md; client contract ~/AnimalDex-work/ark-moments-p1/CONTRACT.md).
 *
 * The server serves 0-2 moments once per feed session through `discover_feed_ark_moments_v1`: a row of the Ark's own
 * record (a first young, a first of a kind aboard, your animal's young, ...) with the slot it asks for. Everything the
 * card says is built here from the row's `kind` and `facts` only, in words from the locale files (`ark.moments.*`),
 * never gendered (the Ark records no sex). An unknown kind or a malformed row is skipped (forward compatible).
 *
 * 3.4 P3c: `discover_feed_items_v2` ranks the moments into the feed itself. Its moment objects are the same row without
 * `slot`; instead of a slot each carries the post it follows (`afterPostId`). See `planFeedArkMoments`.
 */

import {fillArkWords} from "@/lib/ark-words";

export const ARK_MOMENT_OWN_KINDS = ["your_young", "your_first_aboard", "your_line", "your_friends_together"] as const;
export const ARK_MOMENT_PUBLIC_KINDS = ["first_young", "first_aboard", "new_generation", "species_milestone", "ark_milestone", "extinction", "friends_together", "battle"] as const;
/** FRIENDS-TOGETHER (migration 20270262100000): a cooperation moment of the engine (a friend's warning, a friendship a save made, fleeing together, settling near a friend). */
export const ARK_MOMENT_FRIENDS_KINDS = ["friends_together", "your_friends_together"] as const;
export type ArkMomentKind = (typeof ARK_MOMENT_OWN_KINDS)[number] | (typeof ARK_MOMENT_PUBLIC_KINDS)[number];

const KINDS = new Set<string>([...ARK_MOMENT_OWN_KINDS, ...ARK_MOMENT_PUBLIC_KINDS]);

/** Never more than this many moment cards in one feed session. */
export const ARK_MOMENTS_PER_SESSION = 2;
/** At least this many organic cards between two injected items (a poll or a moment). */
export const ARK_MOMENT_SPACING = 8;

export type ArkMomentFacts = {
    young?: number;
    fromEgg?: boolean;
    generation?: number;
    mark?: number;
    firstArkDay?: number;
    /** FRIENDS-TOGETHER: the engine's chain as closed words, and the kinds' names (as the Ark writes them). */
    friends?: ArkMomentFriends;
    /** BATTLE: a filmed hunt, escape or fight; `a` caught, chased or started it. */
    battle?: {type: "hunt" | "escape" | "fight"; a: string; b: string};
};

export type ArkMomentFriends = {
    type: "warned" | "befriended" | "fled_together" | "settled";
    how: "lookout" | "guard" | "cover" | "smoke" | null;
    sense: "sight" | "hearing" | "smell" | "vibration" | "echo" | "lateral" | "electro" | null;
    vantage: "air" | "high" | "tall" | "ground" | "water" | null;
    signal: "call" | "flight" | "presence" | "burrow" | null;
    outcome: "escaped" | "abandoned" | null;
    helper: string;
    helped: string;
    hunter: string | null;
};

export type ArkMomentCredit = {displayName: string | null; handle: string | null};

/** S8 (3.4 round 3): the moment's own clip, once the CLIPS lane fills it (https only). */
export type ArkMomentVideo = {url: string; posterUrl: string | null; seconds: number | null};

/** S8: the species' Power and its one line (the motto, else the core lesson). Stored in English only. */
export type ArkMomentPower = {name: string; line: string | null};

export type ArkMoment = {
    id: string;
    kind: ArkMomentKind;
    tier: "own" | "public";
    /** Insert after this many organic cards (first 4..8, second 16..24). */
    slot: number;
    happenedAt: string | null;
    arkDay: number;
    speciesProfileId: string | null;
    speciesName: string | null;
    speciesSlug: string | null;
    modelSlug: string | null;
    zone: string | null;
    /** The living animal the Ark opens on and follows; null for extinction and ark_milestone. */
    focusAnimalId: string | null;
    facts: ArkMomentFacts;
    credit: ArkMomentCredit | null;
    /** Null on an old server (no S8 columns) and until the moment has a clip: the card without a clip. */
    video: ArkMomentVideo | null;
    /** The clip's own public page (`/videos/ark-moment/<id>`), once published; null or missing: no share button. */
    pageUrl?: string | null;
    /** Null on an old server or a species without a Power: no Power chip. */
    power: ArkMomentPower | null;
    /**
     * Only a moment that came inside the feed (`discover_feed_items_v2`): the post it follows (null when no post comes
     * before it on its page). `slot` is then only a placeholder; `planFeedArkMoments` decides the position.
     */
    afterPostId?: string | null;
    /** Only with `afterPostId`: the posts before that one, nearest first, used when it is not in the list (filtered, deduped). */
    earlierPostIds?: string[];
};

/** A moment inside a feed page: the moment row and the posts it follows (what the page API carries). */
export type ArkMomentFeedEntry = {afterPostId: string | null; earlierPostIds?: string[]; row: unknown};

/** What a page of the feed carries when `discover_feed_items_v2` answered (an old server answers none of it). */
export type ArkMomentFeedPage = {arkMoments?: ArkMomentFeedEntry[]; arkMomentsFromFeed?: boolean};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const int = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);
const uuid = (value: unknown) => {
    const text = str(value);
    return text && UUID.test(text) ? text.toLowerCase() : null;
};

function parseFacts(value: unknown): ArkMomentFacts {
    const facts: ArkMomentFacts = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return facts;
    const raw = value as Record<string, unknown>;
    const young = int(raw.young);
    if (young !== null && young > 0) facts.young = young;
    if (typeof raw.from_egg === "boolean") facts.fromEgg = raw.from_egg;
    const generation = int(raw.generation);
    if (generation !== null && generation > 0) facts.generation = generation;
    const mark = int(raw.mark);
    if (mark !== null && mark > 0) facts.mark = mark;
    const firstArkDay = int(raw.first_ark_day);
    if (firstArkDay !== null && firstArkDay >= 0) facts.firstArkDay = firstArkDay;
    const friends = parseFriends(raw);
    if (friends) facts.friends = friends;
    const a = str(raw.a_name);
    const b = str(raw.b_name);
    if ((raw.type === "hunt" || raw.type === "escape" || raw.type === "fight") && a && b) facts.battle = {type: raw.type, a: a.slice(0, 80), b: b.slice(0, 80)};
    return facts;
}

/** FRIENDS-TOGETHER: the chain's closed words (anything else is no word) and both friends' names; null without them. */
function parseFriends(raw: Record<string, unknown>): ArkMomentFriends | null {
    const word = <T extends string>(value: unknown, allowed: readonly T[]): T | null => (typeof value === "string" && (allowed as readonly string[]).includes(value) ? value as T : null);
    const type = word(raw.type, ["warned", "befriended", "fled_together", "settled"] as const);
    const helper = str(raw.helper_name);
    const helped = str(raw.helped_name);
    if (!type || !helper || !helped) return null;
    return {
        type,
        how: word(raw.how, ["lookout", "guard", "cover", "smoke"] as const),
        sense: word(raw.sense, ["sight", "hearing", "smell", "vibration", "echo", "lateral", "electro"] as const),
        vantage: word(raw.vantage, ["air", "high", "tall", "ground", "water"] as const),
        signal: word(raw.signal, ["call", "flight", "presence", "burrow"] as const),
        outcome: word(raw.outcome, ["escaped", "abandoned"] as const),
        helper: helper.slice(0, 80),
        helped: helped.slice(0, 80),
        hunter: str(raw.hunter_name)?.slice(0, 80) ?? null
    };
}

const httpsUrl = (value: unknown) => {
    const text = str(value);
    return text && /^https:\/\/[^\s]+$/i.test(text) ? text : null;
};

/** The S8 clip columns; a row without them (an old server) or without an https URL has no clip. */
function parseVideo(raw: Record<string, unknown>): ArkMomentVideo | null {
    const url = httpsUrl(raw.video_url);
    if (!url) return null;
    // numeric arrives as a number or, through some clients, a string.
    const seconds = typeof raw.video_seconds === "string" ? Number(raw.video_seconds) : raw.video_seconds;
    return {
        url,
        posterUrl: httpsUrl(raw.poster_url),
        seconds: typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : null
    };
}

/** The published clip page: an absolute https link, or a path on animaldex.app; anything else is no page. */
function parsePageUrl(value: unknown): string | null {
    const text = str(value);
    if (!text) return null;
    if (text.startsWith("/")) return text.startsWith("/videos/ark-moment/") ? text : null;
    return httpsUrl(text);
}

/** The S8 Power columns; no name, no chip. */
function parsePower(raw: Record<string, unknown>): ArkMomentPower | null {
    const name = str(raw.power_name);
    return name ? {name, line: str(raw.power_line)} : null;
}

function parseCredit(value: unknown): ArkMomentCredit | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    const displayName = str(raw.display_name);
    const handle = str(raw.handle)?.replace(/^@+/, "") || null;
    return displayName || handle ? {displayName, handle} : null;
}

/**
 * One `discover_feed_ark_moments_v1` row (or the moment object of `discover_feed_items_v2`: the same row without `slot`),
 * or null when its kind is unknown or it lacks what its words need.
 */
export function parseArkMoment(row: unknown, anchor?: {afterPostId?: string | null; earlierPostIds?: readonly string[] | null}): ArkMoment | null {
    if (!row || typeof row !== "object" || Array.isArray(row)) return null;
    const r = row as Record<string, unknown>;
    const id = uuid(r.moment_id);
    const kind = str(r.kind);
    const arkDay = int(r.ark_day);
    if (!id || !kind || !KINDS.has(kind) || arkDay === null || arkDay < 0) return null;
    const own = (ARK_MOMENT_OWN_KINDS as readonly string[]).includes(kind);
    const facts = parseFacts(r.facts);
    const speciesName = str(r.species_name);
    // What each kind's words need: a species name (all but the Ark's total), a generation, a count.
    if (kind !== "ark_milestone" && !speciesName) return null;
    if ((kind === "your_line" || kind === "new_generation") && facts.generation === undefined) return null;
    if (kind === "battle" && !facts.battle) return null;
    if ((kind === "species_milestone" || kind === "ark_milestone") && facts.mark === undefined) return null;
    if ((ARK_MOMENT_FRIENDS_KINDS as readonly string[]).includes(kind) && !facts.friends) return null;
    const slot = int(r.slot);
    return {
        id,
        kind: kind as ArkMomentKind,
        // The tier follows the kind: an own kind is only ever the viewer's own news.
        tier: own ? "own" : "public",
        slot: slot !== null && slot >= 4 ? slot : 4,
        happenedAt: str(r.happened_at) && Number.isFinite(Date.parse(String(r.happened_at))) ? String(r.happened_at) : null,
        arkDay,
        speciesProfileId: uuid(r.species_profile_id),
        speciesName,
        speciesSlug: str(r.species_slug),
        modelSlug: str(r.model_slug),
        zone: str(r.zone),
        focusAnimalId: kind === "extinction" || kind === "ark_milestone" ? null : uuid(r.focus_animal_id),
        facts,
        // A credit belongs to public rows only.
        credit: own ? null : parseCredit(r.credit),
        video: parseVideo(r),
        pageUrl: parsePageUrl(r.page_url),
        power: parsePower(r),
        ...(anchor
            ? {
                afterPostId: str(anchor.afterPostId),
                earlierPostIds: (anchor.earlierPostIds ?? []).filter((id): id is string => typeof id === "string" && id.length > 0)
            }
            : {})
    };
}

/** The session's moments: valid rows only, each once, own first then by slot, at most two. */
export function parseArkMoments(rows: unknown): ArkMoment[] {
    if (!Array.isArray(rows)) return [];
    const seen = new Set<string>();
    const out: ArkMoment[] = [];
    for (const row of rows) {
        const moment = parseArkMoment(row);
        if (!moment || seen.has(moment.id)) continue;
        seen.add(moment.id);
        out.push(moment);
    }
    out.sort((a, b) => (a.tier === b.tier ? a.slot - b.slot : a.tier === "own" ? -1 : 1));
    return out.slice(0, ARK_MOMENTS_PER_SESSION);
}

/**
 * The moments of the feed pages loaded so far (`discover_feed_items_v2`), in feed order: valid rows only, each once, no cap
 * and no re-sorting (the server spaced them and ranked them). A row needs no `slot`; each keeps the post it follows.
 */
export function parseFeedArkMoments(entries: unknown): ArkMoment[] {
    if (!Array.isArray(entries)) return [];
    const seen = new Set<string>();
    const out: ArkMoment[] = [];
    for (const entry of entries) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const e = entry as Record<string, unknown>;
        const moment = parseArkMoment(e.row, {
            afterPostId: str(e.afterPostId),
            earlierPostIds: Array.isArray(e.earlierPostIds) ? (e.earlierPostIds as unknown[]).filter((id): id is string => typeof id === "string") : []
        });
        if (!moment || seen.has(moment.id)) continue;
        seen.add(moment.id);
        out.push(moment);
    }
    return out;
}

/** The moments held so far plus a page's: appended in order, a moment already held (by id) is not added again. */
export function mergeFeedArkMoments(current: readonly ArkMoment[], incoming: readonly ArkMoment[]): ArkMoment[] {
    const have = new Set(current.map((moment) => moment.id));
    const merged = [...current];
    for (const moment of incoming) {
        if (have.has(moment.id)) continue;
        have.add(moment.id);
        merged.push(moment);
    }
    return merged;
}

/**
 * What `discover_feed_ark_moments_v1` answered, as the route hands it to the page: the rows, or none. Any error, and in
 * particular a server without the migration (PGRST202 / 42883 / 404), is no moments: no card, no error.
 */
export function arkMomentRowsFromRpc(data: unknown, error: {code?: string | null; message?: string | null} | null | undefined): unknown[] {
    if (error) return [];
    return Array.isArray(data) ? data.slice(0, 8) : [];
}

// ---- placement (the same rule on iOS, Android and the web)

export type PlacedArkMoment = {moment: ArkMoment; slot: number};

/**
 * Where each moment goes. The poll (when the session has one) keeps its slot; then each moment in slot order starts at
 * its own slot and, while an already placed injected item p is within 8 of it (|s - p| < 8), moves to p + 8. At most two.
 * Whether a slot is reached by the loaded feed is `placeArkMoments`' business, so the plan never shifts as pages load.
 */
export function planArkMomentSlots(moments: readonly ArkMoment[], pollSlot: number | null): PlacedArkMoment[] {
    const taken: number[] = pollSlot !== null && Number.isFinite(pollSlot) ? [pollSlot] : [];
    const placed: PlacedArkMoment[] = [];
    const ordered = [...moments].sort((a, b) => a.slot - b.slot).slice(0, ARK_MOMENTS_PER_SESSION);
    for (const moment of ordered) {
        let slot = Math.max(4, moment.slot);
        for (let guard = 0; guard < 16; guard += 1) {
            const near = taken.find((p) => Math.abs(slot - p) < ARK_MOMENT_SPACING);
            if (near === undefined) break;
            slot = near + ARK_MOMENT_SPACING;
        }
        taken.push(slot);
        placed.push({moment, slot});
    }
    return placed;
}

/** A moment that came inside the feed is never before the 4th slot: at least this many posts come before it. */
export const ARK_MOMENT_FEED_MIN_POSTS = 3;

/**
 * Where each moment of the feed (`discover_feed_items_v2`) goes, as "after this many posts" so `placeArkMoments` and the
 * other injected items (the poll, the videos) keep working on post counts. `postIds` are the rendered posts in order.
 * - A moment goes right after the post it follows. When that post is not rendered (filtered, deduped) it goes after the
 *   nearest earlier post that is (`earlierPostIds`, nearest first). With no post left to follow it waits (not placed).
 *   A moment that follows nothing (none before it) goes at the earliest allowed place.
 * - Never before the 4th slot: at least `ARK_MOMENT_FEED_MIN_POSTS` posts before it.
 * - Never two moments adjacent, nor one beside the poll: each takes its own place, moving on to the next post
 *   when its place is taken (the poll's slot counts as taken).
 * Moments are taken in feed order, so a later page never moves the places of earlier ones.
 */
export function planFeedArkMoments(postIds: readonly string[], moments: readonly ArkMoment[], pollSlot: number | null): PlacedArkMoment[] {
    if (moments.length === 0 || postIds.length === 0) return [];
    const position = new Map<string, number>();
    postIds.forEach((id, index) => {
        if (!position.has(id)) position.set(id, index + 1);
    });
    const wanted: {moment: ArkMoment; base: number; order: number}[] = [];
    moments.forEach((moment, order) => {
        const chain = [moment.afterPostId, ...(moment.earlierPostIds ?? [])].filter((id): id is string => typeof id === "string" && id.length > 0);
        let base: number | null = chain.length === 0 ? ARK_MOMENT_FEED_MIN_POSTS : null;
        for (const id of chain) {
            const at = position.get(id);
            if (at !== undefined) {
                base = at;
                break;
            }
        }
        if (base === null) return;
        wanted.push({moment, base: Math.max(ARK_MOMENT_FEED_MIN_POSTS, base), order});
    });
    wanted.sort((a, b) => a.base - b.base || a.order - b.order);
    const taken = new Set<number>(pollSlot !== null && Number.isFinite(pollSlot) ? [pollSlot] : []);
    const placed: PlacedArkMoment[] = [];
    for (const {moment, base} of wanted) {
        let slot = base;
        while (taken.has(slot)) slot += 1;
        taken.add(slot);
        placed.push({moment, slot});
    }
    return placed;
}

/**
 * The feed's slots with each planned moment after `slot` organic posts. A moment whose slot is beyond the posts loaded
 * is left out (and so never marked seen) until the feed reaches it. Other slot kinds (debates, the poll) stay in place.
 */
export function placeArkMoments<T extends {kind: string}>(slots: T[], planned: readonly PlacedArkMoment[], make: (moment: ArkMoment) => T): T[] {
    if (planned.length === 0 || slots.length === 0) return slots;
    const after = new Map<number, ArkMoment[]>();
    for (const {moment, slot} of planned) after.set(slot, [...(after.get(slot) ?? []), moment]);
    const out: T[] = [];
    let posts = 0;
    for (const slot of slots) {
        out.push(slot);
        if (slot.kind !== "post") continue;
        posts += 1;
        for (const moment of after.get(posts) ?? []) out.push(make(moment));
    }
    return out;
}

// ---- words

export type ArkMomentWords = {
    label: string;
    seeInArk: string;
    openArk: string;
    yourYoung: string;
    yourFirstAboard: string;
    yourLine: string;
    firstYoungHatched: string;
    firstYoungBorn: string;
    firstAboard: string;
    newGeneration: string;
    battleHunt: string;
    battleEscape: string;
    battleFight: string;
    speciesMilestone: string;
    arkMilestone: string;
    extinction: string;
    youngHatched: string;
    youngBorn: string;
    cameAboardOnDay: string;
    arkDay: string;
    broughtBy: string;
    fromLine: string;
    /** S8: the Power chip's one line. */
    powerLine: string;
    /** S8: what a screen reader hears before it. */
    powerLabel: string;
    /** FRIENDS-TOGETHER: the title by the moment's type ({helper}, {helped}), then one clause per fact of the chain. */
    friendsWarned: string;
    friendsBefriended: string;
    friendsFled: string;
    friendsSettled: string;
    friendSawIt: string;
    friendHeardIt: string;
    friendSmelledIt: string;
    friendSensedIt: string;
    friendSmoke: string;
    friendFromAir: string;
    friendFromHigh: string;
    friendFromTall: string;
    friendCalled: string;
    friendFlight: string;
    friendStood: string;
    friendBurrow: string;
    friendGaveUp: string;
    friendGotAway: string;
};

/** English, the source (`ark.moments` in src/data/locales/en.json says the same). */
export const ARK_MOMENT_ENGLISH: ArkMomentWords = {
    label: "Ark",
    seeInArk: "See it in the Ark",
    openArk: "Open the Ark",
    yourYoung: "Your {species} is a parent",
    yourFirstAboard: "Your {species} is the first of its kind on the Ark",
    yourLine: "Your {species}'s line reached generation {generation}",
    firstYoungHatched: "First {species} young hatched on the Ark",
    firstYoungBorn: "First {species} young born on the Ark",
    firstAboard: "The first {species} came aboard the Ark",
    newGeneration: "Generation {generation} is born on the Ark",
    battleHunt: "The {a} caught the {b}",
    battleEscape: "The {b} got away from the {a}",
    battleFight: "The {a} and the {b} had a fight",
    speciesMilestone: "{species}: {count} now aboard the Ark",
    arkMilestone: "{count} animals now aboard the Ark",
    extinction: "The last {species} on the Ark has died",
    youngHatched: "{count} young hatched",
    youngBorn: "{count} young born",
    cameAboardOnDay: "It came aboard on day {day}.",
    arkDay: "Ark day {day}",
    broughtBy: "Brought aboard by {name}",
    fromLine: "From {name}'s line",
    powerLine: "{power}: {line}",
    powerLabel: "Lesson",
    friendsWarned: "The {helper} warned its friend the {helped}",
    friendsBefriended: "The {helper} saved the {helped}, and they became friends",
    friendsFled: "The {helped} and its friend the {helper} fled together",
    friendsSettled: "The {helped} moved closer to its friend the {helper}",
    friendSawIt: "It saw the danger first.",
    friendHeardIt: "It heard the danger first.",
    friendSmelledIt: "It smelled the danger first.",
    friendSensedIt: "It sensed the danger first.",
    friendSmoke: "It saw the smoke first.",
    friendFromAir: "It was watching from the air.",
    friendFromHigh: "It was watching from up high.",
    friendFromTall: "It could see over the grass.",
    friendCalled: "It called out.",
    friendFlight: "Its sudden flight was the warning.",
    friendStood: "It stood its ground.",
    friendBurrow: "It shared its burrow.",
    friendGaveUp: "The {hunter} gave up.",
    friendGotAway: "They got away."
};

/**
 * FRIENDS-TOGETHER: a cooperation moment's words, composed from the chain, one clause per fact (no story per scenario): the
 * title by its type, then how the lookout knew (its sense, or the smoke), where it watched from, how it warned, and how it
 * ended. Every clause is left out when its fact is absent.
 */
export function arkMomentFriendsWords(friends: ArkMomentFriends, words: ArkMomentWords): {title: string; clauses: string[]} {
    const names = {helper: friends.helper, helped: friends.helped, hunter: friends.hunter ?? ""};
    const title = fillArkWords({warned: words.friendsWarned, befriended: words.friendsBefriended, fled_together: words.friendsFled, settled: words.friendsSettled}[friends.type], names);
    const clauses: string[] = [];
    if (friends.type === "warned" || friends.type === "befriended") {
        if (friends.how === "smoke") clauses.push(words.friendSmoke);
        else if (friends.sense) clauses.push(friends.sense === "sight" ? words.friendSawIt : friends.sense === "hearing" ? words.friendHeardIt : friends.sense === "smell" ? words.friendSmelledIt : words.friendSensedIt);
        if (friends.vantage === "air") clauses.push(words.friendFromAir);
        else if (friends.vantage === "high") clauses.push(words.friendFromHigh);
        else if (friends.vantage === "tall") clauses.push(words.friendFromTall);
        if (friends.signal === "call") clauses.push(words.friendCalled);
        else if (friends.signal === "flight") clauses.push(words.friendFlight);
        else if (friends.signal === "presence") clauses.push(words.friendStood);
        else if (friends.signal === "burrow") clauses.push(words.friendBurrow);
        if (friends.outcome === "abandoned" && friends.hunter) clauses.push(fillArkWords(words.friendGaveUp, names));
        else if (friends.outcome === "escaped") clauses.push(words.friendGotAway);
    }
    return {title, clauses};
}

/** `ark.moments` from a locale file's messages, English key by key where one is missing. */
export function arkMomentWords(messages: unknown): ArkMomentWords {
    const ark = messages && typeof messages === "object" ? (messages as {ark?: {moments?: unknown}}).ark : undefined;
    const raw = ark?.moments && typeof ark.moments === "object" ? (ark.moments as Record<string, unknown>) : {};
    const out = {...ARK_MOMENT_ENGLISH};
    for (const key of Object.keys(out) as (keyof ArkMomentWords)[]) {
        const value = raw[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

export type ArkMomentCaption = {title: string; facts: string; credit: string | null};

/** The card's three lines from the row only: title, facts (joined with " · "), and the credit for a named bringer. */
export function arkMomentCaption(moment: ArkMoment, words: ArkMomentWords, locale: string): ArkMomentCaption {
    const number = (value: number) => {
        try {
            return new Intl.NumberFormat(locale).format(value);
        } catch {
            return String(value);
        }
    };
    const species = moment.speciesName ?? "";
    const {facts} = moment;
    const fill = (template: string, values: Record<string, string | number> = {}) => fillArkWords(template, {species, ...values});
    const titles: Record<ArkMomentKind, () => string> = {
        your_young: () => fill(words.yourYoung),
        your_first_aboard: () => fill(words.yourFirstAboard),
        your_line: () => fill(words.yourLine, {generation: number(facts.generation ?? 0)}),
        first_young: () => fill(facts.fromEgg ? words.firstYoungHatched : words.firstYoungBorn),
        first_aboard: () => fill(words.firstAboard),
        new_generation: () => fill(words.newGeneration, {generation: number(facts.generation ?? 0)}),
        species_milestone: () => fill(words.speciesMilestone, {count: number(facts.mark ?? 0)}),
        ark_milestone: () => fill(words.arkMilestone, {count: number(facts.mark ?? 0)}),
        extinction: () => fill(words.extinction),
        friends_together: () => (facts.friends ? arkMomentFriendsWords(facts.friends, words).title : species),
        your_friends_together: () => (facts.friends ? arkMomentFriendsWords(facts.friends, words).title : species),
        battle: () => (facts.battle ? fill(facts.battle.type === "hunt" ? words.battleHunt : facts.battle.type === "escape" ? words.battleEscape : words.battleFight, {a: facts.battle.a, b: facts.battle.b}) : species)
    };
    const parts: string[] = [];
    if ((moment.kind === "your_young" || moment.kind === "first_young") && facts.young !== undefined) {
        parts.push(fill(facts.fromEgg ? words.youngHatched : words.youngBorn, {count: number(facts.young)}));
    }
    if (moment.kind === "new_generation" && species) parts.push(species);
    if (moment.kind === "extinction" && facts.firstArkDay !== undefined) parts.push(fill(words.cameAboardOnDay, {day: number(facts.firstArkDay)}));
    if (facts.friends) parts.push(...arkMomentFriendsWords(facts.friends, words).clauses);
    parts.push(fill(words.arkDay, {day: number(moment.arkDay)}));
    let credit: string | null = null;
    // (A cooperation moment never names anyone: no credit line, whatever the row says.)
    if (moment.tier === "public" && moment.credit && !facts.friends) {
        const name = moment.credit.displayName ?? `@${moment.credit.handle}`;
        credit = fillArkWords(moment.kind === "first_aboard" ? words.broughtBy : words.fromLine, {name});
    }
    return {title: titles[moment.kind](), facts: parts.join(" · "), credit};
}

/** The Power chip's line ("{Power}: {line}", or the name alone without a line); null hides the chip. */
export function arkMomentPowerLine(moment: ArkMoment, words: ArkMomentWords): string | null {
    if (!moment.power) return null;
    if (!moment.power.line) return moment.power.name;
    return fillArkWords(words.powerLine, {power: moment.power.name, line: moment.power.line});
}

/** The button: the Ark opened on the animal and following it, or the plain Ark (locale-prefixed by the app's Link). */
export function arkMomentHref(moment: ArkMoment): string {
    return moment.focusAnimalId ? `/ark?focus=${encodeURIComponent(moment.focusAnimalId)}&follow=1` : "/ark";
}

/** "2 h ago" in the reader's language; null without a time. */
export function arkMomentAgo(happenedAt: string | null, locale: string, now: number = Date.now()): string | null {
    if (!happenedAt) return null;
    const at = Date.parse(happenedAt);
    if (!Number.isFinite(at)) return null;
    const seconds = Math.max(0, Math.round((now - at) / 1000));
    let format: Intl.RelativeTimeFormat;
    try {
        format = new Intl.RelativeTimeFormat(locale, {numeric: "auto", style: "short"});
    } catch {
        format = new Intl.RelativeTimeFormat("en", {numeric: "auto", style: "short"});
    }
    if (seconds < 3600) return format.format(-Math.max(1, Math.round(seconds / 60)), "minute");
    if (seconds < 86400) return format.format(-Math.round(seconds / 3600), "hour");
    return format.format(-Math.round(seconds / 86400), "day");
}
