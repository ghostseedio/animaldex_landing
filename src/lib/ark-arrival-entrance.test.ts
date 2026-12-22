import assert from "node:assert/strict";
import test from "node:test";
import {ArrivalEntrance, EASE_MOST, easeBack, ENTRANCE_MOST, ENTRANCE_NAMED, ENTRANCE_SETTLE, entranceRefusal, outOfView, planEntrance, planRoomEntrance, SMOOTH_WAIT, type DayPose, type EntranceFacts, type EntranceHost, type EntranceInput, type EntrancePlan, type EntranceView} from "@/ark-scene/arrival-entrance";
import {readArkArrivalSceneFlag} from "@/ark-scene/arrival-flag";
import {ARRIVAL_WAIT_SECONDS} from "@/ark-scene/arrival-wait";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {basePoseOnTrip, scheduleWorld, tripAt, type ScheduleAnimal, type Trip} from "@/ark-scene/behaviour-schedule";
import {placeAnimals} from "@/ark-scene/placement";
import {displayLength} from "@/ark-scene/sizes";
import type {ArkAnimal, ArkZone} from "@/ark-scene/types";
import {sceneSampler} from "@/ark-scene/world-sampler";

/** "Watch it arrive" (lane ARRIVAL-SCENE): the way in is the animal's own way of moving, ends at its real pose, and is never faked. */

const facts: EntranceFacts = {scheduled: true, busy: false, housed: false, trueLength: 0.5, insect: false, fixed: false};

test("an animal that has no honest way in keeps the plain entrance", () => {
    assert.equal(entranceRefusal(facts), null);
    for (const [key, value] of [["reducedMotion", true], ["scheduled", false], ["busy", true], ["housed", true], ["fixed", true], ["insect", true], ["trueLength", 0.01]] as const) {
        assert.ok(entranceRefusal({...facts, [key]: value}), key);
    }
});

/** A phone held upright, looking at a point from 5 m south of it, a little down. */
const viewOf = (at: {x: number; y: number; z: number}, distance = 5): EntranceView => ({eye: {x: at.x, y: at.y + distance * 0.3, z: at.z + distance * 0.95}, target: {x: at.x, y: at.y, z: at.z}, tanV: Math.tan((19 * Math.PI) / 180), tanH: Math.tan((19 * Math.PI) / 180) * (390 / 844)});

test("out of the picture: the sides, behind the camera, and never the middle", () => {
    const view = viewOf({x: 0, y: 0, z: 0});
    assert.equal(outOfView(view, {x: 0, y: 0, z: 0}, 0.1), false);
    assert.equal(outOfView(view, {x: 0.7, y: 0, z: 0}, 0.1), false);
    assert.equal(outOfView(view, {x: 1.2, y: 0, z: 0}, 0.1), true);
    assert.equal(outOfView(view, {x: -1.2, y: 0, z: 0}, 0.1), true);
    assert.equal(outOfView(view, {x: 0, y: 4, z: 0}, 0.1), true);
    assert.equal(outOfView(view, {x: 0, y: 2, z: 9}, 0.1), true);
});

test("the camera eases back only as far as a real neighbour needs, and little with nobody near", () => {
    const view = viewOf({x: 0, y: 0, z: 0});
    const alone = easeBack(view, []);
    assert.equal(easeBack(view, [{x: 60, y: 0, z: 0, r: 0.2}]), alone);
    const wider = easeBack(view, [{x: 1.1, y: 0, z: 0, r: 0.2}]);
    assert.ok(wider > alone && wider <= EASE_MOST + 0.01, `${wider}`);
});

const world = scheduleWorld(sceneSampler());
/** The hour of its day: each comes in awake and asleep. */
let hour = 12;
const hoursAt = () => hour;
const DAY = Math.floor(Date.UTC(2026, 10, 11) / 1000);

