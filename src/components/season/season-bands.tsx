"use client";

/** What stands under the number: theirs, what happened today, the other titles, what counts, the next season, the hall. */

import {useRef, useState, type ReactNode} from "react";
import SeasonArt from "@/components/season/season-art";
import {
    BandHeader, Caption, eventTint, FOCUS, MAIN_BUTTON, PRESS, scrollSideways, SeasonBackAt, SeasonDots, SeasonFate, SeasonOpener, SeasonRow, SeasonStrip, SECOND, THIRD, Tick,
    TYPE, type SeasonSay
} from "@/components/season/season-parts";
import SeasonSign, {GOLD, LESSON, SeasonCrown} from "@/components/season/season-signs";
import {
    called, drawingSize, eventSign, eventWord, isOut, nobodyDidIt, otherIn, seasonDate, seasonPlace, seasonShortWeekday, seasonWeekday, titleWord,
    withNumber, type SeasonAnimal, type SeasonCrown as Crown, type SeasonEvent, type SeasonNext, type SeasonPrize, type SeasonReady
} from "@/lib/season";

type Open = (n: number) => void;
type Band = {say: SeasonSay; onOpen: Open};
/** One picture of a strip with what stands under it, never wider than its share. */
const CELL = "flex min-w-0 max-w-full flex-col items-center gap-2 text-center";

/** Theirs side by side: the drawing, and under it its hearts, or the place where it ended. */
export function SeasonMineStrip({animals, say, onOpen, className = "py-4"}: Band & {animals: SeasonAnimal[]; className?: string}) {
    return (
        <SeasonStrip className={className}>
            {animals.map((animal) => (
                <SeasonOpener key={animal.n} animal={animal} onOpen={onOpen} name={called(animal)} className={CELL}>
                    <SeasonArt animal={animal} size={72} grey={isOut(animal)} />
                    <SeasonFate animal={animal} say={say} />
                    <SeasonBackAt animal={animal} say={say} />
                </SeasonOpener>
            ))}
        </SeasonStrip>
    );
}

/** With a single animal the page is about that one. */
export function SeasonOnlyOne({animal, say, onOpen}: Band & {animal: SeasonAnimal}) {
    return (
        <SeasonOpener animal={animal} onOpen={onOpen} className="flex w-full items-center gap-6 px-4 py-4 text-start xl:px-6">
            <span className="flex flex-1 justify-end"><SeasonArt animal={animal} size={120} grey={isOut(animal)} stands={false} /></span>
            <span className="flex min-w-0 flex-1 flex-col items-start gap-2">
                <span className={`max-w-full break-words line-clamp-2 ${TYPE.large}`}>{called(animal)}</span>
                <SeasonFate animal={animal} size={24} say={say} className={TYPE.title} />
                <SeasonBackAt animal={animal} say={say} />
            </span>
        </SeasonOpener>
    );
}

/** What happened to one animal, the newest first: who it was with, the sign, three words, the day. */
export function SeasonTaleStrip({events, n, say, onOpen}: Band & {events: SeasonEvent[]; n: number}) {
    return (
        <SeasonStrip className="py-4" least={84}>
            {events.map((event) => {
                const other = otherIn(event, n), nobody = nobodyDidIt(event.why), tint = eventTint(event);
                return (
                    <SeasonOpener key={event.id} animal={other} onOpen={onOpen} name={other?.kind} className={CELL}>
                        {other || nobody ? (
                            <>
                                <span className={`flex h-[52px] items-center ${tint}`}>{other ? <SeasonArt animal={other} size={60} /> : nobody ? <SeasonSign name={nobody.sign} size={30} /> : null}</span>
                                <SeasonSign name={eventSign(event)} size={20} className={tint} />
                            </>
                        ) : (
                            // (Nobody else and no cause: its one sign, in the room of both.)
                            <span className={`flex h-[82px] items-center ${tint}`}><SeasonSign name={eventSign(event)} size={40} /></span>
                        )}
                        <span className="flex max-w-full flex-col items-center">
                            <Caption>{say.words[nobody?.word ?? eventWord(event, n)]}</Caption>
                            <span className={`mt-0.5 block ${TYPE.caption} ${THIRD}`}>{seasonShortWeekday(event.at, say.locale)}</span>
                        </span>
                    </SeasonOpener>
                );
            })}
        </SeasonStrip>
    );
}

