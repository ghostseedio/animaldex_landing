/**
 * MEAL-SIZE INTERVALS, the scene (AnimalDex `meal_size_intervals`, app DECISIONS 651; ANIMATIONS for coordinator 70): a
 * wild predator whose next hunt (the engine's `hunt_from`, days away after a large kill) is at least an Ark day off is
 * sated, and its schedule rests its meal off: more resting, less looking for food, less travel, longer bouts.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fixtureV2 from "@/ark-scene/fixtures/snapshot-v2.json";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {scheduleWorld, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {HuntingLayer, SATED_MIN_ARK_DAYS} from "@/ark-scene/hunting";
import {placeAnimals} from "@/ark-scene/placement";
import {ARK_DAY_MS} from "@/ark-scene/positions/positions";
import {BEHAVIOUR_KIND, rhythmChoice, satedWeights} from "@/ark-scene/sd-rhythm";
import {displayLength} from "@/ark-scene/sizes";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {sceneSampler} from "@/ark-scene/world-sampler";
import {ARK_SATED_SHIFT, arkRhythmShift} from "@/lib/ark-sd-rhythm";
import type {ArkHunting} from "@/lib/ark-hunting";
import type {Atlas} from "@/ark-scene/positions/positions";

test("the sated shift: feeding to a quarter, resting doubled and more, travel halved, bouts twice; off as before", () => {
    for (const thrive of ["ordinary", "good", "prime"] as const) {
        for (const condition of [null, "old"] as const) {
            const a = arkRhythmShift(thrive, condition), b = arkRhythmShift(thrive, condition, true);
            assert.deepEqual(arkRhythmShift(thrive, condition, false), a);
            assert.equal(b.cover, a.cover);
            assert.equal(b.feed, a.feed * ARK_SATED_SHIFT.feed);
            assert.equal(b.still, a.still * ARK_SATED_SHIFT.still);
            assert.equal(b.move, a.move * ARK_SATED_SHIFT.move);
            assert.equal(b.bout, a.bout * ARK_SATED_SHIFT.bout);
        }
    }
    const lion = behaviourProfile("african-lion");
    const plain = rhythmChoice(lion, "good", null)!, sated = rhythmChoice(lion, "good", null, true)!;
    assert.ok(plain && sated);
    const share = (c: {weights: Partial<Record<string, number>>}, kind: string) => {
        const all = Object.entries(c.weights).reduce((s, [, w]) => s + (w ?? 0), 0);
        return Object.entries(c.weights).filter(([b]) => BEHAVIOUR_KIND[b as keyof typeof BEHAVIOUR_KIND] === kind).reduce((s, [, w]) => s + (w ?? 0), 0) / all;
    };
    assert.ok(share(sated, "still") > share(plain, "still") && share(sated, "feed") < share(plain, "feed"));
    assert.ok(sated.bout >= plain.bout * 2 - 1);
    // (No SD, or a flyer: its own weights shifted the same way; no behaviour added.)
    const eagle = behaviourProfile("golden-eagle");
    const w = satedWeights(eagle);
    assert.deepEqual(Object.keys(w).sort(), Object.keys(eagle.weights).sort());
    for (const [b, v] of Object.entries(eagle.weights)) {
        const kind = BEHAVIOUR_KIND[b as keyof typeof BEHAVIOUR_KIND];
        assert.equal(w[b as keyof typeof w], v! * (kind === "feed" ? ARK_SATED_SHIFT.feed : kind === "still" ? ARK_SATED_SHIFT.still : kind === "move" ? ARK_SATED_SHIFT.move : 1));
    }
});

test("sated: the read's next hunt at least an Ark day off; never without the read or for one it names no hunt for", () => {
    const layer = new HuntingLayer();
    const start = Date.UTC(2026, 10, 8);
    const at = (day: number) => (start + day * ARK_DAY_MS) / 1000;
    assert.equal(layer.sated({id: "lion"}, at(10)), false);
    layer.set({hunting: "encounter", startedAtMs: start, predators: new Map([["lion", 16.26]])} as unknown as ArkHunting, {} as Atlas, null);
    assert.equal(layer.sated({id: "lion"}, at(10.6)), true, "just after a zebra: six Ark days to go");
    assert.equal(layer.sated({id: "lion"}, at(16.26 - SATED_MIN_ARK_DAYS)), true);
    assert.equal(layer.sated({id: "lion"}, at(16.26 - SATED_MIN_ARK_DAYS + 0.01)), false, "its last Ark day before the hunt: up and about");
    assert.equal(layer.sated({id: "lion"}, at(17)), false);
    assert.equal(layer.sated({id: "hare"}, at(10)), false);
    layer.set(null, null, null);
    assert.equal(layer.sated({id: "lion"}, at(10.6)), false);
});

test("a sated lion's day: it rests far more and looks for food far less; unsated, its day is exactly as before", () => {
    const world = scheduleWorld(sceneSampler());
    const hoursAt = (epoch: number) => (((epoch / 3600) % 24) + 24) % 24;
    const DAY = Math.floor(Date.UTC(2026, 10, 11) / 1000);
    const snap = decodeArkSnapshot(fixtureV2)!;
    const like = snap.animals.find((a) => a.zone === "grassland") ?? snap.animals[0];
    const lions = Array.from({length: 4}, (_, i) => ({...like, id: `lion-${i}`, model_slug: "african-lion", zone: like.zone}));
    const placed = placeAnimals([...snap.animals, ...lions]);
    const profile = behaviourProfile("african-lion");
    const count = (sated: ScheduleAnimal["sated"]) => {
        const out = {still: 0, feed: 0, move: 0, all: 0, doings: [] as string[]};
        for (const lion of lions) {
            const p = placed.get(lion.id)!;
            const sched: ScheduleAnimal = {id: lion.id, zone: lion.zone, home: {x: p.x, y: p.ground, z: p.z}, length: displayLength(lion), sea: false, thrive: "good", ...(sated !== undefined ? {sated} : {})};
            let trip: Trip | null = null;
            for (let s = 0; s < 24 * 3600; s += 80) {
                trip = tripAt(world, profile, sched, DAY + s + 40, hoursAt, lion.activity, trip);
                out.doings.push(trip.doing);
                if (trip.doing === "sleep") continue;
                out.all++;
                const kind = BEHAVIOUR_KIND[trip.doing as keyof typeof BEHAVIOUR_KIND] ?? (trip.doing === "browse" ? "feed" : null);
                if (kind === "still" || kind === "feed" || kind === "move") out[kind]++;
            }
        }
        return out;
    };
    const plain = count(undefined), never = count(() => false), sated = count(() => true);
    assert.deepEqual(never.doings, plain.doings, "not sated: byte-identical");
    assert.ok(plain.all > 0 && sated.all > 0);
    assert.ok(sated.still / sated.all > plain.still / plain.all + 0.1, `still ${(sated.still / sated.all).toFixed(2)} sated, ${(plain.still / plain.all).toFixed(2)} not`);
    assert.ok(sated.feed / sated.all < plain.feed / plain.all, `feed ${(sated.feed / sated.all).toFixed(2)} sated, ${(plain.feed / plain.all).toFixed(2)} not`);
});
