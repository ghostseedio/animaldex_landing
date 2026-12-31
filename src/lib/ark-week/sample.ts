import "server-only";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {EXAMPLE_ALL, EXAMPLE_DOTS, EXAMPLE_TEN, exampleDotsAt, exampleHourOf, exampleWeekAt, readExample} from "@/components/ark-week/example";
import {writeDots} from "@/components/ark-week/picture";
import {kindOf as known} from "@/lib/ark-week/kind";
import type {ArkWeek, ArkWeekFinalist, ArkWeekState} from "@/lib/ark-week/week";

/**
 * For development only (`ARK_WEEK_SAMPLE=1`): a made-up week, so that the pages can be looked at without a server. Every number, every animal
 * and every moment is invented.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Monday 15 February 2027, 12:00 UTC: the third season. */
const START = Date.UTC(2027, 1, 15, 12);
export const SAMPLE_START = START;

const CAT = known("Domestic Cat"), DOG = known("Domestic Dog"), LION = known("African Lion"), HERON = known("Great Blue Heron"), PIGEON = known("Rock Pigeon");
const PYTHON = known("Burmese Python"), BADGER = known("Honey Badger"), OWL = known("Snowy Owl"), FOX = known("Red Fox"), KOI = known("Koi");

const LEFT: Record<ArkWeekState, number> = {before: EXAMPLE_ALL, running: 1086, final: 3, over: 1};

async function dotsAt(hour: number): Promise<string> {
    const example = readExample(await readFile(path.join(process.cwd(), "public", EXAMPLE_DOTS)));
    const spots = new Float32Array(example.count * 2), count = exampleDotsAt(example, hour, spots);
    return Buffer.from(writeDots(spots, count)).toString("base64");
}

export async function sampleWeek(state: ArkWeekState): Promise<ArkWeek> {
    const hour = {before: -20, running: exampleHourOf(LEFT.running), final: 146.4, over: 152}[state], now = START + hour * HOUR, isOn = state === "running";
    const ten = EXAMPLE_TEN.map(({kind, slug, place}): ArkWeekFinalist => ({...known(kind, slug), place: place > LEFT[state] || state === "over" ? place : null}));
    return {
        now, state, season: 3, startsAt: START, finalAt: START + 6 * DAY, endsAt: START + 6 * DAY + 3 * HOUR, nextAt: state === "before" ? START : START + 7 * DAY,
        entered: EXAMPLE_ALL, left: LEFT[state], kinds: 742, dry: state === "before" ? 0 : exampleWeekAt(hour).dry,
        dots: isOn ? await dotsAt(hour) : null,
        moments: state === "before" ? [] : [
            {at: now - 0.3 * HOUR, what: "away", a: CAT, b: LION, title: null},
            {at: now - 1.1 * HOUR, what: "upset", a: BADGER, b: LION, title: null},
            {at: now - 2.4 * HOUR, what: "saved", a: PIGEON, b: HERON, title: null},
            {at: now - 3.2 * HOUR, what: "friends", a: DOG, b: FOX, title: null},
            {at: now - 4.9 * HOUR, what: "young", a: OWL, b: OWL, title: null}
        ],
        titles: state === "before" ? [] : [
            {title: "cat", left: isOn ? 31 : 1, holder: isOn ? null : CAT},
            {title: "bird", left: isOn ? 248 : 1, holder: isOn ? null : HERON},
            {title: "water", left: isOn ? 61 : 1, holder: isOn ? null : KOI}
        ],
        ten: state === "final" || state === "over" ? ten : [],
        winner: state === "over" ? {...DOG, away: 14, caught: 9, friends: 3} : null,
        hall: [
            {...PYTHON, season: 2, endsAt: START - DAY + 3 * HOUR, entered: 3742},
            {...HERON, season: 1, endsAt: START - 8 * DAY + 3 * HOUR, entered: 3608}
        ]
    };
}
