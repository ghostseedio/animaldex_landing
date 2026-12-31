"use client";

import {Fragment} from "react";
import Link from "@/app/[locale]/_components/link";
import {useWeek} from "@/components/ark-week/use-week";
import {WeekTime} from "@/components/ark-week/week-parts";
import SeasonSign, {GOLD} from "@/components/season/season-signs";
import type {ArkWeekKind, ArkWeekMoment} from "@/lib/ark-week/week";
import type {WeekSaid} from "@/lib/ark-week/said";
import {seasonPlace, withNumber, type SeasonSignName} from "@/lib/season";
import {withArticle} from "@/lib/with-article";

/** Under the stage: who the last ten are, once there are only ten; what happened today; and the three titles beside the crown. */

const TOLD: Record<Exclude<ArkWeekMoment["what"], "title">, {sign: SeasonSignName; word: "momentAway" | "momentUpset" | "momentSaved" | "momentFriends" | "momentYoung"}> = {
    away: {sign: "away", word: "momentAway"}, upset: {sign: "hunt", word: "momentUpset"}, saved: {sign: "shield", word: "momentSaved"},
    friends: {sign: "friends", word: "momentFriends"}, young: {sign: "mate", word: "momentYoung"}
};

const TITLES = {cat: "lastCat", bird: "lastBird", water: "lastSwimmer", kind: "lastOfItsKind"} as const satisfies Record<string, keyof WeekSaid["season"]>;

const Kind = ({animal: {kind, href}}: {animal: ArkWeekKind}) => (href ? <Link href={href} className="link">{kind}</Link> : <>{kind}</>);

/** "A Domestic Cat got away from an African Lion.", each kind with its page behind it. English puts an article before them. */
function Sentence({template, a, b, language}: {template: string; a: ArkWeekKind; b: ArkWeekKind | null; language: string}) {
    let isStart = true;
    return (
        <>
            {template.split(/(\{[ab]\})/).map((piece, index) => {
                const animal = piece === "{a}" ? a : piece === "{b}" ? b : null, begins = isStart;
                if (piece) isStart = false;
                if (!animal) return <Fragment key={index}>{piece}</Fragment>;
                const article = language === "en" ? withArticle(animal.kind).slice(0, -animal.kind.length) : "";
                return <Fragment key={index}>{begins ? article.charAt(0).toUpperCase() + article.slice(1) : article}<Kind animal={animal} /></Fragment>;
            })}
        </>
    );
}

const Face = ({animal, size = 52}: {animal: ArkWeekKind; size?: number}) => (
    <span className="grid shrink-0 place-items-center rounded-full bg-white/[0.08]" style={{width: size, height: size}}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={animal.src} alt="" width={250} height={250} loading="lazy" decoding="async" className="h-auto w-[78%]" />
    </span>
);

function Moment({moment}: {moment: ArkWeekMoment}) {
    const {words, language} = useWeek(), {a, b, at, what, title} = moment, told = what === "title" ? null : TOLD[what], other = b && b.slug !== a.slug ? b : null;
    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <span aria-hidden="true" className="flex w-[136px] shrink-0 items-center justify-center gap-1.5 text-white sm:w-[152px]">
                <Face animal={a} />
                <SeasonSign name={told?.sign ?? "medal"} size={18} className={told ? "" : GOLD} />
                {other ? <Face animal={other} /> : null}
            </span>
            {/* (Words that are twice as large go under the drawings.) */}
            <div className="min-w-[min(8rem,100%)] flex-1">
                <p className="text-[1.0625rem] font-medium leading-6 text-white">{told ? <Sentence template={words[told.word]} a={a} b={b} language={language} /> : <>{words.season[TITLES[title ?? "kind"]]}: <Kind animal={a} /></>}</p>
                <p className="label-sm mt-0.5"><WeekTime at={at} language={language} show="time" /></p>
            </div>
        </li>
    );
}

export function WeekTen() {
    const {week, words, language} = useWeek(), ten = week?.ten ?? [];
    if (!ten.length) return null;
    // Who is still in comes first, then the one that came furthest.
    const inOrder = [...ten].sort((x, y) => (x.place ?? 0) - (y.place ?? 0));
    return (
        <section aria-labelledby="week-ten">
            <h2 id="week-ten" className="part-title">{words.lastTen}</h2>
            <ol className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-6">
                {inOrder.map((animal) => (
                    <li key={animal.slug} className="flex min-w-0 flex-col items-center text-center">
                        <Face animal={animal} size={88} />
                        <p className="mt-3 text-base font-semibold leading-[1.375rem] text-white [text-wrap:balance]"><Kind animal={animal} /></p>
                        <p className="label-sm mt-0.5">{animal.place ? seasonPlace(animal.place, language) : words.season.stillIn}</p>
                    </li>
                ))}
            </ol>
        </section>
    );
}

export function WeekToday() {
    const {week, words, language} = useWeek(), {season} = words;
    if (!week || (!week.moments.length && !week.titles.length)) return null;
    return (
        <div className="grid grid-cols-1 gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <section aria-labelledby="week-today" className="min-w-0">
                <h2 id="week-today" className="part-title">{season.today}</h2>
                <p className="part-intro">{words.todayIntro}</p>
                <ol className="mt-4 divide-y divide-white/10 border-y border-white/10">{week.moments.map((moment) => <Moment key={`${moment.at}-${moment.a.slug}`} moment={moment} />)}</ol>
            </section>
            <section aria-labelledby="week-titles" className="min-w-0">
                <h2 id="week-titles" className="part-title">{words.titles}</h2>
                <p className="part-intro">{words.titlesIntro}</p>
                <ul className="mt-4 divide-y divide-white/10 border-y border-white/10">
                    {week.titles.map(({title, left, holder}) => (
                        <li key={title} className="flex min-h-[5rem] flex-wrap items-center gap-x-4 gap-y-1 py-3.5">
                            <SeasonSign name="medal" size={30} className={holder ? GOLD : "text-white/40"} />
                            <span className="min-w-[4.5rem] flex-1 text-[1.0625rem] font-semibold leading-6 text-white">{season[TITLES[title]]}</span>
                            {holder ? <span className="flex items-center gap-3 text-[1.0625rem] font-medium leading-6 text-white"><Kind animal={holder} /><Face animal={holder} size={44} /></span>
                                : <span className="text-[1.0625rem] font-medium tabular-nums leading-6 text-ink-300">{withNumber(season.left, left, language)}</span>}
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
