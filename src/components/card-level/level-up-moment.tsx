"use client";

import {useEffect, useState} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {frameTitle} from "@/components/card-level/level-perks-section";
import SeasonPlace from "@/components/season/season-gate";
import {LEVEL_NEON} from "@/lib/card-level";
import {perkText, type CardLevelPerk, type CardLevelUp} from "@/lib/card-level-perks";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * The level-up moment (lane LEVEL-PERKS, owner 2026-12-19; iOS `CardLevelUpMomentView` / `CardLevelUpCenter`): when an own card's level
 * rises, a burst, "Level 21!", and what it unlocked (the new card frames and the perks whose number grew). A tap or three and a half
 * seconds closes it. This device's last seen level per card is kept in localStorage, so a level earned while away shows once the next
 * time the card is seen; the first sight only remembers. `useCardLevelSeen` (use-card-level-seen.ts) is called where an own card's level is shown (the level
 * chip, the Level sheet); `LevelUpMomentHost` is mounted once in the app shell beside the toast host.
 */

import {FRESH_MS, LEVEL_UP_EVENT} from "@/components/card-level/use-card-level-seen";

const SHOW_MS = 3500;

const PERK_TITLE = {
    alone_pct: "perkAloneTitle",
    practice_trials: "perkArkTitle",
    reach_pct: "perkReachTitle",
    films_per_day: "perkFilmsTitle",
    photos_per_day: "perkPhotosTitle"
} as const satisfies Record<CardLevelPerk, string>;

export default function LevelUpMomentHost() {
    const words = useMatchWords();
    const locale = useAppLocale();
    const [moment, setMoment] = useState<(CardLevelUp & {at: number}) | null>(null);
    const [burst, setBurst] = useState(false);

    useEffect(() => {
        const listener = (event: Event) => {
            const detail = (event as CustomEvent<CardLevelUp & {at: number}>).detail;
            // A moment no screen showed within a few seconds (a level that rose in a list) is not shown later.
            if (detail && Date.now() - detail.at < FRESH_MS) setMoment(detail);
        };
        window.addEventListener(LEVEL_UP_EVENT, listener);
        return () => window.removeEventListener(LEVEL_UP_EVENT, listener);
    }, []);

    useEffect(() => {
        if (!moment) return undefined;
        setBurst(false);
        const raf = window.requestAnimationFrame(() => setBurst(true));
        const timer = window.setTimeout(() => setMoment(null), SHOW_MS);
        return () => {
            window.cancelAnimationFrame(raf);
            window.clearTimeout(timer);
        };
    }, [moment]);

    if (!moment) return null;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const title = fillPluralWords(words.levelUpTitle, {level: moment.to}, locale);
    return (
        <div className="fixed inset-0 z-[120] grid place-items-center" onClick={() => setMoment(null)} role="presentation" data-testid="level-up-backdrop">
            <div
                role="status"
                aria-live="polite"
                className="flex w-[min(320px,calc(100vw-2rem))] flex-col items-center gap-3 rounded-control border border-white/15 bg-black/60 px-7 py-[22px] shadow-2xl backdrop-blur-xl motion-reduce:transition-none"
                style={{opacity: burst || reduce ? 1 : 0, transform: burst || reduce ? "scale(1)" : "scale(0.85)", transition: reduce ? undefined : "opacity 400ms ease-out, transform 400ms ease-out"}}
                data-testid="level-up-moment"
            >
                <div className="relative grid h-24 w-24 place-items-center" aria-hidden="true">
                    {reduce ? null : Array.from({length: 12}, (_, i) => (
                        <span
                            key={i}
                            className="absolute left-1/2 top-1/2 h-3 w-[3px] rounded-full"
                            style={{background: LEVEL_NEON, opacity: burst ? 0 : 0.85, transform: `rotate(${i * 30}deg) translateY(${burst ? -46 : -14}px)`, transition: "transform 700ms ease-out, opacity 700ms ease-out"}}
                        />
                    ))}
                    <span className="grid h-16 w-16 place-items-center rounded-full" style={{background: "rgba(167,244,50,0.16)", transform: `scale(${burst || reduce ? 1 : 0.4})`, transition: reduce ? undefined : "transform 700ms ease-out"}}>
                        <svg viewBox="0 0 20 20" className="h-7 w-7" fill="none" stroke={LEVEL_NEON} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><path d="M10 16V4M4.6 9.4 10 4l5.4 5.4" /></svg>
                    </span>
                </div>
                <p className="font-display text-[28px] font-black leading-8 tabular-nums text-white">{title}</p>
                <SeasonPlace at="level" />
                <ul className="flex w-full flex-col gap-1.5">
                    {moment.newFrames.map((frame) => (
                        <li key={frame.id} className="flex items-center gap-2 text-[14px] font-semibold text-white" data-testid="level-up-frame">
                            <span className="h-3.5 w-2.5 shrink-0 rounded-[3px]" style={{background: `linear-gradient(135deg, ${frame.background[0]}, ${frame.background[1]})`, boxShadow: `inset 0 0 0 1px ${frame.accent}`}} aria-hidden="true" />
                            {fillPluralWords(words.levelUpFrame, {frame: frameTitle(words, frame)}, locale)}
                        </li>
                    ))}
                    {moment.grown.map((item) => (
                        <li key={item.perk} className="flex items-center gap-2 text-[14px] font-semibold text-white" data-testid="level-up-perk">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{background: LEVEL_NEON}} aria-hidden="true" />
                            {words[PERK_TITLE[item.perk]]} {perkText(item.perk, item.value)}
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
