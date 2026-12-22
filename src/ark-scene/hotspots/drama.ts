/**
 * HOTSPOT-STAGING: which two animals at a hotspot the camera should look at, what they act, and the one line it says, from
 * what the pair REALLY share (the server's `ark_pair_history_v1`: their tie both ways and the last 7 days' events between
 * them). Nothing is invented: a pair with no history is said to have none, and every number is the record's.
 *
 * The drama score is the HOTSPOTS-STUDY story detector's (`~/AnimalDex-work/hotspots/story.py`), per pair:
 *   stakes  eaten 5 | peril_end caught 5, close_call 4 | escaped, wounded, friend_lost 4 | injured, witnessed, contest,
 *           scuffle, befriended, friend_warned 3 | mate_found, moved_to_mate, mated, cache_stolen, blamed, false_alarm, peril 2
 *           | else 1; each kind once, at its best (a loop, the same hunt again and again, adds nothing)
 *   +1 two different kinds; +2 a person's animal in it; +2 per extra distinct kind between them (a callback).
 * The director prefers a FRESH moment (story.py's: stakes 3 or more, the first of that pair and kind this week) that is recent,
 * and one it has not shown yet. Pure.
 */

export type PairEventCount = {kind: string; n: number; last: string; by: "a" | "b"};
export type PairTie = {ab: number | null; ba: number | null; since: number | null; origin: string | null; depth: number | null; alarms: number | null; saved: number | null; esc: number | null; befriends: number | null; grudges: number | null; neighbour_days: number | null};
export type PairHistory = {a: string; b: string; tie: PairTie | null; events: PairEventCount[]; last: {kind: string; at: string; by: "a" | "b"; outcome?: string} | null};
export type PairHistoryRead = {ok: true; arkDay: number; asOf: string; pairs: PairHistory[]} | {ok: false};

const STAKE: Record<string, number> = {
    eaten: 5,
    escaped: 4,
    wounded: 4,
    friend_lost: 4,
    injured: 3,
    witnessed: 3,
    contest: 3,
    scuffle: 3,
    befriended: 3,
    friend_warned: 3,
    mate_found: 2,
    moved_to_mate: 2,
    mated: 2,
    cache_stolen: 2,
    blamed: 2,
    false_alarm: 2,
    peril: 2
};

/** A kind's stakes before modifiers (story.py's `STAKE`; a peril's end by its outcome). */
export function stakeOf(kind: string, outcome?: string | null): number {
    if (kind === "peril_end") return outcome === "caught" ? 5 : outcome === "close_call" ? 4 : 2;
    return STAKE[kind] ?? 1;
}

