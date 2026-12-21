/**
 * USAGE-CLARITY (owner 2026-12-21): what is left, said the same way everywhere: "12 Credits · 18 of 30 messages left today"
 * under the chat's message bar; a tap opens the usage panel. Port of iOS `UsageRule` (UsageSummary.swift) and Android
 * `UsageRules`. Pure, so each rule is a test. Everything here reads what the server already says; nothing changes what anything costs.
 */

export type UsageLevel = "calm" | "low" | "out";

export type UsageChat = {remaining: number; limit: number; isPro: boolean; resetsAt: string | null};
export type UsageSpeech = {remaining: number; limit: number; isPro: boolean};
export type UsageCharge = {id: string; delta: number; label: string; deltaText: string; createdAt: string};

/** What `GET /api/ask/usage` answers. */
export type AskUsage = {
    signedIn: boolean;
    /** Null when the balance could not be read. */
    credits: number | null;
    chat: UsageChat | null;
    speech: UsageSpeech | null;
    recent: UsageCharge[] | null;
    /** False under 13: nothing asks for a purchase. */
    canBuy: boolean;
};

/** Credits at or under this (and above 0) warn: the apps' `isLowOnCredits` line. */
export const LOW_CREDITS = 3;

/** The day's messages warn when this few are left: a fifth of the allowance, never under 3 (app free 30 -> 6, web 10 -> 3, Pro 100 -> 20). */
export function lowMessages(limit: number): number {
    return Math.max(3, Math.floor((Math.max(limit, 0) + 4) / 5));
}

export function messagesLevel(remaining: number, limit: number): UsageLevel {
    if (remaining <= 0) return "out";
    return remaining <= lowMessages(limit) ? "low" : "calm";
}

/**
 * Credits only worry anyone once they matter: 0 with messages still to spend blocks nothing; a small balance warns; 0 while the
 * day's messages are used up is the out-of-everything state.
 */
export function creditsLevel(credits: number | null, messagesOut: boolean): UsageLevel {
    if (credits === null) return "calm";
    if (credits <= 0) return messagesOut ? "out" : "calm";
    return credits <= LOW_CREDITS ? "low" : "calm";
}

const RANK: Record<UsageLevel, number> = {calm: 0, low: 1, out: 2};
const worst = (a: UsageLevel, b: UsageLevel): UsageLevel => (RANK[a] >= RANK[b] ? a : b);

/** The worst of the two; a used-up day that Credits can still carry is only "low". */
export function usageLevel(credits: number | null, chat: {remaining: number; limit: number} | null): UsageLevel {
    if (!chat) return creditsLevel(credits, false);
    const m = messagesLevel(chat.remaining, chat.limit);
    const c = creditsLevel(credits, m === "out");
    if (m === "out" && credits !== null && credits > 0) return worst("low", c);
    return worst(m, c);
}

/** Which sentence a warning gives, once, for the worst thing; null when calm. */
export type UsageWarningKind = "lowMessages" | "lowCredits" | "outCredits" | "usedUp";

export function usageWarning(credits: number | null, chat: {remaining: number; limit: number} | null): UsageWarningKind | null {
    const m = chat ? messagesLevel(chat.remaining, chat.limit) : "calm";
    if (m === "low") return "lowMessages";
    if (m === "out") {
        if (credits !== null && credits <= 0) return "outCredits";
        if (credits !== null && credits <= LOW_CREDITS) return "lowCredits";
        return "usedUp";
    }
    if (credits !== null && credits > 0 && credits <= LOW_CREDITS) return "lowCredits";
    return null;
}

/** "12 Credits · 18 of 30 messages left today": the credits half, the messages half, joined; either alone; null when neither is known. */
export function usageChipText(parts: {credits: string | null; messages: string | null}): string | null {
    const list = [parts.credits, parts.messages].filter((part): part is string => Boolean(part));
    return list.length ? list.join(" · ") : null;
}

/** The ring's spoken label, messages first: "18 of 30 messages left today · 12 Credits"; either half alone; null when neither is known. */
export function usageRingLabel(parts: {credits: string | null; messages: string | null}): string | null {
    const list = [parts.messages, parts.credits].filter((part): part is string => Boolean(part));
    return list.length ? list.join(" · ") : null;
}

/** 0..1 of the day's allowance already used, for the ring: it fills as the day goes. */
export function usedFraction(remaining: number, limit: number): number {
    return 1 - fractionLeft(remaining, limit);
}

/**
 * A button that spends says what it spends before it is pressed: today's messages while there are any, else the Credits that
 * carry on. `creditCost` is the server's price for one message past the day; null says nothing of Credits.
 */
export type UsageCost = {kind: "message"} | {kind: "credits"; cost: number} | null;

export function usageCost(chat: {remaining: number} | null, creditCost: number | null, payingWithCredits: boolean): UsageCost {
    const withCredits = payingWithCredits || (chat ? chat.remaining <= 0 : false);
    if (withCredits) return creditCost && creditCost > 0 ? {kind: "credits", cost: creditCost} : null;
    return chat ? {kind: "message"} : null;
}

/** 0..1 of the allowance still left, for the bar. */
export function fractionLeft(remaining: number, limit: number): number {
    if (limit <= 0) return 0;
    return Math.min(1, Math.max(0, remaining / limit));
}

/** "5 h 12 min" / "40 min": the time to a reset, in short English units; null once it has passed or when unknown. */
export function resetIn(resetsAt: string | null, now: number = Date.now()): {hours: number; minutes: number} | null {
    if (!resetsAt) return null;
    const at = Date.parse(resetsAt);
    if (!Number.isFinite(at) || at <= now) return null;
    const total = Math.max(1, Math.ceil((at - now) / 60_000));
    return {hours: Math.floor(total / 60), minutes: total % 60};
}
