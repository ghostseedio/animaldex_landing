"use client";

import type {CSSProperties, ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {on, poolDry, TOWN_SPOT} from "@/components/ark-week/picture";
import {useWeek} from "@/components/ark-week/use-week";
import {WeekBar, WeekNumber, WeekRing, WeekTime} from "@/components/ark-week/week-parts";
import WeekStage from "@/components/ark-week/week-stage";
import SeasonSign, {SeasonCrown} from "@/components/season/season-signs";
import {seasonNumber, withNumber} from "@/lib/season";

/** Where all of the picture has to be seen: above the words on a phone, right of them where there is room. */
const ROOM = "inset-x-0 top-0 h-[52svh] min-h-[19rem] lg:inset-y-0 lg:left-[36%] lg:right-0 lg:h-auto";

/** Under the middle of the town, but never over the edge of the picture. */
const UNDER_TOWN: CSSProperties = {...on(TOWN_SPOT), transform: `translateX(max(-50%, 8px - var(--x) - ${TOWN_SPOT[0]} * var(--u)))`};

/** Darker sea under the words. (The pool's picture ends softly before them.) */
const SHADE = "pointer-events-none absolute inset-0 hidden lg:block lg:bg-[linear-gradient(to_right,rgba(3,16,28,0.86)_14%,rgba(3,16,28,0)_50%)]";

/**
 * The Ark, as wide as the page: how many are left, large, beside both islands with a dot for everybody still in. On Sunday the last ten stand
 * at the pool, and then the one that is left. Without an answer from our server it is the island, and what happens there every week.
 */
export default function WeekTop({name}: {/** "AnimalDex Ark": what people search for. */ name: string}) {
    const {week, words, language} = useWeek(), {season} = words;
    const isPool = week?.state === "final" || week?.state === "over", winner = week?.state === "over" ? week.winner : null;
    const waiting = week ? (week.state === "before" ? week.entered : week.entered - week.left) : 0;

    const fact = (word: string, at: number) => (
        <p className="flex flex-wrap gap-x-2 text-[1.0625rem] font-semibold leading-6 text-white"><span className="text-white/75">{word}</span> <WeekTime at={at} language={language} /></p>
    );
    let says: ReactNode = <p className="text-lg leading-7 text-white/90 [text-wrap:balance] md:text-xl md:leading-8">{words.lineEmpty}</p>;
    if (week && winner) {
        says = (
            <>
                <p className="font-display text-[min(3.75rem,15vw)] font-extrabold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:text-7xl">
                    {winner.href ? <Link href={winner.href} className="underline decoration-white/30 decoration-2 underline-offset-[0.12em] transition-colors hover:decoration-white">{winner.kind}</Link> : winner.kind}
                </p>
                <p className="text-lg leading-7 text-white/90 md:text-xl md:leading-8">{words.day8}</p>
                <dl className="flex flex-wrap gap-x-8 gap-y-3">
                    {([["away", season.gotAway, winner.away], ["hunt", words.caught, winner.caught], ["friends", season.newFriends, winner.friends]] as const).map(([sign, word, count]) => (
                        <div key={sign} className="flex flex-col-reverse">
                            <dt className="text-[0.8125rem] font-medium leading-[1.125rem] text-white/75">{word}</dt>
                            <dd className="flex items-center gap-2 font-display text-3xl font-bold leading-9 text-white"><SeasonSign name={sign} size={20} />{seasonNumber(count, language)}</dd>
                        </div>
                    ))}
                </dl>
                {fact(words.next, week.nextAt)}
            </>
        );
    } else if (week) {
        const isBefore = week.state === "before";
        says = (
            <>
                <WeekNumber number={isBefore ? week.entered : week.left} template={isBefore ? season.animals : season.left} language={language} className="text-[min(5.25rem,27vw)] md:text-[min(7rem,16vw)]" />
                <WeekBar times={week} now={week.now} language={language} />
                <p className="text-lg leading-7 text-white/90 [text-wrap:balance] md:text-xl md:leading-8">{isPool ? words.day7 : words.line}</p>
                {isPool ? null : isBefore ? fact(words.starts, week.startsAt) : fact(words.lastTen, week.finalAt)}
            </>
        );
    }

    return (
        <WeekStage
            // (Another picture is another stage.)
            key={isPool ? "pool" : "island"}
            view={isPool ? "pool" : "island"}
            room={ROOM}
            className="grid grid-cols-1 lg:min-h-[clamp(38rem,calc(100svh-4rem),60rem)]"
            dots={week?.dots}
            dry={isPool ? poolDry(week?.left ?? 10) : week?.dry ?? 0}
            alt={isPool ? words.poolAlt : words.pictureAlt}
            overPicture={isPool && week ? <WeekRing ten={week.ten} left={week.left} language={language} /> : waiting > 0 ? (
                <p className="absolute flex items-center gap-1.5 whitespace-nowrap rounded-tag bg-[#07100B]/80 px-2.5 py-1 text-[clamp(13px,0.8125rem,18px)] font-semibold leading-[1.5] text-white" style={UNDER_TOWN}>
                    <SeasonSign name="town" size={14} />{withNumber(words.inTown, waiting, language)}
                </p>
            ) : null}
        >
            {isPool ? null : <div className={SHADE} />}
            <div className="relative mx-auto flex w-full min-w-0 max-w-[88rem] flex-col px-4 pb-10 pt-[max(52svh,19rem)] md:px-8 lg:justify-center lg:py-12">
                <div className="flex w-full min-w-0 max-w-[30rem] flex-col gap-4 lg:max-w-[25rem]">
                    <h1 className="flex items-center gap-3 font-display text-[1.75rem] font-bold leading-8 text-white md:text-4xl md:leading-10">
                        <SeasonCrown size={26} />
                        <span><span className="sr-only">{name}: </span>{season.title}</span>
                    </h1>
                    {says}
                </div>
            </div>
        </WeekStage>
    );
}
