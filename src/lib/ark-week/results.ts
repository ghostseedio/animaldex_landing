import "server-only";
import type {ArkGroup} from "@/lib/ark-rankings";
import {arkResultsOf} from "@/lib/ark-week/answer";
import {kindOf} from "@/lib/ark-week/kind";
import {isArkWeekSample, loadArkWeek} from "@/lib/ark-week/on";
import {SAMPLE_START} from "@/lib/ark-week/sample";
import {createSupabaseServiceClient} from "@/lib/supabase/server";
import {ARK_HEART_CAUSES, type ArkHeartCause, type ArkKindResult, type ArkWeekResults} from "@/lib/ark-week/week";

export {ARK_HEART_CAUSES, type ArkHeartCause, type ArkKindResult, type ArkWeekResults};

/**
 * What all weeks so far add up to, kind by kind, for /tier-list/ark-survival: kinds and numbers only, never one animal, a person, a place on the
 * island or a chance (`season_public_results_v1`). Development with `ARK_WEEK_SAMPLE=1` shows a made-up answer.
 */

/** From Monday noon (UTC) to the crown on Sunday: the longest anybody can stay in, in days. */
export const ARK_WHOLE_WEEK_DAYS = 6.125;

const SAMPLE: ReadonlyArray<readonly [kind: string, group: ArkGroup, animals: number, days: number, ten?: number, crowns?: number]> = [
    ["American Alligator", "reptile", 41, 5.2, 3], ["Burmese Python", "reptile", 28, 4.9, 2, 1], ["African Bush Elephant", "mammal", 36, 4.8, 1], ["Hippopotamus", "mammal", 22, 4.7, 1],
    ["Honey Badger", "mammal", 9, 4.6, 2], ["Tiger", "mammal", 47, 4.5, 1], ["Great Blue Heron", "bird", 63, 4.4, 2, 1], ["White Rhinoceros", "mammal", 31, 4.3], ["African Lion", "mammal", 84, 4.2, 2],
    ["Leopard Tortoise", "reptile", 17, 4.1], ["Brown Bear", "mammal", 29, 4.1], ["Dromedary Camel", "mammal", 24, 4], ["Golden Eagle", "bird", 18, 3.9, 1], ["Nine-banded Armadillo", "mammal", 14, 3.9],
    ["Wild Boar", "mammal", 33, 3.8, 1], ["Crested Porcupine", "mammal", 12, 3.8], ["Komodo Dragon", "reptile", 15, 3.7], ["Domestic Dog", "mammal", 702, 3.6, 2], ["Ostrich", "bird", 39, 3.6],
    ["Common Snapping Turtle", "reptile", 26, 3.5], ["Giraffe", "mammal", 44, 3.5], ["Plains Zebra", "mammal", 52, 3.4], ["Red Fox", "mammal", 58, 3.4, 1], ["Aardvark", "mammal", 8, 3.3], ["Snowy Owl", "bird", 27, 3.3],
    ["Barn Owl", "bird", 34, 3.2], ["Meerkat", "mammal", 49, 3.2], ["Red Kangaroo", "mammal", 37, 3.1], ["Domestic Horse", "mammal", 286, 3.1], ["Domestic Cat", "mammal", 1114, 3, 1], ["Common Raven", "bird", 46, 3],
    ["Cheetah", "mammal", 23, 3], ["Canada Goose", "bird", 118, 2.9], ["Mute Swan", "bird", 96, 2.9], ["Green Iguana", "reptile", 54, 2.8], ["Domestic Goat", "mammal", 142, 2.8], ["Koi", "fish", 131, 2.7],
    ["Grey Heron", "bird", 57, 2.7], ["Rock Pigeon", "bird", 203, 2.6], ["Red-eared Slider", "reptile", 88, 2.6]
];

/** All weeks so far, or null while none is over (development: `ARK_WEEK_SAMPLE_RESULTS=none` shows the page as it is then). */
export async function readArkResults(): Promise<ArkWeekResults | null> {
    if (!await loadArkWeek()) return null;
    if (isArkWeekSample()) {
        return process.env.ARK_WEEK_SAMPLE_RESULTS === "none" ? null : {
            weeks: 2, endsAt: SAMPLE_START - 21 * 3_600_000, entered: 7350,
            kinds: SAMPLE.map(([kind, group, animals, days, ten = 0, crowns = 0]) => ({...kindOf(kind), group, animals, days, ten, crowns})),
            hearts: {caught: 4520, clash: 1040, hunger: 890, thirst: 590, accident: 370}
        };
    }
    const client = createSupabaseServiceClient();
    if (!client) return null;
    const {data, error} = await client.rpc("season_public_results_v1");
    if (error) console.warn("[ark-week] season_public_results_v1 failed", error.message.slice(0, 200));
    return error ? null : arkResultsOf(data);
}
