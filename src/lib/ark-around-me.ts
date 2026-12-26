import type {ArkBrood} from "@/lib/ark-broods";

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

/** What a person can ask of their animal about a tapped one (iOS `ArkAroundAction`): it fills the chat's message bar, nothing is sent by the radar. */
export type ArkAroundAction = "mate" | "attack" | "flee" | "befriend";

const ACTIONS: ReadonlySet<string> = new Set<ArkAroundAction>(["mate", "attack", "flee", "befriend"]);

/** One button of a tapped dot. */
export type ArkAroundAct = {
    action: ArkAroundAction;
    /** The order the words are (`order_act`), sent with them as long as they stand unchanged. */
    orderAct: string;
    /** The words name this very animal, by its card; else its kind. */
    mentions: boolean;
    /** The server's own line under the button, in the reader's language ("If it works, both get a free heart."). */
    note?: string;
};

/** A dot's button, handed to the chat: the card to mention and what to do (the chat puts the @mention in its message bar). */
export type ArkAroundMentionRequest = {
    action: ArkAroundAction;
    /** The dot's own card (only where it is public or theirs); null: the words name its kind. */
    captureId: string | null;
    /** The order the words are, as the button says it. */
    orderAct?: string;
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
    /** Friends together (app 9717c9a58): a friend, so the radar draws the bond line between the two. The decoder always sets it (false from an older server). */
    bond?: boolean;
    /** Friends together: how often the two helped each other in the last 7 days (a warning, a guard, a burrow, the smoke); 0 when none. */
    helpedCount?: number;
    distanceM: number;
    /** North up, clockwise, 0-360. */
    bearingDeg: number;
    withinReach: boolean;
    /** Nothing nearer: drawn on the rim. */
    isFar: boolean;
    /** A cluster of one kind sharing one home spot. */
    count: number;
    /** INJURIES: that animal has an open injury (`around.animals[].hurt`; a cluster never says). Absent: not hurt, or an older server. */
    hurt?: true;
    /** What the server says can be asked about it, the recommended one first; absent from an older server. */
    acts?: ArkAroundAct[];
};

/**
 * The buttons on a tapped dot's card, two at most (iOS `ArkAroundDot.asks`): "Mate" for a possible mate and "Attack" for its food (the owner,
 * 26 December 2026), "Run away" from what hunts it or what it fears, then "Make friends". Without the server's word the same rule holds here,
 * for an animal whose card can be named.
 */
export function arkAroundAsks(dot: ArkAroundDot): ArkAroundAct[] {
    if (dot.acts) return dot.acts.slice(0, 2);
    const card = dot.captureId !== null && dot.count === 1;
    const out: ArkAroundAct[] = [];
    if (dot.relation === "predator" || dot.tie === "rival" || dot.tie === "feared") {
        if (card) out.push({action: "flee", orderAct: "act.flee", mentions: true});
    } else if (dot.relation === "mate") {
        out.push({action: "mate", orderAct: "mate", mentions: card});
    } else if (dot.relation === "prey" && !dot.isOwn && card) {
        out.push({action: "attack", orderAct: "fight", mentions: true});
    }
    if (card && dot.tie !== "friend") out.push({action: "befriend", orderAct: "act.befriend", mentions: true});
    return out;
}

/**
 * What a button puts in the message bar: "mate with @Duck", or for a dot without a card its kind's name ("hunt Bank Vole"); null where that
 * says nothing. "hunt" also with a card: the apps' battle sentence belongs to their battle button.
 */
export function aroundAskWords(
    action: ArkAroundAction,
    token: string | null,
    kindName: string | null,
    words: {aroundMateWith: string; aroundFindMate: string; aroundHunt: string; mentionFlee: string; mentionFriends: string}
): string | null {
    const who = token ?? kindName;
    const say = (template: string) => (who ? template.replace("{token}", who) : null);
    switch (action) {
        case "mate": return token ? say(words.aroundMateWith) : words.aroundFindMate;
        case "attack": return say(words.aroundHunt);
        case "flee": return say(words.mentionFlee);
        default: return token ? say(words.mentionFriends) : null;
    }
}

/** `acts: [{id, order_act, mention, note?}]`: a button this page does not know is left out. */
function decodeActs(raw: unknown): ArkAroundAct[] | null {
    if (!Array.isArray(raw)) return null;
    return raw.flatMap((one) => {
        const o = obj(one);
        const action = text(o?.id, 24);
        const orderAct = text(o?.order_act, 80);
        const note = text(o?.note, 200);
        return action && ACTIONS.has(action) && orderAct
            ? [{action: action as ArkAroundAction, orderAct, mentions: o?.mention === true, ...(note ? {note} : {})}]
            : [];
    });
}

/** A point on the radar, from its home now: metres and bearing (clockwise from the island's north). */
export type ArkAroundSpot = {distanceM: number; bearingDeg: number};

/**
 * ARK-PERIL / WILD-SURVIVE-2: one of its last trips (the engine's `journey`: it fled, a flood, food, settling or going back home), drawn
 * as a dotted line from where it set off to where it arrived, both seen from its home now. `reason` is the engine's word.
 */
