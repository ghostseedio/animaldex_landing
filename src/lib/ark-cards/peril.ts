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

/** The animal's peril cards of the last two days (`ark_peril_cards_v1`); none when off or on any failure. */
export async function readPerilCards(rpc: CardRpc, captureId: string, locale: string): Promise<{cards: unknown[]; nextMs: number | null}> {
    try {
        const {data, error} = await rpc("ark_peril_cards_v1", {p_capture: captureId.toLowerCase(), p_locale: locale});
        return error ? {cards: [], nextMs: null} : parsePerilCards(data);
    } catch {
        return {cards: [], nextMs: null};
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
