"use client";

/**
 * "Last one standing": the week on one page. The circle closes, one number says how many are left, and theirs stand in it with their
 * hearts. Before the start it is about getting them ready; in the last hours it is the pool (season-final.tsx); at the end it is the
 * crown. Nobody gives orders here; a heart is added only on an animal's own page. One column on a phone, two beside the side menu on a wide screen.
 */

import {useRouter} from "next/navigation";
import {useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {
    SeasonCountsBand, SeasonGivesRow, SeasonHallRow, SeasonHoldersBand, SeasonMineStrip, SeasonMomentsBand, SeasonNextRow, SeasonOnlyOne, SeasonPrizesBand, SeasonReadyButton,
    SeasonReadyStrip, SeasonTaleStrip
} from "@/components/season/season-bands";
import SeasonCircle from "@/components/season/season-circle";
import {SeasonChoiceHead, SeasonCrownHead, SeasonFinalHead, SeasonReplay} from "@/components/season/season-final";
import SeasonFailed from "@/components/season/season-failed";
import {SeasonHallSheet} from "@/components/season/season-hall";
import SeasonHelp from "@/components/season/season-help";
import {seasonKnown, useSeason} from "@/components/season/season-known";
import SeasonNext from "@/components/season/season-next";
import {BandHeader, Bands, MAIN_BUTTON, SeasonNumber, SeasonWeekBar, SeasonWhen, seasonWriting, TYPE, type SeasonSay} from "@/components/season/season-parts";
import SeasonShareButton, {winnerResult} from "@/components/season/season-share";
import SeasonSheet, {BarButton} from "@/components/season/season-sheet";
import {seasonLoad, seasonSeed, seasonTell, useSeasonNow} from "@/components/season/season-store";
import SeasonStory from "@/components/season/season-story";
import {useAppAddress, useSeasonTalk} from "@/components/season/use-season-talk";
import {trackEvent} from "@/lib/analytics";
import {furthestOut, hasNobody, isLast, onTheCircle, readSeason, seasonGotLine, seasonStands, seasonTime, seasonWeekday, toTeach, type Season} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";

type Sheet = {what: "help" | "next" | "replay" | "hall"} | {what: "story"; season: number; n: number};
/** Where the page can be opened from. */
const DOORS = ["card", "profile", "menu", "discover", "bell", "hall"];
/** The side menu, the circle's column and a second one beside it. */
const WIDE = "(min-width: 1280px)";
/** The number and the week are as wide as the circle over them. */
const HEAD = "px-4 xl:px-12";

function useIsWide(): boolean {
    const [isWide, setIsWide] = useState(() => window.matchMedia(WIDE).matches);
    useEffect(() => {
        const query = window.matchMedia(WIDE), update = () => setIsWide(query.matches);
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);
    return isWide;
}

/** What the server put into the page first, then its answer again and again while somebody looks at it. */
function useLooking(raw: unknown, words: SeasonWords) {
    const isFresh = useRef(false);
    useLayoutEffect(() => {
        isFresh.current = seasonSeed(raw, words);
    }, [raw, words]);
    useEffect(() => {
        let off = false, timer = 0;
        const wait = () => {
            window.clearTimeout(timer);
            if (!off) timer = window.setTimeout(() => (document.hidden ? wait() : void look()), seasonStands(seasonKnown().page, true));
        };
        const look = async () => {
            window.clearTimeout(timer);
            await seasonLoad();
            wait();
        };
        const onVisible = () => {
            if (!document.hidden) void look();
        };
        if (isFresh.current) wait();
        else void look();
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            off = true;
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, []);
}

// The top of the page --------------------------------------------------------------------------------------------------------------

type Look = {season: Season; say: SeasonSay; isWide: boolean};
const radiusOf = (isWide: boolean) => (isWide ? 226 : 148);
const Round = ({children}: {children: ReactNode}) => <div className="flex justify-center pt-2 xl:pt-10">{children}</div>;

function WeekHead({season, say, isWide}: Look) {
    const now = useSeasonNow();
    return (
        <div className="flex flex-col gap-4">
            <Round><SeasonCircle left={season.left} entered={season.entered} mine={season.mine} radius={radiusOf(isWide)} closes /></Round>
            <div className={`pt-2 ${HEAD}`}><SeasonNumber number={season.left} template={say.words.left} say={say} size={isWide ? 100 : 92} /></div>
            <div className={HEAD}><SeasonWeekBar season={season} now={now} say={say} /></div>
        </div>
    );
}

function BeforeHead({season, say, isWide}: Look) {
    const {words, locale} = say, at = season.next?.startsAt;
    // (While it is being drawn up the server does not say yet how many there are.)
    const count = season.entered || 3000;
    const soon = <span className={`text-white ${TYPE.headline}`}>{words.startingSoon}</span>;
    return (
        <div>
            <Round><SeasonCircle left={count} entered={count} mine={(season.next?.mine ?? []).slice(0, 8).map(onTheCircle)} radius={radiusOf(isWide)} /></Round>
            <div className={`pb-4 pt-6 ${HEAD}`}>
                {season.entered > 0 ? (
                    <SeasonNumber
                        number={season.entered}
                        template={words.animals}
                        say={say}
                        size={isWide ? 100 : 92}
                        end={season.state === "starting" ? soon : at ? <SeasonWhen at={at} say={say} /> : null}
                        endWords={season.state === "starting" ? words.startingSoon : at ? seasonWeekday(at, locale) + seasonTime(at, locale) : ""}
                    />
                ) : <p className="text-center">{soon}</p>}
            </div>
        </div>
    );
}

// The page --------------------------------------------------------------------------------------------------------------------------

const Camera = () => <svg viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M9.1 3.5a1.6 1.6 0 0 0-1.38.8L6.86 5.8H4.4A2.9 2.9 0 0 0 1.5 8.7v9.4A2.9 2.9 0 0 0 4.4 21h15.2a2.9 2.9 0 0 0 2.9-2.9V8.7a2.9 2.9 0 0 0-2.9-2.9h-2.46l-.86-1.5a1.6 1.6 0 0 0-1.38-.8H9.1ZM12 9.1a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6Z" /></svg>;

export default function SeasonPage({raw, words, language}: {raw: unknown; words: SeasonWords; language: string}) {
    const router = useRouter();
    const address = useAppAddress();
    const {teach} = useSeasonTalk();
    const say = useMemo(() => ({words, locale: seasonWriting(language)}), [words, language]);
    const isWide = useIsWide(), now = useSeasonNow();
    useLooking(raw, words);
    const {page: season, gone, failed} = useSeason();
    // Where they came from, and the animal whose story they tapped there.
    const [sheet, setSheet] = useState<Sheet | null>(() => {
        const n = Number(new URLSearchParams(window.location.search).get("animal")), id = readSeason(raw)?.id;
        return n > 0 && id ? {what: "story", season: id, n} : null;
    });
    useEffect(() => {
        const from = new URLSearchParams(window.location.search).get("from");
        if (from && DOORS.includes(from)) trackEvent("season_open", {from});
        // (Once: the address keeps nothing of it.)
        if (window.location.search) window.history.replaceState(window.history.state, "", window.location.pathname);
    }, []);
    // All of theirs are out, and they have not been told: the one that came furthest tells it, once. (Or they have just opened it.)
    useEffect(() => {
        const best = furthestOut(season);
        if (!season?.id || !best || (sheet && !(sheet.what === "story" && sheet.n === best.n))) return;
        if (seasonTell(season.id, best.n) && !sheet) setSheet({what: "story", season: season.id, n: best.n});
    }, [season, sheet]);
    // Somebody else has signed in meanwhile: the frame has forgotten what was there, so it is asked again, for them.
    const isKnown = season !== null;
    useEffect(() => {
        const {page, gone, failed} = seasonKnown();
        if (page || gone || failed) return;
        setSheet(null);
        void seasonLoad();
    }, [isKnown]);
    // Nothing for them any more: the page is as if it did not exist, and the server says so.
    useEffect(() => {
        if (gone) router.refresh();
    }, [gone, router]);

    const close = () => setSheet(null);
    const back = () => (window.history.length > 1 ? router.back() : router.push(address("/app")));
    const open = (n: number) => season?.id && setSheet({what: "story", season: season.id, n});

    const isBefore = season?.state === "before" || season?.state === "starting", isOver = season?.state === "over";
    const own = season?.mine[0] ?? season?.next?.mine[0] ?? null;
    const result = season && isOver ? winnerResult(season) : null;
    // At the end there is nothing left to explain, but something to show around.
    const help = result
        ? <SeasonShareButton result={result} say={say} />
        : <BarButton icon="help" label={words.howItWorks} onTap={() => setSheet({what: "help"})} testId="season-help-button" />;

    const asks = season?.state === "final" && season.left === 2 && season.choice && season.choice.until > now ? season.choice : null;
    const head = !season ? <Round><SeasonCircle left={0} entered={3000} mine={[]} radius={radiusOf(isWide)} /></Round>
        : isBefore ? <BeforeHead season={season} say={say} isWide={isWide} />
            : asks && season.final ? <SeasonChoiceHead final={season.final} asks={asks} say={say} />
                : season.state === "final" && season.final ? <SeasonFinalHead season={season} final={season.final} say={say} isWide={isWide} onOpen={open} />
                    : isOver && season.winner ? <SeasonCrownHead season={season} winner={season.winner} say={say} onOpen={open} onReplay={() => setSheet({what: "replay"})} />
                        : <WeekHead season={season} say={say} isWide={isWide} />;

    const ready = isBefore ? toTeach(season?.next ?? null, now) : null;
    const foot = ready ? <SeasonReadyButton ready={ready} say={say} onTeach={teach} />
        // They have no animal yet. (Nobody else is asked for a photo here.)
        : season && hasNobody(season) ? <Link href={address("/app/capture")} className={MAIN_BUTTON} data-testid="season-camera"><Camera />{words.catchFirst}</Link>
            : null;

    const mine = !season || isBefore ? [] : isOver ? season.mine.filter((animal) => !isLast(animal)) : season.mine;
    /** Theirs. The phone needs no words over them while the week runs: they stand right under the number. */
    const theirs = !season ? [] : isBefore ? [
        season.next && season.next.mine.length > 0 ? <SeasonReadyStrip key="ready" next={season.next} say={say} onTeach={teach} /> : null
    ] : isOver ? [
        mine.length > 0 ? <SeasonMineStrip key="mine" animals={mine} say={say} onOpen={open} className="pb-4 pt-2" /> : null
    ] : mine.length === 1 ? [
        <SeasonOnlyOne key="one" animal={mine[0]} say={say} onOpen={open} />,
        season.tale.length > 0 ? <SeasonTaleStrip key="tale" events={season.tale} n={mine[0].n} say={say} onOpen={open} /> : null
    ] : [
        mine.length > 0 ? <SeasonMineStrip key="mine" animals={mine} say={say} onOpen={open} /> : null
    ];
    const isNamed = Boolean(theirs[0]) && (isOver || isWide);
    const [first, ...others] = theirs;
    const holders = season?.prizes.some((prize) => prize.holder) ? <SeasonHoldersBand key="holders" prizes={season.prizes} say={say} onOpen={open} /> : null;
    const hall = season?.hall ?? [];
    // (As in the apps: what theirs were given stands over them once the week is over.)
    const got = isOver && season?.got ? <p className="px-4 pb-1 text-[16px] font-semibold tabular-nums text-white xl:px-6" data-testid="season-got">{seasonGotLine(words, season.got, say.locale)}</p> : null;
    const bands = season ? [
        isOver && !isWide ? holders : null,
        isNamed ? <section key="mine"><BandHeader>{words.yourAnimals}</BandHeader>{got}{first}</section> : isBefore ? first : null,
        ...others,
        isOver && isWide ? holders : null,
        !isBefore && !isOver && season.moments.length > 0 ? <SeasonMomentsBand key="today" moments={season.moments} say={say} onOpen={open} /> : null,
        !isBefore && !isOver && season.prizes.length > 0 ? <SeasonPrizesBand key="prizes" prizes={season.prizes} say={say} onOpen={open} isWide={isWide} /> : null,
        !isOver && season.gives?.credits.length ? <SeasonGivesRow key="gives" gives={season.gives} say={say} /> : null,
        isOver ? null : <SeasonCountsBand key="counts" own={own} say={say} />,
        season.state !== "before" && season.next ? <SeasonNextRow key="next" next={season.next} say={say} onOpen={() => setSheet({what: "next"})} /> : null,
        hall.length > 0 ? <SeasonHallRow key="hall" hall={hall} say={say} onOpen={() => setSheet({what: "hall"})} /> : null
    ] : [];
    // On a phone theirs belong to the number over them: no line between.
    const top = <>{head}{isBefore || isOver || isNamed ? null : first ?? <div className="h-4" />}</>;
    const problem = !season && failed ? <SeasonFailed words={words} onRetry={() => void seasonLoad()} /> : null;

    return (
        // (The frame's own margins do not count here: bands go from edge to edge, and the ground of the page goes on beside and under them.)
        <div
            className="relative -mx-4 -my-7 mb-[-3.25rem] bg-canvas-950 text-white [box-shadow:0_0_0_100vmax_#07100B] [clip-path:inset(0_-100vmax_-100vmax)] sm:-mx-7 lg:-mx-10 lg:-my-10"
            aria-busy={!season && !failed}
            data-testid="season-page"
            data-state={season?.state}
        >
            {isWide ? (
                <div className="grid min-h-screen grid-cols-[560px_minmax(0,1fr)]">
                    <div className="relative self-start pb-10 [@media(min-height:780px)]:sticky [@media(min-height:780px)]:top-0">
                        <h1 className="sr-only">{words.title}</h1>
                        {problem ?? top}
                        {foot ? <div className={`pt-4 ${HEAD}`}>{foot}</div> : null}
                        <div className="absolute right-4 top-4 z-10 rtl:left-4 rtl:right-auto">{help}</div>
                    </div>
                    <div className="border-white/10 pb-10 [border-inline-start-width:1px]"><Bands inner="max-w-[640px]">{bands}</Bands></div>
                </div>
            ) : (
                <div className="mx-auto flex min-h-[calc(100dvh-var(--app-tabbar-h,0px))] max-w-[560px] flex-col">
                    <header className="sticky top-0 z-20 grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3 bg-canvas-950 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-gradient-to-b after:from-canvas-950 after:to-transparent">
                        <BarButton icon="back" label={words.back} onTap={back} testId="season-back" />
                        <h1 className="truncate text-center text-[17px] font-semibold leading-[22px]">{words.title}</h1>
                        {help}
                    </header>
                    <div className="flex-1 pb-6">{problem ?? <Bands>{[<div key="top">{top}</div>, ...bands]}</Bands>}</div>
                    {foot ? <div className="sticky bottom-[var(--app-tabbar-h,0px)] z-10 bg-[linear-gradient(to_top,#07100B_75%,transparent)] px-4 pb-4 pt-6 after:absolute after:inset-x-0 after:top-full after:h-[var(--app-tabbar-h,0px)] after:bg-canvas-950">{foot}</div> : null}
                </div>
            )}
            {sheet?.what === "help" ? <SeasonHelp own={own} say={say} onClose={close} /> : null}
            {sheet?.what === "next" && season?.next ? <SeasonNext next={season.next} say={say} onClose={close} /> : null}
            {sheet?.what === "replay" && season?.final ? <SeasonSheet label={words.watchTheFinal} closeWord={words.close} onClose={close} isTall="phone" testId="season-replay-sheet"><SeasonReplay final={season.final} say={say} /></SeasonSheet> : null}
            {sheet?.what === "hall" ? <SeasonHallSheet say={say} onClose={close} /> : null}
            {sheet?.what === "story" ? <SeasonStory key={`${sheet.season}:${sheet.n}`} season={sheet.season} n={sheet.n} say={say} watchesOn={Boolean(season) && !isOver} onClose={close} /> : null}
        </div>
    );
}
