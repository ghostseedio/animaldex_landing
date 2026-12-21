"use client";

/**
 * USAGE-CLARITY: the one line under the chat's message bar that says what is left, "12 Credits · 18 of 30 messages left today".
 * It warms to amber before the day's messages or the Credits run out; a tap opens the usage panel: today's messages and spoken
 * replies with when they come back, the Credit balance, the last few charges and refunds, and (for a signed-in reader past
 * thirteen) the way to get more. Everything is read from `GET /api/ask/usage`; nothing here changes what anything costs.
 */

import Link from "next/link";
import {useCallback, useEffect, useRef, useState} from "react";
import {
    fractionLeft,
    resetIn,
    usageChipText,
    usageLevel,
    usageWarning,
    messagesLevel,
    usageCost,
    type AskUsage,
    type UsageChat,
    type UsageLevel,
    type UsageWarningKind
} from "@/lib/ask-animaldex/usage";

export type AskUsageLabels = {
    title: string;
    today: string;
    messages: string;
    spoken: string;
    /** "{remaining} of {limit} left" */
    left: string;
    /** "{remaining} of {limit} messages left today" */
    chipMessages: string;
    /** "Resets in {time}" */
    resets: string;
    /** "{hours} h {minutes} min" and "{minutes} min" */
    timeHours: string;
    timeMinutes: string;
    credits: string;
    creditsOne: string;
    creditsMany: string;
    history: string;
    getCredits: string;
    lowMessages: string;
    lowCredits: string;
    outCredits: string;
    usedUp: string;
    unavailable: string;
    noHistory: string;
    explain: string;
    signedOut: string;
    pro: string;
    close: string;
    /** "This costs {cost}." */
    cost: string;
    /** "1 message" */
    oneMessage: string;
};

const TONE: Record<UsageLevel, string> = {
    calm: "border-white/10 text-ink-400",
    low: "border-amber-300/50 text-amber-300",
    out: "border-orange-400/50 text-orange-400"
};

const WARNING_KEY: Record<UsageWarningKind, keyof AskUsageLabels> = {
    lowMessages: "lowMessages",
    lowCredits: "lowCredits",
    outCredits: "outCredits",
    usedUp: "usedUp"
};

