"use client";

/**
 * "Who's around" under an open order (AROUND-ME 2026-12-19, iOS `ArkOrderAroundToggle`): an order aimed at another animal, or one whose
 * stakes name who is near, can show who lives around the chat's own animal: its mini radar (`ArkAroundPanel`), folded until asked for.
 * Where the stakes name a hunter it stands open by itself (the owner, 26 December 2026); folded by the person, it stays folded for that
 * card. Never an empty space: a grey box while it is read, and with nothing to draw one tap reads again.
 * Draws nothing outside the owner's own card chat (no card, no read). A radar dot's button puts the @mention in the message bar.
 */

import React, {lazy, Suspense, useContext, useEffect, useId, useState} from "react";
import {useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import SurfaceBoundary from "@/components/error-boundary";
import {AnimalChatBlockContext} from "@/components/ask-animaldex/animal-chat-blocks";
import {arkAroundCard, loadArkAround, useArkAround} from "@/components/ark/use-ark-around";
import type {ArkAroundRead} from "@/lib/ark-around-me";
import {dismissArkCard, isArkCardDismissed} from "@/lib/ark-cards/dismissals";
import type {ArkOrderCard} from "@/lib/ark-cards/types";

const ArkAroundPanelLazy = lazy(() => import("@/components/ark/ark-around-panel").then((module) => ({default: module.ArkAroundPanel})));

/** The acts an order can aim at one animal (ark-will judge.ts TARGET_ACTS; iOS `ArkOrderAroundToggle.aimedActs`). */
const AIMED_ACTS = new Set(["befriend", "approach", "follow", "play", "flee", "hunt", "warn_group", "fight", "challenge"]);

/** Whether an order's card is one that can show who is around: it names what is near (stakes), or its act is one aimed at an animal (iOS). */
export function orderShowsAround(order: Pick<ArkOrderCard["order"], "stakes"> & {act?: string | null}): boolean {
    return Boolean(order.stakes) || AIMED_ACTS.has(order.act ?? "");
}

/** Whether "Right now" names a hunter: the chip with the claw. */
export function orderNamesHunter(order: Pick<ArkOrderCard["order"], "stakes">): boolean {
    return order.stakes?.items?.some((item) => item.icon === "claw") === true;
}

/** Whether the read has something for the map's place: the radar, or the sentence that says why there is none. */
function drawsAround(read: ArkAroundRead | null): boolean {
    return Boolean(read && (read.around || read.aroundReason));
}

const store = () => (typeof window === "undefined" ? null : window.localStorage);
/** Kept with the closed cards, so that a map the person folded is folded after a reload too. */
const foldedKey = (orderId: string) => `around:${orderId}`;

export default function OrderAroundToggle({orderId, hunter}: {orderId: string; hunter: boolean}) {
    const context = useContext(AnimalChatBlockContext);
    const words = useMatchWords();
    const locale = useShellLocale();
    /** What the person did with it; null: nothing yet, so the hunter decides. */
    const [choice, setChoice] = useState<boolean | null>(() => (isArkCardDismissed(store(), foldedKey(orderId)) ? false : null));
    const [attempt, setAttempt] = useState(0);
    /** The last read (or the drawing of it) came to nothing: its own quiet reads later do not bring the grey box back. */
    const [nothing, setNothing] = useState(false);
    const panelId = useId();
    const captureId = context?.captureId ?? null;
    const open = choice ?? hunter;
    const {read, loading} = useArkAround(open ? captureId : null, locale);
    const draws = drawsAround(read);
    useEffect(() => {
        if (open && !loading) setNothing(!draws);
    }, [open, loading, draws, attempt]);
    if (!context || !captureId) return null;
    const empty = open && (nothing || (!draws && !loading));
    const box = <div role="status" aria-label={words.aroundLoading} className="h-[220px] rounded-inline bg-white/[0.06] motion-safe:animate-pulse" data-testid="order-around-loading" />;
    const tap = () => {
        if (empty) {
            setNothing(false);
            void loadArkAround(arkAroundCard(captureId), locale, true);
            setAttempt((value) => value + 1);
            return;
        }
        if (open) dismissArkCard(store(), foldedKey(orderId));
        setChoice(!open);
    };
    return (
        <div className="flex flex-col items-start gap-2" data-testid="order-around">
            <button
                type="button"
                onClick={tap}
                aria-expanded={empty ? undefined : open}
                aria-controls={empty ? undefined : panelId}
                className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold leading-4 text-ink-300 transition-colors hover:text-white"
                data-testid="order-around-toggle"
            >
                <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="2" />
                    <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5" />
                </svg>
                {words.orderWhosAround}
                {empty ? <span className="text-primary-400">{"\u00b7 "}{words.tryAgain}</span> : (
                    <svg viewBox="0 0 24 24" className="h-[9px] w-[9px]" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={open ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
                    </svg>
                )}
            </button>
            {open && !empty ? (
                <div id={panelId} className="w-full" data-testid="order-around-panel">
                    {draws ? (
                        <SurfaceBoundary name="order-around" resetKey={`${captureId}|${attempt}`} onError={() => setNothing(true)}>
                            <Suspense fallback={box}>
                                <ArkAroundPanelLazy captureId={captureId} focus="around" compact centreName={context.animalName} onMention={context.attachMention ?? undefined} />
                            </Suspense>
                        </SurfaceBoundary>
                    ) : box}
                </div>
            ) : null}
        </div>
    );
}