export type ArkAroundTrip = {
    reason: string;
    from: ArkAroundSpot;
    to: ArkAroundSpot;
    at: number | null;
    /** Friends together: `friend` (it moved closer to a friend) or `with_friend` (it ran with one); absent on any other trip. */
    why?: "friend" | "with_friend";
};

export type ArkAround = {
    /** The outer ring's distance (m). */
    viewM: number;
    /** How far it gets in an order's window (m): the reach ring. */
    reachM: number;
    /** Its own everyday range (m). */
    discM: number;
    dots: ArkAroundDot[];
    /** Its last trips (newest first), when the server sends them (`around.trips`); none from an older server. */
    trips?: ArkAroundTrip[];
};

/** `how`: friends together, on saved_by_friend / saved_friend, how the friend helped (lookout, guard, cover, smoke); absent otherwise. */
export type ArkDayEvent = {id: string; at: number; hour: number; what: string; speciesProfileId: string | null; how?: ArkHelpHow};
/** A friend's help, as the server names it (ark-around-me `day.events[].how`). */
export type ArkHelpHow = "lookout" | "guard" | "cover" | "smoke";
const HELP_HOWS: ReadonlySet<string> = new Set(["lookout", "guard", "cover", "smoke"]);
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
    /**
     * INJURIES: with lasting injuries (`life.bar.end` < 1), the likely end runs from `barFrom` to here; the rest of the bar is the life
     * its injuries took. Absent: no cut (the likely end runs to the bar's end, as before).
     */
    barEnd?: number;
    /** INJURIES (`life.cut`): what its lasting injuries took, in real days, and where the likely end started before them. */
    cut?: {lostRealDays: number; wasFrom: number};
};

/** INJURIES: how bad one is, the server's band of its severity. */
export type ArkInjuryBand = "minor" | "serious" | "severe";

/** One open injury, as the server words it in the reader's language (`injuries.open[]`). */
export type ArkInjury = {
    /** Its place in the list ("i0"). */
    id: string;
    /** leg, wing, fin, tail, eye, face, neck, back, flank or skin (the engine's word, for the icon; the chip says it in words). */
    region: string;
    /** hunt, fought_back, fight, flood or fire. */
    cause: string | null;
    /** Lasting (it will not fully heal). */
    perm: boolean;
    band: ArkInjuryBand | null;
    /** The other animal's kind and its card name, where there was one and the reader may see it. */
    bySpecies: string | null;
    byName: string | null;
    /** "Leg · healing" / "Eye · lasting". */
    chip: string;
    /** "Heals in about 3 real days" / "Won't fully heal"; null when the server has no words for it. */
    line: string | null;
    /** Real days until it heals (null: lasting). */
    healsRealDays: number | null;
    /** What it takes (shares 0..1). */
    effects: {pace: number; vision: number; hunt: number; life: number};
};

/** "Look after it" (the reader's own card only). */
export type ArkInjurySupport = {
    can: boolean;
    done: boolean;
    button: string | null;
    doneText: string | null;
    note: string | null;
    /** CHAT-ARK-MEMORY phase 2 (the effect of a care day, from the engine's own care rule): "Heals in about 9 hours → about 5 hours" before the tap. */
    effect: string | null;
    /** "Now heals in about 5 hours" once today's care is done. */
    healsNow: string | null;
    /** "Cared for 1 of 2 days". */
    careLine: string | null;
    /** "Rested 0 of 3 times". */
    restLine: string | null;
    /** A done Trial that counted as a day's care. */
    trialNote: string | null;
};

/** INJURIES (`ark-around-me`'s `injuries`): its open injuries, the ones healed lately, the life they took and "Look after it". */
export type ArkInjuries = {
    title: string | null;
    /** The radar legend's word for a hurt animal ("Hurt"). */
    radarWord: string | null;
    open: ArkInjury[];
    /** Regions healed in the last 3 Ark days. */
    healed: string[];
    /** Combined now (0..1). */
    now: {pace: number; vision: number; hunt: number; fear: number};
    /** "Its injuries took about 2.4 real days off its life."; null without a lasting cut. */
    lifeLine: string | null;
    support: ArkInjurySupport | null;
};

/** Its own last 24 hours (the server's `rhythm`: its body clock and its record, 48 half hours, oldest first); null from an older server. */
export type ArkLiveRhythm = {
    from: number;
    to: number;
    /** How busy each half hour was (0 asleep, a low line awake with nothing recorded, a peak where its record has something). */
    points: number[];
    /** The share of each half hour its body clock has it asleep (empty when the server sent none). */
    asleep: number[];
    /** What its record says it did, by half hour (0 is 24 hours ago): the day track's words (`ate`, `got_away`...). */
    marks: Array<{id: string; index: number; what: string; at: number | null}>;
    /** The share of the 24 hours awake. */
    awakeShare: number | null;
    /** IOS-PANEL: its day on the 1-9 scale against its kind's ideal cycle and how in sync it was; null for a kind with no cycle (or an older server). */
    sync?: ArkRhythmSync | null;
};

/**
 * IOS-PANEL: `ark-around-me`'s `rhythm.sync` (`ark-around-live.ts` `rhythmSync`): 48 half hours, whole numbers 1-9. `off` are the half hours that broke
 * its rhythm (it got away from a hunter, raised an alarm, was warned, or warned a friend) or did not agree with its kind's line; `score` is the share
 * of its recorded awake half hours that agree (null: asleep all day, or too little recorded).
 */
