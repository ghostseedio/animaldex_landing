"use client";

/**
 * The Hall of Fame: whoever was the last one standing stands here for good, on a plinth and under its crown. The newest one large, the
 * ones before it two beside each other, each with its season and, where everybody may know, its person. It is the first page of the
 * leaderboards, and the season's own page leads to it. While nobody has won yet, the first plinth waits, empty.
 */

import {useEffect, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import SeasonArt from "@/components/season/season-art";
import SeasonCircle from "@/components/season/season-circle";
import SeasonFailed from "@/components/season/season-failed";
import {useSeason} from "@/components/season/season-known";
import {FOCUS, PRESS, SeasonRow, SECOND, TYPE, useFit, seasonWriting, type SeasonSay} from "@/components/season/season-parts";
import SeasonSheet from "@/components/season/season-sheet";
import {SeasonCrown} from "@/components/season/season-signs";
import {seasonHall, seasonMoreOfHall} from "@/components/season/season-store";
import SeasonStory from "@/components/season/season-story";
import {trackEvent} from "@/lib/analytics";
import {called, isSeasonShowing, seasonDate, seasonWeekday, withNumber, type Season, type SeasonChampion} from "@/lib/season";

// A plinth and who stands on it ------------------------------------------------------------------------------------------------------

/** `top`: its upper side, and the animal stands in the middle of it. */
const PLINTH = {large: {art: 190, crown: 54, top: 18}, small: {art: 104, crown: 26, top: 12}} as const;
type Size = keyof typeof PLINTH;

/** Above every plinth is as much room as the highest animal needs with its crown (season-art.tsx), so that all of a row stand on one line. */
const roomOver = ({art, crown}: {art: number; crown: number}) => art * 0.86 + crown + 8;

/** The upper side catches the light, the front fades into the dark. The large one runs from edge to edge. */
function Plinth({size, isTheirs = false, children}: {size: Size; isTheirs?: boolean; children: ReactNode}) {
    const {top} = PLINTH[size], isLarge = size === "large";
    return (
        <div className={`relative flex w-full min-w-0 flex-col items-center text-center ${isLarge ? "pb-6" : "pb-2"}`}>
            <div aria-hidden="true" className={`absolute inset-x-0 bottom-0 overflow-hidden ${isLarge ? "sm:rounded-t-chip" : "rounded-t-chip"}`} style={{top: roomOver(PLINTH[size]) - top / 2}}>
                <div className={isTheirs ? "bg-white/30" : "bg-white/[0.17]"} style={{height: top}} />
                <div className={`h-full bg-gradient-to-b to-transparent ${isTheirs ? "from-white/[0.15]" : "from-white/[0.09]"}`} />
            </div>
            {children}
        </div>
    );
}

/** "Season 3". The one that only one person tried out has no number: its day. */
const seasonName = ({season, endsAt}: SeasonChampion, {words, locale}: SeasonSay) => (season > 0 ? withNumber(words.season, season, locale) : seasonDate(endsAt, locale));

const NAME = {large: "font-display text-[length:calc(38px*var(--fit,1))] font-extrabold leading-[1.1]", small: TYPE.headline};

/** It opens its story; whose it was opens their page. */
function Champion({champion, size, say, onOpen}: {champion: SeasonChampion; size: Size; say: SeasonSay; onOpen: (champion: SeasonChampion) => void}) {
    const {animal} = champion, {art, crown, top} = PLINTH[size], isLarge = size === "large", name = called(animal);
    const box = useFit<HTMLSpanElement>(0.5, name);
    return (
        <Plinth size={size} isTheirs={animal.mine}>
            <button type="button" onClick={() => onOpen(champion)} className={`relative flex max-w-full flex-col items-center px-2 ${PRESS}`} data-testid={`season-hall-${champion.season}`}>
                <SeasonArt animal={animal} size={art} frame="free" crown={crown} />
                <span className={`${isLarge ? TYPE.callout : TYPE.label} ${SECOND}`} style={{paddingTop: top / 2 + (isLarge ? 16 : 12)}}>{seasonName(champion, say)}</span>
                <span ref={box} className={`mt-0.5 line-clamp-2 max-w-full text-white [text-wrap:balance] ${NAME[size]}`}>{name}</span>
            </button>
            <Person champion={champion} isLarge={isLarge} say={say} />
        </Plinth>
    );
}

/** Whose it was, for everybody to see. Of their own that nobody else is told: only that it is theirs. */
function Person({champion: {who, animal}, isLarge, say: {words}}: {champion: SeasonChampion; isLarge: boolean; say: SeasonSay}) {
    const type = isLarge ? TYPE.callout : TYPE.caption;
    if (!who) return animal.mine ? <p className={`relative mt-2 text-white ${type}`}>{words.yourAnimal}</p> : null;
    return (
        <Link href={`/u/${encodeURIComponent(who.username)}`} className={`relative mt-1 flex max-w-full items-center gap-2 px-2 ${isLarge ? "min-h-11" : "min-h-9"} ${PRESS}`} data-testid="season-hall-person">
            <Face name={who.username} picture={who.picture} size={isLarge ? 32 : 22} />
            <bdi className={`truncate ${type} ${animal.mine ? "text-white" : SECOND}`}>{animal.mine ? words.you : `@${who.username}`}</bdi>
        </Link>
    );
}

function Face({name, picture, size}: {name: string; picture: string | null; size: number}) {
    const [isBroken, setIsBroken] = useState(false);
    return (
        <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#252D28] font-bold text-white ring-1 ring-white/10" style={{width: size, height: size, fontSize: size * 0.42}}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picture && !isBroken ? <img src={picture} alt="" className="h-full w-full object-cover" onError={() => setIsBroken(true)} /> : name.slice(0, 1).toUpperCase()}
        </span>
    );
}

// The one that comes next ------------------------------------------------------------------------------------------------------------

const PAGE = "/app/season?from=hall";

/** Nobody has won yet: the crown waits over an empty plinth. */
function Waiting({season, say, leadsOn}: {season: Season | null; say: SeasonSay; leadsOn: boolean}) {
    const number = season?.id ?? season?.next?.season ?? 0, room = roomOver(PLINTH.large);
    const stage = (
        <Plinth size="large">
            <span className="relative flex items-center justify-center" style={{height: room}}>
                {isSeasonShowing(season) ? <SeasonCircle left={season.left} entered={season.entered} mine={[]} radius={92} crown={34} /> : <SeasonCrown size={72} isOut />}
            </span>
            <span className={`relative min-h-[42px] text-white ${NAME.large}`} style={{marginTop: 25}}>{number > 0 ? withNumber(say.words.season, number, say.locale) : null}</span>
        </Plinth>
    );
    // (The row under it says the same in words, so this is only for the finger.)
    return leadsOn ? <Link href={PAGE} tabIndex={-1} aria-hidden="true" className="block transition active:opacity-80 motion-reduce:transition-none">{stage}</Link> : stage;
}

/** The way into the season: how many are left, or when the next one starts. */
function Now({season, say: {words, locale}}: {season: Season; say: SeasonSay}) {
    const {next, left} = season;
    return (
        <div className="border-y border-white/10">
            <SeasonRow
                href={PAGE}
                picture={<SeasonCrown size={24} isOut />}
                title={words.title}
                detail={isSeasonShowing(season) ? withNumber(words.left, left, locale) : next ? `${words.nextSeason} · ${seasonWeekday(next.startsAt, locale)}` : null}
                opensPage
                testId="season-hall-now"
            />
        </div>
    );
}

// The page ---------------------------------------------------------------------------------------------------------------------------

/** `leadsOn`: on the leaderboards, with the way into the season that runs now. On the season's own page that is right behind them. */
export default function SeasonHall({say, leadsOn = true}: {say: SeasonSay; leadsOn?: boolean}) {
    const {glance, hall, hallFailed, noHall} = useSeason();
    const [opened, setOpened] = useState<SeasonChampion | null>(null);
    const end = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        trackEvent("season_hall", {from: leadsOn ? "leaderboard" : "season"});
        void seasonHall();
    }, [leadsOn]);
    const hasMore = hall?.more ?? false, count = hall?.winners.length ?? 0;
    useEffect(() => {
        if (!hasMore || !end.current) return undefined;
        const watching = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && void seasonMoreOfHall(), {rootMargin: "400px 0px"});
        watching.observe(end.current);
        return () => watching.disconnect();
    }, [hasMore, count]);

    if (!hall) {
        if (hallFailed || noHall) return <SeasonFailed words={say.words} onRetry={() => void seasonHall()} />;
        return <div role="status" aria-busy="true" className="pt-4"><Plinth size="large"><span className="block" style={{height: roomOver(PLINTH.large) + 116}} /></Plinth></div>;
    }
    const [newest, ...earlier] = hall.winners;
    return (
        <div className="mx-auto w-full max-w-[560px] pb-8 pt-4 text-white" data-testid="season-hall">
            {newest ? <Champion champion={newest} size="large" say={say} onOpen={setOpened} /> : <Waiting season={glance} say={say} leadsOn={leadsOn} />}
            {leadsOn && glance ? <Now season={glance} say={say} /> : null}
            {earlier.length > 0 ? (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-x-3 gap-y-6 px-4 pt-8">
                    {earlier.map((champion) => <li key={champion.season} className="flex min-w-0"><Champion champion={champion} size="small" say={say} onOpen={setOpened} /></li>)}
                </ul>
            ) : null}
            <div ref={end} aria-hidden="true" className="h-px" />
            {opened ? <SeasonStory season={opened.season} n={opened.animal.n} say={say} watchesOn={false} onClose={() => setOpened(null)} /> : null}
        </div>
    );
}

