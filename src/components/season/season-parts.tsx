"use client";

/**
 * The small things every season screen is made of: hearts, lesson dots, the week, the one number, a row. Pictures and numbers first; a
 * word stands only where a picture cannot say it.
 */

import {Children, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import SeasonSign, {GOLD, HEART, SeasonCrown} from "@/components/season/season-signs";
import {useSeasonNow} from "@/components/season/season-store";
import {
    around, isLast, isOut, LESSON_PARTS, seasonLocale, seasonNumber, seasonPlace, seasonTime, seasonWeek, seasonWeekday, withNumber,
    type Season, type SeasonAnimal, type SeasonEvent
} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";

/** What every part needs: the words, and how the reader writes numbers, days and times. */
export type SeasonSay = {words: SeasonWords; locale: string};

/** Barlow for what is large, Inter for what is read, as in the apps. (`--fit`: see `useFit`.) */
export const TYPE = {
    display: "font-display font-extrabold leading-none text-white",
    large: "font-display text-[32px] font-extrabold leading-9 text-white",
    title: "font-display text-[length:calc(22px*var(--fit,1))] font-bold leading-[1.27]",
    headline: "font-display text-[length:calc(17px*var(--fit,1))] font-semibold leading-[1.3]",
    callout: "text-[length:calc(15px*var(--fit,1))] font-semibold leading-[1.33]",
    row: "text-[16px] font-semibold leading-[22px]",
    label: "text-[length:calc(13px*var(--fit,1))] font-semibold leading-[1.38]",
    caption: "text-[12px] font-medium leading-4"
} as const;
export const SECOND = "text-white/65";
export const THIRD = "text-white/50";
export const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";
/** A picture that can be tapped. */
export const PRESS = `rounded-chip transition duration-150 hover:opacity-90 active:scale-[0.97] active:opacity-80 motion-reduce:transition-none ${FOCUS}`;

const BUTTON = `flex min-h-[52px] w-full items-center justify-center gap-2 rounded-chip px-4 py-3 text-center text-[17px] font-semibold leading-[22px] transition duration-150 active:opacity-75 motion-reduce:transition-none ${FOCUS}`;
/** Green only for the one thing to tap. */
export const MAIN_BUTTON = `${BUTTON} bg-primary-400 text-canvas-950 hover:bg-primary-300`;
export const SECOND_BUTTON = `${BUTTON} border border-primary-400/60 bg-[#252D28] text-primary-400 hover:border-primary-400`;

/** The reader's own way of writing, from the site's language and the browser's. */
export const seasonWriting = (language: string): string => seasonLocale(language, typeof navigator === "undefined" ? [] : navigator.languages);

export function useReducedMotion(): boolean {
    const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    useEffect(() => {
        const query = window.matchMedia("(prefers-reduced-motion: reduce)");
        const update = () => setReduced(query.matches);
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);
    return reduced;
}

/**
 * Keeps what is in a box within its width: where a long word, or a long line, has too little room, all of it gets smaller by the same
 * share (never under `least`) instead of being cut or broken in two. `what`: the words in it.
 */
export function useFit<T extends HTMLElement>(least: number, what: string) {
    const box = useRef<T | null>(null);
    useLayoutEffect(() => {
        const fit = () => {
            const page = box.current;
            if (!page) return;
            page.style.setProperty("--fit", "1");
            const share = page.clientWidth / Math.max(page.scrollWidth, 1);
            if (share < 1) page.style.setProperty("--fit", String(Math.max(least, share * 0.99)));
        };
        fit();
        window.addEventListener("resize", fit);
        document.fonts?.addEventListener("loadingdone", fit);
        return () => {
            window.removeEventListener("resize", fit);
            document.fonts?.removeEventListener("loadingdone", fit);
        };
    }, [least, what]);
    return box;
}

/** Bands with a hairline between them; what is not there leaves no line behind. `inner`: how wide what is in them may get. */
export function Bands({children, inner = ""}: {children: ReactNode; inner?: string}) {
    return <>{Children.toArray(children).filter(Boolean).map((band, index) => <div key={index} className={index > 0 ? "border-t border-white/10" : ""}><div className={inner}>{band}</div></div>)}</>;
}

export const BandHeader = ({children}: {children: ReactNode}) => <h2 className={`px-4 pb-2 pt-[18px] xl:px-6 ${TYPE.callout} ${SECOND} xl:font-display xl:text-[22px] xl:font-bold xl:leading-7 xl:text-white`}>{children}</h2>;

export function SeasonHearts({hearts, size = 15, words, isQuiet = false, places}: {hearts: number; size?: number; words: SeasonWords; isQuiet?: boolean; /** Where one buys: so many places, the empty ones pale. */ places?: number}) {
    // (Only the hearts it has, five at most; with none left one empty one. More than three stand a little smaller, so that five fit.)
    const has = Math.min(Math.max(hearts, 0), 5), drawn = Math.min(Math.max(places ?? has, has, 1), 5), each = drawn > 3 ? size * 0.8 : size;
    const told = places ? words.countOf.replace("{n}", String(has)).replace("{total}", String(places)) : String(has);
    return (
        <span className="flex items-center" style={{gap: each * 0.22}} {...(isQuiet ? {"aria-hidden": true} : {role: "img", "aria-label": `${words.hearts}: ${told}`})}>
            {Array.from({length: drawn}, (_, index) => <SeasonSign key={index} name="heart" size={each} className={index < has ? HEART : "text-white/[0.12]"} />)}
        </span>
    );
}

/** The five parts of its lesson, as Talk shows them. */
export function SeasonDots({done, words}: {done: number; words: SeasonWords}) {
    return (
        <span className="flex shrink-0 gap-[3.5px]" role="img" aria-label={`${words.itsLesson}: ${words.countOf.replace("{n}", String(done)).replace("{total}", String(LESSON_PARTS))}`}>
            {Array.from({length: LESSON_PARTS}, (_, index) => (
                <span key={index} className={`h-[7px] w-[7px] rounded-full border-[1.3px] ${index < done ? "border-[#FF9F0A] bg-[#FF9F0A]" : "border-[#FF9F0A]/55"}`} />
            ))}
        </span>
    );
}

/** One bar a day, white as far as it is gone; the last one is the final's, under a crown. */
export function SeasonWeekBar({season, now, say}: {season: Season; now: number; say: SeasonSay}) {
    const {startsAt, finalAt, endsAt} = season;
    if (startsAt === null || finalAt === null || endsAt === null) return null;
    return (
        <div aria-hidden="true" className="flex gap-1" data-testid="season-week">
            {seasonWeek({startsAt, finalAt, endsAt}, now, say.locale).map((day, index) => (
                <div key={index} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <div className="h-1 w-full overflow-hidden rounded-[2px] bg-white/[0.12]">
                        <div className={`h-full transition-[width] duration-300 motion-reduce:transition-none ${day.isFinal ? "bg-[#FFC83D]" : "bg-white"}`} style={{width: `${day.gone * 100}%`}} />
                    </div>
                    {day.isFinal
                        ? <SeasonCrown size={14} isOut={!day.isNow && day.gone === 0} />
                        : <span className={`${TYPE.label} ${day.isNow ? "text-white" : THIRD}`}>{day.letter}</span>}
                </div>
            ))}
        </div>
    );
}

/** The one number the page is about, as large as it can be, with its word in whichever place the language wants it. Always one line. */
export function SeasonNumber({number, template, say, end, endWords = "", isTitle = true, size = 92}: {
    number: number;
    /** "{n} left", already in their language. */
    template: string;
    say: SeasonSay;
    /** What stands at the other end of the line, and the words in it. */
    end?: ReactNode;
    endWords?: string;
    isTitle?: boolean;
    size?: number;
}) {
    const words = withNumber(template, number, say.locale);
    const row = useFit<HTMLDivElement>(0.5, words + endWords + size);
    const {before, after} = around(template);
    const Tag = isTitle ? "h2" : "p";
    const word = (text: string) => text && <span className={`${TYPE.title} ${SECOND}`}>{text}</span>;
    return (
        <div ref={row} className="flex items-baseline gap-[calc(8px*var(--fit,1))] whitespace-nowrap" data-testid="season-number">
            <Tag className="flex shrink-0 items-baseline gap-[calc(8px*var(--fit,1))]">
                <span className="sr-only">{words}</span>
                <span aria-hidden="true" className="contents">
                    {word(before)}
                    {/* The figures have no tails: the room under them belongs to what follows. */}
                    <span className={`${TYPE.display} -my-[0.04em]`} style={{fontSize: `calc(${size}px * var(--fit, 1))`}}>{seasonNumber(number, say.locale)}</span>
                    {word(after)}
                </span>
            </Tag>
            {end ? <div className="shrink-0 [margin-inline-start:auto]">{end}</div> : null}
        </div>
    );
}

/** "Monday" and under it "19:00", in their own time zone. */
export function SeasonWhen({at, say, isLeading = false}: {at: number; say: SeasonSay; isLeading?: boolean}) {
    return (
        <p className={isLeading ? "text-start" : "text-end"}>
            <span className={`block ${TYPE.title} text-white`}>{seasonWeekday(at, say.locale)}</span>
            <span className={`block tabular-nums ${TYPE.callout} ${SECOND}`}>{seasonTime(at, say.locale)}</span>
        </p>
    );
}

/** It lost a heart and lies low: when it is back. */
export function SeasonBackAt({animal, say}: {animal: SeasonAnimal; say: SeasonSay}) {
    const now = useSeasonNow();
    if (animal.backAt === null || animal.backAt <= now || isOut(animal)) return null;
    return (
        <span className={`flex items-center gap-1 tabular-nums ${TYPE.caption} ${SECOND}`}>
            <SeasonSign name="back" size={12} />
            {seasonTime(animal.backAt, say.locale)}
        </span>
    );
}

/** "#14", a crown, or a white dot and "Still in". */
export function SeasonStanding({animal, say}: {animal: SeasonAnimal; say: SeasonSay}) {
    if (isLast(animal)) return <span role="img" aria-label={say.words.title}><SeasonCrown size={22} /></span>;
    if (animal.place !== null) return <span className={`tabular-nums ${TYPE.title} text-white`}>{seasonPlace(animal.place, say.locale)}</span>;
    return (
        <span className={`flex items-center gap-2 ${TYPE.callout} text-white`}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-white" />
            {say.words.stillIn}
        </span>
    );
}

/** What stands under one of theirs: its hearts, or the place where it ended. */
export function SeasonFate({animal, size, say, className = TYPE.headline}: {animal: SeasonAnimal; size?: number; say: SeasonSay; className?: string}) {
    return isOut(animal) && animal.place !== null
        ? <span className={`max-w-full tabular-nums ${className} ${SECOND}`}>{seasonPlace(animal.place, say.locale)}</span>
        : <span className="flex min-h-5 items-center"><SeasonHearts hearts={animal.hearts ?? 0} size={size} words={say.words} /></span>;
}

/** A few words under a picture. A long word gets a line of its own, then a little smaller; it never breaks in two. */
export function Caption({children, className = "text-white"}: {children: string; className?: string}) {
    const box = useFit<HTMLSpanElement>(0.6, children);
    return <span ref={box} className={`block max-w-full [text-wrap:balance] ${TYPE.label} ${className}`}>{children}</span>;
}

const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Sideways by so much of what can be seen, wherever the reader's language begins. */
export function scrollSideways(box: HTMLElement, to: {page: number} | {by: number}) {
    const direction = window.getComputedStyle(box).direction === "rtl" ? -1 : 1, behavior = isStill() ? "auto" : "smooth";
    if ("page" in to) box.scrollTo({left: direction * to.page * box.clientWidth, behavior});
    else box.scrollBy({left: direction * to.by * box.clientWidth, behavior});
}

/** A finger pushes it; a mouse has an arrow at either end where there is more. (Keyboards go from one to the next. `relative`: hidden words stay inside.) */
function Scroller({children, least, className}: {children: ReactNode[]; least: number; className: string}) {
    const list = useRef<HTMLUListElement | null>(null);
    const [more, setMore] = useState({back: false, on: false});
    const look = () => {
        const box = list.current;
        if (!box) return;
        const at = Math.abs(box.scrollLeft), next = {back: at > 4, on: at + box.clientWidth < box.scrollWidth - 4};
        setMore((now) => (now.back === next.back && now.on === next.on ? now : next));
    };
    useEffect(() => {
        look();
        window.addEventListener("resize", look);
        return () => window.removeEventListener("resize", look);
    }, [children.length]);
    const arrow = (by: 1 | -1, isThere: boolean) => isThere && (
        <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => list.current && scrollSideways(list.current, {by: by * 0.8})}
            className={`absolute top-1/2 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-[#252D28] text-white transition hover:bg-[#323B35] [@media(hover:hover)_and_(pointer:fine)]:grid ${by > 0 ? "right-2 rtl:left-2 rtl:right-auto" : "left-2 rtl:left-auto rtl:right-2"}`}
        >
            <span className={by < 0 ? "-scale-x-100" : ""}><Chevron className="text-white" /></span>
        </button>
    );
    return (
        <div className="relative">
            <ul ref={list} onScroll={look} className={`relative flex gap-4 overflow-x-auto px-4 [scrollbar-width:none] xl:px-6 [&::-webkit-scrollbar]:hidden ${className}`}>
                {children.map((child, index) => <li key={index} className="flex shrink-0 justify-center" style={{minWidth: least}}>{child}</li>)}
            </ul>
            {arrow(-1, more.back)}
            {arrow(1, more.on)}
        </div>
    );
}

/** Up to four share the width; more of them scroll sideways. */
export function SeasonStrip({children, least = 76, className = ""}: {children: ReactNode[]; least?: number; className?: string}) {
    if (children.length > 4) return <Scroller least={least} className={className}>{children}</Scroller>;
    return <ul className={`flex gap-2 px-4 xl:px-6 ${className}`}>{children.map((child, index) => <li key={index} className="flex min-w-0 flex-1 justify-center">{child}</li>)}</ul>;
}

export function Chevron({className = THIRD}: {className?: string}) {
    return (
        <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 rtl:-scale-x-100 ${className}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m8 5 5 5-5 5" />
        </svg>
    );
}

export function Tick({size = 16, className = "text-[#21C05E]"}: {size?: number; className?: string}) {
    return (
        <svg viewBox="0 0 16 16" width={size} height={size} className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 8.6 3.3 3.3L13 4.6" />
        </svg>
    );
}

/** One line of a list, from edge to edge: a picture, words, what belongs to them at the other end. */
export function SeasonRow({picture, title, detail, value, end, onOpen, href, opensPage = false, testId, className = ""}: {
    picture: ReactNode;
    title: string;
    detail?: string | null;
    value?: string;
    end?: ReactNode;
    onOpen?: () => void;
    /** An address of the app instead of something to do. */
    href?: string;
    /** It leads somewhere, and says so with an arrow. */
    opensPage?: boolean;
    testId?: string;
    className?: string;
}) {
    const inner = (
        <>
            <span className="grid min-w-7 shrink-0 place-items-center">{picture}</span>
            <span className="min-w-0 flex-1">
                <span className={`block text-white ${TYPE.row}`}>{title}</span>
                {detail ? <span className={`block text-[14px] font-medium leading-5 ${SECOND}`}>{detail}</span> : null}
            </span>
            {value ? <span className={`shrink-0 tabular-nums text-[16px] font-medium leading-[22px] ${SECOND}`}>{value}</span> : null}
            {end}
            {opensPage ? <Chevron /> : null}
        </>
    );
    const look = `flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-start xl:px-6 ${className}`;
    const tapped = `${look} transition-colors hover:bg-white/[0.04] active:bg-white/[0.08] ${FOCUS} focus-visible:-outline-offset-2`;
    if (href) return <Link href={href} className={tapped} data-testid={testId}>{inner}</Link>;
    return onOpen
        ? <button type="button" onClick={onOpen} className={tapped} data-testid={testId}>{inner}</button>
        : <div className={look} data-testid={testId}>{inner}</div>;
}

/** "In the next season · Monday" */
export function SeasonInNext({at, say}: {at: number; say: SeasonSay}) {
    return (
        <p className={`flex items-center justify-center gap-2 text-center ${TYPE.callout} ${SECOND}`} data-testid="season-in-next">
            <Tick size={14} />
            {say.words.inTheNextSeason} · {seasonWeekday(at, say.locale)}
        </p>
    );
}

/** The colour of what happened. */
export const eventTint = ({what}: SeasonEvent): string => (what === "lost" || what === "out" || what === "heart" ? HEART : what === "title" ? GOLD : "text-white");

/** A drawing that opens its animal's story. `name`: who it is, for whoever cannot see the drawing. */
export function SeasonOpener({animal, onOpen, name, children, className = ""}: {animal: SeasonAnimal | null; onOpen?: (n: number) => void; name?: string; children: ReactNode; className?: string}) {
    const inner = <>{name ? <span className="sr-only">{name}</span> : null}{children}</>;
    // (Nothing to open: a picture, not a button that does nothing.)
    if (!animal || !onOpen) return <div className={className}>{inner}</div>;
    return <button type="button" onClick={() => onOpen(animal.n)} className={`${PRESS} ${className}`} data-animal={animal.n}>{inner}</button>;
}
