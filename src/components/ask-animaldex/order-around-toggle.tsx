"use client";

/**
 * "Who's around" under an open order (AROUND-ME 2026-12-19, iOS `ArkOrderAroundToggle`): an order aimed at another animal, or one whose
 * stakes name who is near, can show who lives around the chat's own animal: its mini radar (`ArkAroundPanel`), folded until asked for.
 * Draws nothing outside the owner's own card chat (no card, no read). A radar dot's button puts the @mention in the message bar.
 */

import {lazy, Suspense, useContext, useId, useState} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import SurfaceBoundary from "@/components/error-boundary";
import {AnimalChatBlockContext} from "@/components/ask-animaldex/animal-chat-blocks";
import type {ArkOrderCard} from "@/lib/ark-cards/types";

const ArkAroundPanelLazy = lazy(() => import("@/components/ark/ark-around-panel").then((module) => ({default: module.ArkAroundPanel})));

/** The acts an order can aim at one animal (ark-will judge.ts TARGET_ACTS; iOS `ArkOrderAroundToggle.aimedActs`). */
const AIMED_ACTS = new Set(["befriend", "approach", "follow", "play", "flee", "hunt", "warn_group", "fight", "challenge"]);

/** Whether an order's card is one that can show who is around: it names what is near (stakes), or its act is one aimed at an animal (iOS). */
export function orderShowsAround(order: Pick<ArkOrderCard["order"], "stakes"> & {act?: string | null}): boolean {
    return Boolean(order.stakes) || AIMED_ACTS.has(order.act ?? "");
}

export default function OrderAroundToggle() {
    const context = useContext(AnimalChatBlockContext);
    const words = useMatchWords();
    const [open, setOpen] = useState(false);
    const panelId = useId();
    const captureId = context?.captureId ?? null;
    if (!context || !captureId) return null;
    return (
        <div className="flex flex-col items-start gap-2" data-testid="order-around">
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-controls={panelId}
                className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold leading-4 text-ink-300 transition-colors hover:text-white"
                data-testid="order-around-toggle"
            >
                <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="2" />
                    <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5" />
                </svg>
                {words.orderWhosAround}
                <svg viewBox="0 0 24 24" className="h-[9px] w-[9px]" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={open ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
                </svg>
            </button>
            {open ? (
                <div id={panelId} className="w-full" data-testid="order-around-panel">
                    <SurfaceBoundary name="order-around" resetKey={captureId}>
                        <Suspense fallback={<div className="h-[120px] animate-pulse rounded-inline bg-white/[0.04]" aria-hidden="true" />}>
                            <ArkAroundPanelLazy captureId={captureId} focus="around" compact centreName={context.animalName} onMention={context.attachMention ?? undefined} />
                        </Suspense>
                    </SurfaceBoundary>
                </div>
            ) : null}
        </div>
    );
}