/** The biggest thing of the day as a picture: the two, as big beside each other as they are, and what happened in three words. */
function SeasonMoment({moment, say, onOpen}: Band & {moment: SeasonEvent}) {
    const {a, b} = moment, sign = eventSign(moment), tint = eventTint(moment);
    const animal = (one: SeasonAnimal) => <SeasonOpener animal={one} onOpen={onOpen} name={one.kind}><SeasonArt animal={one} size={drawingSize(one.kg)} /></SeasonOpener>;
    return (
        <div className="px-4 text-center xl:px-6">
            <div className="flex h-[108px] items-end gap-6">
                <span className={`flex min-w-0 flex-1 ${b ? "justify-end" : "justify-center"}`}>{animal(a)}</span>
                {b ? (
                    <>
                        {/* It runs from the other one, so the arrow points away from it. */}
                        <SeasonSign name={sign} size={32} className={`mb-4 ${tint} ${sign === "away" ? "-scale-x-100 rtl:scale-x-100" : ""}`} />
                        <span className="flex min-w-0 flex-1 justify-start">{animal(b)}</span>
                    </>
                ) : null}
            </div>
            <p className={`mt-3 flex items-center justify-center gap-2 text-white ${TYPE.title}`}>
                {b ? null : <SeasonSign name={sign} size={20} className={tint} />}
                {say.words[eventWord(moment, null)]}
            </p>
            <p className={`mt-0.5 ${TYPE.label} ${SECOND}`}>{[a.kind, b?.kind].filter(Boolean).join(" · ")}</p>
        </div>
    );
}

export function SeasonMomentsBand({moments, say, onOpen}: Band & {moments: SeasonEvent[]}) {
    const pages = useRef<HTMLDivElement | null>(null);
    const [shown, setShown] = useState(0);
    const current = Math.min(shown, moments.length - 1);
    return (
        <section>
            <BandHeader>{say.words.today}</BandHeader>
            <div
                ref={pages}
                onScroll={(event) => setShown(Math.round(Math.abs(event.currentTarget.scrollLeft) / Math.max(event.currentTarget.clientWidth, 1)))}
                className="relative flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                data-testid="season-today"
            >
                {moments.map((moment) => <div key={moment.id} className="w-full shrink-0 snap-center snap-always"><SeasonMoment moment={moment} say={say} onOpen={onOpen} /></div>)}
            </div>
            {moments.length > 1 ? (
                <div className="flex justify-center py-2">
                    {moments.map((moment, index) => (
                        <button
                            key={moment.id}
                            type="button"
                            onClick={() => pages.current && scrollSideways(pages.current, {page: index})}
                            aria-label={say.words.countOf.replace("{n}", String(index + 1)).replace("{total}", String(moments.length))}
                            aria-current={index === current ? "true" : undefined}
                            className={`grid h-6 w-4 place-items-center rounded-chip ${FOCUS}`}
                        >
                            <span className={`h-1.5 w-1.5 rounded-full transition-colors ${index === current ? "bg-white" : "bg-white/30"}`} />
                        </button>
                    ))}
                </div>
            ) : <div className="h-4" />}
        </section>
    );
}

/** Last cat, last bird, last swimmer: who has it, or how many are still in for it. Side by side where there is room. */
export function SeasonPrizesBand({prizes, say, onOpen, isWide}: Band & {prizes: SeasonPrize[]; isWide: boolean}) {
    const leftOf = ({left}: SeasonPrize) => (left === null ? "" : withNumber(say.words.left, left, say.locale));
    const placeOf = (holder: SeasonAnimal | null) => (holder?.place ? seasonPlace(holder.place, say.locale) : "");
    if (isWide) {
        return (
            <SeasonStrip className="py-6">
                {prizes.map((prize) => (
                    <SeasonOpener key={prize.title} animal={prize.holder} onOpen={onOpen} name={prize.holder?.kind} className={CELL}>
                        <span className="flex h-11 items-end">{prize.holder ? <SeasonArt animal={prize.holder} size={52} /> : <SeasonSign name="medal" size={36} className="text-[#FFC83D]/45" />}</span>
                        <Caption>{say.words[titleWord(prize.title)]}</Caption>
                        <span className={`-mt-1 tabular-nums ${TYPE.label} ${SECOND}`}>{placeOf(prize.holder) || leftOf(prize)}</span>
                    </SeasonOpener>
                ))}
            </SeasonStrip>
        );
    }
    return (
        <div className="py-2">
            {prizes.map((prize) => {
                const {holder} = prize;
                return (
                    <SeasonRow
                        key={prize.title}
                        picture={<SeasonSign name="medal" size={22} className={GOLD} />}
                        title={say.words[titleWord(prize.title)]}
                        value={holder ? undefined : leftOf(prize)}
                        end={holder ? (
                            <span className="flex items-center gap-3">
                                <span className="sr-only">{holder.kind}</span>
                                <SeasonArt animal={holder} size={40} stands={false} />
                                <span className={`tabular-nums text-[16px] font-medium leading-[22px] ${SECOND}`}>{placeOf(holder)}</span>
                            </span>
                        ) : null}
                        onOpen={holder ? () => onOpen(holder.n) : undefined}
                    />
                );
            })}
        </div>
    );
}

