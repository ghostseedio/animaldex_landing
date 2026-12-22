/**
 * The card reads (CONTRACT-CARDS.md §1.2), as the web's browser calls them: PostgREST RPCs as the signed-in person
 * (`voyage_animal_order_cards_v1`, `voyage_animal_needs_v1`, `voyage_animal_circle_v1`, `ark_return_stack_v1`,
 * `ark_return_stack_seen_v1`, `ark_cards_switches_v1`). Each takes the reader's language (`p_locale`, always passed) and
 * answers `{ok, ...}` or `{ok:false, code}`; a code that means "not for this person" (`off`, `not_aboard`, `not_yours`,
 * `age`, `not_signed_in`) hides the surface, `error` or a failed call is a retry. Pure over the `rpc` it is handed, so it
 * is tested with a stub and no network.
 */

import {decodeArkCardsResponse} from "@/lib/ark-cards/decode";
import type {ArkCard, ArkCircleCard, ArkNeedsCard, ArkOrderCard, ArkReturnStackCard} from "@/lib/ark-cards/types";

export const CARD_RPC = {
    orders: "voyage_animal_order_cards_v1",
    needs: "voyage_animal_needs_v1",
    circle: "voyage_animal_circle_v1",
    returnStack: "ark_return_stack_v1",
    returnStackSeen: "ark_return_stack_seen_v1",
    switches: "ark_cards_switches_v1",
    /** ORDER-ETA: the bell on an open order (`p_order bigint, p_on boolean` -> `{ok, on}`). */
    orderNotify: "voyage_animal_order_notify_v1"
} as const;

export type CardRpc = (name: string, args?: Record<string, unknown>) => Promise<{data: unknown; error: unknown}>;

/** One order read: its newest card and the server's wait (a number of ms, null: no more reads, undefined: not said). */
export type OrderReadResult = {card: ArkOrderCard; nextMs: number | null | undefined};
/** Reads one order's newest card; null: the read failed (try again). The card carries its own capture id and id. */
export type OrderRead = (card: ArkOrderCard) => Promise<OrderReadResult | null>;

/** The codes that mean "this surface is not for this person right now": hide it, do not retry. */
const HIDING_CODES = new Set(["off", "not_aboard", "not_yours", "age", "not_signed_in"]);

export type CardRead<T extends ArkCard> =
    | {state: "ok"; card: T | null}
    /** Hidden completely: the switch is off, the animal is not aboard, not their card, under 13, signed out. */
    | {state: "hidden"; code: string}
    /** Could not be read: show the surface's error state, or keep the last copy. */
    | {state: "error"};

async function call(rpc: CardRpc, name: string, args: Record<string, unknown>) {
    try {
        const {data, error} = await rpc(name, args);
        if (error) return null;
        return decodeArkCardsResponse(data);
    } catch {
        return null;
    }
}

function single<T extends ArkCard>(variant: T["variant"], answer: ReturnType<typeof decodeArkCardsResponse> | null, allowNull: boolean): CardRead<T> {
    if (!answer) return {state: "error"};
    if (!answer.ok) return HIDING_CODES.has(answer.code ?? "") ? {state: "hidden", code: answer.code ?? "off"} : {state: "error"};
    const card = answer.cards.find((entry) => entry.variant === variant) as T | undefined;
    if (card) return {state: "ok", card};
    // An answer with no card: the return stack says "nothing to show" this way; for the others it is a read we cannot use.
    return allowNull ? {state: "ok", card: null} : {state: "error"};
}

export async function readNeeds(rpc: CardRpc, captureId: string, locale: string): Promise<CardRead<ArkNeedsCard>> {
    return single<ArkNeedsCard>("needs", await call(rpc, CARD_RPC.needs, {p_capture: captureId, p_locale: locale}), false);
}

export async function readCircle(rpc: CardRpc, captureId: string, locale: string): Promise<CardRead<ArkCircleCard>> {
    return single<ArkCircleCard>("circle", await call(rpc, CARD_RPC.circle, {p_capture: captureId, p_locale: locale}), false);
}

export async function readReturnStack(rpc: CardRpc, locale: string): Promise<CardRead<ArkReturnStackCard>> {
    return single<ArkReturnStackCard>("return_stack", await call(rpc, CARD_RPC.returnStack, {p_locale: locale}), true);
}

/** Tells the server the stack was finished or dismissed (it is then not offered again for these items). Never throws. */
export async function markReturnStackSeen(rpc: CardRpc): Promise<void> {
    try {
        await rpc(CARD_RPC.returnStackSeen);
    } catch {
        // Offered again next time: harmless.
    }
}

/** A reader for one order: the card's own id and capture, the reader's language. */
export function createOrderReader(rpc: CardRpc, locale: string): OrderRead {
    return async (shown) => {
        const captureId = shown.animal.captureId;
        if (!captureId) return null;
        const answer = await call(rpc, CARD_RPC.orders, {p_capture: captureId, p_ids: [shown.id], p_locale: locale});
        if (!answer || !answer.ok) return null;
        const card = answer.cards.find((entry): entry is ArkOrderCard => entry.variant === "order" && entry.id === shown.id);
        return card ? {card, nextMs: answer.nextMs} : null;
    };
}

/**
 * "Notify me" for one order (the bell's own tap; CONTRACT-CARDS "Order ETA"): true when the server stored it (`{ok:true}`),
 * false for anything else (the bell then goes back to what it was). The order id is the card's numeric id; never throws.
 */
export async function setOrderNotify(rpc: CardRpc, orderId: string, on: boolean): Promise<boolean> {
    const order = Number(orderId);
    if (!Number.isSafeInteger(order) || order <= 0) return false;
    try {
        const {data, error} = await rpc(CARD_RPC.orderNotify, {p_order: order, p_on: on});
        if (error) return false;
        const row = Array.isArray(data) ? data[0] : data;
        return Boolean(row) && typeof row === "object" && (row as {ok?: unknown}).ok === true;
    } catch {
        return false;
    }
}

/** The browser's RPC as the signed-in person (null where there is no Supabase client: a fixture page, a test). */
export async function browserCardRpc(): Promise<CardRpc | null> {
    const {createSupabaseBrowserClient} = await import("@/lib/supabase/client");
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return null;
    return async (name, args) => {
        const {data, error} = await supabase.rpc(name, args);
        return {data, error};
    };
}
