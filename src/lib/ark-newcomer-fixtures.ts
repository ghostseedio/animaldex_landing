/**
 * The newcomer tests' animals (`ark-newcomer-*.test.ts`): the fixture snapshot's, wired into the behaviour schedule as the
 * scene wires them (groups to their leaders), each with an activity, a sleep and an arrival of the test's own. Tests only.
 */

import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import table from "@/ark-scene/positions/sleep.json";
import {behaviourProfile, type ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {awakeAt, poseOnTrip, scheduleWorld, tripAt, SLOT_SECONDS, type HoursAt, type ScheduleAnimal, type ScheduleWorld, type Trip} from "@/ark-scene/behaviour-schedule";
import {placeAnimals} from "@/ark-scene/placement";
import {arkSleepOf, newcomerHoursOf} from "@/ark-scene/sleep-hours";
import {displayLength} from "@/ark-scene/sizes";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {sceneSampler} from "@/ark-scene/world-sampler";
import type {ArkAnimal} from "@/ark-scene/types";

const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);
const SEA = new Set(["coral_reef", "open_ocean"]);
/** The island's clock: a day is 24 real hours. */
export const hoursAt: HoursAt = (epoch) => (((epoch / 3600) % 24) + 24) % 24;
/** 15 December 2026, 00:00 (epoch s): long after the fixture's own arrivals. */
export const DAY = Math.floor(Date.UTC(2026, 11, 15) / 1000);
export const HOUR = 3600;
/** A kind that sleeps 12 to 15 hours a day in bouts of its own (a real row of the table). */
export const SLEEPY_KIND = Object.entries((table as {hours: Record<string, number>}).hours).find(([, h]) => h >= 12 && h <= 15)![0];

export type KitAnimal = {a: ArkAnimal; animal: ScheduleAnimal; profile: ArkBehaviourProfile};
export const freshWorld = (): ScheduleWorld => scheduleWorld(sceneSampler());
export const iso = (epoch: number): string => new Date(epoch * 1000).toISOString();

const snapshot = decodeArkSnapshot(fixtureV2)!;
const places = placeAnimals(snapshot.animals);
export const FIXTURE: readonly ArkAnimal[] = snapshot.animals;

/** The fixture's animals on the schedule; `change`: what a test makes of each (its arrival, its origin, its hours). */
export function wire(change: (a: ArkAnimal) => Partial<ArkAnimal> = () => ({})): KitAnimal[] {
    const items = snapshot.animals.map((of): KitAnimal => {
        const a = {...of, ...change(of)};
        const p = places.get(a.id)!;
        return {a, profile: behaviourProfile(a.model_slug), animal: {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: SEA.has(a.zone), sleep: arkSleepOf(a), newcomer: newcomerHoursOf(a)}};
    });
    const byId = new Map(items.map((i) => [i.a.id, i]));
    const led = (i: KitAnimal): KitAnimal | null => {
        const lead = places.get(i.a.id)!.leader;
        const leader = lead && lead !== i.a.id ? byId.get(lead) : null;
        return leader && leader.a.model_slug === i.a.model_slug && GROUPED.has(i.profile.social) ? leader : null;
    };
    const sizes = new Map<string, number>();
    for (const i of items) if (led(i)) sizes.set(led(i)!.a.id, (sizes.get(led(i)!.a.id) ?? 1) + 1);
    for (const i of items) {
        const leader = led(i);
        if (leader) i.animal.group = {leader: leader.animal, profile: leader.profile, activity: leader.a.activity, rank: Math.max(places.get(i.a.id)!.rank ?? 1, 1), size: sizes.get(leader.a.id)!};
    }
    return items;
}

export const tripOf = (world: ScheduleWorld, i: KitAnimal, t: number, previous?: Trip | null): Trip => tripAt(world, i.profile, i.animal, t, hoursAt, i.a.activity, previous);
export const poseOf = (world: ScheduleWorld, i: KitAnimal, t: number) => poseOnTrip(world, tripOf(world, i, t), t);
/** Awake by its hours alone, as the scene had it before its first two hours aboard counted. */
export const byHours = (i: KitAnimal, start: number): boolean => awakeAt(i.profile, i.a.activity, hoursAt(start), i.animal.sleep);
/** A trip as it is drawn: all of it but the arrival its animals carry along in it (a flock member's trip holds its leader's). */
export const drawn = (trip: Trip): unknown => JSON.parse(JSON.stringify(trip, (key, value) => (key === "newcomer" ? undefined : value)));
export const isAsleep = (trip: Trip): boolean => trip.doing === "sleep" || trip.doing === "to_roost";

/** A moment on `DAY` (epoch s) it has slept twenty minutes by and sleeps on for `least` hours, by its hours alone; null: none. */
export function sleepsFrom(i: KitAnimal, least = 2.2): number | null {
    for (let m = 0; m < 24 * 60; m += 5) {
        const t = DAY + m * 60;
        let whole = true;
        for (let k = -20; k <= least * 60 && whole; k += 5) whole = !byHours(i, t + k * 60);
        if (whole) return t + 137;
    }
    return null;
}
export {SLOT_SECONDS};
