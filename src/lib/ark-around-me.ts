/**
 * AROUND-ME on the web (2026-12-19, as iOS ArkAroundMe.swift): one read, the apps' edge function `ark-around-me` (the website passes it
 * the reader's own session at `/api/ark/around-me`), answers three pictures from the Ark's own record:
 *
 *   around   the real animals living near the reader's animal on the Ark (their homes on the positions atlas the engine reads), each
 *            with what it is to it (a hunter of its kind, food, a possible mate, family, its own kind), its own tie (friend, rival,
 *            feared), how far and which way
 *   day      its island day: its usual awake hours, when a hunter is due to hunt, what it did since midnight, its orders with their ETA
 *   life     the life bar (born, now, the likely end) and the middle half of its time left in real days
 *
 * This file is the decoder and the pure layout rules (no React, no words), so they are tested alone. Nothing is guessed on the page: a
 * refusal, an older server or a failure decodes to nothing and the views draw nothing.
 */

export type ArkAroundRelation = "predator" | "prey" | "mate" | "family" | "kind" | "other";
export type ArkAroundTie = "friend" | "acquaintance" | "rival" | "feared";

/** Legend order: dangers first. */
export const ARK_AROUND_LEGEND_ORDER: readonly ArkAroundRelation[] = ["predator", "prey", "mate", "family", "kind", "other"];

const RELATIONS: ReadonlySet<string> = new Set(ARK_AROUND_LEGEND_ORDER);
const TIES: ReadonlySet<string> = new Set<ArkAroundTie>(["friend", "acquaintance", "rival", "feared"]);

/** What a radar dot's button asks of the chat: be friends with it, or run away from it. Nothing is sent by the radar itself. */
export type ArkAroundAction = "befriend" | "flee";

/** A dot's button, handed to the chat: the card to mention and what to do (the chat puts the @mention in its message bar). */
export type ArkAroundMentionRequest = {
    action: ArkAroundAction;
    /** The dot's own card (only where it is public or theirs). */
    captureId: string;
    speciesProfileId: string | null;
    kindName: string | null;
    name: string | null;
    isOwn: boolean;
};

export type ArkAroundDot = {
    /** The dot's place in the list ("a1"): never an animal id. */
    id: string;
    speciesProfileId: string | null;
    /** The kind's name ("Bank Vole"). */
    kindName: string | null;
    /** The card's own name, only where the reader may see it (their own card, or a public one). */
    name: string | null;
    /** The card, only where it is public or theirs: what a mention needs. */
    captureId: string | null;
    isOwn: boolean;
    relation: ArkAroundRelation;
    tie: ArkAroundTie | null;
    distanceM: number;
    /** North up, clockwise, 0-360. */
    bearingDeg: number;
    withinReach: boolean;
    /** Nothing nearer: drawn on the rim. */
    isFar: boolean;
    /** A cluster of one kind sharing one home spot. */
    count: number;
};

export type ArkAround = {
    /** The outer ring's distance (m). */
    viewM: number;
    /** How far it gets in an order's window (m): the reach ring. */
    reachM: number;
    /** Its own everyday range (m). */
    discM: number;
    dots: ArkAroundDot[];
};

export type ArkDayEvent = {id: string; at: number; hour: number; what: string; speciesProfileId: string | null};
export type ArkDayOrder = {id: string; act: string; state: string; at: number; hour: number; etaAt: number | null; etaHour: number | null; outcome: string | null};

export type ArkDayPlan = {
    /** The island's hour now (0-24; the island's clock is UTC). */
    nowHour: number;
    /** asleep, dormant, resting, hunting or awake; null when unknown. */
    now: string | null;
    /** The server's word for `now` ("Asleep"), in the reader's language. */
    nowWord: string | null;
    /** dormant (asleep for the season) or resting (lying up after an attack); null: an ordinary day. */
    state: string | null;
    /** Its usual awake hours [from, to); null when its kind's hours are not known, empty when asleep all day. */
    awake: Array<[number, number]> | null;
    /** A hunter: due now (hunting while awake) or due at an hour within the day. */
    huntDue: boolean;
    huntAt: number | null;
    huntHour: number | null;
    events: ArkDayEvent[];
    orders: ArkDayOrder[];
};

export type ArkLifetime = {
    /** Shares of its longest life: now, and where the likely end starts. */
    barNow: number;
    barFrom: number;
    /** The middle half of its time left, in real days. */
    leftLow: number;
    leftHigh: number;
    ageRealDays: number;
    overdue: boolean;
    /** Free-living: hunters, hunger and the wild can end it sooner. */
    wild: boolean;
};

