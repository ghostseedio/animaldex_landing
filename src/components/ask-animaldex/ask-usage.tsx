"use client";

/**
 * USAGE-CLARITY (owner 2026-12-22: "a circle progress kinda icon ... in the top right of the text input field but only when it's
 * focused"): a small ring in the corner of the message field, drawn only while the field is focused. It fills with the messages
 * used today out of the day's allowance, goes amber before the end, and a tap opens the usage panel: today's messages and spoken
 * replies with when they come back, the Credit balance, the last few charges and refunds, and (for a signed-in reader past thirteen)
 * the way to get more. Everything is read from `GET /api/ask/usage`; nothing here changes what anything costs.
 *
 * This file is loaded lazily (the chat's first JS has no room for it) and finds its field itself: it sits in the field's row, reads
 * where the textarea ends, and keeps the typed words clear of the corner while the ring is there.
 */

import Link from "next/link";
import {createPortal} from "react-dom";
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from "react";
import {
    fractionLeft,
    resetIn,
    usageLevel,
    usageRingLabel,
    usedFraction,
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
            const response = await fetch(`/api/ask/usage?locale=${encodeURIComponent(document.documentElement.lang)}`, {cache: "no-store", credentials: "same-origin"});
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

const RING_BOX = 28;
const RING_R = 7.5;
const RING_C = 2 * Math.PI * RING_R;
const RING_STROKE: Record<UsageLevel, string> = {calm: "text-primary-400", low: "text-amber-300", out: "text-orange-400"};

export default function AskUsageRing({
    labels,
    signedIn,
    quota,
    focused,
    getCreditsHref
}: {
    labels: AskUsageLabels;
    signedIn: boolean;
    /** The thread's own count, newer than anything fetched here. */
    quota: {remaining: number | null; limit: number | null; isPro?: boolean; creditBalance?: number | null; paying?: boolean};
    /** Whether the message field has the focus: the ring is drawn only then. */
    focused: boolean;
    getCreditsHref: string;
}) {
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<{left: number; top: number} | null>(null);
    const anchor = useRef<HTMLSpanElement>(null);
    const moved = `${quota.remaining ?? ""}:${quota.creditBalance ?? ""}:${quota.paying ? 1 : 0}`;
    const {usage, failed, reload} = useAskUsage(signedIn && (focused || open), moved);

    const live: UsageChat | null = quota.remaining !== null && quota.limit !== null
        ? {remaining: quota.remaining, limit: quota.limit, isPro: quota.isPro === true, resetsAt: usage?.chat?.resetsAt ?? null}
        : usage?.chat ?? null;
    const credits = signedIn ? usage?.credits ?? quota.creditBalance ?? null : null;
    const visible = focused && live !== null && live.limit > 0;

    // The ring stands where the textarea ends, on its first line; the typed words keep clear of it.
    useLayoutEffect(() => {
        if (!visible) {
            setPlace(null);
            return;
        }
        const form = anchor.current?.parentElement;
        const field = form?.querySelector("textarea");
        if (!form || !field) return;
        if (getComputedStyle(form).position === "static") form.style.position = "relative";
        const before = field.style.paddingRight;
        field.style.paddingRight = `${RING_BOX}px`;
        const measure = () => setPlace({left: field.offsetLeft + field.offsetWidth - RING_BOX, top: field.offsetTop + 4});
        measure();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        observer?.observe(field);
        observer?.observe(form);
        return () => {
            observer?.disconnect();
            field.style.paddingRight = before;
        };
    }, [visible]);

    const level = usageLevel(credits, live);
    const label = usageRingLabel({
        credits: credits !== null ? creditsText(labels, credits) : null,
        messages: live && live.limit > 0 ? fill(labels.chipMessages, {remaining: Math.max(live.remaining, 0), limit: live.limit}) : null
    }) ?? labels.title;
    const used = live ? usedFraction(live.remaining, live.limit) : 0;

    return (
        <>
            <span ref={anchor} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-0 w-0" />
            {visible && place ? (
                <button
                    type="button"
                    // Keeps the field focused through the press: a blur would take the ring away before the tap lands.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                        setOpen(true);
                        if (signedIn) void reload();
                    }}
                    style={{left: place.left, top: place.top, width: RING_BOX, height: RING_BOX}}
                    className={`absolute z-10 grid place-items-center rounded-full transition-colors hover:bg-white/10 ${RING_STROKE[level]}`}
                    aria-haspopup="dialog"
                    aria-label={label}
                    data-testid="ask-usage-ring"
                    data-level={level}
                >
                    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-[18px] w-[18px] -rotate-90" fill="none" strokeWidth="2.5">
                        <circle cx="10" cy="10" r={RING_R} stroke="currentColor" strokeOpacity="0.18" />
                        <circle cx="10" cy="10" r={RING_R} stroke="currentColor" strokeLinecap="round" strokeDasharray={RING_C} strokeDashoffset={RING_C * (1 - used)} />
                    </svg>
                </button>
            ) : null}
            {/* On the page itself: the field's own blur makes it the box a fixed panel would be measured against. */}
            {open ? createPortal(
                <AskUsagePanel
                    labels={labels}
                    signedIn={signedIn}
                    usage={usage}
                    failed={failed}
                    live={live}
                    credits={credits}
                    getCreditsHref={getCreditsHref}
                    onClose={() => setOpen(false)}
                />,
                document.body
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
    const isPro = usage?.chat?.isPro ?? live?.isPro ?? usage?.speech?.isPro ?? false;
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
                    {/* (A cross, as every other sheet closes; the word stays its name. 44 px to tap.) */}
                    <button ref={closeRef} type="button" onClick={onClose} aria-label={labels.close} title={labels.close} className="-me-2.5 grid h-11 w-11 shrink-0 place-items-center text-ink-300 transition-colors hover:text-white">
                        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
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
