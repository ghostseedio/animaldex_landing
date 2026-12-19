"use client";

/**
 * The small parts the Ark focus panel's sections share (`ark-focus-sections.tsx`, `ark-focus-extras.tsx`): a section with its small
 * capitals title (as Around me's own, so the panel reads as one list), a row with an icon, and the icons. No words here: callers pass them.
 */

import type {ReactNode} from "react";

export const FOCUS_HEADING = "text-[10.5px] font-extrabold uppercase leading-4 tracking-[0.14em] text-white/55";
export const FOCUS_NEON = "#A7F432";

export function FocusSection({title, testId, children}: {title: string; testId: string; children: ReactNode}) {
    return (
        <section aria-label={title} className="flex flex-col gap-2.5" data-testid={testId}>
            <h3 className={FOCUS_HEADING}>{title}</h3>
            {children}
        </section>
    );
}

export type FocusIcon = "check" | "house" | "map" | "fork" | "hourglass" | "leaf" | "flag" | "bolt" | "uturn" | "warn" | "egg" | "family" | "branch" | "boat" | "sparkle" | "moon" | "chart" | "drop" | "heart" | "run" | "paw" | "flame" | "sun";
const ICONS: Record<FocusIcon, string> = {
    check: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5L16 9.5",
    house: "M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5",
    map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
    fork: "M7 3v6a2 2 0 0 0 2 2v10M11 3v6M5 3v5M17 3c-2 2-3 5-3 8h3v10",
    hourglass: "M6 3h12M6 21h12M7 3v3a5 5 0 0 0 2.5 4.3L12 12l2.5 1.7A5 5 0 0 1 17 18v3M17 3v3a5 5 0 0 1-2.5 4.3L12 12l-2.5 1.7A5 5 0 0 0 7 18v3",
    leaf: "M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c3-4 6-6 9-8",
    flag: "M5 21V4M5 4h11l-2 4 2 4H5",
    bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
    uturn: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
    warn: "M12 4l9 16H3zM12 10v4M12 17v.5",
    egg: "M12 3c3.5 0 6 5 6 9a6 6 0 0 1-12 0c0-4 2.5-9 6-9z",
    family: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 12a2.5 2.5 0 1 0 0-5M17 14c2.8 0 5 2.2 5 5",
    branch: "M6 4v10a4 4 0 0 0 4 4h8M6 8a2 2 0 1 0 0-.01M18 18a2 2 0 1 0 0-.01",
    boat: "M3 15h18l-2.5 4h-13zM12 3v10M12 4l6 8h-6",
    sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
    moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z",
    chart: "M3 17l6-6 4 4 8-8M15 7h6v6",
    drop: "M12 3c3 4.5 6 7.7 6 11a6 6 0 0 1-12 0c0-3.3 3-6.5 6-11z",
    // (Friends together: a home move near a friend or with one, the server's heart.fill.)
    heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
    // (The peril focus's own symbols, as the server names them: figure.run, pawprint.fill, flame.fill, sun.max.fill.)
    run: "M14 4.2h.01M7 20l3.2-5.5 2.6 2.2 1.2 4.3M10.2 14.5l-.7-4.2 4.5-1.6 2 3.1H19M6 10.5l2.4-3.4 4.1-1.2",
    paw: "M6.5 10h.01M11 6.5h.01M16 7.5h.01M19 12h.01M8.5 19c0-3 2-5.2 4.2-5.2s4.2 2.2 4.2 5.2c0 1.2-1 1.8-2.1 1.5-1-.3-1.5-.4-2.1-.4s-1.1.1-2.1.4c-1.1.3-2.1-.3-2.1-1.5z",
    flame: "M12 3c.8 3.2 5 5.2 5 10a5 5 0 0 1-10 0c0-2 .9-3.4 2.4-4.9.3 1.5.9 2.1 1.7 2.1.1-2.2.1-4.5.9-7.2z",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
};

export function FocusGlyph({name, className = "h-4 w-4"}: {name: FocusIcon; className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d={ICONS[name]} />
        </svg>
    );
}

export function FocusRow({icon, text, detail, tint}: {icon: FocusIcon; text: string; detail?: string | null; tint?: string}) {
    return (
        <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center text-white/60" style={tint ? {color: tint} : undefined}><FocusGlyph name={icon} /></span>
            <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">
                {text}
                {detail ? <span className="mt-0.5 block text-[13px] font-normal leading-[18px] text-white/65">{detail}</span> : null}
            </p>
        </div>
    );
}