function fill(template: string, values: Record<string, string | number>) {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function creditsText(labels: AskUsageLabels, credits: number) {
    return fill(credits === 1 ? labels.creditsOne : labels.creditsMany, {count: Math.max(credits, 0)});
}

/** One reading of the usage: fetched when the chip is shown for a signed-in reader, and read again when the numbers move. */
export function useAskUsage(enabled: boolean, movedKey: string) {
    const [usage, setUsage] = useState<AskUsage | null>(null);
    const [failed, setFailed] = useState(false);
    const live = useRef(true);
    useEffect(() => {
        live.current = true;
        return () => {
            live.current = false;
        };
    }, []);
    const reload = useCallback(async () => {
        try {
            const response = await fetch("/api/ask/usage", {cache: "no-store", credentials: "same-origin"});
            if (!response.ok) throw new Error(String(response.status));
            const body = await response.json() as AskUsage & {ok?: boolean};
            if (!live.current) return;
            setUsage(body);
            setFailed(false);
        } catch {
            if (live.current) setFailed(true);
        }
    }, []);
    useEffect(() => {
        if (!enabled) return;
        const timer = window.setTimeout(() => void reload(), 350);
        return () => window.clearTimeout(timer);
    }, [enabled, movedKey, reload]);
    return {usage, failed, reload};
}

export default function AskUsageChip({
    labels,
    signedIn,
    quota,
    payingLine,
    getCreditsHref
}: {
    labels: AskUsageLabels;
    signedIn: boolean;
    /** The thread's own count, newer than anything fetched here. */
    quota: {remaining: number | null; limit: number | null; isPro?: boolean; creditBalance?: number | null; paying?: boolean};
    /** Said instead of the usual line while a message is being paid for with Credits. */
    payingLine: string | null;
    getCreditsHref: string;
}) {
    const [open, setOpen] = useState(false);
    const moved = `${quota.remaining ?? ""}:${quota.creditBalance ?? ""}:${quota.paying ? 1 : 0}`;
    const {usage, failed, reload} = useAskUsage(signedIn, moved);

    const live: UsageChat | null = quota.remaining !== null && quota.limit !== null
        ? {remaining: quota.remaining, limit: quota.limit, isPro: quota.isPro === true, resetsAt: usage?.chat?.resetsAt ?? null}
        : usage?.chat ?? null;
    const credits = signedIn ? usage?.credits ?? quota.creditBalance ?? null : null;
    const level = usageLevel(credits, live);
    const text = payingLine
        ?? usageChipText({
            credits: credits !== null ? creditsText(labels, credits) : null,
            messages: live && live.limit > 0
                ? fill(labels.chipMessages, {remaining: Math.max(live.remaining, 0), limit: live.limit})
                : null
        })
        ?? labels.title;

    return (
        <>
            <button
                type="button"
                onClick={() => {
                    setOpen(true);
                    if (signedIn) void reload();
                }}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] leading-4 transition-colors hover:bg-white/[0.08] bg-white/[0.04] ${TONE[level]}`}
                aria-haspopup="dialog"
                aria-label={`${text} · ${labels.title}`}
                data-testid="ask-usage-chip"
                data-level={level}
            >
                <span>{text}</span>
                <svg aria-hidden="true" viewBox="0 0 12 12" className="h-2.5 w-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2.5 7.5 6 4l3.5 3.5" />
                </svg>
            </button>
            {open ? (
                <AskUsagePanel
                    labels={labels}
                    signedIn={signedIn}
                    usage={usage}
                    failed={failed}
                    live={live}
                    credits={credits}
                    getCreditsHref={getCreditsHref}
                    onClose={() => setOpen(false)}
                />
            ) : null}
        </>
    );
}

function Meter({labels, title, remaining, limit, resetsAt}: {labels: AskUsageLabels; title: string; remaining: number; limit: number; resetsAt: string | null}) {
    const level = messagesLevel(remaining, limit);
    const bar = level === "calm" ? "bg-primary-400" : level === "low" ? "bg-amber-300" : "bg-orange-400";
    const value = fill(labels.left, {remaining: Math.max(remaining, 0), limit});
    const left = resetIn(resetsAt);
    const time = left
        ? left.hours > 0
            ? fill(labels.timeHours, {hours: left.hours, minutes: left.minutes})
            : fill(labels.timeMinutes, {minutes: left.minutes})
        : null;
    return (
        <div className="px-4 py-3" role="group" aria-label={`${title}, ${value}`}>
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className={`text-sm font-semibold tabular-nums ${level === "calm" ? "text-ink-300" : level === "low" ? "text-amber-300" : "text-orange-400"}`}>{value}</p>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div className={`h-full rounded-full ${bar}`} style={{width: `${Math.round(fractionLeft(remaining, limit) * 100)}%`, minWidth: remaining > 0 ? "6px" : 0}} />
            </div>
            {time ? <p className="mt-1.5 text-[11px] leading-4 text-ink-400">{fill(labels.resets, {time})}</p> : null}
        </div>
    );
}

function AskUsagePanel({
    labels,
    signedIn,
    usage,
    failed,
    live,
    credits,
    getCreditsHref,
    onClose
}: {
    labels: AskUsageLabels;
    signedIn: boolean;
    usage: AskUsage | null;
    failed: boolean;
    live: UsageChat | null;
    credits: number | null;
    getCreditsHref: string;
    onClose: () => void;
}) {
    const closeRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        closeRef.current?.focus();
    }, []);
    const warningKind = usageWarning(credits, live);
    const warning = warningKind ? labels[WARNING_KEY[warningKind]] : null;
    const out = usageLevel(credits, live) === "out";
    const isPro = live?.isPro ?? usage?.speech?.isPro ?? false;
    const speech = usage?.speech ?? null;
    const resetsAt = usage?.chat?.resetsAt ?? live?.resetsAt ?? null;
    const canBuy = usage?.canBuy !== false;

    return (
        <div
            className="fixed inset-0 z-[70] flex flex-col justify-end bg-canvas-950/70"
            onClick={onClose}
            data-testid="ask-usage-sheet"
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={labels.title}
                className="mx-auto flex max-h-[85%] w-full max-w-lg flex-col border-t border-white/12 bg-canvas-900 pb-5 sm:mb-[max(1.5rem,10vh)] sm:border"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        event.stopPropagation();
                        onClose();
                    }
                }}
            >
                <div className="flex h-12 shrink-0 items-center gap-3 border-b border-white/[0.08] px-4">
                    <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-white">{labels.title}</h2>
                    <button ref={closeRef} type="button" onClick={onClose} className="text-sm font-semibold text-ink-300 transition-colors hover:text-white">
                        {labels.close}
                    </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {warning ? (
                        <p
                            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold ${out ? "bg-orange-400/15 text-orange-300" : "bg-amber-300/15 text-amber-200"}`}
                            role="status"
                            data-testid="ask-usage-warning"
                        >
                            <span aria-hidden="true">!</span>
                            {warning}
                        </p>
                    ) : null}
                    {live || speech ? (
                        <section>
                            <div className="flex items-center justify-between px-4 pb-1 pt-4">
                                <h3 className="text-xs font-semibold text-ink-300">{labels.today}</h3>
                                {isPro ? <span className="rounded-full bg-primary-400 px-2 py-0.5 text-[10px] font-black text-canvas-950">{labels.pro}</span> : null}
                            </div>
                            {live && live.limit > 0 ? <Meter labels={labels} title={labels.messages} remaining={live.remaining} limit={live.limit} resetsAt={resetsAt} /> : null}
                            {speech && speech.limit > 0 ? <Meter labels={labels} title={labels.spoken} remaining={speech.remaining} limit={speech.limit} resetsAt={resetsAt} /> : null}
                        </section>
                    ) : null}
                    {signedIn ? (
                        <>
                            <section>
                                <h3 className="px-4 pb-1 pt-4 text-xs font-semibold text-ink-300">{labels.credits}</h3>
                                <div className="flex items-center gap-3 px-4 py-3" data-testid="ask-usage-credits">
                                    <p className="min-w-0 flex-1 font-display text-2xl font-bold tabular-nums text-white">
                                        {credits !== null ? creditsText(labels, credits) : "…"}
                                    </p>
                                    {canBuy ? (
                                        <Link
                                            href={getCreditsHref}
                                            onClick={onClose}
                                            className="inline-flex min-h-10 items-center rounded-full bg-primary-400 px-4 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300 active:bg-primary-500"
                                            data-testid="ask-usage-get-credits"
                                        >
                                            {labels.getCredits}
                                        </Link>
                                    ) : null}
                                </div>
                            </section>
                            <section>
                                <h3 className="px-4 pb-1 pt-4 text-xs font-semibold text-ink-300">{labels.history}</h3>
                                {usage?.recent && usage.recent.length > 0 ? (
                                    <ul className="divide-y divide-white/[0.08]">
                                        {usage.recent.map((item) => (
                                            <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-semibold text-white">{item.label}</p>
                                                    <p className="text-[11px] leading-4 text-ink-400">
                                                        {new Date(item.createdAt).toLocaleString(undefined, {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"})}
                                                    </p>
                                                </div>
                                                <p className={`text-base font-bold tabular-nums ${item.delta >= 0 ? "text-primary-300" : "text-white"}`}>{item.deltaText}</p>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="px-4 py-4 text-sm text-ink-300">
                                        {failed || (usage && usage.recent === null) ? labels.unavailable : usage ? labels.noHistory : "…"}
                                    </p>
                                )}
                            </section>
                        </>
                    ) : (
                        <p className="px-4 pt-4 text-sm leading-6 text-ink-300">{labels.signedOut}</p>
                    )}
                    <p className="px-4 pt-4 text-[11px] leading-4 text-ink-400">{labels.explain}</p>
                </div>
            </div>
        </div>
    );
}

/**
 * What a button that spends says it costs, in the same small voice, before it is pressed: "This costs 1 message." while today's last,
 * "This costs 2 Credits." once they have run out and the price in Credits is known (`creditCost`). Nothing for a signed-out reader or
 * until the numbers are read.
 */
export function AskUsageCost({labels, creditCost = null, className = ""}: {labels: AskUsageLabels; creditCost?: number | null; className?: string}) {
    const {usage} = useAskUsage(true, "");
    if (!usage?.signedIn || !usage.chat) return null;
    const cost = usageCost(usage.chat, creditCost, false);
    if (!cost) return null;
    const what = cost.kind === "message" ? labels.oneMessage : creditsText(labels, cost.cost);
    return (
        <p className={className || "text-center text-[12px] text-ink-300 [text-wrap:balance]"} data-testid="ask-usage-cost">
            {fill(labels.cost, {cost: what})}
        </p>
    );
}
