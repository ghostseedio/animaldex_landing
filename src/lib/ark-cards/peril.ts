/**
 * ARK-PERIL on the web (CONTRACT-PERIL.md 10.1; lane PERIL-2): a peril reaches the chat as the animal's own message (kind `ark_peril`,
 * "Help! I think a stoat is near…") and its `warning` card from `ark_peril_cards_v1`: the species acts, "You've got this", "Guide it
 * live" and "Let it decide"; then, once it is over, the same card passed with what happened. The card names the message it belongs
 * under (`message_id`); a card whose message is not in this thread is not given a place (no empty bubble). Port of iOS
 * `ArkPerilAttach`. Pure, except the two reads at the bottom.
 */

import {decodeArkCard} from "@/lib/ark-cards/decode";
import type {CardRpc} from "@/lib/ark-cards/reads";
import type {ArkCard, ArkStoryCard} from "@/lib/ark-cards/types";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";

/** At most this many cards under one reply (as the order cards). */
const MAX_CARDS_PER_MESSAGE = 4;

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** A raw card's id, message and seq, or null when it is not a peril warning. */
function perilHead(raw: unknown): {id: string; messageId: string; seq: number} | null {
    if (!isRecord(raw) || raw.variant !== "warning" || !isRecord(raw.peril)) return null;
    const id = typeof raw.id === "string" ? raw.id : null;
    const messageId = typeof raw.message_id === "string" ? raw.message_id.toLowerCase() : null;
    const seq = typeof raw.seq === "number" && Number.isFinite(raw.seq) ? raw.seq : 0;
    return id && messageId ? {id, messageId, seq} : null;
}

/**
 * Each peril card joins its own message (by `animalMessageId`), or replaces an older copy of itself there (a higher or equal `seq`, so a
 * passed warning or a supported one replaces the live one). Returns the new thread, or null when nothing changed.
 */
export function attachPerilCards<M extends {animalMessageId?: string; arkCards?: unknown[]}>(cards: readonly unknown[], thread: readonly M[]): M[] | null {
    let result: M[] | null = null;
    for (const raw of cards) {
        const head = perilHead(raw);
        if (!head) continue;
        const current: readonly M[] = result ?? thread;
        const index = current.findIndex((message: M) => message.animalMessageId?.toLowerCase() === head.messageId);
        if (index < 0) continue;
        const kept: unknown[] = current[index].arkCards ?? [];
        const at = kept.findIndex((card: unknown) => isRecord(card) && card.id === head.id);
        let next: unknown[];
        if (at >= 0) {
            const old = kept[at] as Raw;
            const oldSeq = typeof old.seq === "number" ? old.seq : 0;
            if (head.seq < oldSeq || JSON.stringify(old) === JSON.stringify(raw)) continue;
            next = kept.map((card: unknown, i: number) => (i === at ? raw : card));
        } else {
            if (kept.length >= MAX_CARDS_PER_MESSAGE) continue;
            next = [...kept, raw];
        }
        result = [...current];
        result[index] = {...current[index], arkCards: next};
    }
    return result;
}

/** True while any of these cards is still open (worth reading again in a minute). */
export function perilCardsLive(cards: readonly unknown[]): boolean {
    return cards.some((raw) => isRecord(raw) && raw.variant === "warning" && isRecord(raw.peril) && raw.state === "live");
}

/** `{ok:true, cards:[…], poll:{next_ms}}` → the raw warning cards and when to read again; `{ok:false}` (off, not aboard, under 13) → none. */
export function parsePerilCards(raw: unknown): {cards: unknown[]; nextMs: number | null} {
    if (!isRecord(raw) || raw.ok !== true || !Array.isArray(raw.cards)) return {cards: [], nextMs: null};
    const cards = raw.cards.filter((card) => perilHead(card) !== null).slice(0, 10);
    const poll = isRecord(raw.poll) && typeof raw.poll.next_ms === "number" && Number.isFinite(raw.poll.next_ms) ? Math.max(15_000, raw.poll.next_ms) : null;
    return {cards, nextMs: poll};
}

/**
 * The animal's peril cards of the last two days (`ark_peril_cards_v1`); none when off or on any failure. `failed` is true only for a read
 * that did not get an answer (offline, an error): "off" and "not aboard" are answers, so a caller can tell "nothing to watch" from "try again".
 */
export async function readPerilCards(rpc: CardRpc, captureId: string, locale: string): Promise<{cards: unknown[]; nextMs: number | null; failed?: boolean}> {
    try {
        const {data, error} = await rpc("ark_peril_cards_v1", {p_capture: captureId.toLowerCase(), p_locale: locale});
        return error ? {cards: [], nextMs: null, failed: true} : parsePerilCards(data);
    } catch {
        return {cards: [], nextMs: null, failed: true};
    }
}