export type ArkRhythmSync = {
    levels: number[];
    ideal: number[];
    off: number[];
    /** SYNC-SHAPE: its awake half hours with no record: nobody knows their level, so the solid line leaves a gap. */
    unrecorded: number[];
    strikes: number;
    escapes: number;
    alarms: number;
    warned: number;
    awakeSlots: number;
    /** The share of its awake half hours that were not off its rhythm; null when there is nothing to judge (see `reason`). */
    score: number | null;
    /** RHYTHM-HONEST: its hard moments (a fight, an injury, a peril, a contest lost), by what and who it was with, most often first. */
    hard: ArkSyncHard[];
    /** Awake half hours with a recorded act in them: what the score is judged on. */
    recordedSlots: number;
    /** Why there is no score: "asleep" (all day) or "not_enough" (too little recorded to say; the engine records acts, not behaviour). null: scored. */
    reason: "asleep" | "not_enough" | null;
};

/** One hard moment: fight, hurt, hunted, flood, hunger or lost_contest; `name` is the other animal's kind (the server's name for it) when known. */
export type ArkSyncHard = {what: string; count: number; name: string | null};

/** Practise its Power: the owner's practice on this animal, only for the reader's own animal while the server's `step_skill` is on. */
export type ArkAroundStepSkill = {xp: number; hunts: boolean; hunted: boolean};

/** One of its broods as a parent (ids stripped by the server): counts, stages and names only. */
export type ArkAroundBrood = {
    id: string;
    /** carried, egg or young. */
    stage: "carried" | "egg" | "young";
    /** independent, failed, eaten, parent_lost, unsettled, closed; null while it lives. */
    outcome: string | null;
    start: number;
    count: number;
    stageCount: number;
    recruited: number | null;
    laidArkDay: number | null;
    nextArkDay: number | null;
    /** IOS-PANEL: "nest" for those that sit a nest; null from an older server. */
    care: string | null;
    /** IOS-PANEL: its kind's class ("Aves" says chicks); null from an older server. */
    taxonClass: string | null;
    /** Newest first, as the record has them. */
    losses: Array<{cause: string; count: number; stage: string | null; arkDay: number | null; hunter: string | null}>;
};

/** Whose surroundings: the reader's own card (its orders, mentions), or any animal aboard by its id (the public facts only). */
export type ArkAroundSubject = {kind: "capture" | "animal"; id: string};

/** The shared read's key: a card's id and an animal's id never coincide, but the kind is part of it all the same. */
export function arkAroundSubjectKey(subject: ArkAroundSubject, locale = ""): string {
    return `${subject.kind === "animal" ? "a" : "c"}:${subject.id.toLowerCase()}|${locale}`;
}

/**
 * SURVIVAL-ODDS (owner 2026-12-19): one hunter of its kind in its part of the Ark, measured by the server with the hunts' own geometry. It
 * is also a radar dot (`key` is the dot's id in `around.dots`), so the radar, the focus panel's "Dangers nearby" and the survival card say one
 * thing. `ark-around-me`'s `dangers.hunters`, ordered live, can-reach first, then nearest.
 */
export type ArkDangerHunter = {
    /** The radar dot's id ("a7"). */
    id: string;
    speciesProfileId: string | null;
    kindName: string | null;
    distanceM: number;
    bearingDeg: number;
    /** Its hunting reach covers this animal's home (the server's measure). */
    canReach: boolean;
    /** Its chosen hunting spot for the next Ark day is on this animal's home. */
    leaning: boolean;
    /** Due to hunt within the next Ark day. */
    due: boolean;
    /** The hunter of a live peril. */
    live: boolean;
};

/**
 * SURVIVAL-ODDS: the person's own card animal's chance of surviving the next Ark day, now and with a Trial today (the server's own numbers),
 * and every word of it in the person's language. Only sent for the signed-in person's own card.
 */
export type ArkSurvival = {
    /** 0-1. */
    now: number;
    withTrial: number;
    /** A Trial done today would count (none yet today, fewer than three this week). */
    trialCounts: boolean;
    /** How many hunters can reach it. */
    reaching: number;
    title: string;
    /** "About 99.9%". */
    nowText: string;
    /** "About 99.4% with a Trial today"; null when the difference would round away. */
    withTrialText: string | null;
    /** "Saltwater Crocodile can reach it" / "No hunter can reach it today". */
    reachText: string | null;
    /** "A Trial today makes it about 29% harder for a hunter to catch it." / "Today's Trial already counts...". */
    cutText: string | null;
    /** "Do a Trial · 29% safer" / "Do a Trial · +6%" / "Do a Trial". */
    button: string;
    /** How it is worked out (small print). */
    how: string | null;
    /** The person's message the button sends ("Let's do a Trial together, so you're safer on the Ark."). */
    ask: string;
    /** IOS-PANEL: the long view (null from an older server: the lines above are drawn). */
    oldAge?: ArkOldAge | null;
};

