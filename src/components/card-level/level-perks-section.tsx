"use client";

import {useEffect, useState} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {
    CARD_FRAMES,
    CARD_LEVEL_PERKS,
    QUIET_FROM_LEVEL,
    cardLevelPerkValues,
    decodeCardLevelPerks,
    frameUnlocked,
    nextCardFrame,
    nextPerkStep,
    perkIsArk,
    perkText,
    perkValue,
    type CardFrame,
    type CardLevelPerk,
    type CardLevelPerksState
} from "@/lib/card-level-perks";
import type {MatchWords} from "@/lib/match-words";
import {LEVEL_NEON, levelProgress} from "@/lib/card-level";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * "What each level gives" (lane LEVEL-PERKS, owner 2026-12-19; iOS `CardLevelPerksSection`): the five perks with this card's real
 * numbers now and at their next step, then the card frames (its swatch, a tick for the ones it has, the next one marked with its
 * level). The server's numbers (`card_level_perks_v1`, through /api/app/card-level?perks=) when it has them for the level the sheet
 * shows; the table only before they arrive and for someone else's card (`captureId` null).
 */

const perksCache = new Map<string, Promise<CardLevelPerksState | null>>();

/** One read per card and level (the sheet opens often; the numbers change when the level does). */
function readPerks(captureId: string, level: number): Promise<CardLevelPerksState | null> {
    const key = `${captureId.toLowerCase()}|${level}`;
    let promise = perksCache.get(key);
    if (!promise) {
        promise = fetch(`/api/app/card-level?perks=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {perks?: unknown} | null) => decodeCardLevelPerks(body?.perks))
            .catch(() => null);
        perksCache.set(key, promise);
        void promise.then((state) => {
            if (!state) perksCache.delete(key);
        });
    }
    return promise;
}

function PerkIcon({perk}: {perk: CardLevelPerk}) {
    const common = {viewBox: "0 0 20 20", className: "h-4 w-4", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true};
    switch (perk) {
        // The site's own shield (`app-icon.tsx`, the arena's, without its bolt).
        case "alone_pct": return <svg {...common} viewBox="0 0 24 24" strokeWidth={2}><path d="M12 2 4 5v6c0 5.2 3.4 10 8 11 4.6-1 8-5.8 8-11V5l-8-3Z" /></svg>;
        case "practice_trials": return <svg {...common}><circle cx="5.2" cy="8.4" r="1.6" /><circle cx="9" cy="5.4" r="1.6" /><circle cx="13.4" cy="5.8" r="1.6" /><circle cx="16" cy="9.8" r="1.5" /><path d="M6.4 14.6c0-2.2 1.9-3.6 3.8-3.6s3.9 1.4 3.9 3.6c0 1.4-1.1 2.2-2.4 2.2-.9 0-1.2-.4-1.5-.4s-.6.4-1.5.4c-1.3 0-2.3-.8-2.3-2.2Z" /></svg>;
        case "reach_pct": return <svg {...common}><path d="M10 2.8 17.2 10 10 17.2 2.8 10 10 2.8Z" /><path d="M7.2 11.4V9.6c0-.6.4-1 1-1h4.2" /><path d="m10.8 6.8 1.8 1.8-1.8 1.8" /></svg>;
        case "films_per_day": return <svg {...common}><rect x="3.5" y="3.5" width="13" height="13" rx="2" /><path d="M3.5 7.5h13M3.5 12.5h13M7.5 3.5v13M12.5 3.5v13" /></svg>;
        case "photos_per_day": return <svg {...common}><path d="M3.5 6.8h2.6l1-1.7h5.8l1 1.7h2.6v8.2H3.5V6.8Z" /><circle cx="10" cy="10.6" r="2.5" /></svg>;
    }
}

const FRAME_WORD = {
    wildClassic: "frameWildClassic", bronze: "frameBronze", silver: "frameSilver", gold: "frameGold", forestHolo: "frameForestHolo",
    royalPurple: "frameRoyalPurple", mythicHolo: "frameMythicHolo", ancientRelic: "frameAncientRelic", legendaryAura: "frameLegendaryAura", apexMax: "frameApexMax"
} as const satisfies Record<CardFrame["id"], keyof MatchWords>;

export const frameTitle = (words: MatchWords, frame: CardFrame): string => words[FRAME_WORD[frame.id]];

const PERK_WORDS = {
    alone_pct: {title: "perkAloneTitle", detail: "perkAloneDetail"},
    practice_trials: {title: "perkArkTitle", detail: "perkArkDetail"},
    reach_pct: {title: "perkReachTitle", detail: "perkReachDetail"},
    films_per_day: {title: "perkFilmsTitle", detail: "perkFilmsDetail"},
    photos_per_day: {title: "perkPhotosTitle", detail: "perkPhotosDetail"}
} as const satisfies Record<CardLevelPerk, {title: keyof MatchWords; detail: keyof MatchWords}>;

function PerkRow({perk, level, server, words, maxLevelWord, locale}: {perk: CardLevelPerk; level: number; server: CardLevelPerksState | null; words: MatchWords; maxLevelWord: string; locale: string}) {
    const now = perkValue(perk, server?.perks ?? cardLevelPerkValues(level));
    const next = server && perk !== "alone_pct" ? server.next[perk] ?? null : nextPerkStep(perk, level);
    // The switch is known to be off: the perk is real but not on yet.
    const soon = server ? (perkIsArk(perk) ? !server.arkOn : !server.mediaOn) : false;
    const left = perk === "films_per_day" ? server?.filmsLeft : perk === "photos_per_day" ? server?.photosLeft : null;
    const today = server && server.own && server.mediaOn && typeof left === "number" ? fillPluralWords(words.perkToday, {left, total: now}, locale) : null;
    const names = PERK_WORDS[perk];
    return (
        <div className="flex items-start gap-3 rounded-2xl bg-white/[0.06] px-4 py-3" data-testid="level-perk" data-perk={perk}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-400/15 text-primary-300"><PerkIcon perk={perk} /></span>
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                    <span className="text-[16px] font-semibold leading-5 text-white">{words[names.title]}</span>
                    {soon ? <span className="inline-flex h-[18px] items-center rounded-full bg-white/[0.12] px-1.5 text-[11px] font-bold text-white/70" data-testid="level-perk-soon">{words.perkStartsSoon}</span> : null}
                </span>
                <span className="mt-[3px] block text-[13px] leading-[18px] text-white/60">{fillPluralWords(words[names.detail], {level: QUIET_FROM_LEVEL}, locale)}</span>
                {today ? <span className="mt-[3px] block text-[12px] font-semibold tabular-nums" style={{color: LEVEL_NEON, opacity: 0.9}}>{today}</span> : null}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="text-[18px] font-bold leading-6 tabular-nums" style={{color: now > 0 ? LEVEL_NEON : "rgba(255,255,255,0.5)"}} data-testid="level-perk-now">{perkText(perk, now)}</span>
                <span className="whitespace-nowrap text-[11px] font-medium tabular-nums text-white/50">
                    {next ? fillPluralWords(words.perkNext, {level: next.level, value: perkText(perk, next.value)}, locale) : maxLevelWord}
                </span>
            </span>
        </div>
    );
}

function FrameSwatch({frame, level, words, locale}: {frame: CardFrame; level: number; words: MatchWords; locale: string}) {
    const unlocked = frameUnlocked(frame, level);
    const isNext = nextCardFrame(level)?.id === frame.id;
    const title = frameTitle(words, frame);
    const label = unlocked ? fillPluralWords(words.frameUnlocked, {frame: title}, locale) : fillPluralWords(words.frameLocked, {frame: title, level: frame.unlockLevel}, locale);
    const lit = unlocked || isNext;
    return (
        <li className="flex shrink-0 flex-col items-center gap-[5px]" role="img" aria-label={label} data-testid="level-frame" data-frame={frame.id} data-unlocked={unlocked ? "1" : "0"}>
            <span
                className="relative grid h-[54px] w-10 place-items-center rounded-lg"
                style={{
                    background: `linear-gradient(135deg, ${frame.background[0]}, ${frame.background[1]})`,
                    boxShadow: `inset 0 0 0 ${isNext ? 2 : 1.2}px ${frame.accent}${lit ? "e6" : "59"}`,
                    opacity: lit ? 1 : 0.55
                }}
            >
                {unlocked ? (
                    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true"><path d="m2.4 6.4 2.4 2.4 4.8-5.2" fill="none" stroke={LEVEL_NEON} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>
                ) : (
                    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true"><rect x="2.4" y="5.4" width="7.2" height="5" rx="1.2" fill="rgba(255,255,255,0.75)" /><path d="M4 5.4V4a2 2 0 0 1 4 0v1.4" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={1.3} /></svg>
                )}
            </span>
            <span className="text-[10px] font-semibold tabular-nums" style={{color: isNext ? LEVEL_NEON : "rgba(255,255,255,0.55)"}}>{frame.unlockLevel}</span>
        </li>
    );
}

function FramesStrip({level, words, locale}: {level: number; words: MatchWords; locale: string}) {
    const next = nextCardFrame(level);
    return (
        <div className="rounded-2xl bg-white/[0.06] p-4" data-testid="level-frames">
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-[16px] font-semibold leading-5 text-white">{words.framesTitle}</p>
                <p className="text-right text-[12px] font-medium leading-4 text-white/60">
                    {next ? fillPluralWords(words.framesNext, {frame: frameTitle(words, next), level: next.unlockLevel}, locale) : words.framesAll}
                </p>
            </div>
            <ul className="mt-2.5 flex gap-2.5 overflow-x-auto py-0.5" style={{scrollbarWidth: "none"}}>
                {CARD_FRAMES.map((frame) => <FrameSwatch key={frame.id} frame={frame} level={level} words={words} locale={locale} />)}
            </ul>
        </div>
    );
}

export default function LevelPerksSection({captureId, xp, maxLevelWord, locale}: {
    /** Null: the general sheet (someone else's card): the table at the sheet's level. */
    captureId: string | null;
    xp: number;
    /** The levels words' "Max level". */
    maxLevelWord: string;
    locale: string;
}) {
    const words = useMatchWords();
    const level = levelProgress(xp).level;
    const [read, setRead] = useState<CardLevelPerksState | null>(null);
    useEffect(() => {
        let live = true;
        setRead(null);
        if (captureId) void readPerks(captureId, level).then((state) => live && setRead(state));
        return () => {
            live = false;
        };
    }, [captureId, level]);
    // The server's numbers for the level it read; the table for a level this page has already moved past.
    const server = read && read.level === level ? read : null;
    return (
        <section className="mt-5 flex flex-col gap-3" data-testid="level-perks" aria-labelledby="level-perks-title">
            <h3 id="level-perks-title" className="font-display text-[20px] font-bold leading-7 text-white">{words.levelGives}</h3>
            {CARD_LEVEL_PERKS.map((perk) => <PerkRow key={perk} perk={perk} level={level} server={server} words={words} maxLevelWord={maxLevelWord} locale={locale} />)}
            <FramesStrip level={level} words={words} locale={locale} />
        </section>
    );
}
