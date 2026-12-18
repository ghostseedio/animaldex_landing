"use client";

/**
 * "Right now" at the top of the Ark pill's sheet (the owner, 2026-12-19, as iOS's ArkRightNowSection: a tap on the pill should say
 * how the animal is, not only how old it is and where it lives). It holds what the chat already reads for its needs strip, so
 * there is no new call for the bars:
 *
 *   where   the habitat ("The grassland": `ark_talk_open_v1`'s public header, which answers with the switch off) and the place
 *           the card already knows ("Wild" or "Zoo", S7)
 *   needs   hunger, fear and energy as three pips with the server's word and an icon (`voyage_animal_needs_v1`, the same read
 *           as the strip); trust in words only, once the person has given it a warning (the server sends no trust row until then)
 *
 * Never numbers. Pips are a shape, the word says which way it reads and the icon is its own shape per need, so colour is never the
 * only signal. Draws nothing until it has something true to say. The needs are last known (greyed, with the strip's own note)
 * while the read is offline.
 */

import {useEffect, useState} from "react";
import {NeedsRows} from "@/components/companions/bond-needs";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkNeedsCard} from "@/lib/ark-cards/types";
import {decodeArkTalkOpen} from "@/lib/ark-talk";

/** The habitat as the Ark's public header words it, kept for ten minutes: it does not change by the minute. */
const KEEP_MS = 10 * 60_000;
const RETRY_MS = 60_000;
const zones = new Map<string, {label: string | null; at: number}>();
const inFlight = new Map<string, Promise<string | null>>();

async function readZone(animalId: string, locale: string): Promise<string | null> {
    const kept = zones.get(animalId);
    if (kept && Date.now() - kept.at < KEEP_MS) return kept.label;
    const pending = inFlight.get(animalId);
    if (pending) return pending;
    const call = (async () => {
        try {
            const response = await fetch(`/api/ark/talk/open?animal=${encodeURIComponent(animalId)}&locale=${encodeURIComponent(locale)}`, {credentials: "same-origin", cache: "no-store"});
            if (!response.ok) throw new Error("unavailable");
            const body = await response.json() as {open?: unknown};
            const label = decodeArkTalkOpen(body.open)?.zoneLabel ?? null;
            zones.set(animalId, {label, at: Date.now()});
            return label;
        } catch {
            // Nothing is drawn for a failure; the next open after a minute asks again.
            zones.set(animalId, {label: kept?.label ?? null, at: Date.now() - KEEP_MS + RETRY_MS});
            return kept?.label ?? null;
        } finally {
            inFlight.delete(animalId);
        }
    })();
    inFlight.set(animalId, call);
    return call;
}

/** The animal's habitat label ("The woodland"), or null while unknown or where the Ark's talk read is off. */
export function useArkZoneLabel(animalId: string | null | undefined, locale: string): string | null {
    const [label, setLabel] = useState<string | null>(() => (animalId ? zones.get(animalId)?.label ?? null : null));
    useEffect(() => {
        if (!animalId) {
            setLabel(null);
            return undefined;
        }
        let cancelled = false;
        void readZone(animalId, locale).then((value) => {
            if (!cancelled) setLabel(value);
        });
        return () => {
            cancelled = true;
        };
    }, [animalId, locale]);
    return label;
}

function PinIcon() {
    return (
        <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.4" />
        </svg>
    );
}

export default function ArkRightNow({title, placeText, card, stale, words = ARK_CARD_WORDS_EN, locale}: {
    /** "Right now". */
    title: string;
    /** "The grassland · Wild": the habitat, then the place the card knows; null while neither is known. */
    placeText: string | null;
    /** The needs read; null where there is none (the switch is off, or it has nothing for this animal). */
    card: ArkNeedsCard | null;
    stale: boolean;
    words?: ArkCardWords;
    locale: string;
}) {
    const rows = card && card.items.length > 0 ? card : null;
    if (!placeText && !rows) return null;
    return (
        <section aria-label={title} className="mt-4" data-testid="ark-right-now">
            <h3 className="font-display text-[15px] font-extrabold leading-5 text-white">{title}</h3>
            {placeText ? (
                <p className="mt-2.5 flex items-start gap-3 text-[15px] font-semibold leading-5 text-white" data-testid="ark-right-now-place">
                    <span className="grid h-6 w-6 shrink-0 place-items-center text-white/60"><PinIcon /></span>
                    <span>{placeText}</span>
                </p>
            ) : null}
            {rows ? (
                <div className={`mt-2.5 ${stale ? "opacity-60" : ""}`} data-testid="ark-right-now-needs">
                    <NeedsRows card={rows} locale={locale} now={Date.now()} edge="px-0" />
                    {stale ? <p className="mt-1.5 text-[12px] leading-4 text-white/55" role="status">{words.needs.offline}</p> : null}
                </div>
            ) : null}
        </section>
    );
}