/** A species alone in a zone, and moments at which its real day has it still. */
function input(slug: string, zone: ArkZone, slot: number, from: number): EntranceInput {
    const ark = {id: `00000000-0000-4000-c000-${String(slot).padStart(12, "0")}`, species_profile_id: slug, name: slug, scientific_name: null, model_slug: slug, zone, arrived_at: "2026-11-01T12:00:00Z", brought_by: {label: "Voyager 1", named: false}, mine: false, activity: null, slot, slot_rank: 0} as unknown as ArkAnimal;
    const place = placeAnimals([ark]).get(ark.id)!;
    const animal: ScheduleAnimal = {id: ark.id, zone, home: {x: place.x, y: place.ground, z: place.z}, length: displayLength(ark), sea: false};
    const profile = behaviourProfile(slug);
    const trips: Trip[] = [tripAt(world, profile, animal, from - 1, hoursAt, null, null)];
    const real = (t: number): DayPose => {
        while (t >= trips[trips.length - 1].end) trips.push(tripAt(world, profile, animal, trips[trips.length - 1].end + 0.001, hoursAt, null, trips[trips.length - 1]));
        const trip = trips.find((one) => t < one.end)!;
        return {...basePoseOnTrip(world, trip, t), doing: trip.doing};
    };
    return {world, animal, profile, height: animal.length * 0.6, from, real, viewAt: (at) => viewOf(at, 3.5 + animal.length * 2)};
}

/** Its plans over an hour of moments. */
function plansOf(slug: string, zone: ArkZone): Array<{plan: EntrancePlan | {reason: string}; input: EntranceInput}> {
    const out: Array<{plan: EntrancePlan | {reason: string}; input: EntranceInput}> = [];
    for (let slot = 0; slot < 3; slot++) {
        for (let k = 0; k < 8; k++) {
            const i = input(slug, zone, slot, DAY + 43200 + k * 137);
            out.push({plan: planEntrance(i), input: i});
        }
    }
    return out;
}

const CASES: Array<{slug: string; zone: ArkZone; way: string; fastest: number; hour?: number}> = [
    {slug: "red-deer", zone: "woodland", way: "ground", fastest: 9, hour: 7},
    {slug: "european-robin", zone: "woodland", way: "air", fastest: 20},
    {slug: "walking-catfish", zone: "river_lake", way: "water", fastest: 4, hour: 21},
    {slug: "sand-lizard", zone: "grassland", way: "ground", fastest: 4}
];

for (const c of [...CASES, ...CASES.map((one) => ({...one, hour: one.hour === 21 ? 12 : 1, asleep: true}))]) {
    test(`a ${c.slug}${"asleep" in c ? " asleep now" : ""} comes in by ${c.way}: from out of the picture, without a jump, to its real pose`, () => {
        hour = c.hour ?? 12;
        const made = plansOf(c.slug, c.zone).flatMap(({plan, input: i}) => ("way" in plan && plan.trip ? [{plan, trip: plan.trip, i}] : []));
        assert.ok(made.some(({plan}) => plan.way === c.way), `ways: ${made.map((m) => m.plan.way).join(",") || "none"}`);
        for (const {plan, trip, i} of made) {
            const pose = (t: number) => basePoseOnTrip(world, trip, t);
            const close = i.viewAt(plan.at);
            const view = {...close, eye: {x: close.target.x + (close.eye.x - close.target.x) * plan.pull, y: close.target.y + (close.eye.y - close.target.y) * plan.pull, z: close.target.z + (close.eye.z - close.target.z) * plan.pull}};
            assert.equal(plan.showAt, i.from);
            assert.ok(plan.stopAt - plan.showAt <= ENTRANCE_MOST + 1, `${plan.stopAt - plan.showAt}`);
            const first = pose(plan.showAt);
            assert.ok(outOfView(view, {x: first.x, y: first.y + i.height / 2, z: first.z}, i.animal.length * 0.3), "first drawn out of the picture");
            let last = first;
            for (let t = plan.showAt + 1 / 30; t < plan.endAt; t += 1 / 30) {
                const at = pose(t);
                assert.ok(Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) * 30 < c.fastest, `${plan.way} ${Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) * 30} m/s`);
                last = at;
            }
            const real = i.real(plan.endAt);
            assert.ok(Math.hypot(last.x - real.x, last.y - real.y, last.z - real.z) < Math.max(0.06, i.animal.length * 0.26), "ends at its real place");
            assert.ok(Math.abs(Math.atan2(Math.sin(last.yaw - real.yaw), Math.cos(last.yaw - real.yaw))) < 0.12, `ends facing as its day has it: ${last.yaw} ${real.yaw}`);
        }
    });
}