/**
 * IOS-PANEL (owner 2026-12-20): the chance it is not taken before its natural end, now and with three Trials a week from today, and the next Ark
 * day's risk as "1 in X". Numbers only: the words are this app's (`oldAge*` match words).
 * SURVIVAL-ALL (owner 2026-12-21): any animal aboard has it, in one of three states: the chance (`chance`), past its kind's longest age
 * (`borrowed`: "Living on borrowed time") or no lifespan on record (`unknown`: "Lifespan not on record yet"). Someone else's animal has no `habit`
 * and no risk (their practice is theirs).
 */
export type ArkOldAge = {
    state: "chance" | "borrowed" | "unknown";
    /** 0-1; only in the `chance` state. */
    now: number | null;
    /** With three Trials a week from today (0-1); only for the person's own animal. */
    habit: number | null;
    /** The next Ark day's risk as "1 in X" (hunters due now), with and without a Trial today; null: under 1 in 2000, or someone else's animal. */
    riskOneIn: number | null;
    trialOneIn: number | null;
    /** Up to two hunters' kinds that can reach it. */
    reachNames: string[];
};

/** The card's colour from its chance: green from 95%, amber from 80%, else red. */
export type ArkSurvivalTone = "good" | "caution" | "bad";
export function arkSurvivalTone(now: number): ArkSurvivalTone {
    return now >= 0.95 ? "good" : now >= 0.8 ? "caution" : "bad";
}

export type ArkAroundRead = {
    asOf: number;
    speciesProfileId: string | null;
    around: ArkAround | null;
    /** Why there is no radar: "kept" (a house, a farm or the zoo) or "no_map". */
    aroundReason: string | null;
    mentionsAllowed: boolean;
    day: ArkDayPlan | null;
    life: ArkLifetime | null;
    /** Its last 24 hours (null from an older server). */
    rhythm: ArkLiveRhythm | null;
    /** Practise its Power (own animal only; null otherwise). */
    stepSkill: ArkAroundStepSkill | null;
    /** Its broods as a parent, the newest two (empty while the server's `broods` is off). */
    broods: ArkAroundBrood[];
    /** The Ark day as of `asOf` (a brood still inside its mother is "Expecting eggs"). */
    arkDay: number | null;
    /**
     * SURVIVAL-ODDS: every hunter of its kind in its part of the Ark (each also a radar dot), measured. Null from an older server (the old
     * danger list from the radar's dots is drawn then); an empty list says no hunter lives near it.
     */
    dangers?: ArkDangerHunter[] | null;
    /** SURVIVAL-ODDS: the person's own card animal's chance of surviving the next Ark day (null otherwise, and from an older server). */
    survival?: ArkSurvival | null;
    /** INJURIES: its open and lately healed injuries (absent: none, or an older server). */
    injuries?: ArkInjuries;
    /** INJURIES: the radar legend's word for a hurt dot, sent alone when the focused animal itself is unhurt (the server's `radar_word`; else `injuries.radarWord`). */
    radarWord?: string;
    /** SURVIVAL-ALL: its chance of reaching old age (or borrowed time, or no lifespan on record), for ANY animal aboard: numbers only for someone else's (their `survival` is then null). Absent: an older server, a kept animal, or the Ark's record was unread. */
    oldAge?: ArkOldAge;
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
        const acts = decodeActs(a.acts);
        dots.push({
            id,
            speciesProfileId: uuid(a.species_profile_id),
            kindName: text(a.kind_name, 80),
            name: text(a.name, 80),
            captureId: uuid(a.capture_id),
            isOwn: a.own === true,
            relation: relation as ArkAroundRelation,
            tie: tie && TIES.has(tie) ? tie as ArkAroundTie : null,
            bond: a.bond === true,
            helpedCount: Math.max(0, whole(a.helped_count) ?? 0),
            distanceM: Math.max(0, distance),
            bearingDeg: bearing,
            withinReach: a.within_reach === true,
            isFar: a.far === true,
            count: Math.max(1, whole(a.count) ?? 1),
            ...(a.hurt === true ? {hurt: true as const} : {}),
            ...(acts ? {acts} : {})
        });
    }
    const trips = decodeTrips(o.trips);
    return {viewM: Math.max(10, view), reachM: Math.max(0, whole(o.reach_m) ?? 0), discM: Math.max(0, whole(o.disc_m) ?? 0), dots, ...(trips.length ? {trips} : {})};
}

function decodeSpot(raw: unknown): ArkAroundSpot | null {
    const o = obj(raw);
    const distance = o ? num(o.distance_m) : null;
    const bearing = o ? num(o.bearing_deg) : null;
    return distance === null || bearing === null ? null : {distanceM: Math.max(0, distance), bearingDeg: bearing};
}

