"use client";

import {useEffect, useState} from "react";
import {arkMealsWait, fetchArkLanding, type ArkLandingSummary, type ArkMealsWaitWords} from "@/lib/ark-landing";
import {arkAnimalsBefore, arkChange, type ArkChange} from "@/lib/ark-landing-changes";
import {ARK_LOST_WORDS_EN, arkLostCounted, decodeArkExtinctCounts} from "@/lib/ark-extinct";

export type HomeLiveNumbersWords = {
    title: string;
    animals: string;
    species: string;
    founders: string;
    births: string;
    meals: string;
    /** "Extinct species": species lost from the Ark and not back aboard (owner 2026-11-15). */
    extinct: string;
    /**
     * The server's split of it (`counts` of `/api/ark/extinct`): "Populations lost" is the cell's label and "1 lone life ended" /
     * "{count} lone lives ended" its own figure under it (a lone capture that lived out its life was never a population). Said
     * only when the server sends the counts; without them the cell is "Extinct species" as before. Optional: older bundles.
     */
    populationsLost?: string;
    loneLivesOne?: string;
    loneLivesOther?: string;
    /** The change line's windows: "24 h" (against 24 hours before), "this week" (new this week). */
    changeDay: string;
    changeWeek: string;
    /** "From the Ark's public record, {time}". */
    asOf: string;
    unavailable: string;
    /** Said in the meals figure's place while no predator is due ("First hunts from {date}", "Next hunt in {duration}"). */
    hunts: ArkMealsWaitWords;
    /** "Most aboard: {list}. …". */
    top: string;
};

/** The live Ark, read once per page load (shared with the day and the chart). */
export function useArkLanding(): ArkLandingSummary | null | undefined {
    const [summary, setSummary] = useState<ArkLandingSummary | null | undefined>(undefined);
    useEffect(() => {
        let live = true;
        void fetchArkLanding().then((read) => {
            if (live) setSummary(read);
        });
        return () => {
            live = false;
        };
    }, []);
    return summary;
}

/**
 * Species extinct on the Ark now (`/api/ark/extinct`), not counting any back aboard; null until the read exists. With the
 * server's `counts` (populations lost, lone lives ended, all time and this week) the figures are theirs and `lone` is set;
 * without them (an older server) it is the rows not back aboard, as before, and `lone` is null.
 */
type ExtinctNumbers = {count: number; week: number | null; lone: number | null};
function useArkExtinctCount(): ExtinctNumbers | null | undefined {
    const [count, setCount] = useState<ExtinctNumbers | null | undefined>(undefined);
    useEffect(() => {
        let live = true;
        fetch("/api/ark/extinct")
            .then((response) => (response.ok ? response.json() : null))
            .then((answer: {available?: boolean; extinctions?: Array<{back_aboard?: boolean; at?: string}>; counts?: unknown} | null) => {
                if (!live) return;
                if (answer?.available !== true || !Array.isArray(answer.extinctions)) return setCount(null);
                // The server's own figures when it sends them (populations lost, lone lives ended; checked, else ignored).
                const counts = decodeArkExtinctCounts(answer);
                if (counts) return setCount({count: counts.populationsLost, week: counts.week?.populationsLost ?? null, lone: counts.loneLivesEnded});
                const lost = answer.extinctions.filter((one) => one.back_aboard !== true);
                const weekAgo = Date.now() - 7 * 86_400_000;
                setCount({count: lost.length, week: lost.filter((one) => Date.parse(one.at ?? "") >= weekAgo).length, lone: null});
            })
            .catch(() => {
                if (live) setCount(null);
            });
        return () => {
            live = false;
        };
    }, []);
    return count;
}

/**
 * Who is aboard now, from the Ark's public read and its event log (`/api/ark/landing`): animals, species, founders,
 * and the last 24 hours' births and meals. Real numbers only: until the read answers each figure is a dash in a cell
 * of the same width, so nothing moves when it does, and a read that fails says so. A 0 in meals is shown only when it
 * is a real count: while no predator is due yet the cell says when hunting starts instead, and with no hunting read
 * it is a dash (owner 2026-11-15).
 */