/** Recent enough to count as now (real hours). */
export const FRESH_HOURS = 3;
/** The share of its score a pair keeps once the camera has shown it. */
export const SHOWN_SHARE = 0.3;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND = /^[a-z_]{1,32}$/;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Reads the server's answer (`ark_pair_history_v1`, passed on by /api/ark/pair-history): unknown keys and bad rows left out. */
export function decodePairHistory(raw: unknown): PairHistoryRead {
    const r = raw as {ok?: unknown; ark_day?: unknown; as_of?: unknown; pairs?: unknown} | null;
    if (!r || r.ok !== true || !Array.isArray(r.pairs)) return {ok: false};
    const pairs: PairHistory[] = [];
    for (const p of r.pairs as Array<Record<string, unknown>>) {
        if (!p || typeof p.a !== "string" || typeof p.b !== "string" || !UUID.test(p.a) || !UUID.test(p.b) || p.a === p.b) continue;
        const t = p.tie as Record<string, unknown> | null | undefined;
        const tie: PairTie | null = t && typeof t === "object" ? {ab: num(t.ab), ba: num(t.ba), since: num(t.since), origin: typeof t.origin === "string" && KIND.test(t.origin) ? t.origin : null, depth: num(t.depth), alarms: num(t.alarms), saved: num(t.saved), esc: num(t.esc), befriends: num(t.befriends), grudges: num(t.grudges), neighbour_days: num(t.neighbour_days)} : null;
        const events: PairEventCount[] = [];
        for (const e of Array.isArray(p.events) ? (p.events as Array<Record<string, unknown>>) : []) {
            if (!e || typeof e.kind !== "string" || !KIND.test(e.kind) || typeof e.last !== "string" || !Number.isFinite(Date.parse(e.last))) continue;
            const n = num(e.n);
            if (n === null || n < 1) continue;
            events.push({kind: e.kind, n: Math.round(n), last: e.last, by: e.by === "b" ? "b" : "a"});
        }
        const l = p.last as Record<string, unknown> | null | undefined;
        const last = l && typeof l.kind === "string" && KIND.test(l.kind) && typeof l.at === "string" && Number.isFinite(Date.parse(l.at)) ? {kind: l.kind, at: l.at, by: (l.by === "b" ? "b" : "a") as "a" | "b", ...(typeof l.outcome === "string" && KIND.test(l.outcome) ? {outcome: l.outcome} : {})} : null;
        pairs.push({a: p.a.toLowerCase(), b: p.b.toLowerCase(), tie, events, last});
    }
    return {ok: true, arkDay: num(r.ark_day) ?? 0, asOf: typeof r.as_of === "string" ? r.as_of : "", pairs};
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** What the scene knows of each animal of a pair. */
export type PairSide = {id: string; name: string; kind: string; owned?: boolean};

export type PairScore = {score: number; fresh: PairEventCount | null; kinds: number};

/**
 * The pair's drama score (story.py's pair-story score over the week: each kind once at its best, + 2 per extra kind, + 1 two
 * kinds, + 2 a person's animal) and its fresh moment: the newest event of stakes 3 or more that is the only one of its kind
 * between them this week, within `FRESH_HOURS` of `nowMs` (+ 4).
 */
export function pairScore(h: PairHistory, a: PairSide, b: PairSide, nowMs: number): PairScore {
    let score = 0;
    for (const e of h.events) score += stakeOf(e.kind, h.last?.kind === e.kind ? h.last.outcome : null);
    const kinds = h.events.length;
    if (kinds > 1) score += 2 * (kinds - 1);
    if (kinds && a.kind !== b.kind) score += 1;
    if (kinds && (a.owned || b.owned)) score += 2;
    const fresh =
        h.events
            .filter((e) => e.n === 1 && stakeOf(e.kind) >= 3 && nowMs - Date.parse(e.last) <= FRESH_HOURS * 3_600_000 && nowMs - Date.parse(e.last) >= -60_000)
            .sort((p, q) => Date.parse(q.last) - Date.parse(p.last))[0] ?? null;
    if (fresh) score += 4;
    // (A friendship or a grudge is a story even in a quiet week: the tie itself, first hand.)
    const t = h.tie;
    if (t && (t.depth ?? 0) === 0) {
        if (Math.max(t.ab ?? 0, t.ba ?? 0) >= 20) score += 2;
        if ((t.grudges ?? 0) > 0) score += 2;
    }
    return {score, fresh, kinds};
}

/** What the pair acts at the hotspot (`hotspot-beats.ts`). */
export type PairBeatKind = "approach_face" | "rest_side" | "facing_hold";

const HUNT_KINDS = new Set(["escaped", "wounded", "injured", "eaten", "hunt_abandoned", "peril", "peril_end", "alarm_raised", "hunter_adapted"]);
const RIVAL_KINDS = new Set(["contest", "scuffle", "cache_stolen", "blamed"]);

/**
 * The beat their history calls for: rivals and a hunter with its prey hold, facing (no step toward a hunter, ever); friends
 * rest side by side where both can lie down; anyone else comes up and faces the other. `eats`: either eats the other's kind.
 */
export function beatFor(h: PairHistory | null, o: {eats: boolean; bothCanRest: boolean}): PairBeatKind {
    if (o.eats) return "facing_hold";
    const kinds = new Set(h?.events.map((e) => e.kind) ?? []);
    if ([...kinds].some((k) => RIVAL_KINDS.has(k) || HUNT_KINDS.has(k)) || (h?.tie?.grudges ?? 0) > 0) return "facing_hold";
    const friends = Math.max(h?.tie?.ab ?? 0, h?.tie?.ba ?? 0) >= 20 || kinds.has("befriended");
    return friends && o.bothCanRest ? "rest_side" : "approach_face";
}

/** "just now", "12 minutes ago", "3 hours ago", "yesterday", "4 days ago" (real time). */
export function agoWords(ms: number): string {
    const m = Math.max(0, Math.round(ms / 60_000));
    if (m < 10) return "just now";
    if (m < 60) return `${m} minutes ago`;
    const h = Math.round(m / 60);
    if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
    const d = Math.round(h / 24);
    return d === 1 ? "yesterday" : `${d} days ago`;
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The names a line uses: "the Great Egret" and "the American Alligator", or "one Great Egret" and "the other" for one kind. */
export function pairNames(a: PairSide, b: PairSide): {a: string; b: string; both: string} {
    if (a.name === b.name) return {a: `one ${a.name}`, b: "the other", both: `these two ${a.name.endsWith("s") ? a.name : `${a.name}s`}`};
    return {a: `the ${a.name}`, b: `the ${b.name}`, both: `the ${a.name} and the ${b.name}`};
}

/**
 * One kind of event between them, said from its record: who did it (`x`, the one it names first), and how many times this
 * week ("has warned ... 3 times this week") or, once, when ("warned ... 2 hours ago").
 */
const EVENT_WORDS: Record<string, {many: string; once: string; both?: true}> = {
    friend_warned: {many: "{x} has warned {y} of danger", once: "{x} warned {y} of danger"},
    befriended: {many: "{both} have made friends", once: "{both} became friends", both: true},
    escaped: {many: "{x} has escaped {y}", once: "{x} escaped {y}"},
    hunt_abandoned: {many: "{x} has given up hunting {y}", once: "{x} gave up hunting {y}"},
    alarm_raised: {many: "{x} has raised the alarm at {y}", once: "{x} raised the alarm at {y}"},
    contest: {many: "{both} have squared up", once: "{both} squared up", both: true},
    scuffle: {many: "{both} have scuffled", once: "{both} scuffled", both: true},
    courting: {many: "{x} has courted {y}", once: "{x} courted {y}"},
    mated: {many: "{both} have mated", once: "{both} mated", both: true},
    injured: {many: "{x} has been hurt by {y}", once: "{x} was hurt by {y}"},
    wounded: {many: "{x} has been hurt by {y}", once: "{x} was hurt by {y}"},
    peril: {many: "{y} has come hunting {x}", once: "{y} came hunting {x}"},
    peril_end: {many: "{y} has come hunting {x}", once: "{y} came hunting {x}"},
    cache_stolen: {many: "{x} has stolen from {y}'s food store", once: "{x} stole from {y}'s food store"},
    gossiped: {many: "{x} has heard about {y} from others", once: "{x} heard about {y} from others"},
    rumoured: {many: "{x} has heard about {y} from others", once: "{x} heard about {y} from others"}
};

function eventLine(e: PairEventCount, x: string, y: string, both: string, nowMs: number): string | null {
    const w = EVENT_WORDS[e.kind];
    if (!w) return null;
    const words = (e.n > 1 ? w.many : w.once).replace("{x}", x).replace("{y}", y).replace("{both}", both);
    return `${cap(words)} ${e.n > 1 ? `${times(e.n)} this week` : agoWords(nowMs - Date.parse(e.last))}.`;
}

/**
 * The caption: the pair's strongest real fact. Its fresh moment first, else its highest-stakes kind this week, else its tie
 * (friends since, warned each other, neighbours for N days), else that they don't know each other (`tiesKnown`: a read came).
 */
export function pairCaption(h: PairHistory | null, a: PairSide, b: PairSide, nowMs: number, o: {arkDay?: number; tiesKnown?: boolean} = {}): string | null {
    const n = pairNames(a, b);
    if (h && h.events.length) {
        const fresh = pairScore(h, a, b, nowMs).fresh;
        const best = fresh ?? [...h.events].sort((p, q) => stakeOf(q.kind) - stakeOf(p.kind) || Date.parse(q.last) - Date.parse(p.last))[0];
        // (`by`: the one the record names first, its animal_id: the warner, the escaper, the hunter that gave up.)
        const actor = best.by === "a" ? h.a : h.b;
        // (Two of one kind: "one Grey Heron" is always the one that did it, "the other" the one it was done to.)
        const [x, y] = a.name === b.name ? [n.a, n.b] : actor === a.id ? [n.a, n.b] : [n.b, n.a];
        const line = eventLine(best, x, y, n.both, nowMs);
        if (line) return line;
    }
    const t = h?.tie ?? null;
    if (t && (t.depth ?? 0) === 0) {
        const friends = Math.max(t.ab ?? 0, t.ba ?? 0) >= 20;
        const arkDays = o.arkDay && t.since !== null ? Math.max(0, o.arkDay - t.since) : null;
        // (An Ark year is 14 real days: Ark days to real days.)
        const realDays = arkDays !== null ? Math.round((arkDays * 14) / 365) : null;
        if (friends && (t.alarms ?? 0) >= 2) return `${cap(n.both)} are friends: they have warned each other ${times(t.alarms ?? 0)}.`;
        if (friends) return realDays && realDays >= 1 ? `${cap(n.both)} have been friends for ${realDays === 1 ? "a day" : `${realDays} days`}.` : `${cap(n.both)} are friends.`;
        if ((t.neighbour_days ?? 0) >= 2) return `${cap(n.both)} have lived near each other for ${t.neighbour_days} Ark days.`;
        return `${cap(n.both)} have met before.`;
    }
    // (No tie either way: the engine's memory of each other is empty. Not "never met": a tie can be forgotten, the store keeps
    // a few per animal.)
    if (o.tiesKnown && !t && !h?.events.length) return `${cap(n.both)} don't know each other yet.`;
    return null;
}

/** A hotspot's candidate pair, scored. */
export type PairPick = {a: string; b: string; score: number; history: PairHistory | null; fresh: boolean};

/**
 * The best pair among the animals near a hotspot (`near`, nearest first): the highest score, `shown` pairs kept at
 * `SHOWN_SHARE`. `fit` (the scene's): 0 the two cannot be staged together (too far apart), 1 only where they stand (water
 * between them), 2 they can come together on dry ground (+ 3); with no history at all, the two nearest (a first meeting, if
 * their ties say so). Null under two animals.
 */
export function pickPair(near: readonly string[], sides: ReadonlyMap<string, PairSide>, read: PairHistoryRead | null, nowMs: number, shown: ReadonlySet<string> = new Set(), fit?: (a: string, b: string) => 0 | 1 | 2): PairPick | null {
    if (near.length < 2) return null;
    const byKey = new Map<string, PairHistory>();
    if (read?.ok) for (const p of read.pairs) byKey.set(pairKey(p.a, p.b), p);
    let best: PairPick | null = null;
    for (let i = 0; i < near.length; i++)
        for (let j = i + 1; j < near.length; j++) {
            const a = sides.get(near[i]);
            const b = sides.get(near[j]);
            if (!a || !b) continue;
            const key = pairKey(a.id, b.id);
            const f = fit ? fit(a.id, b.id) : 1;
            if (!f) continue;
            const h = byKey.get(key) ?? null;
            const s = h ? pairScore(h, a, b, nowMs) : {score: 0, fresh: null, kinds: 0};
            // (Nearness breaks ties: the closer two are the better picture; a pair already shown keeps a share.)
            // (Two that can come together on dry ground (`fit` 2) make the better picture: + 3.)
            const score = (s.score + (f === 2 ? 3 : 0) + 0.1 / (1 + i + j)) * (shown.has(key) ? SHOWN_SHARE : 1);
            if (!best || score > best.score) best = {a: a.id, b: b.id, score, history: h, fresh: Boolean(s.fresh)};
        }
    return best;
}
