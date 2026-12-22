/**
 * The one "what's next" chip under an animal's reply (3.4 C34-TALK; the apps'
 * AnimalChatNext.swift, the server's `next.ts`), the pure half: what
 * `done.next` carries, which message shows the chip, what a tap does.
 *
 * The animal answers what they asked and may offer ONE next thing that fits
 * them now, or none. The label is the animal's own words in the reader's
 * language (the server wrote it), so the chip needs no strings of its own. It
 * sits under the newest finished reply only, never as a row, never under a
 * reply still being typed out, and is gone once they tap it or say anything
 * else. While it shows, that reply's follow-up suggestions are held back: one
 * next thing at a time.
 */

/**
 * `ark` is no longer offered by the server (owner 2026-12-18: no "See my place on the Ark" chip) but a stored or older reply may still
 * carry it. `see`, `lesson`, `domain` and `chart` are the SHOWCASE / SNAP-ROBUST offers (owner 2026-12-19): a picture or film from the
 * Ark, its lesson explained, how it works in one real area of life, one of its real charts. Each tap sends the label as the message.
 * `order` (CHAT-TUNE, 2026-12-19) is a real order from the animal's own act list in its real state ("Hide in the reeds"): a tap sends it
 * as their message and the normal order flow runs on it.
 */
export const ASK_NEXT_TYPES = ["ask", "ark", "training", "trial", "catch", "see", "lesson", "domain", "chart", "order"] as const;
export type AskNextType = typeof ASK_NEXT_TYPES[number];

/** What `done.next` carries, as the server checked it against the options it offered. */
export type AskNext = {type: AskNextType; label: string; /** AWARE-FIX: an `order` chip's act id, sent with its words as `order_act`. */ act?: string};

const LABEL_MAX = 80;

/** `done.next` as the client keeps it: a known type and a label, or nothing (a newer server's type is no chip). */
export function decodeAskNext(raw: unknown): AskNext | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const type = typeof row.type === "string" ? row.type.trim().toLowerCase() : "";
    if (!(ASK_NEXT_TYPES as readonly string[]).includes(type)) return null;
    const label = typeof row.label === "string" ? row.label.replace(/\s+/g, " ").trim().slice(0, LABEL_MAX) : "";
    const act = type === "order" && typeof row.act === "string" && /^[a-z][a-z0-9_]{0,40}$/.test(row.act.trim()) ? row.act.trim() : null;
    return label ? {type: type as AskNextType, label, ...(act ? {act} : {})} : null;
}

/** A tap sends the label as their message (the animal then answers it, with its in-chat card). */
export function askNextSendsMessage(type: AskNextType): boolean {
    return type === "ask" || type === "training" || type === "trial" || type === "see" || type === "lesson" || type === "domain" || type === "chart" || type === "order";
}

/** The ones that open a place carry the up-right arrow: the Ark, the camera. */
export function askNextOpensPlace(type: AskNextType): boolean {
    return type === "ark" || type === "catch";
}

type ChipMessage = {id: string; role: string; status: string; next?: AskNext | null};

/**
 * Which message shows the chip, or none: the newest message of the thread,
 * when it is the animal's, finished (not streaming, not being typed out) and
 * carries a next offer. Nothing while a turn is on its way, and nothing when
 * the thread has moved past it: the person said something else, so the offer
 * is gone. Never a message that is not the last one.
 */
export function askNextChipMessageId(messages: readonly ChipMessage[], state: {sending: boolean; typingId?: string | null}): string | null {
    if (state.sending) return null;
    const newest = messages[messages.length - 1];
    if (!newest || newest.role !== "assistant" || newest.status !== "complete") return null;
    if (!newest.next || state.typingId === newest.id) return null;
    return newest.id;
}

/** This reply's own follow-up suggestions are held back while its next chip shows. */
export function askFollowUpsShown(message: {followUpPrompts: readonly string[]}, nextChipShown: boolean): readonly string[] {
    return nextChipShown ? [] : message.followUpPrompts;
}

export type AskNextTap =
    | {kind: "send"; text: string}
    | {kind: "ark"; /** The Ark panel beside the chat, when the chat has one; else the Ark page on this animal. */ panel: boolean; href: string | null}
    | {kind: "catch"; href: string};

/** The capture screen, where a new animal is caught. */
export const ASK_NEXT_CATCH_HREF = "/app/capture";

/**
 * What a tap does: ask, training, trial, see, lesson, domain and chart send the chip's words as the
 * person's message; ark opens the Ark on this species (the panel beside the
 * chat when there is one, else the Ark page focused on it); catch opens the
 * capture screen.
 */
export function askNextTapAction(next: AskNext, context: {hasArkPanel: boolean; arkSlug: string | null}): AskNextTap {
    if (askNextSendsMessage(next.type)) return {kind: "send", text: next.label};
    if (next.type === "ark") {
        return {
            kind: "ark",
            panel: context.hasArkPanel,
            href: context.arkSlug ? `/ark?focus=${encodeURIComponent(context.arkSlug)}` : "/ark"
        };
    }
    return {kind: "catch", href: ASK_NEXT_CATCH_HREF};
}

/** The tap, as the analytics event and the server's RPC both name it. */
export function askNextTapBody(next: AskNext, ids: {speciesProfileId: string | null; captureId: string | null}) {
    return {
        type: next.type,
        ...(ids.speciesProfileId ? {speciesProfileId: ids.speciesProfileId} : {}),
        ...(ids.captureId ? {captureId: ids.captureId} : {})
    };
}