/** At the end: who got them, side by side. */
export function SeasonHoldersBand({prizes, say, onOpen}: Band & {prizes: SeasonPrize[]}) {
    const held = prizes.filter((prize) => prize.holder !== null);
    return (
        <SeasonStrip className="py-4">
            {held.map((prize) => (
                <SeasonOpener key={prize.title} animal={prize.holder} onOpen={onOpen} name={prize.holder?.kind} className={CELL}>
                    {prize.holder ? <SeasonArt animal={prize.holder} size={64} /> : null}
                    <span className="flex max-w-full items-center gap-1 [&>:last-child]:min-w-0">
                        <SeasonSign name="medal" size={16} className={GOLD} />
                        <Caption>{say.words[titleWord(prize.title)]}</Caption>
                    </span>
                </SeasonOpener>
            ))}
        </SeasonStrip>
    );
}

/** Said plainly, because everywhere else the app shows stars and Credits: here they do nothing. */
export function SeasonCountsBand({own, say: {words}}: {own: Pick<SeasonAnimal, "slug"> | null; say: SeasonSay}) {
    const item = (word: string, counts: boolean, picture: ReactNode) => (
        <li className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
            <span className={`flex h-[34px] items-center ${THIRD}`}>{picture}</span>
            <Caption className={counts ? "text-white" : THIRD}>{word}</Caption>
            {/* (On one line, also where one word needs two.) */}
            {counts ? <Tick size={16} className="mt-auto text-[#21C05E]" /> : (
                <svg viewBox="0 0 16 16" width={16} height={16} className={`mt-auto ${THIRD}`} fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="m3.8 3.8 8.4 8.4" /></svg>
            )}
            <span className="sr-only">{counts ? words.counts : words.doesNotCount}</span>
        </li>
    );
    return (
        <ul className="flex gap-2 px-4 py-4 xl:px-6" data-testid="season-counts">
            {item(words.itsKind, true, own ? <SeasonArt animal={own} size={36} stands={false} /> : <SeasonCrown size={26} />)}
            {item(words.itsLesson, true, <SeasonSign name="lesson" size={26} className={LESSON} />)}
            {item(words.itsStars, false, <SeasonSign name="star" size={25} />)}
            {item(words.credits, false, <SeasonSign name="credits" size={27} />)}
        </ul>
    );
}

export function SeasonNextRow({next, say, onOpen}: {next: SeasonNext; say: SeasonSay; onOpen: () => void}) {
    return (
        <SeasonRow
            picture={<SeasonCrown size={24} />}
            title={say.words.nextSeason}
            detail={seasonWeekday(next.startsAt, say.locale)}
            end={next.mine[0] ? <SeasonDots done={next.mine[0].lesson} words={say.words} /> : null}
            onOpen={onOpen}
            opensPage
            testId="season-next"
        />
    );
}

type Teach = (ready: SeasonReady) => void;

/** Before the start: each of theirs with its five lesson dots. */
export function SeasonReadyStrip({next, say, onTeach}: {next: SeasonNext; say: SeasonSay; onTeach: Teach}) {
    return (
        <SeasonStrip className="py-4">
            {next.mine.map((ready) => (
                <button key={ready.captureId} type="button" onClick={() => onTeach(ready)} className={`${CELL} ${PRESS}`}>
                    <span className="sr-only">{called(ready)}</span>
                    <SeasonArt animal={ready} size={72} />
                    <SeasonDots done={ready.lesson} words={say.words} />
                    <span className={`${TYPE.label} ${SECOND}`}>{withNumber(say.words.level, ready.level, say.locale)}</span>
                </button>
            ))}
        </SeasonStrip>
    );
}

export function SeasonReadyButton({ready, say, onTeach}: {ready: SeasonReady; say: SeasonSay; onTeach: Teach}) {
    return (
        <button type="button" onClick={() => onTeach(ready)} className={`${MAIN_BUTTON} gap-3 py-2`} title={called(ready)} data-testid="season-ready">
            <SeasonArt animal={ready} size={32} stands={false} />
            {say.words.getItReady}
        </button>
    );
}

/** Who won before. */
export function SeasonHallBand({hall, say}: {hall: Crown[]; say: SeasonSay}) {
    return (
        <section className="pb-2">
            <BandHeader>{say.words.hallOfFame}</BandHeader>
            {hall.map(({season, endsAt, animal}) => (
                <SeasonRow
                    key={season}
                    picture={<SeasonArt animal={animal} size={48} stands={false} />}
                    title={animal.kind}
                    detail={withNumber(say.words.entry, animal.n, say.locale)}
                    value={seasonDate(endsAt, say.locale)}
                    end={<SeasonCrown size={18} />}
                />
            ))}
        </section>
    );
}