export type ArkAroundRead = {
    asOf: number;
    speciesProfileId: string | null;
    around: ArkAround | null;
    /** Why there is no radar: "kept" (a house, a farm or the zoo) or "no_map". */
    aroundReason: string | null;
    mentionsAllowed: boolean;
    day: ArkDayPlan | null;
    life: ArkLifetime | null;
};

// -- Decoding ---------------------------------------------------------------------------------------------------------------

const obj = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null);
const text = (value: unknown, max = 120): string | null => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, max) : null;
};
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const whole = (value: unknown): number | null => {
    const n = num(value);
    return n === null ? null : Math.round(n);
};
const when = (value: unknown): number | null => {
    const s = text(value, 40);
    if (!s) return null;
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): string | null => {
    const s = text(value, 40);
    return s && UUID.test(s) ? s.toLowerCase() : null;
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function decodeAround(raw: unknown): ArkAround | null {
    const o = obj(raw);
    const view = o ? whole(o.view_m) : null;
    if (!o || view === null) return null;
    const rows = Array.isArray(o.animals) ? o.animals : [];
    const dots: ArkAroundDot[] = [];
    for (const row of rows) {
        const a = obj(row);
        if (!a) continue;
        const id = text(a.key, 24);
        const relation = text(a.relation, 12);
        const distance = whole(a.distance_m);
        const bearing = num(a.bearing_deg);
        if (!id || !relation || !RELATIONS.has(relation) || distance === null || bearing === null) continue;
        const tie = text(a.tie, 16);
        dots.push({
            id,
            speciesProfileId: uuid(a.species_profile_id),
            kindName: text(a.kind_name, 80),
            name: text(a.name, 80),
            captureId: uuid(a.capture_id),
            isOwn: a.own === true,
            relation: relation as ArkAroundRelation,
            tie: tie && TIES.has(tie) ? tie as ArkAroundTie : null,
            distanceM: Math.max(0, distance),
            bearingDeg: bearing,
            withinReach: a.within_reach === true,
            isFar: a.far === true,
            count: Math.max(1, whole(a.count) ?? 1)
        });
    }
    return {viewM: Math.max(10, view), reachM: Math.max(0, whole(o.reach_m) ?? 0), discM: Math.max(0, whole(o.disc_m) ?? 0), dots};
}

function decodeDay(raw: unknown): ArkDayPlan | null {
    const o = obj(raw);
    const nowHour = o ? num(o.now_hour) : null;
    if (!o || nowHour === null) return null;
    let awake: Array<[number, number]> | null = null;
    if (Array.isArray(o.awake)) {
        awake = [];
        for (const row of o.awake) {
            if (!Array.isArray(row) || row.length !== 2) continue;
            const from = num(row[0]);
            const to = num(row[1]);
            if (from !== null && to !== null && to > from) awake.push([from, to]);
        }
    }
    const hunt = obj(o.hunt);
    const events: ArkDayEvent[] = [];
    (Array.isArray(o.events) ? o.events : []).forEach((row, index) => {
        const e = obj(row);
        const at = e ? when(e.at) : null;
        const hour = e ? num(e.hour) : null;
        const what = e ? text(e.what, 40) : null;
        if (e && at !== null && hour !== null && what) events.push({id: `e${index}`, at, hour, what, speciesProfileId: uuid(e.species_profile_id)});
    });
    const orders: ArkDayOrder[] = [];
    (Array.isArray(o.orders) ? o.orders : []).forEach((row, index) => {
        const e = obj(row);
        const at = e ? when(e.at) : null;
        const hour = e ? num(e.hour) : null;
        const act = e ? text(e.act, 60) : null;
        if (e && at !== null && hour !== null && act) {
            orders.push({id: `o${index}`, act, state: text(e.state, 16) ?? "open", at, hour, etaAt: when(e.eta_at), etaHour: num(e.eta_hour), outcome: text(e.outcome, 60)});
        }
    });
    return {
        nowHour,
        now: text(o.now, 16),
        nowWord: text(o.now_word, 40),
        state: text(o.state, 16),
        awake,
        huntDue: hunt?.due === true,
        huntAt: hunt ? when(hunt.at) : null,
        huntHour: hunt ? num(hunt.hour) : null,
        events,
        orders
    };
}

function decodeLife(raw: unknown): ArkLifetime | null {
    const o = obj(raw);
    const bar = o ? obj(o.bar) : null;
    const left = o ? obj(o.left_real_days) : null;
    const now = bar ? num(bar.now) : null;
    const from = bar ? num(bar.from) : null;
    const low = left ? num(left.low) : null;
    const high = left ? num(left.high) : null;
    if (!o || now === null || from === null || low === null || high === null) return null;
    return {
        barNow: clamp(now, 0, 1),
        barFrom: clamp(from, 0, 1),
        leftLow: Math.max(0, low),
        leftHigh: Math.max(low, high),
        ageRealDays: Math.max(0, num(o.age_real_days) ?? 0),
        overdue: o.overdue === true,
        wild: o.wild === true
    };
}

/** `ark-around-me`'s answer, or null for a refusal (`{ok: false, reason}`), an older server or anything else. */
export function decodeArkAroundMe(raw: unknown): ArkAroundRead | null {
    const root = obj(raw);
    if (!root || root.ok !== true) return null;
    return {
        asOf: when(root.as_of) ?? Date.now(),
        speciesProfileId: uuid(root.species_profile_id),
        around: decodeAround(root.around),
        aroundReason: text(root.around_reason, 16),
        mentionsAllowed: root.mentions === true,
        day: decodeDay(root.day),
        life: decodeLife(root.life)
    };
}

// -- The radar's layout -----------------------------------------------------------------------------------------------------

/** The canvas's side in px: compact (the drawer, the order card) or full (the chat, the focus panel). */
export function arkAroundSide(compact: boolean): number {
    return compact ? 220 : 290;
}

/** The outer ring's radius on a canvas of this side. */
export function arkAroundRadius(side: number): number {
    return side / 2 - 20;
}

export function arkAroundDotSize(side: number): number {
    return side < 250 ? 28 : 34;
}

/**
 * A distance on the canvas: a square-root scale, so the near ones (the ones that matter most) are not crowded at the centre.
 * The rings are drawn on the same scale with their metres, so the picture stays honest.
 */
export function arkAroundScale(metres: number, viewM: number, radius: number): number {
    const share = clamp(viewM > 0 ? metres / viewM : 0, 0, 1);
    return radius * Math.sqrt(share);
}

/**
 * Each dot's point from the centre (north up, x to the east), nudged apart where two would cover each other. A nudge moves a dot along
 * its own bearing only, so its direction stays true; a far dot sits on the rim.
 */
export function arkAroundPlace(dots: readonly ArkAroundDot[], viewM: number, side: number): Record<string, {x: number; y: number}> {
    const radius = arkAroundRadius(side);
    const size = arkAroundDotSize(side);
    const minGap = size * 0.9;
    const placed: Array<{angle: number; r: number}> = [];
    const out: Record<string, {x: number; y: number}> = {};
    const sorted = [...dots].sort((a, b) => a.distanceM - b.distanceM);
    for (const dot of sorted) {
        const angle = (dot.bearingDeg * Math.PI) / 180;
        let r = dot.isFar ? radius : Math.max(size * 0.95, arkAroundScale(dot.distanceM, viewM, radius));
        for (let attempt = 0; attempt < 6; attempt++) {
            const x = Math.sin(angle) * r;
            const y = -Math.cos(angle) * r;
            const crowded = placed.some((o) => Math.hypot(x - Math.sin(o.angle) * o.r, y + Math.cos(o.angle) * o.r) < minGap);
            if (!crowded) break;
            r = Math.min(radius, r + minGap * 0.6);
        }
        placed.push({angle, r});
        out[dot.id] = {x: Math.sin(angle) * r, y: -Math.cos(angle) * r};
    }
    return out;
}

/** Which of the eight directions (0 north, 1 north-east ... 7 north-west) a bearing is. */
export function arkAroundDirectionIndex(deg: number): number {
    const normal = ((deg % 360) + 360) % 360;
    return Math.floor((normal + 22.5) / 45) % 8;
}

/** The legend: the relations that are there, in legend order, each with how many animals (a cluster counts all of it). */
export function arkAroundLegend(dots: readonly ArkAroundDot[]): Array<{relation: ArkAroundRelation; count: number}> {
    const out: Array<{relation: ArkAroundRelation; count: number}> = [];
    for (const relation of ARK_AROUND_LEGEND_ORDER) {
        const matching = dots.filter((dot) => dot.relation === relation);
        if (matching.length) out.push({relation, count: matching.reduce((sum, dot) => sum + dot.count, 0)});
    }
    return out;
}

/** Dangers for the focus panel: the hunters of its kind and the animals it fears, nearest first. */
export function arkAroundDangers(dots: readonly ArkAroundDot[]): ArkAroundDot[] {
    return dots.filter((dot) => dot.relation === "predator" || dot.tie === "feared").sort((a, b) => a.distanceM - b.distanceM);
}

/** True when nothing lives close by: every dot is on the rim. */
export function arkAroundAllFar(dots: readonly ArkAroundDot[]): boolean {
    return dots.length > 0 && dots.every((dot) => dot.isFar);
}

// -- My day -----------------------------------------------------------------------------------------------------------------

/** A share of the 24-hour track (0-100) for an island hour. */
export function arkDayPercent(hour: number): number {
    return (clamp(hour, 0, 24) / 24) * 100;
}

/** A mark's centre on the track, kept inside it (so its icon is never cut off): a share of the width, with room for the mark. */
export function arkDayMarkPercent(hour: number, edge = 4): number {
    return clamp(arkDayPercent(hour), edge, 100 - edge);
}

/**
 * The awake bands over the night: what is behind now in full colour, what lies ahead lighter (its usual pattern, never a promise).
 * Hours are 0-24; a band that is wholly behind or wholly ahead is one piece, one that holds now is two.
 */
export function arkDayBands(day: Pick<ArkDayPlan, "awake" | "nowHour">): Array<{from: number; to: number; ahead: boolean}> {
    const out: Array<{from: number; to: number; ahead: boolean}> = [];
    for (const [from, to] of day.awake ?? []) {
        const past = Math.min(to, day.nowHour);
        if (past > from) out.push({from, to: past, ahead: false});
        const ahead = Math.max(from, day.nowHour);
        if (to > ahead) out.push({from: ahead, to, ahead: true});
    }
    return out;
}

/** The hunt mark's hour: only a hunter due later today (a hunter due now says so in words). */
export function arkDayHuntMark(day: Pick<ArkDayPlan, "huntDue" | "huntHour" | "nowHour">): number | null {
    return !day.huntDue && day.huntHour !== null && day.huntHour > day.nowHour ? day.huntHour : null;
}

/** The short list under the track: the newest three events when compact, else all of them; orders first, events newest first. */
export function arkDayRows(day: Pick<ArkDayPlan, "events" | "orders">, compact: boolean): {orders: ArkDayOrder[]; events: ArkDayEvent[]} {
    const events = compact ? day.events.slice(-3) : day.events;
    return {orders: day.orders, events: [...events].reverse()};
}

// -- Its life ---------------------------------------------------------------------------------------------------------------

export type ArkLifeLeft = {kind: "anyDay"} | {kind: "underDay"} | {kind: "range"; low: number; high: number};

/** What the time-left line says: "Any day now" once overdue, "Less than a real day left", or the middle half in whole real days. */
export function arkLifeLeft(life: Pick<ArkLifetime, "overdue" | "leftLow" | "leftHigh">): ArkLifeLeft {
    if (life.overdue) return {kind: "anyDay"};
    const low = Math.round(life.leftLow);
    const high = Math.round(life.leftHigh);
    if (high < 1) return {kind: "underDay"};
    return {kind: "range", low: Math.max(low, 0), high: Math.max(high, low)};
}

/** Old, or nearly: the bar and the line turn amber. */
export function arkLifeIsOld(life: Pick<ArkLifetime, "overdue" | "barNow" | "barFrom">): boolean {
    return life.overdue || (life.barFrom > 0 && life.barNow >= 0.8 * life.barFrom);
}

// -- Words and formats (no copy here: the words come from the reader's language, `lib/match-words.ts`) ----------------------

/** A word with its `{placeholders}` filled; a placeholder with no value stays as written. */
export function arkAroundSay(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (whole: string, key: string) => (key in values ? String(values[key]) : whole));
}

