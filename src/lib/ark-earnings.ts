/**
 * 3.4 Phase 2 P2: what a card's wild animal earned (`ark_capture_earnings_v1`, app migration 20270121100000; CONTRACT-NOTES
 * "Phase 2 server"). Living wild gen-0 animals earn Power points (the card's XP) each real UTC day: alive 1, ate 2, raised
 * young 3 each, escaped a predator 2, at most 10. Zoo / house / farm animals earn nothing. The read returns no rows while
 * the server switch is off; a missing function (PGRST202) hides the line.
 */
import {fillPluralWords} from "@/lib/plural-words";
import type {ArkEarnWords} from "@/lib/ark-phase2-words";
import {zooEarnsLine, type CardXpWeights} from "@/lib/card-level";

export type ArkEarnReason = {kind: "alive" | "ate" | "raised_young" | "escaped"; points: number};

export type ArkCaptureEarnings = {
    captureId: string;
    todayPoints: number;
    weekPoints: number;
    totalPoints: number;
    lastReasons: ArkEarnReason[];
    /** The newest UTC day it earned (YYYY-MM-DD), or null. */
    lastDay: string | null;
};

const KINDS = new Set(["alive", "ate", "raised_young", "escaped"]);

function int(value: unknown): number {
    const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

export function decodeArkCaptureEarnings(row: unknown): ArkCaptureEarnings | null {
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const captureId = typeof r.capture_id === "string" ? r.capture_id.toLowerCase() : typeof r.captureId === "string" ? r.captureId.toLowerCase() : null;
    if (!captureId) return null;
    const rawReasons = r.last_reasons ?? r.lastReasons;
    const reasons: ArkEarnReason[] = Array.isArray(rawReasons)
        ? rawReasons.flatMap((x) => x && typeof x === "object" && KINDS.has(String((x as {kind?: unknown}).kind))
            ? [{kind: String((x as {kind: unknown}).kind) as ArkEarnReason["kind"], points: int((x as {points?: unknown}).points)}]
            : [])
        : [];
    const lastDay = r.last_day ?? r.lastDay;
    return {
        captureId,
        todayPoints: int(r.today_points ?? r.todayPoints),
        weekPoints: int(r.week_points ?? r.weekPoints),
        totalPoints: int(r.total_points ?? r.totalPoints),
        lastReasons: reasons,
        lastDay: typeof lastDay === "string" && /^\d{4}-\d{2}-\d{2}/.test(lastDay) ? lastDay.slice(0, 10) : null
    };
}

export function decodeArkCaptureEarningsRows(data: unknown, ids: readonly string[]): Record<string, ArkCaptureEarnings> {
    const want = new Set(ids.map((id) => id.toLowerCase()));
    const out: Record<string, ArkCaptureEarnings> = {};
    for (const row of Array.isArray(data) ? data : []) {
        const e = decodeArkCaptureEarnings(row);
        if (e && want.has(e.captureId)) out[e.captureId] = e;
    }
    return out;
}

export function isMissingArkEarningsFunction(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    if (!error) return false;
    return error.code === "PGRST202" || error.code === "42883" || /ark_capture_earnings_v1/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? "");
}

/** Today in UTC (the server's earning day), YYYY-MM-DD. */
export function arkEarnDay(now = Date.now()): string {
    return new Date(now).toISOString().slice(0, 10);
}

/**
 * The tag sheet's one line (SPEC-P2 P2). Wild: "Earned 3 Power points today · it ate" (the why only from today's reasons
 * beyond just living); nothing earned yet today: "It earns Power points each day it lives in the wild." Zoo (any kept
 * area): "Zoo animals earn 2 XP a day. Wild ones earn up to 25." from `card_xp_weights_v1` (null without it). Anything
 * else (not living, unknown place): no line.
 */
export function arkEarnLine(
    earnings: ArkCaptureEarnings | null | undefined,
    place: "wild" | "zoo" | null | undefined,
    words: ArkEarnWords,
    locale = "en",
    now = Date.now(),
    weights: CardXpWeights | null = null
): string | null {
    // Kept animals earn the zoo's daily XP (C34-LEVELS): the sentence needs the server's weights; without them, no line.
    if (place === "zoo") return zooEarnsLine(words.zoo, weights, locale);
    if (place !== "wild") return null;
    if (!earnings || earnings.todayPoints <= 0) return words.earnsDaily;
    const line = fillPluralWords(words.earnedToday, {n: earnings.todayPoints}, locale);
    const today = earnings.lastDay === arkEarnDay(now);
    const whys = today
        ? earnings.lastReasons.flatMap((r) => r.kind === "ate" ? [words.whyAte] : r.kind === "raised_young" ? [words.whyYoung] : r.kind === "escaped" ? [words.whyEscaped] : [])
        : [];
    if (!whys.length) return line;
    const why = whys.length === 1 ? whys[0] : whys.slice(1).reduce((a, b) => fillPluralWords(words.whyJoin, {a, b}), whys[0]);
    return fillPluralWords(words.earnedWhy, {line, why});
}
