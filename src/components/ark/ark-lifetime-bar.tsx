"use client";

/**
 * Its life, in real days (iOS ArkLifetimeBarView; owner 2026-12-19: "the Ark drawer should show its lifetime and how long it has left in
 * real days"): the life bar (born at its start, the life lived so far in its tone, a tick for now and the likely end as a striped stretch
 * at the far end), "N real days old" and "About 3-6 real days left", the middle half of the estimate the server works out from its kind's
 * stored wild lifespan. An estimate, said so; a free-living animal can die sooner, and the line under the bar says that. Fed an
 * `ArkLifetime` only; hidden by its callers for an animal that is gone. Colour is never the only signal: the words say it.
 */

import {arkAroundSay, arkLifeIsOld, arkLifeLeft, type ArkLifetime} from "@/lib/ark-around-me";
import type {MatchWords} from "@/lib/match-words";

const NEON = "#A7F432";
const AMBER = "#FFB454";

export function ArkLifetimeBar({life, words, locale}: {life: ArkLifetime; words: MatchWords; locale: string}) {
    const old = arkLifeIsOld(life);
    const tint = old ? AMBER : NEON;
    const left = arkLifeLeft(life);
    const leftText = left.kind === "anyDay"
        ? words.lifeAnyDay
        : left.kind === "underDay"
            ? words.lifeUnderADay
            : left.low === left.high
                ? arkAroundSay(words.lifeLeftOne, {n: left.low.toLocaleString(locale)})
                : arkAroundSay(words.lifeLeftRange, {low: left.low.toLocaleString(locale), high: left.high.toLocaleString(locale)});
    const ageText = life.ageRealDays < 1
        ? words.lifeAgeUnder
        : arkAroundSay(words.lifeAge, {n: Math.floor(life.ageRealDays).toLocaleString(locale)});
    const note = life.wild ? words.lifeWildNote : words.lifeEstimate;
    const now = life.barNow * 100;
    const from = life.barFrom * 100;
    return (
        <div data-testid="ark-lifetime-bar" role="group" aria-label={`${words.lifeTitle}: ${ageText}. ${leftText}. ${note}`}>
            <div aria-hidden="true" className="relative h-[10px] w-full">
                <span className="absolute inset-0 rounded-full bg-white/10" />
                {/* The likely end, from `from` to the far end, striped. */}
                <span
                    className="absolute inset-y-0 min-w-[6px] overflow-hidden rounded-full"
                    style={{
                        left: `min(${from}%, calc(100% - 6px))`,
                        right: 0,
                        backgroundColor: `${tint}38`,
                        backgroundImage: `repeating-linear-gradient(135deg, ${tint}73 0 1.5px, transparent 1.5px 5px)`
                    }}
                />
                {/* Lived so far. */}
                <span className="absolute inset-y-0 left-0 min-w-[6px] rounded-full" style={{width: `${now}%`, backgroundImage: `linear-gradient(90deg, ${tint}99, ${tint})`}} />
                {/* Now. */}
                <span className="absolute -top-[2px] h-[14px] w-[2px] bg-white" style={{left: `min(max(0px, calc(${now}% - 1px)), calc(100% - 2px))`}} />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 text-[13px] font-semibold leading-5">
                <span className="flex min-w-0 items-center gap-1.5 text-white">
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c3-4 6-6 9-8" /></svg>
                    <span className="truncate">{ageText}</span>
                </span>
                <span className="flex min-w-0 items-center gap-1.5" style={{color: old ? AMBER : undefined}}>
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12M6 21h12M7 3v3a5 5 0 0 0 2.5 4.3L12 12l2.5 1.7A5 5 0 0 1 17 18v3M17 3v3a5 5 0 0 1-2.5 4.3L12 12l-2.5 1.7A5 5 0 0 0 7 18v3" /></svg>
                    <span className={old ? "" : "text-white"}>{leftText}</span>
                </span>
            </div>
            <p className="mt-1 text-[11.5px] leading-4 text-white/50">{note}</p>
        </div>
    );
}

export default ArkLifetimeBar;
