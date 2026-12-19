"use client";

import React, {useEffect, useId, useState} from "react";
import {OrderIcon} from "@/components/ask-animaldex/order-icons";
import {etaIsDue, etaText, hasEtaRow, notifyIsOn} from "@/lib/ark-cards/order-text";
import {fillCardWords} from "@/lib/ark-cards/words";
import type {MatchWords} from "@/lib/match-words";
import type {ArkOrderCard, ArkOrderEta, ArkOrderNotify} from "@/lib/ark-cards/types";

/**
 * The open order's time row (lane ORDER-ETA, iOS `ArkOrderETAViews.swift`; server switches `ark_order_eta`): when it should be done,
 * counted down live from the server's `order.eta.at` ("In about 6 min", then "Any moment now" with a soft pulse), how far it walks to
 * the animal it was sent to ("≈120 m away"), and the "Notify me" bell. The words are the server's; the minutes are the browser's own
 * for the reader's language. Drawn only when the server knows the time (never a made-up one).
 */

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
/** How often the countdown is read again (iOS: every 5 s). */
export const ETA_TICK_MS = 5_000;

/** The clock: now, read again every `every` ms; `pinned` (a fixture page, a test) stops it. */
export function useNow(pinned: number | undefined, every = ETA_TICK_MS): number {
    const [now, setNow] = useState(() => pinned ?? Date.now());
    useEffect(() => {
        if (pinned !== undefined) return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), every);
        return () => clearInterval(timer);
    }, [pinned, every]);
    return pinned ?? now;
}

/** "⏱ In about 6 min": a quiet accent pill that counts down; "Any moment now" with a breathing dot once it is due. */
export function EtaPill({eta, locale, pinnedNow}: {eta: ArkOrderEta; locale: string; pinnedNow?: number}) {
    const now = useNow(pinnedNow);
    const due = etaIsDue(eta, now);
    const text = etaText(eta, now, locale);
    return (
        <span
            className="inline-flex min-h-[26px] max-w-full items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold leading-4 tabular-nums text-primary-400"
            style={{backgroundColor: "rgb(var(--c-primary-text-400) / 0.12)", boxShadow: "inset 0 0 0 0.5px rgb(var(--c-primary-text-400) / 0.28)"}}
            data-testid="order-eta"
            data-due={due ? "true" : "false"}
        >
            {due ? (
                <span aria-hidden="true" className="relative grid h-3 w-3 shrink-0 place-items-center">
                    <span className="absolute inset-0 rounded-full bg-[rgb(var(--c-primary-text-400))] opacity-35 motion-safe:animate-ping" />
                    <span className="block h-1.5 w-1.5 rounded-full bg-[rgb(var(--c-primary-text-400))]" />
                </span>
            ) : (
                <span aria-hidden="true" className="shrink-0"><OrderIcon.clock size={12} /></span>
            )}
            <span className="truncate">{text}</span>
        </span>
    );
}

/** "≈120 m away": how far it walks to the animal the order is aimed at (the measure made when it was judged). */
export function AwayLabel({metres, words}: {metres: number; words: Pick<MatchWords, "orderAwayMetres">}) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-medium leading-4 text-ink-400" data-testid="order-away">
            <span aria-hidden="true" className="shrink-0"><OrderIcon.route size={12} /></span>
            <span className="truncate">{fillCardWords(words.orderAwayMetres, {count: metres})}</span>
        </span>
    );
}

/**
 * The bell: filled and accent when a push will come, a quiet slashed bell when not. A switch for a screen reader, named by the
 * server's label ("Notify me") and described by its hint; 44 px to tap, 32 px to see. Without a way to store the tap (`onToggle`
 * null) it shows how it stands and does nothing.
 */
export function NotifyBell({notify, on, working, onToggle}: {notify: ArkOrderNotify; on: boolean; working: boolean; onToggle: ((next: boolean) => void) | null}) {
    const hintId = useId();
    return (
        <>
            <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={notify.label}
                aria-describedby={notify.hint ? hintId : undefined}
                aria-busy={working || undefined}
                disabled={!onToggle || working}
                onClick={() => onToggle?.(!on)}
                className={`-mr-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full ${FOCUS}`}
                data-testid="order-notify"
                data-on={on ? "true" : "false"}
            >
                <span
                    aria-hidden="true"
                    className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${working ? "opacity-60" : ""} ${on ? "bg-primary-400 text-canvas-950" : "bg-white/[0.08] text-ink-300"}`}
                    style={on ? undefined : {boxShadow: "inset 0 0 0 0.5px rgba(255, 255, 255, 0.14)"}}
                >
                    {on ? <OrderIcon.bell size={15} /> : <OrderIcon.bellOff size={15} />}
                </span>
            </button>
            {notify.hint ? <span id={hintId} className="sr-only">{notify.hint}</span> : null}
        </>
    );
}

/** The row under the order's title: the time to done and the distance on the left, the bell on the right. Any of them may be absent. */
export function EtaRow({card, words, locale, pinnedNow, notifyChoice, notifyWorking, onNotify}: {
    card: ArkOrderCard;
    words: Pick<MatchWords, "orderAwayMetres">;
    locale: string;
    pinnedNow?: number;
    /** The person's own tap, drawn at once until the server's card says the same. */
    notifyChoice?: boolean;
    notifyWorking?: boolean;
    onNotify?: ((next: boolean) => void) | null;
}) {
    if (!hasEtaRow(card)) return null;
    const {eta, notify, awayM} = card.order;
    return (
        <div className="flex items-center gap-2" data-testid="order-eta-row">
            {eta ? <EtaPill eta={eta} locale={locale} pinnedNow={pinnedNow} /> : null}
            {awayM ? <AwayLabel metres={awayM} words={words} /> : null}
            <span className="flex-1" />
            {notify ? <NotifyBell notify={notify} on={notifyIsOn(card, notifyChoice)} working={Boolean(notifyWorking)} onToggle={onNotify ?? null} /> : null}
        </div>
    );
}
