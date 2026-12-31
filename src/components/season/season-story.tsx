"use client";

/**
 * One animal's own story. Still in: its hearts and what it lived through. Out: how far it came, who took its hearts, and how far the ones
 * it fed have got since, so that it goes on being worth watching. Its person can add a heart here while it is in, where the server offers one (the
 * only place where one is bought). Once it is out: never a price, never "bring it back".
 */

import {useCallback, useEffect, useRef, useState} from "react";
import SeasonArt from "@/components/season/season-art";
import {SeasonTaleStrip} from "@/components/season/season-bands";
import SeasonFailed from "@/components/season/season-failed";
import {useSeason} from "@/components/season/season-known";
import {
    BandHeader, Bands, Caption, MAIN_BUTTON, SeasonBackAt, SeasonHearts, SeasonInNext, SeasonOpener, SeasonRow, SeasonStanding, SeasonStrip, SECOND,
    TYPE, useFit, type SeasonSay
} from "@/components/season/season-parts";
import SeasonPersonLink from "@/components/season/season-person";
import SeasonShareButton, {storyResult} from "@/components/season/season-share";
import SeasonSheet from "@/components/season/season-sheet";
import SeasonSign, {GOLD, HEART} from "@/components/season/season-signs";
import SeasonHeartSale from "@/components/season/season-heart";
import {seasonStory} from "@/components/season/season-store";
import {called, isLast, isOut, nobodyDidIt, seasonGotLine, seasonHandle, seasonPlace, seasonShortWeekday, seasonStands, titleWord, withNumber, type SeasonStory as Story} from "@/lib/season";

type Open = (n: number) => void;

/** How far it came, as large as it goes. */
function PlaceNumber({place, say}: {place: number; say: SeasonSay}) {
    const text = seasonPlace(place, say.locale);
    const box = useFit<HTMLSpanElement>(0.5, text);
    return <span ref={box} className={`-my-[0.02em] block max-w-full whitespace-nowrap text-[length:calc(84px*var(--fit,1))] ${TYPE.display}`}>{text}</span>;
}

