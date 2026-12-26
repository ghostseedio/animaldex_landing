/**
 * TALK-WEB (2026-12-25): the chat with one's own animal is for two things, learning its lesson and guiding it on the Ark, and shows so.
 * What the server's `ark-order-hints` answers when it is asked with `talk: true` (through `/api/ask/order-hints`): the ideas of both kinds
 * the person could say next. Behind the switch `talk_two_kinds`; with it off, unknown, or an answer without `talk: true`, the chat is the
 * one it was (`ark-order-hints.ts`). Pure: the decode and the rules only (no UI, no network).
 */

import type {AskNext, AskNextType} from "@/lib/ask-animaldex/next-chip";
import {decodeZooWait, type ZooWait} from "@/lib/zoo-wait";

/** Lesson: orange. Ark: the quiet look the order ideas have. Never told apart by colour alone: each has its sign and its word. */
export type TalkKind = "lesson" | "ark";

export type TalkIdea = {
    id: string;
    kind: TalkKind;
    /** In the reader's language; what a tap sends as the person's own message. */
    text: string;
    /** An order's act as the server gave it, sent with its words (`order_act`). Without one the words are a plain message. */
    act?: string;
    /** The one to draw filled. */
    recommended?: true;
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
    /** How long it still waits in the zoo; null: it does not. Left out by a server that does not say. */
    wait?: ZooWait | null;
};

/** Kept of an answer (a server from before the two buttons sends four): some may not be drawn now. */
export const TALK_IDEAS_MOST = 4;
/** Drawn at once, a reply's own next chip among them: more is too much choice (the owner, 26 December 2026). */
export const TALK_IDEAS_DRAWN = 2;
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

/** In the server's own order: the first is the one it recommends. */
function decodeIdeas(raw: unknown): TalkIdea[] {
    const seen = new Set<string>();
    const ideas: TalkIdea[] = [];
    for (const item of Array.isArray(raw) ? raw : []) {
        const entry = row(item);
        const kind = entry?.kind;
        // A kind this page does not know has no sign and no colour here: it is not drawn.
        if (!entry || (kind !== "lesson" && kind !== "ark")) continue;
        const text = trimmed(entry.text);
        if (!text || Array.from(text).length > TALK_IDEA_LONGEST || text.includes("\n") || seen.has(text) || ideas.length >= TALK_IDEAS_MOST) continue;
        seen.add(text);
        const act = trimmed(entry.act);
        ideas.push({id: trimmed(entry.id) || kind, kind, text, ...(act ? {act} : {}), ...(entry.recommended === true ? {recommended: true as const} : {})});
    }
    return ideas;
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
    const wait = decodeZooWait(answer.wait);
    return {
        lesson: decodeLesson(answer.lesson),
        ark: decodeArk(answer.ark),
        // (The server may still send ideas, for apps that do not know the wait.)
        ideas: wait ? [] : decodeIdeas(answer.ideas),
        ...(answer.wait !== undefined ? {wait} : {})
    };
}

/** What goes to the server with the ask, so that its ideas fit what was just said. */
export type TalkAsk = {
    /** The person's last messages in this chat, oldest first; none at a hello. */
    said: string[];
    /** The questions the newest answer brought. */
    next: string[];
    /** The newest answer was about the animal's own life on the Ark. */
    about?: "ark";
};

export const TALK_SAID_MOST = 6;
export const TALK_NEXT_MOST = 3;
const TALK_ASK_LONGEST = 200;

function askTexts(raw: unknown): string[] {
    return (Array.isArray(raw) ? raw : []).flatMap((item) => {
        // (Cut before it is looked through: it may be any length.)
        const text = typeof item === "string" ? Array.from(item.slice(0, 1000).replace(/\s+/g, " ").trim()).slice(0, TALK_ASK_LONGEST).join("") : "";
        return text ? [text] : [];
    });
}

/** The three fields as they may go on to the server: strings only, no more and no longer than agreed. One that was not sent stays out. */
export function cleanTalkAsk(raw: {said?: unknown; next?: unknown; about?: unknown}): Partial<TalkAsk> {
    return {
        ...(Array.isArray(raw.said) ? {said: askTexts(raw.said.slice(-TALK_SAID_MOST))} : {}),
        ...(Array.isArray(raw.next) ? {next: askTexts(raw.next.slice(0, TALK_NEXT_MOST))} : {}),
        ...(raw.about === "ark" ? {about: "ark" as const} : {})
    };
}