test("one too slow to come in within its time (a tortoise) keeps the plain entrance", () => {
    for (const {plan} of plansOf("hermanns-tortoise", "grassland")) assert.ok(!("way" in plan) || plan.stopAt - plan.showAt <= ENTRANCE_MOST + 1);
});

// MARK: Playing it

function player(plan: EntrancePlan | {reason: string}) {
    const calls: string[] = [];
    const now = {entry: {id: "a"} as {id: string} | null, free: true, ready: true, settled: true, moved: false, later: true};
    const host: EntranceHost<{id: string}> = {
        find: () => now.entry,
        free: () => now.free,
        ready: () => now.ready,
        settled: () => now.settled,
        plan: () => plan,
        wait: () => void calls.push("wait"),
        show: () => void calls.push("show"),
        later: (_, was, by) => (now.later ? {...was, showAt: was.showAt + by, stopAt: was.stopAt + by, endAt: was.endAt + by} : null),
        release: () => void calls.push("release"),
        plain: (_, late, camera) => {
            calls.push(late ? "there" : "plain");
            now.moved = Boolean(camera);
        },
        ease: () => void calls.push("ease")
    };
    const entrance = new ArrivalEntrance(host);
    // (Ten smooth frames first: the plans below count from then.)
    const start = () => {
        entrance.begin("a", -0.5);
        for (let t = -0.45; t < -0.001; t += 0.05) entrance.step(t, t);
    };
    const run = (from: number, to: number) => {
        for (let t = from; t <= to; t += 0.05) entrance.step(t, t);
    };
    return {entrance, calls, now, run, start};
}
const plan: EntrancePlan = {way: "ground", trip: null, showAt: ENTRANCE_SETTLE, stopAt: 3, endAt: 4.5, at: {} as DayPose, pull: 1};

test("played through: the camera waits, it comes in, its name, the camera back, its own day", () => {
    const p = player(plan);
    p.start();
    p.run(0, 2.9);
    assert.deepEqual(p.calls, ["wait", "show"]);
    assert.equal(p.entrance.hidesName("a"), true);
    assert.equal(p.entrance.holdsCamera(), true);
    p.run(2.95, 3.2);
    assert.equal(p.entrance.hidesName("a"), false);
    p.run(3.25, 3 + ENTRANCE_NAMED + 0.1);
    assert.equal(p.entrance.holdsCamera(), false);
    p.run(4, 6);
    assert.deepEqual(p.calls, ["wait", "show", "ease", "release"]);
    assert.equal(p.entrance.state(), null);
});

test("a touch gives the camera away at once, and it still finishes coming in", () => {
    const p = player(plan);
    p.start();
    p.run(0, 1.5);
    p.entrance.touched();
    assert.equal(p.entrance.holdsCamera(), false);
    p.run(1.5, 6);
    assert.deepEqual(p.calls, ["wait", "show", "release"]);
});

test("it sets off once the page draws smoothly, or after a while on a phone that never does", () => {
    const p = player({...plan, showAt: 0, stopAt: 60, endAt: 62});
    p.entrance.begin("a", 0);
    let t = 0;
    for (; t < SMOOTH_WAIT - 0.3; t += 0.2) p.entrance.step(t, t);
    assert.deepEqual(p.calls, [], "frames of 0.2 s");
    for (; t < SMOOTH_WAIT + 0.5; t += 0.2) p.entrance.step(t, t);
    assert.deepEqual(p.calls, ["wait", "show"]);
});

