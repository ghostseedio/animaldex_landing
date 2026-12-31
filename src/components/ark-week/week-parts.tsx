"use client";

import {useEffect, useRef, useState, type CSSProperties} from "react";
import {on, RING} from "@/components/ark-week/picture";
import {SeasonCrown} from "@/components/season/season-signs";
import {around, seasonDate, seasonLocale, seasonNumber, seasonPlace, seasonShortWeekday, seasonTime, seasonWeek, seasonWeekday} from "@/lib/season";

/** What the public pages show of the week: the number, the days, a moment in the reader's own time, the ten around the pool. */

export type WeekTimes = {startsAt: number; finalAt: number; endsAt: number};
/** An animal's drawing with its kind. `place`: where it ended, 1 for the last one standing, null while it is in. */
export type WeekMark = {slug: string; kind: string; src: string; place: number | null};

/** How the reader writes days and times, and their time zone. The server knows neither: it writes UTC, and so does the first drawing here. */
export function useClock(language: string): {locale: string; zone: string | undefined} {
    const [isKnown, setKnown] = useState(false);
    useEffect(() => setKnown(true), []);
    return isKnown ? {locale: seasonLocale(language, navigator.languages), zone: undefined} : {locale: language, zone: "UTC"};
}

type Shown = "day" | "dayTime" | "time" | "date";
function written(at: number, show: Shown, {locale, zone}: ReturnType<typeof useClock>): string {
    const time = zone ? `${new Date(at).toISOString().slice(11, 16)} UTC` : seasonTime(at, locale);
    return show === "date" ? seasonDate(at, locale, zone) : show === "time" ? time : show === "day" ? seasonWeekday(at, locale, zone) : `${seasonWeekday(at, locale, zone)} ${time}`;
}

/** "Sunday 19:00", in the reader's own time. */
export function WeekTime({at, language, show = "dayTime", className}: {at: number; language: string; show?: Shown; className?: string}) {
    return <time dateTime={new Date(at).toISOString()} className={className}>{written(at, show, useClock(language))}</time>;
}

const HOUR = 3_600_000, WEEK = 168 * HOUR;
/** A Monday, 12:00 UTC: when every week begins. */
const A_MONDAY = Date.UTC(2027, 0, 4, 12);

/** "Monday 19:00", every week: so many hours after it begins, in the reader's own time as it is this week (summer time moves it). */
export function WeekEvery({hours, language}: {hours: number; language: string}) {
    const clock = useClock(language);
    const monday = clock.zone ? A_MONDAY : A_MONDAY + Math.ceil((Date.now() - A_MONDAY) / WEEK) * WEEK;
    return <span>{written(monday + hours * HOUR, "dayTime", clock)}</span>;
}

/** The one number, as large as it can be, with its word on whichever side the language wants it. */
export function WeekNumber({number, template, language, className = "text-7xl md:text-8xl"}: {number: number; /** "{n} left" */ template: string; language: string; className?: string}) {
    const {before, after} = around(template), word = "text-[1.5rem] font-bold leading-none text-white/75 md:text-[1.75rem]";
    return (
        <p className="flex flex-wrap items-baseline gap-x-3 font-display">
            {before ? <span className={word}>{before} </span> : null}
            <span className={`font-extrabold leading-none tracking-tight text-white [font-variant-numeric:tabular-nums] ${className}`}>{seasonNumber(number, language)}</span>
            {after ? <span className={word}> {after}</span> : null}
        </p>
    );
}

/** A bar for each day, white as far as it is gone, and the last hours under a crown. The words beside it say the same, so nobody has to see it. */
export function WeekBar({times, now, language}: {times: WeekTimes; now: number; language: string}) {
    const {locale, zone} = useClock(language);
    return (
        <div aria-hidden="true" className="flex gap-1.5 [forced-color-adjust:none]">
            {seasonWeek(times, now, locale, zone).map((day, index) => (
                <div key={index} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                    <div className="h-1 w-full overflow-hidden rounded-[2px] bg-white/[0.18]">
                        <div className={`h-full ${day.isFinal ? "bg-[#FFC83D]" : "bg-white"}`} style={{width: `${day.gone * 100}%`}} />
                    </div>
                    {day.isFinal ? <SeasonCrown size={15} isOut={!day.isNow && day.gone === 0} /> : (
                        <span className={`text-[0.8125rem] font-semibold leading-[1.125rem] ${day.isNow ? "text-white" : "text-white/65"}`}>
                            <span className="sm:hidden">{day.letter}</span>
                            <span className="hidden sm:inline">{seasonShortWeekday(times.startsAt + index * 86_400_000, locale, zone)}</span>
                        </span>
                    )}
                </div>
            ))}
        </div>
    );
}

