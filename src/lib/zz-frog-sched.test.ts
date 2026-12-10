import assert from "node:assert/strict";
import test from "node:test";
import table from "@/ark-scene/behaviours.json";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import {ARK_BEHAVIOURS, ARK_INTERACTIONS, arthropodPace, behaviourProfile, decodeBehaviourRow, groundLengthsPerSecond, groundRunFactor, type ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {forgetSchedules, kthNearest, withLazyRoost, amphibious, awakeAt, bodyRadiusOf, groupSpread, homeRadius, rangeReach, maxSlopeOf, poseOnTrip, restingAtRoost, roostOf, scheduleWorld, spaceHomes, spaceHomesTasks, SAFE_METRES, SAFE_MOST, SLOT_SECONDS, slotStart, threatAt, tripAt, waryRange, wireThreats, WARY_METRES, type HomeInput, type ScheduleAnimal, type SpacedHome, type Trip} from "@/ark-scene/behaviour-schedule";
import {SlicedBuild} from "@/ark-scene/behaviour-build";
import {hashString} from "@/ark-scene/world";
import {eats} from "@/ark-scene/food-links";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {GARDEN_POND} from "@/ark-scene/micro-decor";
import {placeAnimals} from "@/ark-scene/placement";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {displayLength} from "@/ark-scene/sizes";
import type {ArkAnimal} from "@/ark-scene/types";

const world = scheduleWorld(sceneSampler());
const snapshot = decodeArkSnapshot(fixtureV2)!;
const places = placeAnimals(snapshot.animals);
const SEA = new Set(["coral_reef", "open_ocean"]);
const GROUPED = new Set(["herd", "flock", "school", "troop", "pack", "group", "colony", "swarm"]);
type Item = {a: ArkAnimal; animal: ScheduleAnimal; profile: ArkBehaviourProfile};

/** The fixture's animals as the scene wires them: groups to their leaders, predators spaced from their prey. */
function wire(): Item[] {
    const items: Item[] = snapshot.animals.map((a) => {
        const p = places.get(a.id)!;
        return {a, profile: behaviourProfile(a.model_slug), animal: {id: a.id, zone: a.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(a), sea: SEA.has(a.zone)}};
    });
    const byId = new Map(items.map((i) => [i.a.id, i]));
    const sizes = new Map<string, number>();
    for (const i of items) {
        const lead = places.get(i.a.id)!.leader;
        if (lead && lead !== i.a.id) sizes.set(lead, (sizes.get(lead) ?? 1) + 1);
    }
    for (const i of items) {
        const place = places.get(i.a.id)!;
        const leader = place.leader && place.leader !== i.a.id ? byId.get(place.leader) : null;
        if (leader && leader.a.model_slug === i.a.model_slug && GROUPED.has(i.profile.social)) i.animal.group = {leader: leader.animal, profile: leader.profile, activity: leader.a.activity, rank: Math.max(place.rank ?? 1, 1), size: sizes.get(leader.a.id) ?? 2};
    }
    // A leader's reach includes its group's spread round it.
    const radius = new Map(items.map((i) => [i.a.id, rangeReach(i.profile, i.animal) + (sizes.has(i.a.id) ? groupSpread(i.animal.length, sizes.get(i.a.id)!) : 0)]));
    const spaced = spaceHomes(
        items.filter((i) => !i.animal.group).map((i) => ({id: i.a.id, slug: i.a.model_slug, home: i.animal.home, length: i.animal.length, walkable: (x: number, z: number) => (i.profile.move === "swim" || i.profile.seabed ? world.nav.swimmable(x, z, 0.5) : world.nav.walkable(x, z))})),
        eats,
        (id) => radius.get(id) ?? 3
    );
    for (const i of items) {
        const moved = spaced.get(i.a.id);
        if (moved) {
            i.animal.home = {x: moved.home.x, y: Math.max(world.sampler.heightAt(moved.home.x, moved.home.z), 0), z: moved.home.z};
            // A leader's reach is shared with its group's spread: half each.
            i.animal.range = moved.range === null ? null : sizes.has(i.a.id) ? moved.range / 2 : moved.range;
            i.animal.prey = moved.prey;
        }
    }
    // A group's members share their leader's place and range (they roost and roam round it).
    for (const i of items) {
        const lead = i.animal.group?.leader;
        if (!lead || !spaced.has(lead.id)) continue;
        i.animal.home = {...lead.home};
        i.animal.range = lead.range;
    }
    wireThreats(items.map((i) => ({slug: i.a.model_slug, animal: i.animal, profile: i.profile, activity: i.a.activity})), eats);
    return items;
}
const animals = wire();
const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
const DAY = Math.floor(Date.UTC(2026, 10, 11) / 1000);
const tripOf = (i: Item, t: number, previous?: Trip | null) => tripAt(world, i.profile, i.animal, t, hoursAt, i.a.activity, previous);
test("probe: wild frogs' enter legs over 5 days", () => {
    for (const i of animals.filter((x) => /frog|toad/.test(x.a.model_slug))) {
        let enters = 0, leaps = 0, trips = 0;
        const sample: string[] = [];
        for (let day = 0; day < 5; day++) for (let k = 0; k < 24 * 45; k += 1) {
            const trip = tripOf(i, DAY + day * 86400 + k * SLOT_SECONDS);
            trips++;
            const enter = trip.legs.find((l) => l.mode === "enter");
            if (!enter) continue;
            enters++;
            const hops = (enter as {hops?: Array<{h: number}>}).hops;
            if (hops?.length) leaps++;
            if (sample.length < 2) sample.push(JSON.stringify({s: +(enter.end - enter.start).toFixed(2), hops}));
        }
        console.log(i.a.model_slug, amphibious(i.profile), {trips, enters, leaps}, sample.join(" "));
    }
});
