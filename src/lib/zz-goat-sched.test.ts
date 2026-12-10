import "@/lib/ark-world-v2-first";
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
test("probe: wild goats' ledge legs", () => {
    for (const i of animals.filter((x) => /ibex|goat|chamois|tahr|sheep/.test(x.a.model_slug))) {
        let trips = 0, ledge = 0, rocky = 0, ramp = 0;
        const tags = new Map<string, number>();
        const samples: string[] = [];
        for (let day = 0; day < 3; day++) for (let k = 0; k < 24 * 45; k += 1) {
            const trip = tripOf(i, DAY + day * 86400 + k * SLOT_SECONDS);
            trips++;
            for (const l of trip.legs as any[]) {
                if (l.mode !== "ground") continue;
                const tag = (l.to.point ?? "").replace(/^map:/, "").split(":")[0] || "-";
                tags.set(tag, (tags.get(tag) ?? 0) + 1);
                if (l.hops?.some((h: any) => "y0" in h)) ledge++;
                const g = world.sampler.heightAt(l.to.x, l.to.z);
                if (l.to.y - g > 0.4) { rocky++; if (!l.hops?.length) { ramp++; if (samples.length < 4) samples.push(`${l.to.point} up ${(l.to.y - g).toFixed(2)} from ${(l.from.y - world.sampler.heightAt(l.from.x, l.from.z)).toFixed(2)} len ${l.length.toFixed(1)}`); } }
            }
        }
        console.log(i.a.model_slug, i.a.zone, {trips, ledge, rocky, ramp}, [...tags].sort((a, b) => b[1] - a[1]).slice(0, 8));
        console.log("  ", samples.join("\n   "));
    }
});
test("probe: ibex roosts and nearby rock places", () => {
    for (const i of animals.filter((x) => /ibex/.test(x.a.model_slug))) {
        const h = i.animal.home;
        const r = roostOf(world, i.profile, i.animal);
        const near = (tag: string, rad: number) => world.sampler.attachPoints(tag as any, {x: h.x, z: h.z, r: rad}).length;
        console.log(i.a.id.slice(0, 8), "home", h.x.toFixed(1), h.z.toFixed(1), h.y.toFixed(1), "range", i.animal.range, "roost", r && {x: +r.x.toFixed(1), y: +r.y.toFixed(2), g: +world.sampler.heightAt(r.x, r.z).toFixed(2), point: r.point}, {ledge15: near("cliff_ledge", 15), top15: near("rock_top", 15), ledge40: near("cliff_ledge", 40), top40: near("rock_top", 40), face40: near("rock_face", 40)});
    }
});
test("probe: ibex legs onto raised places", () => {
    const i = animals.find((x) => /ibex/.test(x.a.model_slug))!;
    const modes = new Map<string, number>();
    const seen: string[] = [];
    for (let k = 0; k < 24 * 45 * 2; k++) {
        const trip = tripOf(i, DAY + k * SLOT_SECONDS);
        for (const l of trip.legs as any[]) {
            const g = world.sampler.heightAt(l.to.x, l.to.z);
            const gf = world.sampler.heightAt(l.from.x, l.from.z);
            const key = `${l.mode}:${l.beat}`;
            if (Math.abs(l.to.y - g) > 0.4 || Math.abs(l.from.y - gf) > 0.4) {
                modes.set(key, (modes.get(key) ?? 0) + 1);
                if (seen.length < 8 && !seen.some((s) => s.startsWith(key))) seen.push(`${key} ${l.from.point} ${(l.from.y - gf).toFixed(2)} -> ${l.to.point} ${(l.to.y - g).toFixed(2)} len ${(+l.length).toFixed(1)} s ${(+l.seconds).toFixed(1)} hops ${JSON.stringify(l.hops ?? null)?.slice(0, 120)} path ${l.path?.length}`);
            }
        }
    }
    console.log(modes);
    console.log(seen.join("\n"));
});
test("probe: ibex bounds", () => {
    for (const i of animals.filter((x) => /ibex/.test(x.a.model_slug))) {
        let n = 0;
        for (let k = 0; k < 24 * 45 * 2 && n < 2; k++) {
            const t0 = DAY + k * SLOT_SECONDS;
            const trip = tripOf(i, t0);
            const li = (trip.legs as any[]).findIndex((l) => l.hops?.some((h: any) => "y0" in h) && Math.abs(l.to.y - l.from.y) > 1);
            if (li < 0) continue;
            const leg: any = {...trip.legs[li]};
            leg.start = trip.start + (trip.legs as any[]).slice(0, li).reduce((s2, l) => s2 + l.seconds, 0);
            leg.end = leg.start + leg.seconds;
            n++;
            const ys: string[] = [];
            for (let s = 0; s <= 12; s++) {
                const p = poseOnTrip(world, trip, leg.start + ((leg.end - leg.start) * s) / 12) as any;
                ys.push(`${p.y.toFixed(2)}/${(p.y - world.sampler.heightAt(p.x, p.z)).toFixed(2)}`);
            }
            console.log(i.a.id.slice(0, 6), leg.from.point, "->", leg.to.point, "dy", (leg.to.y - leg.from.y).toFixed(2), "hops", leg.hops.length, "s", (leg.end - leg.start).toFixed(2), "\n   ", ys.join(" "));
        }
    }
});
test("probe: ibex bound epoch", () => {
    const i = animals.find((x) => x.a.id.startsWith("98657e"))!;
    for (let k = 0; k < 24 * 45 * 2; k++) {
        const trip = tripOf(i, DAY + k * SLOT_SECONDS);
        const li = (trip.legs as any[]).findIndex((l) => l.hops?.some((h: any) => "y0" in h) && l.to.y - l.from.y > 1);
        if (li < 0) continue;
        const start = trip.start + (trip.legs as any[]).slice(0, li).reduce((s2, l) => s2 + l.seconds, 0);
        const leg: any = trip.legs[li];
        for (const f of [0.5, 0.55, 0.6]) {
            const t = start + leg.seconds * f;
            const p: any = poseOnTrip(world, trip, t);
            console.log("EPOCH", i.a.id, f, t.toFixed(3), JSON.stringify({x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), g: +world.sampler.heightAt(p.x, p.z).toFixed(2)}));
        }
        break;
    }
});
test("probe: page ibex bound epochs", async () => {
    const dump = JSON.parse((await import("node:fs")).readFileSync("/tmp/ibex-page-animals.json", "utf8"));
    const profile = behaviourProfile("alpine-ibex");
    const day0 = Date.UTC(2026, 11, 4) / 1000;
    for (const d of dump) {
        const r = roostOf(world, profile, d.animal);
        console.log("ROOST", d.id.slice(0, 6), r && {y: +(r.y - world.sampler.heightAt(r.x, r.z)).toFixed(2), point: r.point});
        for (let k = 0; k < 24 * 45; k++) {
            const trip = tripAt(world, profile, d.animal, day0 + k * SLOT_SECONDS, hoursAt, d.activity);
            const li = (trip.legs as any[]).findIndex((l) => l.hops?.some((h: any) => "y0" in h) && Math.abs(l.to.y - l.from.y) > 1);
            if (li < 0) continue;
            const start = trip.start + (trip.legs as any[]).slice(0, li).reduce((s2, l) => s2 + l.seconds, 0);
            const l: any = trip.legs[li];
            console.log("BOUND", d.id, start.toFixed(2), l.seconds.toFixed(2), JSON.stringify({from: l.from, to: l.to}));
        }
    }
});
