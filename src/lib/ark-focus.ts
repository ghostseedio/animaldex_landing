/**
 * The Ark's focus panel on the web (the web-match pass, 2026-12-19; iOS ArkFocusPanel / ArkFocusReads, owner: "when I click the Ark CTA from an
 * animal card or chat, shouldn't the Ark interface prioritise info about that specific animal? Its life so far in the Ark, dangers nearby, its
 * goals, its progress, condition, how effective its lesson is, its frequency alignment"). Pure rules and decoders, no React and no words:
 * the sections' order, which of its condition bands says "Working", the sample-day rhythm of its kind (`/api/ark/sd-day`) and the small bus a section's buttons use to hand an order, an idea or a mention to the chat. Every read is optional:
 * an older server, a refusal or a failure draws nothing of that section.
 */

import type {ArkAroundMentionRequest, ArkDayOrder, ArkDayPlan} from "@/lib/ark-around-me";

export type ArkFocusBand = "ordinary" | "good" | "prime";

/**
 * The sections, top to bottom, as iOS's panel draws them (FOCUS-GAPS order; SURVIVAL-ODDS first: its own animal's chance of surviving the next
 * Ark day and "Do a Trial"): a rarity note, Right now (with its lives), dangers, the radar,
 * its own animal's friends who can carry a note (ANIMAL-POST), its goals, its lesson, its rhythm, its day, then care from visitors, its brood, life so far and how it came aboard, overheard lines, its life.
 * Every animal's panel has them all; each draws nothing until its read has something true to say (someone else's animal has no orders, so its
 * goals are only when it hunts; its owner's reads, such as its lives and its needs, are the owner's own).
 */
export const ARK_FOCUS_SECTIONS = ["survival", "rarity", "rightNow", "injuries", "dangers", "peril", "post", "around", "goals", "lesson", "rhythm", "day", "care", "brood", "lifeSoFar", "origin", "overheard", "life"] as const;
export type ArkFocusSection = (typeof ARK_FOCUS_SECTIONS)[number];

export function arkFocusBand(value: unknown): ArkFocusBand | null {
    return value === "ordinary" || value === "good" || value === "prime" ? value : null;
}

/** How well its lesson works for it: prime is working, good partly, ordinary not yet (the web card's tick says it the same way). */
export function arkFocusEffect(band: ArkFocusBand): "working" | "partly" | "notYet" {
    return band === "prime" ? "working" : band === "good" ? "partly" : "notYet";
}

export type ArkFocusCondition = "well_fed" | "hungry" | "old";
export function arkFocusCondition(value: unknown): ArkFocusCondition | null {
    return value === "well_fed" || value === "hungry" || value === "old" ? value : null;
}

// -- The panel's heights ----------------------------------------------------------------------------------------------------

/** Put away (a small pill brings it back), a peek (who it is and what to do), half, and nearly the whole Ark. */
export type ArkFocusDetent = "hidden" | "peek" | "half" | "full";

/** One step up or down the heights: a tap on the handle goes up from the peek and down from anywhere else. */
export function arkFocusStep(detent: ArkFocusDetent, up: boolean): ArkFocusDetent {
    if (detent === "peek" && up) return "half";
    if (detent === "half" && up) return "full";
    if (detent === "full" && !up) return "half";
    if ((detent === "half" && !up) || (detent === "full" && up)) return "peek";
    return "half";
}

/** What a tap on the handle does: up from the peek, down from half and full. */
export function arkFocusTap(detent: ArkFocusDetent): ArkFocusDetent {
    return arkFocusStep(detent, detent === "peek");
}

/**
 * The line under its name: whose it is ("Yours", or "By @ada" for someone else's animal), its kind (when it has its own name), what it is doing now
 * and its condition, as far as known. IOS-PANEL: the same for any animal paged to with the chevrons (someone else's too).
 */
export function arkFocusSubtitle(parts: {owner?: string | null; name: string; kind: string; activity?: string | null; band?: string | null}): string {
    const out: string[] = [];
    if (parts.owner) out.push(parts.owner);
    if (parts.kind && parts.kind.toLowerCase() !== parts.name.toLowerCase()) out.push(parts.kind);
    if (parts.activity) out.push(parts.activity);
    if (parts.band) out.push(parts.band);
    return out.join(" \u00b7 ");
}

// -- Its rhythm: its kind's sample day against its System Dynamics (`/api/ark/sd-day`) -----------------------------------------

export type ArkFocusRhythmState = "in" | "slightly" | "out";
const RHYTHM_RANK: Record<ArkFocusRhythmState, number> = {in: 0, slightly: 1, out: 2};

export function arkFocusRhythmRank(state: ArkFocusRhythmState): number {
    return RHYTHM_RANK[state];
}

export type ArkFocusRhythmDay = {state: ArkFocusRhythmState; score: number; /** How busy over a day, hour by hour (0-1). */ line: number[]};
export type ArkFocusRhythm = {
    /** LOW, MID or HIGH: its System Dynamics tempo. */
    tempo: "LOW" | "MID" | "HIGH" | null;
    /** Kept well (a Trial that works keeps it prime). */
    kept: ArkFocusRhythmDay;
    /** Kept ordinarily (no Trial lately); null when the table has none. */
    ordinary: ArkFocusRhythmDay | null;
};

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null);