/** `around.trips: [{reason, from: {distance_m, bearing_deg}, to: {…}, at}]`, at most 5; a trip with a broken end is left out. */
export function decodeTrips(raw: unknown): ArkAroundTrip[] {
    if (!Array.isArray(raw)) return [];
    const out: ArkAroundTrip[] = [];
    for (const row of raw.slice(0, 5)) {
        const o = obj(row);
        const from = o ? decodeSpot(o.from) : null;
        const to = o ? decodeSpot(o.to) : null;
        if (!o || !from || !to) continue;
        const why = o.why === "friend" || o.why === "with_friend" ? o.why : null;
        out.push({reason: text(o.reason, 20) ?? "settle", from, to, at: when(o.at), ...(why ? {why} : {})});
    }
    return out;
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
        const how = e ? text(e.how, 12) : null;
        if (e && at !== null && hour !== null && what) {
            events.push({id: `e${index}`, at, hour, what, speciesProfileId: uuid(e.species_profile_id), ...(how && HELP_HOWS.has(how) ? {how: how as ArkHelpHow} : {})});
        }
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
    const barFrom = clamp(from, 0, 1);
    // INJURIES: the likely end's far edge, only when lasting injuries cut it short (and never before its start).
    const end = num(bar?.end);
    const cut = obj(o.cut);
    const lost = cut ? num(cut.lost_real_days) : null;
    const wasFrom = cut ? num(cut.was_from) : null;
    return {
        barNow: clamp(now, 0, 1),
        barFrom,
        leftLow: Math.max(0, low),
        leftHigh: Math.max(low, high),
        ageRealDays: Math.max(0, num(o.age_real_days) ?? 0),
        overdue: o.overdue === true,
        wild: o.wild === true,
        ...(end !== null && end < 1 ? {barEnd: clamp(end, barFrom, 1)} : {}),
        ...(lost !== null && lost > 0 && wasFrom !== null ? {cut: {lostRealDays: lost, wasFrom: clamp(wasFrom, 0, 1)}} : {})
    };
}

const INJURY_BANDS: ReadonlySet<string> = new Set<ArkInjuryBand>(["minor", "serious", "severe"]);
const share01 = (value: unknown): number => clamp(num(value) ?? 0, 0, 1);

/** `injuries` (INJURIES contract, docs/ark/injuries.md): null for an absent or broken block, or one with nothing open and nothing healed. */
export function decodeArkInjuries(raw: unknown): ArkInjuries | null {
    const o = obj(raw);
    if (!o) return null;
    const open: ArkInjury[] = [];
    (Array.isArray(o.open) ? o.open : []).slice(0, 12).forEach((row, index) => {
        const r = obj(row);
        const region = r ? text(r.region, 16) : null;
        const chip = r ? text(r.chip, 80) : null;
        if (!r || !region || !chip) return;
        const band = text(r.band, 12);
        const fx = obj(r.effects);
        const heals = num(r.heals_real_days);
        open.push({
            id: `i${index}`,
            region,
            cause: text(r.cause, 20),
            perm: r.perm === true,
            band: band && INJURY_BANDS.has(band) ? band as ArkInjuryBand : null,
            bySpecies: text(r.by_species, 80),
            byName: text(r.by_name, 80),
            chip,
            line: text(r.line, 160),
            healsRealDays: r.perm === true || heals === null ? null : Math.max(0, heals),
            effects: {pace: share01(fx?.pace), vision: share01(fx?.vision), hunt: share01(fx?.hunt), life: share01(fx?.life)}
        });
    });
    const healed: string[] = [];
    for (const row of Array.isArray(o.healed) ? o.healed : []) {
        const region = text(obj(row)?.region, 16);
        if (region) healed.push(region);
    }
    if (!open.length && !healed.length) return null;
    const now = obj(o.now);
    const support = obj(o.support);
    return {
        title: text(o.title, 60),
        radarWord: text(o.radar_word, 40),
        open,
        healed,
        now: {pace: share01(now?.pace), vision: share01(now?.vision), hunt: share01(now?.hunt), fear: share01(now?.fear)},
        lifeLine: text(o.life_line, 200),
        support: support
            ? {
                can: support.can === true,
                done: support.done === true,
                button: text(support.button, 60),
                doneText: text(support.done_text, 160),
                note: text(support.note, 200),
                effect: text(support.effect, 120),
                healsNow: text(support.heals_now, 120),
                careLine: text(support.care_line, 80),
                restLine: text(support.rest_line, 80),
                trialNote: text(support.trial_note, 200)
            }
            : null
    };
}

function decodeRhythm(raw: unknown): ArkLiveRhythm | null {
    const o = obj(raw);
    const from = o ? when(o.from) : null;
    const to = o ? when(o.to) : null;
    if (!o || from === null || to === null || to <= from || !Array.isArray(o.points) || o.points.length < 2) return null;
    const points = o.points.map((value) => clamp(num(value) ?? 0, 0, 1));
    const asleepRaw = Array.isArray(o.asleep) ? o.asleep : [];
    const asleep = asleepRaw.length === points.length ? asleepRaw.map((value) => clamp(num(value) ?? 0, 0, 1)) : [];
    const marks: ArkLiveRhythm["marks"] = [];
    (Array.isArray(o.marks) ? o.marks : []).forEach((row, offset) => {
        const m = obj(row);
        const index = m ? whole(m.i) : null;
        const what = m ? text(m.what, 40) : null;
        if (m && index !== null && index >= 0 && index < points.length && what) marks.push({id: `m${offset}`, index, what, at: when(m.at)});
    });
    const share = num(o.awake_share);
    return {from, to, points, asleep, marks, awakeShare: share === null ? null : clamp(share, 0, 1), sync: decodeRhythmSync(o.sync, points.length)};
}