/** "You've got this" (`ark_peril_support_v1`): the peril's newer card (raw and decoded), or null (passed, off, a failure). */
export async function supportPeril(rpc: CardRpc, captureId: string, perilK: number): Promise<{raw: unknown; card: ArkStoryCard} | null> {
    try {
        const {data, error} = await rpc("ark_peril_support_v1", {p_capture: captureId.toLowerCase(), p_k: perilK});
        if (error || !isRecord(data) || data.ok !== true) return null;
        const card: ArkCard | null = decodeArkCard(data.card);
        return card && card.variant === "warning" ? {raw: data.card, card} : null;
    } catch {
        return null;
    }
}

/** The countdown's minutes left until the animal acts (at least 1 while it is still ahead), or null once it is time (or unknown). */
export function perilMinutesLeft(decideBy: number | null | undefined, now: number): number | null {
    if (decideBy === null || decideBy === undefined || !Number.isFinite(decideBy)) return null;
    const ms = decideBy - now;
    return ms > 0 ? Math.max(1, Math.ceil(ms / 60_000)) : null;
}

// MARK: - PERIL-CARD-LIVE: is this danger still on? (owner, 2026-12-21: "how do i know if this is still valid, it happened an hour ago")

type PerilFace = {variant?: string; state?: string | null; peril?: {startedAt?: number | null; untilAt?: number | null; endedAt?: number | null; urgency?: string | null} | null};

/**
 * PREDATOR-LIVE: a calm warning ("A predator is hunting nearby. It may not come (about 1 in 12)"): the hunter's chance of coming is under 25%, so
 * the server words it quietly (tone neutral, never pushed) and this client draws nothing alarming for it. Absent `urgency` (an older server, a
 * flood, food, drought or fire card) is urgent, as before.
 */
export function perilIsQuiet(card: PerilFace): boolean {
    return card.variant === "warning" && card.peril?.urgency === "quiet";
}

/**
 * Whether a warning is live as far as this clock can tell: the server says live, and its own window (`until_at`) has not run out. A card
 * whose window ran out reads as over at once (no buttons), before the next read brings the server's passed copy. Without `until_at` (an
 * older server, a hazard) only the server's word counts.
 */
export function perilEffectiveLive(card: PerilFace, now: number): boolean {
    if (card.state !== "live") return false;
    const until = card.peril?.untilAt;
    return !(typeof until === "number" && now >= until);
}

/** A reader's own units for a span: "42 min", "1 hr", "1 hr 5 min" (Intl units, short); the bare numbers where a browser lacks them. */
export function formatPerilDuration(ms: number, locale: string): string {
    const minutes = Math.max(0, Math.floor(ms / 60_000));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const unit = (value: number, name: "hour" | "minute", fallback: string): string => {
        try {
            return new Intl.NumberFormat(locale, {style: "unit", unit: name, unitDisplay: "short"}).format(value);
        } catch {
            return `${value} ${fallback}`;
        }
    };
    if (hours === 0) return unit(minutes, "minute", "min");
    return rest === 0 ? unit(hours, "hour", "h") : `${unit(hours, "hour", "h")} ${unit(rest, "minute", "min")}`;
}

/** "12 min. ago" / "2 hr. ago" / "yesterday"-sized spans as days, in the reader's language (Intl.RelativeTimeFormat, short, always numeric). */
export function formatPerilAgo(ms: number, locale: string): string {
    const minutes = Math.max(1, Math.floor(ms / 60_000));
    const [value, unit] = minutes < 60 ? [minutes, "minute"] as const : minutes < 24 * 60 ? [Math.floor(minutes / 60), "hour"] as const : [Math.floor(minutes / (24 * 60)), "day"] as const;
    try {
        return new Intl.RelativeTimeFormat(locale, {numeric: "always", style: "short"}).format(-value, unit);
    } catch {
        return `${value} ${unit === "minute" ? "min" : unit === "hour" ? "h" : "d"} ago`;
    }
}

export type PerilStatus = {kind: "live" | "ended"; text: string};

/**
 * The line under a danger card's title: "Right now" or "Still close · for 1 hr" while it is on, "Ended just now" or "Ended 12 min. ago" once it
 * is over. Null when the card says nothing about time (no `peril` block, no times from the server) and while the card's own window has run out
 * but its passed copy has not yet come (nothing true to say).
 */
export function perilStatus(card: PerilFace, now: number, locale: string, words: ArkCardWords["peril"] = ARK_CARD_WORDS_EN.peril): PerilStatus | null {
    if (card.variant !== "warning" || !card.peril) return null;
    const w = {...ARK_CARD_WORDS_EN.peril, ...words};
    if (card.state === "live") {
        const started = card.peril.startedAt;
        if (typeof started !== "number" || !perilEffectiveLive(card, now)) return null;
        const elapsed = Math.max(0, now - started);
        // (A quiet one says what the hunter is doing, not that the danger is close: "Hunting nearby · for 1 hr".)
        const close = perilIsQuiet(card) ? w.huntingNearby : w.stillClose;
        return {kind: "live", text: elapsed < 60_000 ? w.rightNow : fillCardWords(close, {time: formatPerilDuration(elapsed, locale)})};
    }
    if (card.state === "passed") {
        const ended = card.peril.endedAt;
        if (typeof ended !== "number") return null;
        const elapsed = Math.max(0, now - ended);
        return {kind: "ended", text: elapsed < 60_000 ? w.endedNow : fillCardWords(w.ended, {ago: formatPerilAgo(elapsed, locale)})};
    }
    return null;
}

