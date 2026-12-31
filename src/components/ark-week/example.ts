import {between, DOT_BYTES, eased, part, readDot} from "@/components/ark-week/picture";
import type {ArkWeekWords} from "@/lib/ark-week/words";
import {seasonWeekday, withNumber} from "@/lib/season";

/** A week that never was, to show how one goes: made-up numbers, made-up places, a made-up end. Where it stands, the page calls it an example. */

export const EXAMPLE_ALL = 3871;
/** From Monday noon (UTC) to Sunday noon, when the last ten stand at the pool. */
export const EXAMPLE_HOURS = 144;

/** Around the pool, in the order of `RING`, and the place on which each of them ends. */
export const EXAMPLE_TEN = [
    {kind: "Red Fox", slug: "red-fox", place: 8},
    {kind: "Domestic Cat", slug: "domestic-cat", place: 6},
    {kind: "African Lion", slug: "african-lion", place: 2},
    {kind: "Great Blue Heron", slug: "great-blue-heron", place: 7},
    {kind: "Rock Pigeon", slug: "rock-pigeon", place: 10},
    {kind: "Burmese Python", slug: "burmese-python", place: 5},
    {kind: "American Alligator", slug: "american-alligator", place: 3},
    {kind: "Honey Badger", slug: "honey-badger", place: 4},
    {kind: "Snowy Owl", slug: "snowy-owl", place: 9},
    {kind: "Domestic Dog", slug: "domestic-dog", place: 1}
] as const;

type Line = ReadonlyArray<readonly [number, number]>;
const LEFT: Line = [[0, EXAMPLE_ALL], [8, EXAMPLE_ALL], [24, 3640], [48, 2743], [72, 1873], [96, 1270], [108, 690], [120, 268], [132, 70], [EXAMPLE_HOURS, 10]];
const DRY: Line = [[0, 0], [18, 0], [48, 0.15], [90, 0.35], [126, 1], [EXAMPLE_HOURS, 1]];

function onLine(line: Line, hour: number): number {
    let i = 1;
    while (i < line.length - 1 && line[i][0] < hour) i += 1;
    return between(line[i - 1][1], line[i][1], part(line[i - 1][0], line[i][0], hour));
}

/** How many are left at an hour, and how far the water has fallen (0 to 1). */
export const exampleWeekAt = (hour: number): {left: number; dry: number} => ({left: Math.round(onLine(LEFT, hour)), dry: onLine(DRY, hour)});

/** The hour in which the n-th last one goes out. */
export function exampleHourOf(place: number): number {
    for (let i = 1; i < LEFT.length; i += 1) {
        if (LEFT[i][1] <= place) return LEFT[i - 1][1] === LEFT[i][1] ? LEFT[i - 1][0] : between(LEFT[i - 1][0], LEFT[i][0], part(LEFT[i - 1][1], LEFT[i][1], place));
    }
    return EXAMPLE_HOURS;
}

/** Where each of them starts and where it is seen last, whoever stays longest first. */
export const EXAMPLE_DOTS = "/images/ark/week/example.bin";
export type ExampleDots = {from: Float32Array; to: Float32Array; until: Float32Array; count: number};

export function readExample(buffer: ArrayBuffer | Uint8Array): ExampleDots {
    const bytes = new Uint8Array(buffer), count = Math.floor(bytes.length / (DOT_BYTES * 2));
    const from = new Float32Array(count * 2), to = new Float32Array(count * 2), until = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
        readDot(bytes, i * DOT_BYTES * 2, from, i * 2);
        readDot(bytes, (i * 2 + 1) * DOT_BYTES, to, i * 2);
        until[i] = Math.max(exampleHourOf(i + 1), 1);
    }
    return {from, to, until, count};
}

/** `out` is filled with where they are at an hour of the week. Back comes how many still are. */
export function exampleDotsAt({from, to, until, count}: ExampleDots, hour: number, out: Float32Array): number {
    const left = Math.min(exampleWeekAt(hour).left, count);
    for (let i = 0; i < left; i += 1) {
        const way = eased(Math.min(hour / until[i], 1));
        out[i * 2] = between(from[i * 2], to[i * 2], way);
        out[i * 2 + 1] = between(from[i * 2 + 1], to[i * 2 + 1], way);
    }
    return left;
}

/** A Monday, for the names of the days. */
export const EXAMPLE_MONDAY = Date.UTC(2027, 0, 4, 12);
/** The example week in eight pictures: six days (at these hours of the week), the last ten, and the one left standing. */
export const STILL_HOURS = [2, 30, 54, 78, 102, 126] as const;

export type WeekDay = {day: string; left: string; line: string; src: string};

/** `left`: "{n} left", in the reader's language. */
export function exampleDays(words: ArkWeekWords, left: string, locale: string): WeekDay[] {
    const lines = [words.day1, words.day2, words.day3, words.day4, words.day5, words.day6, words.day7, words.day8];
    return lines.map((line, index) => {
        const count = index < STILL_HOURS.length ? exampleWeekAt(STILL_HOURS[index]).left : index === 6 ? 10 : 1;
        return {day: seasonWeekday(EXAMPLE_MONDAY + Math.min(index, 6) * 86_400_000, locale, "UTC"), left: withNumber(left, Math.min(count, EXAMPLE_ALL), locale), line, src: `/images/ark/week/day-${index + 1}.webp`};
    });
}
