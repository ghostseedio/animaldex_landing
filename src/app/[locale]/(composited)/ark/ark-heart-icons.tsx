import React from "react";
import {arkHeartsMax, clampArkHearts} from "@/lib/ark-hearts";
import {HALF_HEART_CLASS, HALF_HEART_PATH, heartFill, heldHearts, type HeartFill} from "@/lib/heart-numbers";

/** One heart of a row: whole, half (its left half filled) or empty. */
export function HeartIcon({fill, className, size}: {fill: HeartFill; className?: string; size?: number}) {
    return (
        <svg viewBox="0 0 24 24" className={[className, fill === "half" ? HALF_HEART_CLASS : ""].filter(Boolean).join(" ") || undefined} style={size ? {width: size, height: size} : undefined} fill={fill === "full" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" aria-hidden="true" data-heart={fill}>
            <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
            {fill === "half" ? <path d={HALF_HEART_PATH} fill="currentColor" stroke="none" /> : null}
        </svg>
    );
}

/** ♥♥♡: an Ark animal's hearts (its lives), filled for each one left; `half`: one of them is a half now. Decorative: its holder says the count in words. */
export function ArkHeartIcons({hearts, half = false, size = 14}: {hearts: number; half?: boolean; size?: number}) {
    const held = heldHearts(clampArkHearts(hearts), half);
    return (
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[#ff8f8f]" aria-hidden="true">
            {Array.from({length: arkHeartsMax()}, (_, index) => <HeartIcon key={index} fill={heartFill(index, held)} size={size} />)}
        </span>
    );
}
