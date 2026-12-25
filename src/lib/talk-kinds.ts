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

export type TalkRead = {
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
    ark: "Ark"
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

/** The answer as the chat draws it; null unless the server said both `ok` and `talk`: then the chat stays as it was. */
export function decodeTalkRead(raw: unknown): TalkRead | null {
    const answer = row(raw);
    if (!answer || answer.ok !== true || answer.talk !== true) return null;
    return {ideas: decodeIdeas(answer.ideas)};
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