test("a stall while it comes in (its shaders built as it is first drawn) is not walked: it comes in that much later, all of it seen", () => {
    const p = player(plan);
    p.start();
    p.run(0, ENTRANCE_SETTLE + 0.1);
    assert.deepEqual(p.calls, ["wait", "show"]);
    assert.equal(p.entrance.playing(), true);
    const began = ENTRANCE_SETTLE + 0.1 + 3;
    p.run(began, began + 0.1);
    const state = p.entrance.state()!;
    assert.ok(Math.abs(state.stopAt - (plan.stopAt + 3)) < 0.12, `stops ${state.stopAt}`);
    assert.equal(state.stopped, false);
    p.run(began + 0.15, state.stopAt + ENTRANCE_NAMED + 0.1);
    assert.equal(p.entrance.playing(), false, "the rest of the page goes on once the camera eases back");
    // (Its day has moved on meanwhile: as it was.)
    const gone = player(plan);
    gone.now.later = false;
    gone.start();
    gone.run(0, 1);
    gone.run(4, 4.1);
    assert.equal(gone.entrance.state()!.stopped, true);
});

test("a page standing still does not use up the wait for its body", () => {
    const p = player(plan);
    p.now.ready = false;
    p.entrance.begin("a", 0);
    p.run(0, 1);
    p.run(ARRIVAL_WAIT_SECONDS + 5, ARRIVAL_WAIT_SECONDS + 6);
    assert.deepEqual(p.calls, []);
    p.now.ready = true;
    p.run(ARRIVAL_WAIT_SECONDS + 6, ARRIVAL_WAIT_SECONDS + 7);
    assert.deepEqual(p.calls.slice(0, 2), ["wait", "show"]);
});

test("nothing starts until its body is in, and never late", () => {
    const p = player(plan);
    p.now.ready = false;
    p.entrance.begin("a", 0);
    p.run(0, ARRIVAL_WAIT_SECONDS - 0.5);
    assert.deepEqual(p.calls, []);
    p.run(ARRIVAL_WAIT_SECONDS - 0.4, ARRIVAL_WAIT_SECONDS + 0.2);
    assert.deepEqual(p.calls, ["there"]);
    p.now.ready = true;
    p.run(ARRIVAL_WAIT_SECONDS + 0.3, ARRIVAL_WAIT_SECONDS + 5);
    assert.deepEqual(p.calls, ["there"]);
});

test("a town animal whose day is not known in time has the plain entrance at its home place", () => {
    const p = player(plan);
    p.now.settled = false;
    p.entrance.begin("a", 0);
    p.run(0, ARRIVAL_WAIT_SECONDS + 1);
    assert.deepEqual(p.calls, ["plain"]);
});

test("the plain entrance: the view goes to where it really is, unless the person has it", () => {
    const p = player({reason: "no clear way in"});
    p.start();
    p.run(0, 1);
    assert.equal(p.now.moved, true);
    const theirs = player({reason: "no clear way in"});
    theirs.entrance.begin("a", -0.5);
    theirs.entrance.touched();
    theirs.run(-0.45, 1);
    assert.deepEqual([theirs.calls, theirs.now.moved], [["plain"], false]);
});

test("no way in: the plain entrance; something real, or another chosen: its own day at once", () => {
    const none = player({reason: "tiny"});
    none.start();
    none.run(0, 1);
    assert.deepEqual(none.calls, ["plain"]);
    assert.equal(none.entrance.reason, "tiny");
    const taken = player(plan);
    taken.start();
    taken.run(0, 1.5);
    taken.now.free = false;
    taken.run(1.5, 6);
    assert.deepEqual(taken.calls, ["wait", "show", "release"]);
    const before = player(plan);
    before.start();
    before.run(0, 0.2);
    before.now.entry = null;
    before.run(0.2, 2);
    assert.deepEqual(before.calls, ["wait", "there"]);
});

