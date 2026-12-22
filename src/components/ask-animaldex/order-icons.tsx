import React from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";

/**
 * The few shapes the order card's story and time rows add to the cards' own set (`ark-card-icons.tsx`): a herd, a shield, a
 * star, a bell (on, off), a clock, a sparkle, a route, a camera. Every one is a distinct SHAPE used beside a word, decorative
 * (`aria-hidden`), drawn on a 24 x 24 grid in the current text colour, like the cards' own.
 */

type IconProps = {size?: number; className?: string};

function Svg({size = 16, className, fill, children}: IconProps & {fill?: boolean; children: React.ReactNode}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={fill ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
            className={className}
        >
            {children}
        </svg>
    );
}

export const OrderIcon = {
    /** Its kind nearby (the server's `herd`): three heads. */
    herd: (p: IconProps) => <Svg {...p}><circle cx="12" cy="8" r="2.6" /><circle cx="5.5" cy="10.5" r="2.1" /><circle cx="18.5" cy="10.5" r="2.1" /><path d="M7.5 19c0-2.8 2.2-4.6 4.5-4.6s4.5 1.8 4.5 4.6" /><path d="M1.8 17.5c0-1.9 1.4-3.2 3.2-3.2" /><path d="M22.2 17.5c0-1.9-1.4-3.2-3.2-3.2" /></Svg>,
    /** Believes your warnings (`shield`). */
    shield: (p: IconProps) => <Svg {...p}><path d="M12 3l7.5 3v5.5c0 4.4-3.1 7.9-7.5 9.5-4.4-1.6-7.5-5.1-7.5-9.5V6z" /></Svg>,
    /** Our first adventure (`star`). */
    star: (p: IconProps) => <Svg {...p}><path d="M12 3.5l2.5 5.3 5.8.8-4.2 4.1 1 5.8-5.1-2.8-5.1 2.8 1-5.8-4.2-4.1 5.8-.8z" /></Svg>,
    /** A plain dot: the shape of an icon key this build does not know. */
    dot: (p: IconProps) => <Svg {...p} fill><circle cx="12" cy="12" r="4" /></Svg>,
    /** The bell, a push will come. */
    bell: (p: IconProps) => <Svg {...p} fill><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z" /><path d="M10 21a2 2 0 0 0 4 0" fill="none" /></Svg>,
    /** The bell, none will. */
    bellOff: (p: IconProps) => <Svg {...p}><path d="M6 17V11a6 6 0 0 1 9-5.2" /><path d="M18 11v6l1.5 2H8" /><path d="M10 21a2 2 0 0 0 4 0" /><path d="M4 4l16 16" /></Svg>,
    /** The deal is agreed: a filled ring with a check. */
    checkCircle: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M8 12.5l3 3 5-6" /></Svg>,
    /** The time to done. */
    clock: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Svg>,
    /** The moment. */
    sparkles: (p: IconProps) => <Svg {...p}><path d="M10 4l1.6 4.4L16 10l-4.4 1.6L10 16l-1.6-4.4L4 10l4.4-1.6z" /><path d="M18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z" /></Svg>,
    /** How far it walks. */
    route: (p: IconProps) => <Svg {...p}><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" /></Svg>,
    /** The photo being taken. */
    camera: (p: IconProps) => <Svg {...p}><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z" /><circle cx="12" cy="13" r="3.4" /></Svg>,
    /** Play again. */
    again: ArkIcon.retry
};

/** The server's icon keys on a story chip, as a shape (an unknown key draws a plain dot). */
export function storyChipIcon(key: string): (props: IconProps) => React.ReactElement {
    switch (key) {
        case "claw":
            return ArkIcon.feared;
        case "herd":
            return OrderIcon.herd;
        case "energy":
            return ArkIcon.energy;
        case "hunger":
            return ArkIcon.hunger;
        case "heart":
            return ArkIcon.heart;
        case "shield":
            return OrderIcon.shield;
        case "trust":
            return ArkIcon.listening;
        case "star":
            return OrderIcon.star;
        default:
            return OrderIcon.dot;
    }
}

/** Danger is drawn in the caution tone, good news in the accent; colour only agrees with the shape. */
export function storyChipTone(key: string): "caution" | "good" | "quiet" {
    if (key === "claw") return "caution";
    if (key === "heart" || key === "star" || key === "shield" || key === "trust") return "good";
    return "quiet";
}
