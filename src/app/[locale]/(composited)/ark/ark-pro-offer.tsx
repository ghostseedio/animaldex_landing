"use client";

import {useSurvivalOn} from "@/components/survival/survival-config";
import React, {useEffect, useState} from "react";
import {arkProOfferHref, countArkProOffer, isArkPro, readArkPro, type ArkProOfferReason} from "@/ark-scene/pro-gate";

/**
 * The Pro offer in the Ark (GROWTH item 4): one line and a button at the moment it matters, never a wall; dismissed
 * with ×. The existing Pro page and prices only (`/app/credits#pro`); each line says only what Pro really gives
 * (`web-store-catalog.ts` WEB_STORE_PRO_BENEFITS, and Pro's free upkeep in `ark-upkeep.ts`). Never shown to a Pro
 * player. Counted: seen once per reason per visit, and taps (no user, `ark-measure.ts`).
 */

export const ARK_PRO_OFFER_ENGLISH: Record<ArkProOfferReason, string> & {button: string; close: string} = {
    // (Pro does not add steering time: the line is what it does give.)
    steer_limit: "Back tomorrow. With Pro your captures are unlimited, so more of your animals come aboard.",
    upkeep_export: "With Pro your pets, farm and zoo animals stay aboard free, with no upkeep.",
    pair_full: "Pair full. With Pro captures are unlimited: bring a new species aboard.",
    photo_filter: "This filter comes with AnimalDex Pro.",
    photo_watermark: "Pro photos can leave out the mark.",
    button: "See Pro",
    close: "Close"
};

const seen = new Set<ArkProOfferReason>();

/** The reader's `ark.proOffer` words, set by the page (`ArkGrowth`, the upkeep card); English key by key where absent. */
let pageWords: Partial<typeof ARK_PRO_OFFER_ENGLISH> | null = null;
export function setArkProOfferWords(words: unknown): void {
    if (words && typeof words === "object") pageWords = words as Partial<typeof ARK_PRO_OFFER_ENGLISH>;
}

type Props = {
    reason: ArkProOfferReason;
    locale?: string | null;
    words?: Partial<typeof ARK_PRO_OFFER_ENGLISH>;
    /** Absent: no × (the offer sits inside a sheet that closes itself). */
    onClose?: () => void;
    className?: string;
};

export default function ArkProOffer({reason, locale, words: given, onClose, className = ""}: Props) {
    const words = {...ARK_PRO_OFFER_ENGLISH, ...pageWords, ...given};
    const [pro, setPro] = useState<boolean | null>(isArkPro());
    useEffect(() => {
        let live = true;
        if (isArkPro() === null) void readArkPro().then(() => live && setPro(isArkPro()));
        return () => {
            live = false;
        };
    }, []);
    useEffect(() => {
        if (pro === true || seen.has(reason)) return;
        seen.add(reason);
        countArkProOffer("ark_pro_offer_seen", reason);
    }, [pro, reason]);
    // Once Pro no longer covers upkeep, there is nothing to offer for it.
    const upkeepCharged = useSurvivalOn(reason === "upkeep_export", "proUpkeep");
    if (pro === true) return null;
    if (upkeepCharged) return null;
    return (
        <div data-testid="ark-pro-offer" data-reason={reason} className={`pointer-events-auto flex w-full max-w-md items-center gap-3 border border-white/10 bg-[#141414] px-3 py-2.5 text-white shadow-2xl ${className}`}>
            <p className="min-w-0 flex-1 text-[13px] leading-snug">{words[reason]}</p>
            <a
                href={arkProOfferHref(reason, locale)}
                onClick={() => countArkProOffer("ark_pro_offer_tap", reason)}
                className="inline-flex h-9 shrink-0 items-center bg-[#c8fa63] px-3.5 text-[13px] font-bold text-[#0e140e] hover:bg-[#dcff9a]"
            >
                {words.button}
            </a>
            {onClose ? (
                <button type="button" onClick={onClose} aria-label={words.close} className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-[16px] text-white/60 hover:text-white">
                    ×
                </button>
            ) : null}
        </div>
    );
}