test("the switch: only a clear yes is on", async () => {
    const answer = (body: unknown, ok = true) => (async () => ({ok, json: async () => body})) as unknown as typeof fetch;
    assert.equal(await readArkArrivalSceneFlag(answer({flags: {ark_arrival_scene: true}})), true);
    assert.equal(await readArkArrivalSceneFlag(answer({flags: {ark_arrival_scene: "true"}})), false);
    assert.equal(await readArkArrivalSceneFlag(answer({flags: {}})), false);
    assert.equal(await readArkArrivalSceneFlag(answer({}, false)), false);
    assert.equal(await readArkArrivalSceneFlag((async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch), false);
});

test("on its real way through: watched as it is only when it stays in the picture until the camera is with it", () => {
    hour = 12;
    const i = input("red-deer", "woodland", 0, DAY + 43200);
    const still = i.real(i.from);
    // (Past at a steady pace, and one that comes in and stops.)
    const at = (x: number, moving: boolean): DayPose => ({...still, x: still.x + x, moving, aloft: false});
    const fixed = {...i, viewAt: () => viewOf(still, 3.5 + i.animal.length * 2)};
    const speed = 4;
    const through = planEntrance({...fixed, real: (t) => at((t - i.from - 3) * speed, true)});
    assert.ok(!("way" in through) || through.way !== "own", "gone before its name shows");
    const stays = planEntrance({...fixed, real: (t) => at(Math.min((t - i.from - 3) * speed, 0), t < i.from + 3)});
    assert.ok("way" in stays && stays.way === "own");
});

test("up on a rock (a basking gecko): on foot to its foot, then up it, to where it really is", () => {
    hour = 7;
    let climbed = 0;
    for (let slot = 0; slot < 6; slot++) {
        const i = input("leopard-gecko", "desert", slot, DAY + 25200);
        const still = [3, 4.5, 6].map((t) => i.real(i.from + t)).find((p) => !p.moving);
        if (!still) continue;
        const top = {...still, y: still.y + 0.3};
        const plan = planEntrance({...i, real: () => top});
        if (!("way" in plan) || !plan.trip) continue;
        assert.equal(plan.way, "climb");
        climbed++;
        assert.ok(plan.stopAt - plan.showAt <= ENTRANCE_MOST + 1);
        const first = basePoseOnTrip(world, plan.trip, plan.showAt);
        assert.ok(outOfView(i.viewAt(top), {x: first.x, y: first.y + i.height / 2, z: first.z}, i.animal.length * 0.3));
        const last = basePoseOnTrip(world, plan.trip, plan.endAt - 0.001);
        assert.ok(Math.hypot(last.x - top.x, last.y - top.y, last.z - top.z) < 0.03);
    }
    assert.ok(climbed > 0, "none climbed");
});

test("a pet indoors walks in over its own room's floor, clear of the others there, and its room takes it back without a jump", async () => {
    const {insideBox, roomPose, towerApartments} = await import("@/ark-scene/islands/town/home-rooms");
    const {behaviourProfile} = await import("@/ark-scene/behaviour-profile");
    const room = towerApartments()[0];
    let came = 0;
    for (let n = 0; n < 24; n++) {
        const id = `pet-${n}`;
        const place = {room, cell: n % room.capacity, cells: room.capacity};
        const length = 0.5;
        const from = 1000 + n * 37;
        const real = (t: number) => roomPose(place, id, length, t);
        const plan = planRoomEntrance({
            profile: behaviourProfile("domestic-cat"),
            length,
            height: 0.3,
            from,
            real,
            viewAt: (p) => ({eye: {x: p.x + 1.4 * Math.sin(room.shell.rot), y: p.y + 0.7, z: p.z + 1.4 * Math.cos(room.shell.rot)}, target: {...p, y: p.y + 0.15}, tanV: 0.4, tanH: 0.19}),
            free: (x, z) => insideBox(room.free, x, z, length * 0.3)
        });
        if (!("way" in plan)) continue;
        came++;
        assert.equal(plan.way, "room");
        assert.ok(plan.stopAt - plan.showAt <= ENTRANCE_MOST + 1);
        let before = plan.room!(plan.showAt);
        for (let t = plan.showAt; t <= plan.endAt; t += 1 / 30) {
            const at = plan.room!(t);
            assert.ok(insideBox(room.free, at.x, at.z, length * 0.29), "off its floor");
            assert.ok(Math.hypot(at.x - before.x, at.z - before.z) < 0.1, "a jump");
            before = at;
        }
        const end = plan.room!(plan.endAt);
        const day = real(plan.endAt);
        assert.ok(Math.hypot(end.x - day.x, end.z - day.z) < 0.04);
        assert.ok(Math.abs(Math.atan2(Math.sin(end.yaw - day.yaw), Math.cos(end.yaw - day.yaw))) < 0.02);
    }
    assert.ok(came >= 12, `only ${came} of 24 came in`);
});
