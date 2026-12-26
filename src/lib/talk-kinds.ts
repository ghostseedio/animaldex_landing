/**
 * TALK-WEB (2026-12-25): the chat with one's own animal is for two things, learning its lesson and guiding it on the Ark, and shows so.
 * What the server's `ark-order-hints` answers when it is asked with `talk: true` (through `/api/ask/order-hints`): the ideas of both kinds
 * the person could say next. Behind the switch `talk_two_kinds`; with it off, unknown, or an answer without `talk: true`, the chat is the
 * one it was (`ark-order-hints.ts`). Pure: the decode and the rules only (no UI, no network).
 */

import type {AskNext, AskNextType} from "@/lib/ask-animaldex/next-chip";

/** Lesson: orange. Ark: the quiet look the order ideas have. Never told apart by colour alone: each has its sign and its word. */
export type TalkKind = "lesson" | "ark";

export type TalkIdea = {
    id: string;
    kind: TalkKind;
    /** In the reader's language; what a tap sends as the person's own message. */
    text: string;
    /** An order's act as the server gave it, sent with its words (`order_act`). Without one the words are a plain message. */
    act?: string;
};

/** How far its lesson is: five parts, each done or not. */
export type TalkLesson = {parts: boolean[]; done: number; of: number; mastered: boolean};

/** How it is doing on the Ark, in words of its own here; `gone` and `not_aboard` have none, and draw no line. */
export const TALK_ARK_STATES = ["weak", "growing", "strong", "own", "safe"] as const;
export type TalkArkState = typeof TALK_ARK_STATES[number];
export type TalkArk = {state: TalkArkState; /** One sentence, in the reader's language; empty when there is none. */ text: string};

export type TalkRead = {
    lesson: TalkLesson | null;
    /** Null for a state this page has no words for. */
    ark: TalkArk | null;
    ideas: TalkIdea[];
};

export const TALK_IDEAS_MOST = 4;
export const TALK_IDEAS_MOST_OF_A_KIND = 2;
/** An idea longer than this is not one a person would say to an animal: it is dropped. */
export const TALK_IDEA_LONGEST = 80;

/** English, the source and the fallback key by key (`companions.ark.talk` in the locale files). */
export const TALK_KINDS_WORDS_EN = {
    /** Read before an idea's words by a screen reader, where the eye has the sign: "Lesson: Quiz me". */
    lesson: "Lesson",
    ark: "Ark",
    /** The status, line one: "Its lesson", five dots, "1 of 5" (all done: "Mastered"). */
    itsLesson: "Its lesson",
    partsDone: "{done} of {total}",
    mastered: "Mastered",
    /** The status, line two. */
    arkWeak: "Weak on the Ark",
    arkGrowing: "Growing on the Ark",
    arkStrong: "Strong on the Ark",
    arkOwn: "On its own",
    arkSafe: "Safe",
    /** The chat's menu, first row. */
    seeCard: "See its card",
    /** The empty message field: it names neither kind, because the chat is for both. */
    message: "Message {name}…"
};
export type TalkKindsWords = typeof TALK_KINDS_WORDS_EN;