type TalkMessage = {role: string; status: string; text: string; isGreeting?: boolean; call?: boolean; followUpPrompts: readonly string[]; about?: "ark"};

/** The person's own messages since the newest hello, oldest first. */
function talkOwnMessages(messages: readonly TalkMessage[]): readonly TalkMessage[] {
    const hello = messages.reduce((last, message, index) => (message.isGreeting ? index : last), -1);
    return messages.slice(hello + 1).filter((message) => message.role === "user" && message.text.trim() !== "");
}

/**
 * What is sent with the ask, from the thread as it stands: only what the person typed or tapped (nothing said on a call), and of the
 * newest answer the questions it brought itself (`standing`: the page's own, put there when it brought none).
 */
export function talkAsk(messages: readonly TalkMessage[], standing: readonly string[] = []): TalkAsk {
    const last = messages[messages.length - 1];
    const answer = last?.role === "assistant" && last.status === "complete" ? last : null;
    const {said = [], next = [], about} = cleanTalkAsk({
        said: talkOwnMessages(messages).filter((message) => !message.call).map((message) => message.text),
        next: (answer?.followUpPrompts ?? []).filter((prompt) => !standing.includes(prompt)),
        about: answer?.about
    });
    return {said, next, ...(about ? {about} : {})};
}

/** The same words, whatever their capitals, spaces and the marks at their end. */
function sameWords(text: string): string {
    return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").replace(/[\s\p{P}]+$/u, "").trim();
}

/** The ideas without any the person has just said, typed, tapped or on a call. */
export function talkUnsaid(ideas: readonly TalkIdea[], messages: readonly TalkMessage[]): readonly TalkIdea[] {
    const said = new Set(talkOwnMessages(messages).slice(-TALK_SAID_MOST).map((message) => sameWords(message.text)));
    return ideas.filter((idea) => !said.has(sameWords(idea.text)));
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

/** `recommended`: drawn filled, one in the row at most. */
export type TalkRowItem = ({kind: TalkKind; idea: TalkIdea} | {kind: TalkKind; next: AskNext}) & {recommended: boolean};

/**
 * The row as drawn, two at most, in the server's order. What a reply offers of its own is the recommended one: its next chip stands first
 * and is filled, a card stands above the row, and beside either is one idea of the other kind, plain. A next chip of neither kind (ask,
 * catch) keeps its place under the reply and leaves room for one idea.
 */
export function talkRow(ideas: readonly TalkIdea[], next: AskNext | null | undefined, offered: readonly TalkKind[] = []): TalkRowItem[] {
    const nextKind = next ? talkKindOfNext(next.type) : null;
    if ((next && nextKind) || offered.length > 0) {
        const other = ideas.find((idea) => idea.kind !== nextKind && !offered.includes(idea.kind));
        return [
            ...(next && nextKind ? [{kind: nextKind, next, recommended: true}] : []),
            ...(other ? [{kind: other.kind, idea: other, recommended: false}] : [])
        ];
    }
    const drawn = ideas.slice(0, next ? 1 : TALK_IDEAS_DRAWN);
    // A server that names none, or one whose own is not drawn now: the first.
    const best = Math.max(0, drawn.findIndex((idea) => idea.recommended));
    return drawn.map((idea, index) => ({kind: idea.kind, idea, recommended: index === best}));
}

/** The ideas are asked for again as every answer ends; not under the fixed reply to an emergency, where none are drawn. */
export function talkAsksAfter(last: LastMessage | null): boolean {
    return last?.role === "assistant" && last.status === "complete" && !last.warmup && !isEmergencyReply(last);
}

/** After an answer the ideas from before it are out of sight for this long; then they come back until the new ones are there. */
export const TALK_IDEAS_WAIT_MS = 3000;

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

function isEmergencyReply(message: LastMessage): boolean {
    return message.atOnce === true || message.text.includes(HELP_DIRECTORY);
}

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
        if (isEmergencyReply(last)) return "none";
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
