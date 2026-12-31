"use client";

import {useEffect, useRef} from "react";
import Link from "@/app/[locale]/_components/link";
import {useLatest} from "@/app/[locale]/(authenticated)/app/messages/_components/dm-ui";
import {GuideCoverTiles} from "@/components/wildlife-guides/guide-ui";
import {PRIMARY_CAPSULE, SECONDARY_CAPSULE} from "@/components/ui/grouped-list";
import {formatGuidePrice, guidePath, type GuideCard} from "@/lib/virtual-wildlife-guides";
import type {DirectMessageGateReason} from "@/lib/direct-message-gate";
import {fillWords, type DirectMessageWords} from "@/lib/direct-message-words";

/**
 * The Wildlife Guide messaging gate's unlock sheet (iOS's): to start a chat
 * with this person, get one of their guides. Their guides as cards (cover,
 * place, animals, price as the web shows guide prices), "View guide" opens
 * the first one's page, "Not now" closes the sheet.
 * Who sells no guide (`follow_required`): "Messages are locked", what opens
 * them, and the way to their profile, where one can follow them.
 */
export default function GuideGateSheet({name, reason, guides, profilePath, locale, words, onClose}: {
    name: string;
    reason: DirectMessageGateReason;
    guides: GuideCard[];
    profilePath: string | null;
    locale: string;
    words: DirectMessageWords;
    onClose: () => void;
}) {
    const ref = useRef<HTMLDivElement | null>(null);
    const close = useLatest(onClose);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") close.current();
        };
        document.addEventListener("keydown", onKey);
        ref.current?.focus();
        return () => document.removeEventListener("keydown", onKey);
    }, [close]);

    const shown = guides.slice(0, 4);
    const first = shown[0] ?? null;
    const byFollowing = reason === "follow_required" || !first;
    const title = byFollowing ? words.lockedTitle : fillWords(words.guideGateTitle, {name});

    return (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 sm:items-center sm:px-6" role="presentation" onClick={onClose} data-testid="guide-gate">
            <div
                ref={ref}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className="w-full max-w-[440px] overflow-hidden rounded-t-sheet bg-[#1f1f21] pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_24px_60px_rgba(0,0,0,0.6)] focus:outline-none sm:rounded-card sm:pb-4"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="px-5 pb-4 pt-6">
                    <h2 className="font-display text-[22px] font-bold leading-tight text-white">{title}</h2>
                    <p className="mt-2 text-[15px] leading-6 text-white/70">{byFollowing ? words.lockedBody : words.guideGateBody}</p>
                </div>
                {!byFollowing ? (
                    <ul className="border-t border-white/10">
                        {shown.map((card) => (
                            <li key={card.id} className="border-b border-white/10">
                                <Link href={guidePath(card)} className="flex items-center gap-3 px-5 py-3 transition hover:bg-white/[0.04]" data-testid="guide-gate-card">
                                    <span className="block h-14 w-14 shrink-0 overflow-hidden rounded-panel">
                                        <GuideCoverTiles media={card.coverMedia} banner={card.banner} size={56} />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[16px] font-medium text-white">{card.areaLabel || card.title}</span>
                                        <span className="mt-0.5 block truncate text-[13px] text-white/60">
                                            {card.speciesCount === 1 ? words.guideGateAnimalsOne : fillWords(words.guideGateAnimalsOther, {count: card.speciesCount})}
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-[15px] font-semibold text-white">{formatGuidePrice(card.amountMinor, card.currencyCode, locale)}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : null}
                <div className="flex flex-col gap-2.5 px-5 pt-4">
                    {!byFollowing && first ? <Link href={guidePath(first)} className={PRIMARY_CAPSULE} data-testid="guide-gate-view">{words.guideGateView}</Link> : null}
                    {byFollowing && profilePath ? <Link href={profilePath} className={PRIMARY_CAPSULE} data-testid="guide-gate-profile">{words.viewProfile}</Link> : null}
                    <button type="button" onClick={onClose} className={`${SECONDARY_CAPSULE} w-full`} data-testid="guide-gate-not-now">{words.guideGateNotNow}</button>
                </div>
            </div>
        </div>
    );
}
