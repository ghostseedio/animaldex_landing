import React from "react";

/**
 * The little shapes of the 3.6 Ark cards (lane WEB-CARDS). Every one is a distinct SHAPE (a heart, a diamond, a claw),
 * used beside a word, so nothing rests on colour alone; each is decorative (`aria-hidden`) and the word or the row's
 * label says it. Drawn on a 24 × 24 grid in the current text colour.
 */

type IconProps = {size?: number; className?: string};

function Svg({size = 16, className, children}: IconProps & {children: React.ReactNode}) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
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

export const ArkIcon = {
    /** Hunger: a leaf. */
    hunger: (p: IconProps) => <Svg {...p}><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14" /><path d="M5 19l8-8" /></Svg>,
    /** Fear: an eye. */
    fear: (p: IconProps) => <Svg {...p}><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.6" /></Svg>,
    /** Energy: a bolt. */
    energy: (p: IconProps) => <Svg {...p}><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" /></Svg>,
    /** Listening: an ear. */
    listening: (p: IconProps) => <Svg {...p}><path d="M7 9.5a5 5 0 1 1 9.4 2.4c-1 1.6-2.4 2.2-2.4 4a2.6 2.6 0 0 1-5 .8" /><path d="M10.5 9.5a1.6 1.6 0 1 1 3 .8" /></Svg>,
    /** Friend (the server's glyph "heart"): a heart. */
    heart: (p: IconProps) => <Svg {...p}><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" /></Svg>,
    /** Friend: two linked rings. */
    friend: (p: IconProps) => <Svg {...p}><circle cx="8.5" cy="12" r="4.5" /><circle cx="15.5" cy="12" r="4.5" /></Svg>,
    /** Rival: a diamond. */
    rival: (p: IconProps) => <Svg {...p}><path d="M12 3l8 9-8 9-8-9z" /></Svg>,
    /** Feared: a claw (three strokes) with a mark. */
    feared: (p: IconProps) => <Svg {...p}><path d="M5 4c2 5 2 11 0 16" /><path d="M11 4c2 5 2 11 0 16" /><path d="M17 4c2 5 2 11 0 16" /></Svg>,
    /** Owes a favour: a return arrow. */
    favour: (p: IconProps) => <Svg {...p}><path d="M4 12a8 8 0 1 0 3-6.2" /><path d="M4 4v5h5" /></Svg>,
    /** Missed: a small candle-like dot and bar. */
    missed: (p: IconProps) => <Svg {...p}><path d="M12 4v9" /><circle cx="12" cy="18" r="1.4" /></Svg>,
    /** Done: a check. */
    done: (p: IconProps) => <Svg {...p}><path d="M5 12.5l4.5 4.5L19 7" /></Svg>,
    /** Partly done: a half-filled circle. */
    partly: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" /></Svg>,
    /** Own way: two arrows that part. */
    ownWay: (p: IconProps) => <Svg {...p}><path d="M4 12h6l4-6h6" /><path d="M10 12l4 6h6" /><path d="M17 3l3 3-3 3" /><path d="M17 15l3 3-3 3" /></Svg>,
    /** Interrupted: a pause. */
    interrupted: (p: IconProps) => <Svg {...p}><path d="M9 5v14" /><path d="M15 5v14" /></Svg>,
    /** Refused: a raised hand, drawn as a stop bar in a ring. */
    refused: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M7 12h10" /></Svg>,
    /** Cannot: a slashed ring. */
    cannot: (p: IconProps) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></Svg>,
    /** A try-again arrow. */
    retry: (p: IconProps) => <Svg {...p}><path d="M20 12a8 8 0 1 1-2.4-5.7" /><path d="M20 4v5h-5" /></Svg>,
    /** Warning marker on the timeline: a flag. */
    flag: (p: IconProps) => <Svg {...p}><path d="M6 21V4" /><path d="M6 5h11l-2.5 3.5L17 12H6" /></Svg>,
    /** Escape marker: an arrow away. */
    escape: (p: IconProps) => <Svg {...p}><path d="M4 12h14" /><path d="M13 6l6 6-6 6" /></Svg>,
    /** Catch marker: a cross. */
    catch: (p: IconProps) => <Svg {...p}><path d="M6 6l12 12" /><path d="M18 6L6 18" /></Svg>,
    play: (p: IconProps) => <Svg {...p}><path d="M8 5l11 7-11 7z" fill="currentColor" /></Svg>,
    pause: (p: IconProps) => <Svg {...p}><path d="M8 5v14" /><path d="M16 5v14" /></Svg>,
    close: (p: IconProps) => <Svg {...p}><path d="M6 6l12 12" /><path d="M18 6L6 18" /></Svg>,
    full: (p: IconProps) => <Svg {...p}><path d="M4 9V4h5" /><path d="M20 9V4h-5" /><path d="M4 15v5h5" /><path d="M20 15v5h-5" /></Svg>,
    chevron: (p: IconProps) => <Svg {...p}><path d="M9 5l7 7-7 7" /></Svg>,
    chevronBack: (p: IconProps) => <Svg {...p}><path d="M15 5l-7 7 7 7" /></Svg>,
    share: (p: IconProps) => <Svg {...p}><path d="M12 15V4" /><path d="M7.5 8.5L12 4l4.5 4.5" /><path d="M5 13v6h14v-6" /></Svg>,
    skipBack: (p: IconProps) => <Svg {...p}><path d="M11 6L4 12l7 6z" fill="currentColor" /><path d="M20 6l-7 6 7 6z" fill="currentColor" /></Svg>,
    skipForward: (p: IconProps) => <Svg {...p}><path d="M13 6l7 6-7 6z" fill="currentColor" /><path d="M4 6l7 6-7 6z" fill="currentColor" /></Svg>,
    danger: (p: IconProps) => <Svg {...p}><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4.5" /><circle cx="12" cy="17.3" r="0.6" fill="currentColor" /></Svg>
};

export type ArkIconName = keyof typeof ArkIcon;
