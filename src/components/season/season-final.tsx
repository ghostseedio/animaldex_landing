"use client";

/** The last hours: ten animals around one pool that dries up, and then the last one. Whoever comes later can see it from the start. */

import {useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from "react";
import SeasonArt, {SeasonMarkArt} from "@/components/season/season-art";
import {
    MAIN_BUTTON, PRESS, SeasonHearts, SeasonNumber, SeasonOpener, SeasonWeekBar, SECOND, SECOND_BUTTON, Tick, TYPE, useReducedMotion, type SeasonSay
} from "@/components/season/season-parts";
import SeasonSign, {BLUE, HEART, SeasonCrown} from "@/components/season/season-signs";
import {seasonChoose, useSeasonNow} from "@/components/season/season-store";
import {useSeasonTalk} from "@/components/season/use-season-talk";
import {
    called, FINAL_ROOM, finalSpot, finalStand, seasonNumber, seasonPlace, seasonTime, withNumber, type Season, type SeasonAnimal, type SeasonAsks, type SeasonChoice,
    type SeasonFinal, type SeasonStand, type SeasonStep, seasonRewarded} from "@/lib/season";

type Open = (n: number) => void;

/** Flat water seen from the side, smaller with each one that goes. */
function Water({fullness, width, height}: {fullness: number; width: number; height: number}) {
    const ring = "absolute inset-0 rounded-[50%] border-[1.5px] border-[#64D2FF]/35";
    return (
        <span aria-hidden="true" className="relative block rounded-[50%] bg-[#64D2FF]/10" style={{width, height}}>
            <span className="absolute inset-0 rounded-[50%] bg-[#64D2FF]/[0.24] transition-transform duration-500 ease-in-out motion-reduce:transition-none" style={{transform: `scale(${fullness})`}}>
                <span className={`${ring} scale-[0.74]`} />
                <span className={`${ring} scale-[0.42]`} />
            </span>
        </span>
    );
}

type PoolLook = {
    say: SeasonSay;
    onOpen?: Open;
    /** While it plays from the start, nothing opens. */
    isPlaying: boolean;
};

function Finalist({animal, place, step, say, onOpen, isPlaying}: PoolLook & {animal: SeasonAnimal; place: number | undefined; step: SeasonStep | null}) {
    const isLast = place === 1, out = !isLast && place !== undefined;
    const now = step?.a === animal.n && (step.what === "away" || step.what === "out") ? step.what : null;
    const crown = useRef<HTMLSpanElement | null>(null), before = useRef(place);
    const reduced = useReducedMotion();
    // The crown comes down to it when it is won, and simply stands there when the page opens later.
    useLayoutEffect(() => {
        if (isLast && before.current !== 1 && !reduced) crown.current?.animate?.([{transform: "scale(2.4)", opacity: 0}, {transform: "none", opacity: 1}], {duration: 500, easing: "ease-in-out"});
        before.current = place;
    }, [isLast, place, reduced]);
    const motion = "transition-transform motion-reduce:transition-none";
    const inner = (
        <>
            <span className="sr-only">{animal.mine ? called(animal) : animal.kind}, {out ? seasonPlace(place, say.locale) : say.words.stillIn}</span>
            {/* It got away just now: one hop. */}
            <span aria-hidden="true" className={`relative block duration-300 ease-out ${motion}`} style={{transform: now === "away" ? "translateY(-14px)" : "none"}}>
                {/* The last one grows from its feet. */}
                <span className={`block origin-bottom duration-500 ease-in-out ${motion} ${isLast ? "scale-150" : ""}`}><SeasonMarkArt animal={animal} size={FINAL_ROOM.mark} isOut={out} /></span>
                {now ? <span className={`absolute inset-x-0 -top-[26px] flex justify-center ${now === "away" ? "text-white" : HEART}`}><SeasonSign name={now === "away" ? "away" : "broken"} size={24} /></span> : null}
            </span>
            {/* (Its room is there from the first moment, so nobody moves when a number comes.) */}
            <span aria-hidden="true" className="flex items-start" style={{height: FINAL_ROOM.under}}>
                {isLast ? <span ref={crown}><SeasonCrown size={30} /></span>
                    : out ? <span className={`tabular-nums ${TYPE.headline} ${SECOND}`}>{seasonPlace(place, say.locale)}</span>
                        : animal.mine ? <span className={`whitespace-nowrap text-white ${TYPE.label}`}>{say.words.yourAnimal}</span> : null}
            </span>
        </>
    );
    const look = "flex flex-col items-center gap-1";
    return onOpen
        ? <button type="button" disabled={isPlaying} onClick={() => onOpen(animal.n)} className={`${PRESS} ${look} disabled:pointer-events-none`} data-animal={animal.n}>{inner}</button>
        : <div className={look} data-animal={animal.n}>{inner}</div>;
}

function Pool({final: {ten}, stand, ...look}: PoolLook & {final: SeasonFinal; stand: SeasonStand}) {
    const box = useRef<HTMLDivElement | null>(null);
    const [room, setRoom] = useState(0);
    useLayoutEffect(() => {
        const page = box.current;
        if (!page) return;
        const measure = () => setRoom(page.clientWidth);
        measure();
        const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        watch?.observe(page);
        return () => watch?.disconnect();
    }, []);
    // (A little lower than the middle: what has just happened to the topmost one stands above it.)
    const width = Math.min(room, 460), middle = {x: room / 2, y: FINAL_ROOM.height / 2 + 9};
    // Whoever stands lower is in front of the others, but never in front of the page's bar.
    return (
        <div ref={box} className="relative isolate w-full" style={{height: FINAL_ROOM.height}} dir="ltr" data-testid="season-pool">
            {width > 0 ? (
                <>
                    <span className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2" style={{top: middle.y}}>
                        <Water fullness={0.42 + (0.58 * (stand.left - 1)) / Math.max(ten.length - 1, 1)} width={width * 0.6} height={width * 0.43} />
                    </span>
                    {ten.map((animal, index) => {
                        const place = stand.places.get(animal.n);
                        // The last one standing has the water to itself.
                        const spot = place === 1 ? {x: 0, y: -8} : finalSpot(index, ten.length, width);
                        return (
                            <span
                                key={animal.n}
                                className="absolute left-0 top-0 transition-transform duration-500 ease-in-out motion-reduce:transition-none"
                                style={{transform: `translate(${middle.x + spot.x}px, ${middle.y + spot.y}px) translate(-50%, -50%)`, zIndex: place === 1 ? FINAL_ROOM.height * 2 : Math.round(middle.y + spot.y)}}
                            >
                                <Finalist animal={animal} place={place} step={stand.step} {...look} />
                            </span>
                        );
                    })}
                </>
            ) : null}
        </div>
    );
}

/** Plays the final from its start: a getaway is quick, a fall takes its time. `shown`: how many of its steps; null while it does not play. */
function useReplay(final: SeasonFinal) {
    const [shown, setShown] = useState<number | null>(null);
    const timer = useRef(0);
    const stop = useCallback(() => {
        window.clearTimeout(timer.current);
        setShown(null);
    }, []);
    const start = useCallback(() => {
        window.clearTimeout(timer.current);
        setShown(0);
        const next = (index: number, wait: number) => {
            timer.current = window.setTimeout(() => {
                const step = final.steps[index];
                setShown(step ? index + 1 : null);
                if (step) next(index + 1, step.what === "away" ? 600 : step.what === "crown" ? 2600 : 1400);
            }, wait);
        };
        next(0, 1200);
    }, [final]);
    useEffect(() => () => window.clearTimeout(timer.current), []);
    return {shown, start, stop};
}

const Play = ({stops}: {stops: boolean}) => (
    <svg viewBox="0 0 20 20" width={18} height={18} fill="currentColor" className="shrink-0" aria-hidden="true">
        {stops ? <rect x="4" y="4" width="12" height="12" rx="1.5" /> : <path d="M5 3.3v13.4c0 .7.8 1.2 1.4.8l10.4-6.7a1 1 0 0 0 0-1.6L6.4 2.5C5.8 2.1 5 2.6 5 3.3Z" />}
    </svg>
);

const ReplayButton = ({isPlaying, words: {stop, fromTheStart}, onTap}: {isPlaying: boolean; words: SeasonSay["words"]; onTap: () => void}) => (
    <button type="button" onClick={onTap} className={SECOND_BUTTON} data-testid="season-replay"><Play stops={isPlaying} />{isPlaying ? stop : fromTheStart}</button>
);

/** The final as it stands now. `From the start` plays it, and the number, the pool and the week's last bar go along. */
export function SeasonFinalHead({season, final, say, isWide, onOpen}: {season: Season; final: SeasonFinal; say: SeasonSay; isWide: boolean; onOpen: Open}) {
    const now = useSeasonNow();
    const {shown, start, stop} = useReplay(final);
    const isPlaying = shown !== null, stand = finalStand(final, now, shown);
    const time = shown === null ? now : (shown === 0 ? season.finalAt : final.steps[shown - 1]?.at) ?? now;
    return (
        <div className="flex flex-col gap-4 pb-4 pt-5 xl:pt-8">
            <Pool final={final} stand={stand} say={say} onOpen={onOpen} isPlaying={isPlaying} />
            <div className="flex flex-col gap-4 px-4 xl:px-12">
                <SeasonNumber number={stand.left} template={say.words.left} say={say} size={isWide ? 100 : 92} />
                <SeasonWeekBar season={season} now={time} say={say} />
                {final.steps.length > 0 ? <ReplayButton isPlaying={isPlaying} words={say.words} onTap={isPlaying ? stop : start} /> : null}
            </div>
        </div>
    );
}

/** The final again, after it is over: it starts by itself and ends with the crown. */
export function SeasonReplay({final, say}: {final: SeasonFinal; say: SeasonSay}) {
    const now = useSeasonNow();
    const {shown, start, stop} = useReplay(final);
    const isPlaying = shown !== null, stand = finalStand(final, now, shown);
    // (Once. A newer answer to the page behind it does not start it again.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => start(), []);
    return (
        <div className="flex min-h-full flex-col pt-5">
            <Pool final={final} stand={stand} say={say} isPlaying={isPlaying} />
            <div className="px-4 sm:px-6"><SeasonNumber number={stand.left} template={say.words.left} say={say} /></div>
            {/* (At the sheet's lower edge where there is room for it, so that it never takes any from the water.) */}
            <div className="mt-auto px-4 pt-5 sm:px-6"><ReplayButton isPlaying={isPlaying} words={say.words} onTap={isPlaying ? stop : start} /></div>
        </div>
    );
}

// Two friends -----------------------------------------------------------------------------------------------------------------------

/** The last two are friends, and one of them is theirs. Two pictures to choose from; without an answer the two decide themselves. */
export function SeasonChoiceHead({final, asks, say: {words, locale}}: {final: SeasonFinal; asks: SeasonAsks; say: SeasonSay}) {
    const now = useSeasonNow();
    // A tap shows at once. If the server says no, it goes back; whatever the server says later counts.
    const [chosen, setChosen] = useState(asks.chosen);
    const [saving, setSaving] = useState(false);
    useEffect(() => setChosen(asks.chosen), [asks.chosen]);
    const {places} = finalStand(final, now);
    // Theirs stands first.
    const two = final.ten.filter((animal) => !places.has(animal.n)).sort((a, b) => Number(b.n === asks.n) - Number(a.n === asks.n)).slice(0, 2);
    const choose = async (choice: SeasonChoice) => {
        if (saving) return;
        setChosen(choice);
        setSaving(true);
        if (!(await seasonChoose(choice))) setChosen(chosen);
        setSaving(false);
    };
    const box = (choice: SeasonChoice, drops: number, title: string, detail: string) => {
        const isChosen = chosen === choice;
        return (
            <button
                type="button"
                aria-pressed={isChosen}
                aria-disabled={saving}
                onClick={() => void choose(choice)}
                className={`${PRESS} relative flex min-w-0 flex-1 flex-col items-center gap-2 px-3 py-6 text-center ring-inset ${isChosen ? "bg-white/[0.12] ring-2 ring-primary-400" : "bg-white/[0.06] ring-1 ring-white/10"}`}
                data-testid={`season-choice-${choice}`}
            >
                <span className={`flex h-8 items-center gap-3 ${BLUE}`}>{Array.from({length: drops}, (_, index) => <SeasonSign key={index} name="water" size={28} />)}</span>
                <span className="text-[17px] font-semibold leading-[22px] text-white">{title}</span>
                <span className={`${TYPE.label} ${SECOND}`}>{detail}</span>
                {isChosen ? <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-primary-400 rtl:left-2 rtl:right-auto"><Tick size={14} className="text-canvas-950" /></span> : null}
            </button>
        );
    };
    return (
        <div className="flex flex-col items-center gap-6 px-4 pb-6 pt-16 xl:px-12 xl:pt-24" data-testid="season-choice">
            <div className="relative flex w-full justify-center">
                <span className="absolute inset-x-0 -top-10 flex justify-center text-white"><SeasonSign name="friends" size={40} /></span>
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2"><Water fullness={0.9} width={180} height={80} /></span>
                <div className="relative flex items-end gap-8 pb-10">
                    {two.map((animal) => (
                        <span key={animal.n} className="flex flex-col items-center gap-1">
                            <span className={`h-[18px] text-white ${TYPE.label}`}>{animal.n === asks.n ? words.yourAnimal : ""}</span>
                            <SeasonArt animal={animal} size={116} />
                            <span className="sr-only">{animal.kind}</span>
                        </span>
                    ))}
                </div>
            </div>
            <h2 className={`text-center [text-wrap:balance] ${TYPE.large}`} id="season-choice-title">{words.twoFriends}</h2>
            <div className="flex w-full flex-col gap-3">
                <div role="group" aria-labelledby="season-choice-title" className="flex gap-3">
                    {box("share", 2, words.shareIt, words.whoLastsLonger)}
                    {box("take", 1, words.takeItAll, words.theyFightForIt)}
                </div>
                <p className={`text-center tabular-nums ${TYPE.callout} ${SECOND}`}>{words.until.replace("{time}", seasonTime(asks.until, locale))}</p>
            </div>
        </div>
    );
}

// The crown -------------------------------------------------------------------------------------------------------------------------

const Bubble = () => <svg viewBox="0 0 20 20" width={18} height={18} fill="currentColor" className="shrink-0" aria-hidden="true"><path d="M10 2.5c-4.7 0-8.5 3-8.5 6.8 0 2.2 1.3 4.2 3.3 5.4-.1 1-.6 2-1.3 2.7-.2.2 0 .6.3.6 1.7-.1 3.2-.8 4.3-1.9.6.1 1.2.1 1.9.1 4.7 0 8.5-3.1 8.5-6.9S14.7 2.5 10 2.5Z" /></svg>;

/** What the week gave: the animals in the order of their place, down to the last one with Credits, three at least. */
function SeasonRewards({season, say: {words, locale}, onOpen}: {season: Season; say: SeasonSay; onOpen: Open}) {
    const shown = seasonRewarded(season.final?.ten ?? []);
    if (!shown.length) return null;
    return (
        <div className="flex flex-col gap-3" data-testid="season-rewards">
            <ul className="flex flex-wrap justify-center gap-x-5 gap-y-4">
                {shown.map((animal) => (
                    <li key={animal.n}>
                        <SeasonOpener animal={animal} onOpen={onOpen} name={animal.kind} className="flex flex-col items-center gap-1">
                            <SeasonArt animal={animal} size={60} />
                            <span className={`tabular-nums text-white ${TYPE.headline}`}>{seasonPlace(animal.place ?? 1, locale)}</span>
                            {animal.credits ? <span className={`tabular-nums text-white ${TYPE.label}`}>{withNumber(words.creditsCount, animal.credits, locale)}</span> : null}
                            {animal.xp ? <span className={`tabular-nums ${TYPE.label} ${SECOND}`}>{withNumber(words.xpGain, animal.xp, locale)}</span> : null}
                        </SeasonOpener>
                    </li>
                ))}
            </ul>
            {season.gives?.day ? <p className={`${TYPE.label} ${SECOND}`}>{withNumber(words.everyoneElse, season.gives.day, locale)}</p> : null}
        </div>
    );
}

export function SeasonCrownHead({season, winner: {animal, away, friends}, say, onOpen, onReplay}: {
    season: Season;
    winner: NonNullable<Season["winner"]>;
    say: SeasonSay;
    onOpen: Open;
    onReplay: () => void;
}) {
    const {words, locale} = say;
    const {talk} = useSeasonTalk();
    const fact = (word: string, value: ReactNode) => (
        <div className="flex min-w-0 flex-1 flex-col-reverse items-center justify-end">
            <dt className={`${TYPE.label} ${SECOND}`}>{word}</dt>
            <dd className="flex min-h-10 items-center">{value}</dd>
        </div>
    );
    const number = (count: number) => <span className={`tabular-nums ${TYPE.large}`}>{seasonNumber(count, locale)}</span>;
    return (
        <div className="flex flex-col gap-6 px-4 pb-6 pt-4 text-center xl:px-12 xl:pt-12" data-testid="season-over">
            <div className="flex flex-col items-center gap-2">
                <SeasonOpener animal={animal} onOpen={onOpen} name={animal.kind}><SeasonArt animal={animal} size={190} frame="free" crown={60} /></SeasonOpener>
                <h2 className={`[text-wrap:balance] ${TYPE.display} text-[clamp(34px,11.5vw,44px)]`}>{words.title}</h2>
                <p className={`${TYPE.headline} ${SECOND}`}>{animal.mine ? called(animal) : `${animal.kind} · ${withNumber(words.entry, animal.n, locale)}`}</p>
            </div>
            <SeasonRewards season={season} say={say} onOpen={onOpen} />
            {/* (Nothing is said about what it never did.) */}
            <dl className="flex w-full gap-4">
                {away > 0 ? fact(words.gotAway, number(away)) : null}
                {friends > 0 ? fact(words.newFriends, number(friends)) : null}
                {fact(words.hearts, <SeasonHearts hearts={animal.hearts ?? 1} size={22} words={words} />)}
            </dl>
            <div className="flex flex-col gap-3">
                {/* It tells its own week. */}
                {animal.mine ? <button type="button" onClick={() => talk(animal)} className={MAIN_BUTTON} data-testid="season-winner-talk"><Bubble />{words.talk}</button> : null}
                {season.final ? <button type="button" onClick={onReplay} className={SECOND_BUTTON} data-testid="season-watch-final"><Play stops={false} />{words.watchTheFinal}</button> : null}
            </div>
        </div>
    );
}