function row(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function trimmed(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

function decodeIdeas(raw: unknown): TalkIdea[] {
    const seen = new Set<string>();
    const kinds: Record<TalkKind, TalkIdea[]> = {lesson: [], ark: []};
    for (const item of Array.isArray(raw) ? raw : []) {
        const entry = row(item);
        const kind = entry?.kind;
        // A kind this page does not know has no sign and no colour here: it is not drawn.
        if (!entry || (kind !== "lesson" && kind !== "ark")) continue;
        const text = trimmed(entry.text);
        if (!text || Array.from(text).length > TALK_IDEA_LONGEST || text.includes("\n") || seen.has(text) || kinds[kind].length >= TALK_IDEAS_MOST_OF_A_KIND) continue;
        seen.add(text);
        const act = trimmed(entry.act);
        kinds[kind].push({id: trimmed(entry.id) || kind, kind, text, ...(act ? {act} : {})});
    }
    return [...kinds.lesson, ...kinds.ark];
}

function decodeLesson(raw: unknown): TalkLesson | null {
    const lesson = row(raw);
    const parts = (Array.isArray(lesson?.parts) ? lesson?.parts as unknown[] : []).map((part) => row(part)?.done === true || part === true).slice(0, 8);
    if (!lesson || parts.length === 0) return null;
    const done = parts.filter(Boolean).length;
    return {parts, done, of: parts.length, mastered: lesson.mastered === true || done === parts.length};
}

function decodeArk(raw: unknown): TalkArk | null {
    const ark = row(raw);
    const state = TALK_ARK_STATES.find((known) => known === ark?.state);
    const text = trimmed(ark?.text);
    return state ? {state, text: text.replace(/\s+/g, " ")} : null;
}

/** The answer as the chat draws it; null unless the server said both `ok` and `talk`: then the chat stays as it was. */
export function decodeTalkRead(raw: unknown): TalkRead | null {
    const answer = row(raw);
    if (!answer || answer.ok !== true || answer.talk !== true) return null;
    return {lesson: decodeLesson(answer.lesson), ark: decodeArk(answer.ark), ideas: decodeIdeas(answer.ideas)};
}

/** Which kind a reply's own next chip is of; null for the ones that keep their plain look (ask, catch). */
export function talkKindOfNext(type: AskNextType): TalkKind | null {
    switch (type) {
        case "training":
        case "trial":
        case "lesson":
        case "domain":
        case "chart":
            return "lesson";
        case "order":
        case "see":
        case "ark":
            return "ark";
        default:
            return null;
    }
}

/**
 * "I did it": a tap opens the report on the open Trial. Never sent as words: with nothing beside them they can mean anything, and the
 * check for an emergency has answered them with a helpline (26 December 2026).
 */
export function isTalkReport(idea: Pick<TalkIdea, "id">): boolean {
    return idea.id === "lesson.did_it";
}

/** The ideas that lead somewhere now: the one that reports on a Trial only while the page knows which Trial is open. */
export function talkOfferable(ideas: readonly TalkIdea[], hasOpenStep: boolean): readonly TalkIdea[] {
    return hasOpenStep ? ideas : ideas.filter((idea) => !isTalkReport(idea));
}

export type TalkRowItem = {kind: TalkKind; idea: TalkIdea} | {kind: TalkKind; next: AskNext};

/**
 * The row as drawn: lesson first, then the Ark. A reply that offers something of its own hides the ideas of the same kind and no others;
 * its next chip stands where they were.
 */
export function talkRow(ideas: readonly TalkIdea[], next: AskNext | null | undefined, offered: readonly TalkKind[] = []): TalkRowItem[] {
    const nextKind = next ? talkKindOfNext(next.type) : null;
    return (["lesson", "ark"] as const).flatMap((kind): TalkRowItem[] => {
        if (next && nextKind === kind) return [{kind, next}];
        if (offered.includes(kind)) return [];
        return ideas.filter((idea) => idea.kind === kind).map((idea) => ({kind, idea}));
    });
}

/** A read older than this is made again when an answer ends. */
export const TALK_READ_KEEPS_MS = 2 * 60_000;

/** Whether an answer that has just ended calls for a new read: a part of the lesson done, a Trial taken, an order given, or the last read is old. */
export function talkReadDue(state: {partDone: boolean; trialTaken: boolean; orderGiven: boolean; readAt: number | null; now: number}): boolean {
    return state.partDone || state.trialTaken || state.orderGiven || state.readAt === null || state.now - state.readAt > TALK_READ_KEEPS_MS;
}

/** The status as it stood at one point of the conversation. */
export type TalkStatusAt = {at: number; lesson: TalkLesson | null; ark: TalkArk | null};

/** The statuses to draw after a new read: the first one, and one more each time a part of the lesson was done since the last. */
export function talkStatusesAfter(shown: readonly TalkStatusAt[], read: TalkRead, at: number): readonly TalkStatusAt[] {
    const last = shown[shown.length - 1];
    if (last && !((read.lesson?.done ?? 0) > (last.lesson?.done ?? 0) || (read.lesson?.mastered && !last.lesson?.mastered))) return shown;
    return [...shown, {at, lesson: read.lesson, ark: read.ark}];
}

/**
 * Where each stands: before the message with this index, or at the end (the number of messages). The first is after what was written before
 * the chat opened; a later one after what had been said when the part was done. Two at one place: the newer one alone.
 */
export function talkStatusPlaces(shown: readonly TalkStatusAt[], messages: readonly {createdAt: string}[]): ReadonlyMap<number, TalkStatusAt> {
    const places = new Map<number, TalkStatusAt>();
    for (const status of shown) {
        let index = messages.length;
        while (index > 0 && !(Date.parse(messages[index - 1].createdAt) < status.at)) index -= 1;
        places.set(index, status);
    }
    return places;
}

/** The fixed reply to an emergency always names this directory (`crisis-helplines.ts`): known by it after a reload, on any device. */
const HELP_DIRECTORY = "findahelpline.com";

type LastMessage = {role: string; status: string; text: string; atOnce?: boolean; warmup?: unknown};

/**
 * Whether the ideas are there now. `shown`: it is the person's turn. `held`: they are typing, so the ideas are out of sight and out of
 * reach but keep their place, and nothing moves. `none`: not their turn, or not a moment for ideas.
 */
export function talkIdeasMode(state: {
    /** The newest message; null in a chat with nothing in it yet. */
    last: LastMessage | null;
    /** A hello is on its way. */
    awaitingHello: boolean;
    /** An answer is on its way, or still being written out. */
    talking: boolean;
    /** An answer is being read aloud, or is about to be. */
    readAloud: boolean;
    typing: boolean;
    asleep: boolean;
    gone: boolean;
    /** The bar is taken by something else: a call, a report, the day's limit, an edit, a debate being set up. */
    busy: boolean;
}): "none" | "held" | "shown" {
    if (state.awaitingHello || state.talking || state.readAloud || state.asleep || state.gone || state.busy) return "none";
    const last = state.last;
    if (last) {
        if (last.role !== "assistant" || last.status !== "complete" || last.warmup) return "none";
        if (last.atOnce || last.text.includes(HELP_DIRECTORY)) return "none";
    }
    return state.typing ? "held" : "shown";
}

/** A chat opened again this soon after an answer is still the same visit. */
const SAME_VISIT_MS = 30 * 60_000;

/** Whether no ideas stand under the newest message: the server said so with it (`quiet`), in this visit or shortly before it. */
export function talkQuiet(last: {quiet?: boolean; createdAt: string} | null, openedAt: number): boolean {
    return last?.quiet === true && !(openedAt - Date.parse(last.createdAt) >= SAME_VISIT_MS);
}

/** An open chat reads the account's thread every four seconds for this long after a message was sent. */
export const HISTORY_BRISK_MS = 30_000;
/** And this often from then on. */
export const HISTORY_CALM_MS = 20_000;

/** When the person's newest message was sent, from any of their devices; 0 for none. */
export function lastMessageSentAt(messages: readonly {role: string; createdAt: string}[]): number {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index].role === "user") return Date.parse(messages[index].createdAt) || 0;
    }
    return 0;
}

/** Asked every four seconds: whether an open chat reads the account's thread again now. */
export function historyReadDue(state: {sentAt: number; readAt: number; now: number}): boolean {
    return state.now - state.sentAt < HISTORY_BRISK_MS || state.now - state.readAt >= HISTORY_CALM_MS;
}