/** `rhythm.sync`: null unless both series are one value per half hour (an older or broken server draws the old chart). Levels are held to 1-9. */
export function decodeRhythmSync(raw: unknown, slots: number): ArkRhythmSync | null {
    const o = obj(raw);
    if (!o) return null;
    const series = (value: unknown): number[] | null => (Array.isArray(value) && value.length === slots ? value.map((item) => clamp(whole(item) ?? 1, 1, 9)) : null);
    const levels = series(o.levels);
    const ideal = series(o.ideal);
    if (!levels || !ideal) return null;
    const counts = obj(o.counts);
    const count = (key: string) => Math.max(0, whole(counts?.[key]) ?? 0);
    const indexes = (value: unknown): number[] => Array.from(new Set((Array.isArray(value) ? value : []).map(whole).filter((index): index is number => index !== null && index >= 0 && index < slots))).sort((a, b) => a - b);
    const off = indexes(o.off);
    const score = num(o.score);
    return {
        levels,
        ideal,
        off,
        unrecorded: indexes(o.unrecorded),
        strikes: count("strike"),
        escapes: count("escape"),
        alarms: count("alarm"),
        warned: count("warn"),
        awakeSlots: Math.max(0, whole(o.awake_slots) ?? 0),
        score: score === null ? null : clamp(score, 0, 1),
        hard: (Array.isArray(o.hard) ? o.hard : []).flatMap((row): ArkSyncHard[] => {
            const h = obj(row);
            const what = h ? text(h.what, 20) : null;
            return h && what ? [{what, count: Math.max(1, whole(h.count) ?? 1), name: text(h.name, 60)}] : [];
        }),
        recordedSlots: Math.max(0, whole(o.recorded_slots) ?? 0),
        reason: o.reason === "asleep" || o.reason === "not_enough" ? o.reason : null
    };
}

function decodeStepSkill(raw: unknown): ArkAroundStepSkill | null {
    const o = obj(raw);
    if (!o) return null;
    const xp = num(o.xp) ?? 0;
    return {xp: Math.max(0, xp), hunts: o.hunts === true, hunted: o.hunted === true};
}

const BROOD_STAGES: ReadonlySet<string> = new Set(["carried", "egg", "young"]);

function decodeBroods(raw: unknown): ArkAroundBrood[] {
    const out: ArkAroundBrood[] = [];
    (Array.isArray(raw) ? raw : []).forEach((row, index) => {
        const o = obj(row);
        const stage = o ? text(o.stage, 12) : null;
        const outcome = o ? text(o.outcome, 20) : null;
        const start = o ? whole(o.start) : null;
        if (!o || !stage || (!BROOD_STAGES.has(stage) && !outcome) || start === null || start < 0 || start > 2_000_000) return;
        const losses: ArkAroundBrood["losses"] = [];
        for (const item of Array.isArray(o.losses) ? o.losses : []) {
            const l = obj(item);
            const cause = l ? text(l.cause, 20) : null;
            const n = l ? whole(l.count) : null;
            if (!l || !cause || n === null || n <= 0) continue;
            losses.push({cause, count: n, stage: text(l.stage, 8), arkDay: num(l.ark_day), hunter: text(obj(l.hunter)?.name, 80)});
        }
        out.push({
            id: `b${index}`,
            stage: (BROOD_STAGES.has(stage) ? stage : "young") as ArkAroundBrood["stage"],
            outcome,
            start,
            count: Math.max(0, whole(o.count) ?? start),
            stageCount: Math.max(0, whole(o.stage_count) ?? start),
            recruited: whole(o.recruited),
            laidArkDay: num(o.laid_ark_day),
            nextArkDay: num(o.next_ark_day),
            care: text(o.care, 12),
            taxonClass: text(o.taxon_class, 24),
            losses
        });
    });
    return out.slice(0, 2);
}

/** `dangers: {hunters: [...]}`: null when the server sent none (an older one); a hunter with no key or distance is left out. */
export function decodeArkDangers(raw: unknown): ArkDangerHunter[] | null {
    const hunters = obj(raw)?.hunters;
    if (!Array.isArray(hunters)) return null;
    const out: ArkDangerHunter[] = [];
    for (const row of hunters) {
        const h = obj(row);
        const id = h ? text(h.key, 24) : null;
        const distance = h ? whole(h.distance_m) : null;
        if (!h || !id || distance === null) continue;
        out.push({
            id,
            speciesProfileId: uuid(h.species_profile_id),
            kindName: text(h.kind_name, 80),
            distanceM: Math.max(0, distance),
            bearingDeg: num(h.bearing_deg) ?? 0,
            canReach: h.can_reach === true,
            leaning: h.leaning === true,
            due: h.due === true,
            live: h.live === true
        });
    }
    return out;
}

const phrase = (value: unknown, max = 400): string | null => text(value, max);

/** `survival`: null unless it holds its numbers and the words the card cannot do without (title, now, button and the message the button sends). */
export function decodeArkSurvival(raw: unknown): ArkSurvival | null {
    const o = obj(raw);
    const t = o ? obj(o.text) : null;
    const now = o ? num(o.now) : null;
    if (!o || !t || now === null) return null;
    const title = phrase(t.title);
    const nowText = phrase(t.now);
    const button = phrase(t.button);
    const ask = phrase(t.ask, 600);
    if (!title || !nowText || !button || !ask) return null;
    return {
        now: clamp(now, 0, 1),
        withTrial: clamp(num(o.with_trial) ?? now, 0, 1),
        trialCounts: o.trial_counts === true,
        reaching: Math.max(0, whole(o.reaching) ?? 0),
        title,
        nowText,
        withTrialText: phrase(t.with_trial),
        reachText: phrase(t.reach),
        cutText: phrase(t.cut, 600),
        button,
        how: phrase(t.how, 800),
        ask,
        ...withOldAge(decodeArkOldAge(o.old_age))
    };
}