export default function HomeLiveNumbers({locale, words}: {locale: string; words: HomeLiveNumbersWords}) {
    const summary = useArkLanding();
    const extinct = useArkExtinctCount();
    const number = (value: number | null | undefined) => (typeof value === "number" ? value.toLocaleString(locale) : "—");
    const meals = summary?.today?.meals;
    const huntLine = meals === 0 ? arkMealsWait(summary?.hunt, Date.now(), locale, words.hunts) : null;
    const mealsValue = meals === 0 && summary?.hunt?.state !== "counting" ? null : meals;
    // Changes only where the earlier value is known (owner 2026-11-15: green and red arrows): animals against 24 hours
    // ago from the log, births and meals against the 24 hours before, new extinctions this week. Species and founders
    // have no earlier value in the read, so no arrow.
    const today = summary?.today;
    const yesterday = summary?.yesterday;
    const cells: Array<{key: string; label: string; value: number | null | undefined; line?: string | null; change?: ArkChange | null; window?: string; sub?: string | null}> = [
        {key: "animals", label: words.animals, value: summary?.counts.animals, change: arkChange(summary?.counts.animals, arkAnimalsBefore(summary?.counts.animals, today), "good"), window: words.changeDay},
        {key: "species", label: words.species, value: summary?.counts.species},
        {key: "founders", label: words.founders, value: summary?.counts.founders},
        {key: "births", label: words.births, value: today?.births, change: arkChange(today?.births, yesterday?.births, "good"), window: words.changeDay},
        {key: "meals", label: words.meals, value: mealsValue, line: huntLine, change: huntLine ? null : arkChange(today?.meals, yesterday?.meals, "neutral"), window: words.changeDay},
        // (Only once the read exists: never a 0 that only means "not known yet".)
        // With the server's split (populations lost, lone lives ended) the cell says "Populations lost" and the lone lives are their
        // own figure under it; without it (an older server) it is "Extinct species" with the rows' count, as before.
        ...(extinct === null ? [] : [{
            key: "extinct",
            label: extinct?.lone != null ? words.populationsLost ?? words.extinct : words.extinct,
            value: extinct?.count,
            change: extinct && extinct.week != null && extinct.week > 0 ? arkChange(extinct.count, extinct.count - extinct.week, "bad") : null,
            window: words.changeWeek,
            sub: extinct?.lone != null ? arkLostCounted(extinct.lone, words.loneLivesOne ?? ARK_LOST_WORDS_EN.loneLivesOne, words.loneLivesOther ?? ARK_LOST_WORDS_EN.loneLivesOther, locale) : null
        }])
    ];
    const changeLine = (change: ArkChange | null | undefined, window: string | undefined) => {
        if (!change) return null;
        const colour = change.tone === "good" ? "text-emerald-400" : change.tone === "bad" ? "text-red-400" : "text-ink-300";
        const amount = change.percent !== null && Math.abs(change.percent) >= 0.1
            ? `${Math.abs(change.percent).toLocaleString(locale, {maximumFractionDigits: Math.abs(change.percent) < 10 ? 1 : 0})}%`
            : Math.abs(change.delta).toLocaleString(locale);
        return (
            <dd className={`order-3 flex flex-wrap items-center gap-x-1 text-[0.8125rem] font-semibold [font-variant-numeric:tabular-nums] ${colour}`}>
                <svg aria-hidden="true" viewBox="0 0 10 10" className={`h-2.5 w-2.5 ${change.direction === "down" ? "rotate-180" : ""}`} fill="currentColor"><path d="M5 1 9.5 8.5h-9z" /></svg>
                <span>{change.direction === "up" ? "+" : "−"}{amount}</span>
                {window ? <span className="font-normal text-ink-300">{window}</span> : null}
            </dd>
        );
    };
    const asOf = summary?.asOf ? new Intl.DateTimeFormat(locale, {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC"}).format(new Date(summary.asOf)) + " UTC" : null;
    const list = summary?.top.length ? new Intl.ListFormat(locale, {style: "long", type: "conjunction"}).format(summary.top.map((row) => row.name)) : null;

    return (
        <div>
            {/* Hairlines between the cells at every width: the grid's gap shows the rule colour behind them. */}
            <dl className={`grid gap-px [grid-template-columns:repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] border-y border-line-200 bg-line-200 sm:grid-cols-3 ${cells.length === 6 ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
                {cells.map((cell, index) => (
                    <div key={cell.key} className={`flex flex-col gap-2 bg-canvas-950 px-4 py-6 sm:px-5 md:py-8 ${index === 4 && cells.length === 5 ? "col-span-2 lg:col-span-1" : ""}`}>
                        <dt className="label-sm order-2">{cell.label}</dt>
                        {"line" in cell && cell.line ? (
                            // (The same height as a figure, so the row does not move: a short line in the number's place.)
                            <dd className="order-1 flex min-h-12 items-end font-display text-2xl font-bold leading-tight tracking-tight text-white [text-wrap:balance] md:min-h-[3.75rem] md:text-[1.75rem] lg:text-2xl">
                                {cell.line}
                            </dd>
                        ) : (
                            <dd className="order-1 font-display text-5xl font-bold leading-none tracking-tight text-white [font-variant-numeric:tabular-nums] md:text-6xl">
                                {summary === undefined || cell.value === undefined ? <span className="text-white/25">—</span> : number(cell.value)}
                            </dd>
                        )}
                        {changeLine(cell.change, cell.window)}
                        {cell.sub ? <dd className="order-4 text-sm font-semibold leading-snug text-ink-200 [font-variant-numeric:tabular-nums]">{cell.sub}</dd> : null}
                    </div>
                ))}
            </dl>
            <div className="mt-4 flex flex-col gap-1.5 text-sm leading-relaxed text-ink-300 md:flex-row md:flex-wrap md:gap-x-6">
                {summary === null ? <p>{words.unavailable}</p> : null}
                {asOf ? <p>{words.asOf.replace("{time}", asOf)}</p> : null}
                {list ? <p>{words.top.replace("{list}", list)}</p> : null}
            </div>
        </div>
    );
}