/** "19 m", in the reader's language. */
export function arkAroundMetres(metres: number, locale: string): string {
    try {
        return new Intl.NumberFormat(locale || "en", {style: "unit", unit: "meter", unitDisplay: "short", maximumFractionDigits: 0}).format(Math.round(metres));
    } catch {
        return `${Math.round(metres)} m`;
    }
}

/** "12:05", in the reader's own clock. */
export function arkAroundClock(at: number, locale: string): string {
    try {
        return new Date(at).toLocaleTimeString(locale || "en", {hour: "numeric", minute: "2-digit"});
    } catch {
        return new Date(at).toISOString().slice(11, 16);
    }
}

/** The kind's icon art slug from its name ("Grévy's Zebra" -> "grevys-zebra"): the Ark's art route finds the closest file. */
export function arkAroundArtSlug(kindName: string): string {
    return kindName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'\u2019]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** The words for one dot's name: "Rusty the Red Fox" for a card with its own name, else the kind, else "An animal". */
export function arkAroundDisplayName(dot: Pick<ArkAroundDot, "name" | "kindName">, words: {named: string; animal: string}): string {
    if (dot.name) {
        if (dot.kindName && dot.name.toLowerCase() !== dot.kindName.toLowerCase()) return arkAroundSay(words.named, {name: dot.name, kind: dot.kindName});
        return dot.name;
    }
    return dot.kindName ?? words.animal;
}