const withOldAge = (oldAge: ArkOldAge | null): {oldAge?: ArkOldAge} => (oldAge ? {oldAge} : {});

/**
 * `survival.old_age`: `{borrowed: true}` / `{unknown: true}`, else null unless it holds its chance (someone else's animal has no `habit`); the
 * "1 in X" counts only from 2 up (the server sends null under 1 in 2000).
 */
export function decodeArkOldAge(raw: unknown): ArkOldAge | null {
    const o = obj(raw);
    if (!o) return null;
    const oneIn = (value: unknown): number | null => {
        const n = whole(value);
        return n !== null && n >= 2 ? n : null;
    };
    const names = (Array.isArray(o.reach_names) ? o.reach_names : []).map((name) => text(name, 80)).filter((name): name is string => name !== null);
    const rest = {riskOneIn: oneIn(o.risk_one_in), trialOneIn: oneIn(o.trial_one_in), reachNames: names.slice(0, 2)};
    if (o.borrowed === true) return {state: "borrowed", now: null, habit: null, ...rest};
    if (o.unknown === true) return {state: "unknown", now: null, habit: null, ...rest};
    const now = num(o.now);
    if (now === null) return null;
    const habit = num(o.habit);
    return {state: "chance", now: clamp(now, 0, 1), habit: habit === null ? null : clamp(habit, 0, 1), ...rest};
}

const withOldAgeRead = (oldAge: ArkOldAge | null): {oldAge?: ArkOldAge} => (oldAge ? {oldAge} : {});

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
        life: decodeLife(root.life),
        rhythm: decodeRhythm(root.rhythm),
        stepSkill: decodeStepSkill(root.step_skill),
        broods: decodeBroods(root.broods),
        arkDay: num(root.ark_day),
        dangers: decodeArkDangers(root.dangers),
        survival: decodeArkSurvival(root.survival),
        ...withInjuries(decodeArkInjuries(root.injuries)),
        ...withOldAgeRead(decodeArkOldAge(obj(root.survival)?.old_age)),
        ...(text(root.radar_word, 40) ? {radarWord: text(root.radar_word, 40) as string} : {})
    };
}

const withInjuries = (injuries: ArkInjuries | null): {injuries?: ArkInjuries} => (injuries ? {injuries} : {});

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

/**
 * SURVIVAL-ODDS: the server's one danger list as rows for the focus panel: each hunter with its radar dot (found by key; one the radar does
 * not hold is left out), in the server's order (live, can-reach first, then nearest), at most `limit`.
 */
