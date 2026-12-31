"use client";

import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {useWeek} from "@/components/ark-week/use-week";
import SeasonArt from "@/components/season/season-art";
import {SeasonCrown} from "@/components/season/season-signs";
import {withNumber} from "@/lib/season";

const ART = 112, CROWN = 30;
/** Above every plinth is as much room as the highest animal needs with its crown (season-art.tsx), so that all of them stand on one line. */
const ROOM = ART * 0.86 + CROWN + 8, TOP = 14;

function Plinth({picture, season, children}: {picture: ReactNode; season: string; children: ReactNode}) {
    return (
        <li className="relative flex min-w-0 flex-col items-center pb-4 text-center">
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 overflow-hidden rounded-t-control" style={{top: ROOM - TOP / 2}}>
                <span className="block bg-white/[0.17]" style={{height: TOP}} />
                <span className="block h-full bg-gradient-to-b from-white/[0.09] to-transparent" />
            </span>
            <span className="relative flex w-full items-end justify-center" style={{height: ROOM}}>{picture}</span>
            <p className="label-sm relative mt-6">{season}</p>
            <div className="relative mt-0.5 px-2 font-display text-[1.375rem] font-bold leading-7 text-white [text-wrap:balance]">{children}</div>
        </li>
    );
}

/** The Hall of Fame: whoever was the last one standing stands here for good, the newest first. This week's plinth waits under a grey crown. */
export default function WeekHall() {
    const {week, words, language} = useWeek(), {season} = words;
    if (!week) return null;
    const isOver = week.state === "over";
    // (A week that is over stands in the hall already, wherever our server says so first.)
    const hall = isOver && week.winner && week.hall[0]?.season !== week.season ? [{...week.winner, season: week.season}, ...week.hall] : week.hall;
    return (
        <section aria-labelledby="week-hall">
            <h2 id="week-hall" className="part-title">{season.hallOfFame}</h2>
            <p className="part-intro">{hall.length ? words.hallIntro : words.hallEmpty}</p>
            <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(8.5rem,164px)),1fr))] gap-x-3 gap-y-10 lg:grid-cols-5 lg:gap-x-4">
                {isOver ? null : <Plinth picture={<span className="mb-8"><SeasonCrown size={52} isOut /></span>} season={withNumber(season.season, week.season, language)}><span className="text-ink-300">{words.hallWaits}</span></Plinth>}
                {hall.map((champion) => (
                    <Plinth key={champion.season} picture={<SeasonArt animal={{slug: champion.slug, photo: null}} size={ART} frame="free" crown={CROWN} />} season={withNumber(season.season, champion.season, language)}>
                        {champion.href ? <Link href={champion.href} className="link">{champion.kind}</Link> : champion.kind}
                    </Plinth>
                ))}
            </ul>
        </section>
    );
}