function Top({story: {animal, entered, season, heart, got}, say, onBought}: {story: Story; say: SeasonSay; onBought: () => Promise<void>}) {
    const {words, locale} = say;
    const offer = animal.mine && !isOut(animal) ? heart : undefined;
    return (
        <div className="flex flex-col items-center gap-3 px-4 pb-6 pt-2 text-center">
            <SeasonArt animal={animal} size={150} frame="free" crown={isLast(animal) ? 44 : 0} />
            {isLast(animal) ? (
                <h2 className={TYPE.large}>{words.title}</h2>
            ) : animal.place !== null ? (
                <h2 className="flex max-w-full flex-col items-center gap-1">
                    <PlaceNumber place={animal.place} say={say} />
                    <span className={`${TYPE.title} ${SECOND}`}>{withNumber(words.of, entered, locale)}</span>
                    {animal.mine && got ? <span className={`tabular-nums text-white ${TYPE.headline}`} data-testid="season-story-got">{seasonGotLine(words, got, locale)}</span> : null}
                </h2>
            ) : (
                <>
                    <h2 className={`max-w-full break-words ${TYPE.large}`}>{called(animal)}</h2>
                    <SeasonHearts hearts={animal.hearts ?? 0} size={30} words={words} places={offer?.most} />
                    <SeasonBackAt animal={animal} say={say} />
                    {offer ? <SeasonHeartSale key={`${season}/${animal.n}`} offer={offer} season={season} n={animal.n} say={say} onBought={onBought} /> : null}
                </>
            )}
            {animal.place !== null ? <p className={`max-w-full break-words ${TYPE.callout} ${SECOND}`}>{called(animal)}</p> : null}
            {animal.who ? <SeasonPersonLink who={animal.who} testId="season-story-person" /> : null}
            {animal.titles.length > 0 ? (
                <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2">
                    {animal.titles.map((title) => (
                        <li key={title} className={`flex items-center gap-1.5 text-white ${TYPE.headline}`}><SeasonSign name="medal" size={20} className={GOLD} />{words[titleWord(title)]}</li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}

/** Who took each heart, and when. */
function Hurts({story: {hurts}, say: {words, locale}, onOpen}: {story: Story; say: SeasonSay; onOpen: Open}) {
    return (
        <SeasonStrip className="pb-6">
            {hurts.map(({at, why, by}, index) => {
                const nobody = nobodyDidIt(why);
                return (
                    <SeasonOpener key={index} animal={by} onOpen={onOpen} name={[words.lostHeart, by?.kind].filter(Boolean).join(", ")} className="flex min-w-0 max-w-full flex-col items-center gap-2 text-center">
                        <span className={`flex h-14 items-center ${SECOND}`}>{by ? <SeasonArt animal={by} size={56} /> : <SeasonSign name={nobody?.sign ?? "broken"} size={32} />}</span>
                        <SeasonSign name="broken" size={20} className={HEART} />
                        <span className="flex max-w-full flex-col items-center gap-0.5">
                            {nobody ? <Caption>{words[nobody.word]}</Caption> : null}
                            <span className={`${TYPE.label} ${SECOND}`}>{seasonShortWeekday(at, locale)}</span>
                        </span>
                    </SeasonOpener>
                );
            })}
        </SeasonStrip>
    );
}

/** How far the ones it fed have got. */
function Fed({story: {fed}, say, onOpen}: {story: Story; say: SeasonSay; onOpen: Open}) {
    return (
        <section className="pb-2">
            <BandHeader>{say.words.itFed}</BandHeader>
            {fed.map((eater) => (
                <SeasonRow key={eater.n} picture={<SeasonArt animal={eater} size={44} />} title={eater.kind} detail={eater.who ? seasonHandle(eater.who) : null} end={<SeasonStanding animal={eater} say={say} />} onOpen={() => onOpen(eater.n)} />
            ))}
        </section>
    );
}

export default function SeasonStory({season, n, say, watchesOn, onClose}: {
    season: number;
    n: number;
    say: SeasonSay;
    /** The season still runs behind it, so there is a rest to watch. */
    watchesOn: boolean;
    onClose: () => void;
}) {
    const {words, locale} = say;
    const [story, setStory] = useState<Story | null>(null);
    const [failed, setFailed] = useState(false);
    /** Another animal of the same story, on top. */
    const [other, setOther] = useState<number | null>(null);
    const closed = useRef(false);

    const load = useCallback(async () => {
        setFailed(false);
        const answer = await seasonStory(season, n);
        if (closed.current) return;
        if (answer === undefined) setFailed(true);
        else if (answer) setStory(answer);
        else onClose();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [season, n]);
    // (While its week runs, again and again, as the page does.)
    const {page, glance} = useSeason(), known = page ?? glance;
    const runs = known?.id === season && (known.state === "running" || known.state === "final");
    useEffect(() => {
        closed.current = false;
        void load();
        const timer = runs ? window.setInterval(() => {
            if (document.visibilityState === "visible") void load();
        }, seasonStands(known, true)) : undefined;
        return () => {
            closed.current = true;
            window.clearInterval(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, runs]);

    const animal = story?.animal;
    const isTheirsAndOut = Boolean(animal?.mine && isOut(animal));
    // (The hearts it lost stand above already.)
    const quiet = story ? story.tale.filter((event) => story.hurts.length === 0 || (event.what !== "lost" && event.what !== "out") || event.a.n !== n) : [];
    return (
        <SeasonSheet
            label={words.title}
            closeWord={words.close}
            onClose={onClose}
            end={story && animal?.mine ? <SeasonShareButton result={storyResult(story)} say={say} /> : null}
            foot={isTheirsAndOut && watchesOn ? (
                <div className="flex flex-col gap-3">
                    <button type="button" onClick={onClose} className={MAIN_BUTTON} data-testid="season-watch-rest">{words.watchTheRest}</button>
                    {story?.nextAt ? <SeasonInNext at={story.nextAt} say={say} /> : null}
                </div>
            ) : null}
            testId="season-story"
        >
            {story && animal ? (
                <Bands>
                    <div>
                        <Top story={story} say={say} onBought={load} />
                        {story.hurts.length > 0 ? <Hurts story={story} say={say} onOpen={setOther} /> : null}
                    </div>
                    {story.fed.length > 0 ? <Fed story={story} say={say} onOpen={setOther} /> : null}
                    {(!isOut(animal) || animal.mine) && quiet.length > 0 ? <SeasonTaleStrip events={quiet} n={n} say={say} onOpen={setOther} /> : null}
                    {isTheirsAndOut && !watchesOn && story.nextAt ? <div className="p-6"><SeasonInNext at={story.nextAt} say={say} /></div> : null}
                </Bands>
            ) : failed ? (
                <SeasonFailed words={words} onRetry={() => void load()} />
            ) : (
                <div className="grid h-full min-h-[240px] place-items-center" role="status" aria-live="polite"><span className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white motion-reduce:animate-none" /></div>
            )}
            {other !== null ? <SeasonStory season={season} n={other} say={{words, locale}} watchesOn={false} onClose={() => setOther(null)} /> : null}
        </SeasonSheet>
    );
}