/** One of the ten: ringed in white, grey with its place once it is out. */
/** `side`: 1 at the left end of the ring, -1 at its right end, else 0. */
export function WeekFinalist({mark: {src, place}, left, language, size, side = 0}: {mark: WeekMark; /** How many still stand. */ left: number; language: string; size: string; side?: number}) {
    const isWinner = place === 1 && left === 1, isOut = place !== null && place > left;
    return (
        <span className="flex flex-col items-center" style={{width: size, "--size": size, "--side": side} as CSSProperties}>
            <span className={`relative grid aspect-square w-full place-items-center rounded-full border-2 transition duration-500 motion-reduce:transition-none ${isOut ? "border-white/40 bg-[#161E1A]" : "border-white bg-[#252D28]"} ${isWinner ? "scale-[1.75] lg:scale-[2.2] [@container_(max-height:330px)]:scale-[1.4]" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" width={250} height={250} decoding="async" className={`h-auto w-[78%] select-none transition duration-500 motion-reduce:transition-none ${isOut ? "opacity-50 grayscale" : ""}`} />
                {isWinner ? <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2"><SeasonCrown size={24} /></span> : null}
            </span>
            {/* (The room for its place is there from the start, so nobody moves when one goes. Where the ring is flat, on a short phone, those
                at its sides have the place beside them, towards the pool: under them stands the next one.) */}
            <span className={`mt-1 h-6 [@container_(max-height:330px)]:[transform:translate(calc(var(--side)*(var(--size)/2+20px)),calc(var(--side)*var(--side)*(var(--size)/-2-16px)))] font-display text-lg font-bold leading-6 tabular-nums text-[#fff] [text-shadow:0_1px_3px_rgb(0_0_0/0.7)] ${isOut ? "" : "invisible"}`}>{place ? seasonPlace(place, language) : ""}</span>
        </span>
    );
}

/** Around the water of the pool's picture; it lies where `--x`, `--y` and `--u` say (`poolLies`). The last one standing has the water to itself. */
export function WeekRing({ten, left, language}: {ten: readonly WeekMark[]; left: number; language: string}) {
    const size = "clamp(56px, 176 * var(--u), 92px)", wide = "min(50cqw - 34px, max(148px, 640 * var(--u)))", high = "min(50cqh - 58px, max(130px, 440 * var(--u)))";
    return (
        <div aria-hidden="true" className="absolute h-0 w-0" style={on([1004, 984])} dir="ltr">
            {ten.map((mark, index) => {
                const [x, y] = mark.place === 1 && left === 1 ? [0, 0] : RING[index % RING.length];
                const style: CSSProperties = {
                    transform: `translate(calc(-50% + ${x} * ${wide}), calc(-50% + 14px + ${y} * ${high}))`, zIndex: Math.round((y + 1) * 10)
                };
                return <span key={mark.slug} className="absolute transition-transform duration-500 ease-in-out motion-reduce:transition-none" style={style}><WeekFinalist mark={mark} left={left} language={language} size={size} side={Math.abs(x) > 0.8 ? -Math.sign(x) : 0} /></span>;
            })}
        </div>
    );
}

/** Draws again when the box changes its size. The box is looked at in the next frame, once for all that has happened. */
export function useDrawing(box: React.RefObject<HTMLElement>, draw: () => void) {
    const latest = useRef(draw);
    latest.current = draw;
    const [again] = useState(() => {
        let frame = 0;
        return Object.assign(() => {
            frame ||= requestAnimationFrame(() => {
                frame = 0;
                latest.current();
            });
        }, {
            stop: () => {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        });
    });
    useEffect(() => {
        const page = box.current;
        if (!page) return;
        latest.current();
        const watch = new ResizeObserver(again);
        watch.observe(page);
        return () => {
            watch.disconnect();
            again.stop();
        };
    }, [again, box]);
    return again;
}