/** As its own page, from the season. */
export const SeasonHallSheet = ({say, onClose}: {say: SeasonSay; onClose: () => void}) => (
    <SeasonSheet label={say.words.hallOfFame} title={say.words.hallOfFame} closeWord={say.words.close} onClose={onClose} testId="season-hall-sheet">
        <SeasonHall say={say} leadsOn={false} />
    </SeasonSheet>
);

// The leaderboards -------------------------------------------------------------------------------------------------------------------

type Board = "hall" | "collectors";
/** What they chose last stays while the app is open. */
let chosen: Board = "hall";

/** Both pages of the leaderboards, the hall first. (season-gate.tsx draws them only where there is a season; without one the collectors are alone.) */
export function SeasonBoards({collectors, collectorsWord}: {collectors: ReactNode; collectorsWord: string}) {
    const {words} = useSeason(), locale = seasonWriting(useShellLocale());
    const [board, setBoard] = useState(chosen);
    if (!words) return <>{collectors}</>;
    const tab = (which: Board, word: string) => (
        <button
            type="button"
            role="tab"
            aria-selected={board === which}
            onClick={() => setBoard(chosen = which)}
            className={`min-h-9 min-w-0 flex-1 truncate rounded-[6px] px-3 ${TYPE.label} transition-colors motion-reduce:transition-none ${board === which ? "bg-white/20 text-white" : "text-white/80 hover:text-white"} ${FOCUS}`}
            data-testid={`leaderboard-${which}`}
        >
            {word}
        </button>
    );
    return (
        <div className="flex min-h-0 flex-1 flex-col lg:block">
            <div className="shrink-0 px-4 pb-2 pt-[calc(var(--app-hud-top,0px)+0.5rem)] lg:pb-4 lg:pt-0">
                <div role="tablist" aria-label={words.leaderboard} className="mx-auto flex w-full max-w-[420px] gap-0.5 rounded-chip bg-white/[0.08] p-0.5">
                    {tab("hall", words.hallOfFame)}
                    {tab("collectors", collectorsWord)}
                </div>
            </div>
            {/* (The switch keeps clear of the bar that floats over the page, so what is under it does not have to.) */}
            <div className="flex min-h-0 flex-1 flex-col [--app-hud-top:0px] lg:block">
                {board === "hall"
                    ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[var(--app-tabbar-h,0px)] [scrollbar-width:none] lg:overflow-visible [&::-webkit-scrollbar]:hidden"><SeasonHall say={{words, locale}} /></div>
                    : collectors}
            </div>
        </div>
    );
}
