/**
 * What the out-of-messages and spoken-replies notices offer, from the server's
 * `credit_overflow` (ark-talk-others DESIGN §5.6). Without the bundle fields
 * (`messages_per_credit`, `voice_per_credit`) the chat behaves as it did.
 * As in the apps, "1 Credit = N" is said only when N is more than one.
 */

import {askOverflowShort, type AskCreditOverflow} from "@/lib/ask-animaldex/overflow";

function rateOf(value: number | undefined): number | null {
    return typeof value === "number" && value > 1 ? value : null;
}

export type AskLimitOffer = {
    /** Messages one Credit buys; null keeps the one-Credit-per-message words. */
    rate: number | null;
    /** Continue with Credits, or Get Credits, or neither. */
    offer: "continue" | "get" | null;
    /** "See Pro" under the Credits button: a free account with a bundle offer. */
    seePro: boolean;
    /** The Credits notice instead of the free reader's app panel. */
    notice: boolean;
};

export function askLimitOffer(params: {
    isPro: boolean;
    reason: string | undefined;
    overflow: AskCreditOverflow | null | undefined;
    /** False: nothing is offered to buy (the server's `can_buy`). The plain notice, and the messages come back tomorrow. */
    canBuy?: boolean;
}): AskLimitOffer {
    const {isPro, reason, overflow} = params;
    if (params.canBuy === false) return {rate: null, offer: null, seePro: false, notice: true};
    const rate = rateOf(overflow?.messages_per_credit);
    const offer: AskLimitOffer["offer"] = overflow?.available
        ? "continue"
        : reason === "insufficient_credits"
            || (isPro && overflow !== null && overflow !== undefined)
            || (rate !== null && askOverflowShort(overflow))
            ? "get"
            : null;
    return {
        rate,
        offer,
        seePro: rate !== null && offer !== null && overflow?.is_pro === false,
        notice: isPro || offer === "continue" || (rate !== null && offer === "get")
    };
}

export type AskVoiceOffer = {offer: "use" | "get"; rate: number | null};

/** The spoken replies are used: what Credits can do about it, if anything. */
export function askVoiceOffer(overflow: AskCreditOverflow | null | undefined): AskVoiceOffer | null {
    const offer = overflow?.available ? "use" : askOverflowShort(overflow) ? "get" : null;
    return offer ? {offer, rate: rateOf(overflow?.voice_per_credit)} : null;
}