// MARK: - A tap on a danger that may have ended

/** How long a tap waits for the re-read before it goes ahead as it always did (a slow or lost connection never blocks an order). */
export const PERIL_REREAD_TIMEOUT_MS = 3_000;

export type PerilTapVerdict = {
    /** False: nothing is sent or opened; the card says "That danger is over". */
    go: boolean;
    /** Why: its own window ran out, the re-read says it passed, the re-read found it live, or no answer came (the tap goes ahead). */
    reason: "window" | "passed" | "live" | "unverified";
    /** The card as the re-read found it (raw), when it had it. */
    raw: unknown | null;
};

/**
 * The guard on a danger card's buttons ("Hide", "You've got this", "Guide it live"): an ended danger never sends an order. First this clock (the
 * window ran out: no), then the server's own copy (`reread`: the animal's peril cards, null when it could not be read; waits at most 3 s). A copy
 * that says passed stops the tap; one that says live, or no answer at all, lets it through.
 */
export async function guardPerilTap(args: {
    card: PerilFace & {id?: string};
    now: number;
    reread: (() => Promise<readonly unknown[] | null>) | null;
    timeoutMs?: number;
}): Promise<PerilTapVerdict> {
    if (!perilEffectiveLive(args.card, args.now)) return {go: false, reason: args.card.state === "live" ? "window" : "passed", raw: null};
    if (!args.reread) return {go: true, reason: "unverified", raw: null};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = await Promise.race([
        args.reread().catch(() => null),
        new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), args.timeoutMs ?? PERIL_REREAD_TIMEOUT_MS);
        })
    ]);
    if (timer) clearTimeout(timer);
    const raw = answer?.find((entry) => isRecord(entry) && entry.variant === "warning" && entry.id === args.card.id) ?? null;
    if (!isRecord(raw)) return {go: true, reason: "unverified", raw: null};
    return raw.state === "passed" ? {go: false, reason: "passed", raw} : {go: true, reason: "live", raw};
}

// MARK: - When to read again

/** A card elsewhere in the page asks the thread's peril reader to read at once (the window ran out, a tap found it over). */
export const PERIL_REFRESH_EVENT = "animaldex:peril-refresh";

export function requestPerilRefresh(target: EventTarget | null = typeof window === "undefined" ? null : window): void {
    target?.dispatchEvent(new Event(PERIL_REFRESH_EVENT));
}

/** How often a quiet chat (peril cards of the last two days, none live) is read again. */
export const PERIL_QUIET_MS = 300_000;
/** The pace while a danger is live when the server names none. */
export const PERIL_LIVE_MS = 60_000;
/** The pace after a read that could not get an answer. */
export const PERIL_RETRY_MS = 60_000;
/** Coming back to the page (visible, focus) reads at once, unless a read finished this recently (the two events fire together). */
export const PERIL_RETURN_GAP_MS = 5_000;

/** `until_at` of a raw live card, in ms, or null. */
function rawUntilMs(raw: unknown): number | null {
    if (!isRecord(raw) || raw.state !== "live" || !isRecord(raw.peril) || typeof raw.peril.until_at !== "string") return null;
    const ms = Date.parse(raw.peril.until_at);
    return Number.isFinite(ms) ? ms : null;
}

/**
 * The wait before the next read, from what the last one found; null = stop (no peril cards in the last two days: nothing to watch until the
 * page is opened or comes back). A live danger: the server's pace (a minute by default), and sooner when its window ends before that (one
 * second after it ends, never tighter than 5 s so a clock that disagrees with the server does not hammer it). A chat with only passed cards: 5 min.
 */
export function perilNextCheckDelay(cards: readonly unknown[], now: number, nextMs: number | null): number | null {
    if (cards.length === 0) return null;
    if (!perilCardsLive(cards)) return PERIL_QUIET_MS;
    let delay = nextMs ?? PERIL_LIVE_MS;
    for (const raw of cards) {
        const until = rawUntilMs(raw);
        if (until !== null) delay = Math.min(delay, Math.max(5_000, until + 1_000 - now));
    }
    return delay;
}

/** Whether coming back to the page should read now: not when a read finished a moment ago. */
export function perilShouldReadOnReturn(lastReadAt: number | null, now: number): boolean {
    return lastReadAt === null || now - lastReadAt >= PERIL_RETURN_GAP_MS;
}