function rhythmDay(value: unknown): ArkFocusRhythmDay | null {
    const o = record(value);
    const state = o?.state;
    const line = o && Array.isArray(o.line) ? o.line.filter((n): n is number => typeof n === "number" && Number.isFinite(n)).map((n) => Math.min(1, Math.max(0, n))) : [];
    if (!o || (state !== "in" && state !== "slightly" && state !== "out") || line.length === 0) return null;
    return {state, score: typeof o.score === "number" && Number.isFinite(o.score) ? o.score : 0, line};
}

/** `/api/ark/sd-day`'s answer (`{day: {state, score, line, tempo, ordinary?}}`), or null. */
export function decodeArkFocusRhythm(body: unknown): ArkFocusRhythm | null {
    const day = record(record(body)?.day);
    const kept = rhythmDay(day);
    if (!day || !kept) return null;
    const tempo = typeof day.tempo === "string" ? day.tempo.toUpperCase() : "";
    return {tempo: tempo === "LOW" || tempo === "MID" || tempo === "HIGH" ? tempo : null, kept, ordinary: rhythmDay(day.ordinary)};
}

/** The day in its own condition: prime and good are kept well, ordinary is not. */
export function arkFocusRhythmDayFor(rhythm: ArkFocusRhythm, band: ArkFocusBand | null): ArkFocusRhythmDay {
    return band === "ordinary" ? rhythm.ordinary ?? rhythm.kept : rhythm.kept;
}

/** Whether to say "kept well" beside it and, when it is worse, that a Trial that works brings it back. */
export function arkFocusRhythmKept(rhythm: ArkFocusRhythm, band: ArkFocusBand | null): {showsKept: boolean; trialBringsBack: boolean} {
    const showsKept = band === "ordinary" && rhythm.ordinary !== null;
    const day = arkFocusRhythmDayFor(rhythm, band);
    return {showsKept, trialBringsBack: showsKept && arkFocusRhythmRank(rhythm.kept.state) < arkFocusRhythmRank(day.state)};
}

// -- Its goals --------------------------------------------------------------------------------------------------------------

/** What it has been asked to do today and has not finished: its open orders. */
export function arkFocusOpenOrders(day: Pick<ArkDayPlan, "orders"> | null | undefined): ArkDayOrder[] {
    return (day?.orders ?? []).filter((order) => order.state === "open");
}

/** When it will hunt: "due" (hunting while awake), at a time, or nothing known. */
export function arkFocusHunt(day: Pick<ArkDayPlan, "huntDue" | "huntAt"> | null | undefined): {kind: "due"} | {kind: "at"; at: number} | null {
    if (!day) return null;
    if (day.huntDue) return {kind: "due"};
    return day.huntAt !== null ? {kind: "at", at: day.huntAt} : null;
}

/** One of the server's order ideas (`ark-order-hints`, through `/api/ask/order-hints` and `lib/ark-order-hints.ts`): its words are what a tap hands to the chat. */
export type ArkFocusIdea = {id: string; text: string};

// -- Handing an order, an idea or a mention to the chat ----------------------------------------------------------------------

/**
 * What a section's button asks the chat to do. Nothing is sent without a tap, and the chat decides how (a draft in its message bar, or sent
 * as the person's own message through the normal Orders flow): `order` opens the bar for an order, `talk` brings the chat forward, `idea` is the server's words for one,
 * `mention` is a radar dot or a danger ("Make friends" / "Run away"). Each carries the card it is for; a chat answers only for its own.
 */
export type ArkChatRequest =
    | {kind: "order"; captureId: string}
    /** Bring the chat forward (Practise it: a Trial is taken in its chat). */
    | {kind: "talk"; captureId: string}
    | {kind: "idea"; captureId: string; text: string}
    /** SURVIVAL-ODDS: "Do a Trial": send these words as the person's own message in its chat (the server's "Let's do a Trial together..."). */
    | {kind: "send"; captureId: string; text: string}
    | {kind: "mention"; captureId: string; mention: ArkAroundMentionRequest};

type Listener = (request: ArkChatRequest) => boolean | void;
const listeners = new Set<Listener>();
const watchers = new Set<() => void>();

/** A chat that can take requests listens here; it returns true when the request was for it. Returns the way to stop. */
export function onArkChatRequest(listener: Listener): () => void {
    listeners.add(listener);
    for (const watcher of watchers) watcher();
    return () => {
        listeners.delete(listener);
        for (const watcher of watchers) watcher();
    };
}

/** Tells the chat. True when a chat took it (the panel then steps aside on a phone, where it covers the chat). */
export function emitArkChatRequest(request: ArkChatRequest): boolean {
    let taken = false;
    for (const listener of [...listeners]) {
        try {
            if (listener(request) === true) taken = true;
        } catch {
            // A listener's trouble is its own.
        }
    }
    return taken;
}

/** Whether a chat is listening now (a section offers its order buttons only then: nothing that cannot work). */
export function arkChatRequestsAccepted(): boolean {
    return listeners.size > 0;
}

/** For `useSyncExternalStore`: told when a chat starts or stops listening. */
export function watchArkChatRequests(watcher: () => void): () => void {
    watchers.add(watcher);
    return () => {
        watchers.delete(watcher);
    };
}
