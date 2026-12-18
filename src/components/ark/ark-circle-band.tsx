"use client";

/**
 * The Circle band on the Bond screen (lane WEB-CARDS, FLOWS 2.6; DECISIONS-UX U15): one band in the screen's own stack (not a
 * card on top): the top three faces and "See all", which opens the whole Circle in place. Opened straight to the whole Circle
 * from the chat's circle link. Drawn only while the Circle is on for this person (`available`); a Circle that cannot be read
 * says so with a way to try again, and a copy from the device says "Saved copy". Chat chunk only.
 */

import React from "react";
import {ArkCircleBands, ArkFaceRow, type CircleLoad} from "@/components/ark/ark-circle";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkCardAction, ArkCircleCard} from "@/lib/ark-cards/types";

export default function ArkCircleBand({card, load, saved, available, words = ARK_CARD_WORDS_EN, locale = "en", animalName, expanded, onToggle, onRetry, onTalk}: {
    card: ArkCircleCard | null;
    load: CircleLoad;
    saved: boolean;
    available: boolean;
    words?: ArkCardWords;
    locale?: string;
    animalName: string;
    expanded: boolean;
    onToggle: () => void;
    onRetry: () => void;
    onTalk?: ((action: ArkCardAction) => void) | null;
}) {
    if (!available) return null;
    const heading = card?.title ?? words.circle.heading;
    const preview = card ? card.bands.flatMap((band) => band.entries.map((entry) => ({entry, band: band.key}))).filter((row) => row.band === "friends").slice(0, 3) : [];
    const hasMore = Boolean(card && (card.bands.length > 1 || card.bands.some((band) => band.entries.length > 3)));
    return (
        <section id="bond-circle" aria-label={heading} className="border-b border-white/[0.08]" data-testid="bond-circle" data-expanded={expanded}>
            <div className="flex items-center justify-between px-5 pb-1 pt-4">
                <h3 className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">{heading}</h3>
                {card && !card.empty && (hasMore || expanded) ? (
                    <button type="button" onClick={onToggle} aria-expanded={expanded} className="inline-flex min-h-[44px] items-center text-[12px] font-bold text-primary-text-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" data-testid="bond-circle-toggle">
                        {expanded ? words.circle.showLess : words.circle.seeAll}
                    </button>
                ) : null}
            </div>
            {expanded || !card || card.empty ? (
                <ArkCircleBands card={card} words={words} animalName={animalName} locale={locale} load={load} saved={saved} onRetry={onRetry} onTalk={onTalk ? (() => onTalk(card!.actions.find((action) => action.type === "talk")!)) : null} />
            ) : (
                <ul className="m-0 list-none p-0" data-testid="bond-circle-preview">
                    {saved ? <li role="status" className="px-4 pb-1 text-[11px] font-semibold text-ink-400">{words.circle.saved}</li> : null}
                    {preview.map(({entry, band}) => <ArkFaceRow key={`${entry.other.animalId ?? entry.other.name}`} entry={entry} band={band} words={words} locale={locale} now={Date.now()} />)}
                </ul>
            )}
        </section>
    );
}