export function arkAroundDangerRows(hunters: readonly ArkDangerHunter[], dots: readonly ArkAroundDot[], limit = 4): Array<{hunter: ArkDangerHunter; dot: ArkAroundDot}> {
    const byId = new Map(dots.map((dot) => [dot.id, dot] as const));
    const rows: Array<{hunter: ArkDangerHunter; dot: ArkAroundDot}> = [];
    for (const hunter of hunters) {
        const dot = byId.get(hunter.id);
        if (dot) rows.push({hunter, dot});
        if (rows.length >= limit) break;
    }
    return rows;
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

/**
 * INJURIES: the life bar's two end stretches, as shares of its longest life: the likely end (striped, `from` to its end) and, with
 * lasting injuries, the part they took (from the likely end's new edge to the bar's end, hatched grey). Without `barEnd`: as before.
 */
export function arkLifeSegments(life: Pick<ArkLifetime, "barFrom" | "barEnd">): {likely: {from: number; to: number}; taken: {from: number; to: number} | null} {
    const from = clamp(life.barFrom, 0, 1);
    const end = life.barEnd === undefined ? 1 : clamp(life.barEnd, from, 1);
    return {likely: {from, to: end}, taken: end < 1 ? {from: end, to: 1} : null};
}

/** INJURIES: the chip's tone: a healing one amber, a lasting one red. */
export function arkInjuryTone(injury: Pick<ArkInjury, "perm">): "healing" | "lasting" {
    return injury.perm ? "lasting" : "healing";
}

/** INJURIES: "Look after it" is offered (its own card, an open temporary injury, not yet today, and the server has the button's words). */
export function arkInjuryCanSupport(injuries: Pick<ArkInjuries, "support"> | null | undefined): boolean {
    return Boolean(injuries?.support?.can && !injuries.support.done && injuries.support.button);
}

/** INJURIES: `ark_injury_support_v1`'s answer: `{ok: true, new}`, or `{ok: false, code}` (not_yours, nothing_to_heal, age); anything else a failure. */
export function decodeArkInjurySupport(raw: unknown): {ok: boolean; code: string | null} {
    const o = obj(raw);
    if (!o) return {ok: false, code: null};
    return o.ok === true ? {ok: true, code: null} : {ok: false, code: text(o.code, 40)};
}

/**
 * CHAT-ARK-MEMORY phase 2: `ark-injury-care`'s answer (iOS `ArkInjuryCareWire`): `{ok: true, new, effect, heals_now, care_line, rest_line, resting_text}`,
 * or `{ok: false, code}` (age, not_yours, nothing_to_heal, not_signed_in). Each of the words is optional (an older server sends none).
 */
export type ArkInjuryCare = {
    ok: boolean;
    code: string | null;
    isNew: boolean;
    /** This tap's effect ("Heals in about 9 hours → about 5 hours"). */
    effect: string | null;
    /** "Now heals in about 5 hours". */
    healsNow: string | null;
    careLine: string | null;
    restLine: string | null;
    /** "It's lying down to rest": null when no rest order went, or it said no. */
    restingText: string | null;
};

export function decodeArkInjuryCare(raw: unknown): ArkInjuryCare | null {
    const o = obj(raw);
    if (!o) return null;
    if (o.ok !== true) {
        const code = text(o.code, 40);
        return code ? {ok: false, code, isNew: false, effect: null, healsNow: null, careLine: null, restLine: null, restingText: null} : null;
    }
    return {
        ok: true,
        code: null,
        isNew: o.new === true,
        effect: text(o.effect, 120),
        healsNow: text(o.heals_now, 120),
        careLine: text(o.care_line, 80),
        restLine: text(o.rest_line, 80),
        restingText: text(o.resting_text, 80)
    };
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

// -- Its last 24 hours (the live rhythm) --------------------------------------------------------------------------------------

/** The live rhythm's drawing in a width x height box: its line, its sleep columns, its record's moments and where "now" is. */
export function arkLiveRhythmGeometry(rhythm: Pick<ArkLiveRhythm, "points" | "asleep" | "marks">, width: number, height: number): {
    slot: number;
    line: Array<{x: number; y: number}>;
    sleep: Array<{x: number; y: number; width: number; height: number}>;
    marks: Array<{id: string; what: string; x: number; y: number}>;
    nowX: number;
} {
    const n = rhythm.points.length;
    const slot = n > 0 ? width / n : 0;
    // 0 at the foot (asleep), 1 at the top, with three pixels of room at both ends.
    const at = (index: number) => ({x: (index + 0.5) * slot, y: height - 3 - (height - 6) * clamp(rhythm.points[index] ?? 0, 0, 1)});
    const line = rhythm.points.map((_, index) => at(index));
    const sleep: Array<{x: number; y: number; width: number; height: number}> = [];
    rhythm.asleep.forEach((share, index) => {
        if (share > 0.02) sleep.push({x: index * slot, y: height * (1 - share), width: slot + 0.5, height: height * share});
    });
    const marks = rhythm.marks.filter((mark) => mark.index >= 0 && mark.index < n).map((mark) => ({id: mark.id, what: mark.what, ...at(mark.index)}));
    return {slot, line, sleep, marks, nowX: width - 0.5};
}

/** Asleep through the whole day (dormant, lying up, or its clock): the line is flat. */
export function arkLiveRhythmAsleepAllDay(rhythm: Pick<ArkLiveRhythm, "points">): boolean {
    return !rhythm.points.some((value) => value > 0.001);
}

/** A System Dynamics waveform's path, drawn in a width x height box from its own `0 0 100 50` one (a scale, not a clock). */
export function arkWaveformTransform(width: number, height: number): string {
    return `scale(${width / 100} ${height / 50})`;
}

// -- Its broods ---------------------------------------------------------------------------------------------------------------

/** A brood as the around read tells it (no ids), in the shape the card's own brood line works from (`lib/ark-broods.ts`). */
export function arkAroundBroodAsBrood(brood: ArkAroundBrood, nowIso = new Date(0).toISOString()): ArkBrood {
    return {
        id: brood.id,
        kind: "",
        species_profile_id: "",
        name: "",
        model_slug: "",
        parents: [],
        carer: null,
        care: brood.care === "nest" || brood.care === "follow" || brood.care === "carry" || brood.care === "guard" ? brood.care : "none",
        hold: null,
        way: null,
        way_detail: null,
        stage: brood.stage,
        count: brood.count,
        start: brood.start,
        stage_count: brood.stageCount,
        taken: 0,
        lost: 0,
        recruited: brood.recruited,
        unsettled: null,
        unguarded: false,
        laid_ark_day: brood.laidArkDay,
        stage_ark_day: null,
        next_ark_day: brood.nextArkDay,
        island: null,
        zone: "",
        nest: null,
        young_mass_g: null,
        losses: brood.losses.map((loss, index) => ({
            id: `${brood.id}:l${index}`,
            at: nowIso,
            atMs: Date.parse(nowIso),
            ark_day: loss.arkDay,
            cause: loss.cause as ArkBrood["losses"][number]["cause"],
            count: loss.count,
            left: 0,
            stage: loss.stage === "carried" || loss.stage === "egg" || loss.stage === "young" ? loss.stage : null,
            hunter: loss.hunter ? {id: "", species_profile_id: "", name: loss.hunter, model_slug: ""} : null,
            encounter: null
        })),
        outcome: brood.outcome as ArkBrood["outcome"],
        ended_ark_day: null
    };
}
