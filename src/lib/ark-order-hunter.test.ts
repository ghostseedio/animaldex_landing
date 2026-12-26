/**
 * The hunter in an order's film (owner 2026-12-26: "it shows the predator in the video, so 'run away' actually shows the animal running away
 * from it"): where it starts, how it comes, that it is never drawn with a catch the engine didn't record, that an order without a danger is
 * what it always was, and that the film keeps both in one picture.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import {HUNTER_FAR_L, hunterGap, hunterHow, hunterStart, hunterWay, huntsOnTheWing, type HunterHow} from "@/ark-control/order-hunter";
import {orderScript, type OrderClaim, type OrderClaimHunter, type OrderPlan} from "@/ark-control/order-plans";
import {decodeReplay, OrderRecorder, packReplay, readReplayFile, REPLAY_MAX_BYTES, replayPoseAt, type OrderResult, type ReplayFile, type ReplaySink} from "@/ark-control/order-recorder";
import {restingY, type AnimalFacts} from "@/ark-control/rules";
import {abilitiesOf, type Abilities} from "@/ark-control/species";
import {HUNT_LENS, HUNT_NEAR, huntAngles, huntAway, huntAzimuth, huntClear, huntCover, huntDistance, huntEye, huntFrame, huntMoment, type HuntPoint, huntPolar, huntTogether, huntView} from "@/ark-scene/replay-order/hunt-camera";
import {turningMoment} from "@/ark-scene/replay-order/frame";
import {drawnPoseAt, labelsOf, planOrderReplay} from "@/ark-scene/replay-order/plan";
import {FakeClock, FakeEngine, GridTerrain, settle, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";
import {replayFacts} from "@/lib/ark-order-replay-ids";
import {readClaimHunter} from "../../ark-control/store-pg";

const ZEBRA = "00000000-0000-4000-8000-0000000000a8";
const RABBIT = "00000000-0000-4000-8000-0000000000ab";
const PIGEON = "00000000-0000-4000-8000-0000000000ac";
const HUNTER = "00000000-0000-4000-8000-0000000000fe";
const SLUGS: Record<string, string> = {[ZEBRA]: "plains-zebra", [RABBIT]: "european-rabbit", [PIGEON]: "common-wood-pigeon"};
const HOME = {x: -10, z: -30};
const homeOf = (_: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});

const plan = (over: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, engine: true, ...over});
const FLEE = plan({kind: "goto", act: "flee", place: "cover"});
const HIDE = plan({kind: "goto", act: "hide", place: "cover"});
const FIGHT = plan({kind: "display", act: "fight", engine: false});
const claimed = (slug: string, d: number, side: number): OrderClaimHunter => ({animalId: HUNTER, slug, zone: "grassland", slot: 1, slotRank: 0, speciesProfileId: null, d, x: HOME.x + Math.sin(side) * d, z: HOME.z + Math.cos(side) * d}) as OrderClaimHunter;

type Made = {file: ReplayFile; bytes: Uint8Array; result: OrderResult};
/** One order through the real room and recorder; with or without its hunter. */
async function film(animal: string, p: OrderPlan, hunter?: OrderClaimHunter): Promise<Made> {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    store.addAnimal({id: animal, slug: SLUGS[animal], zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    const made: Made[] = [];
    const sink: ReplaySink = {orderResult: async () => ({ok: true, outcome: "done", replay: "ready"}), liveBeat: async () => ({ok: true})};
    const terrain = new GridTerrain("wild");
    const rec = new OrderRecorder({island: "wild", sink, terrain, onWritten: (w) => w.file && w.packed && made.push({file: w.file, bytes: w.packed.bytes, result: w.result})});
    const room = new Room({island: "wild", terrain, ticketKey: TEST_KEY, store, engine: new FakeEngine(store), now: clock.now, epochBase: clock.ms - 5000, homeOf, orders: true, orderRecorder: rec});
    store.ordersWaiting.push({orderId: "900", userId: USER_A, animalId: animal, island: "wild", decision: "accept", layer: p.engine ? "engine" : "scene", plan: p, ...(hunter ? {hunter} : {})} as Omit<OrderClaim, "nonce" | "slot" | "slotRank" | "speciesProfileId">);
    clock.advance(AUTOPILOT_POLL_MS);
    room.tick();
    await settle(20);
    for (let i = 0; i < 900 && !made.length; i++) {
        clock.advance(100);
        room.tick();
        await settle(1);
    }
    for (let i = 0; i < 400 && !made.length; i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(made.length, "a film was written");
    return made[0];
}
const gaps = (file: ReplayFile) => {
    const d = decodeReplay(file)!;
    return d.hunterPoses!.map((h) => {
        const p = replayPoseAt(d.poses, h.t)!;
        return {t: h.t, m: Math.hypot(p.x - h.x, p.z - h.z), all: Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z), h, p};
    });
};

test("a flight with a lion behind it: the zebra runs away from it, far enough to be seen, the lion comes after it and never reaches it", async () => {
    const side = 0.9;
    const {file, bytes} = await film(ZEBRA, FLEE, claimed("african-lion", 14, side));
    assert.ok(file.hunter && file.hunter.animal === HUNTER && file.hunter.slug === "african-lion" && file.hunter.d === 14 && file.hunter.how === "chase");
    assert.ok(bytes.length < 4096 && bytes.length <= REPLAY_MAX_BYTES, `${bytes.length} bytes`);
    const g = gaps(file);
    assert.ok(Math.abs(g[0].m - 14) < 1.5, `it starts where the engine measured it: ${g[0].m.toFixed(1)} m`);
    const from = Math.atan2(g[0].h.x - g[0].p.x, g[0].h.z - g[0].p.z);
    assert.ok(Math.abs(Math.atan2(Math.sin(from - side), Math.cos(from - side))) < 0.3, "and on that side");
    const first = g[0].p, last = g[g.length - 1].p;
    assert.ok(Math.hypot(last.x - first.x, last.z - first.z) > 12, "the zebra got away from there");
    assert.ok(Math.hypot(last.x - g[0].h.x, last.z - g[0].h.z) > g[0].m, "away from its hunter, not toward it");
    assert.ok(Math.max(...decodeReplay(file)!.poses.map((p) => p.speed)) > 3, "at a run");
    const least = hunterGap(abilitiesOf("african-lion"), abilitiesOf("plains-zebra"));
    assert.ok(Math.min(...g.map((x) => x.all)) >= least * 0.85, `never on it: ${Math.min(...g.map((x) => x.all)).toFixed(2)} of ${least.toFixed(2)} m`);
    assert.ok(Math.min(...g.map((x) => x.m)) < 9, "but close behind it");
    assert.ok(g[g.length - 1].m > Math.min(...g.map((x) => x.m)), "and it falls behind");
});

test("a small animal and a bird: the rabbit runs, the pigeon takes to its wings, both away from what hunts them", async () => {
    const rabbit = await film(RABBIT, FLEE, claimed("red-fox", 9, -1.2));
    const r = gaps(rabbit.file);
    assert.ok(Math.hypot(r.at(-1)!.p.x - r[0].h.x, r.at(-1)!.p.z - r[0].h.z) > r[0].m);
    assert.ok(Math.min(...r.map((x) => x.all)) >= hunterGap(abilitiesOf("red-fox"), abilitiesOf("european-rabbit")) * 0.85);
    const pigeon = await film(PIGEON, FLEE, claimed("red-tailed-hawk", 12, Math.PI));
    const p = gaps(pigeon.file);
    assert.ok(decodeReplay(pigeon.file)!.poses.some((x) => x.mode === "air"), "on the wing");
    assert.ok(p.every((x) => x.h.mode === "air"), "the hawk too");
    assert.ok(Math.min(...p.map((x) => x.all)) >= hunterGap(abilitiesOf("red-tailed-hawk"), abilitiesOf("common-wood-pigeon")) * 0.8, "never through it");
});

test("hiding: its hunter comes, looks for it and passes on, and never stands on its cover; a threat: they stand off", async () => {
    const hide = await film(RABBIT, HIDE, claimed("red-fox", 11, 0.4));
    assert.equal(hide.file.hunter!.how, "search");
    const h = gaps(hide.file);
    assert.ok(Math.min(...h.map((x) => x.m)) > 1.5, "not found");
    assert.ok(Math.min(...h.map((x) => x.m)) < h[0].m, "it came nearer");
    assert.ok(hide.file.t1 - hide.file.t0 < 25_000, "no long walk to a far bush");
    const fight = await film(ZEBRA, FIGHT, claimed("african-lion", 12, 2.2));
    assert.equal(fight.file.hunter!.how, "face");
    const f = gaps(fight.file);
    assert.ok(Math.min(...f.map((x) => x.m)) >= hunterGap(abilitiesOf("african-lion"), abilitiesOf("plains-zebra")) * 0.85);
    const at = f.at(-1)!;
    const facing = Math.atan2(at.h.x - at.p.x, at.h.z - at.p.z) - at.p.yaw;
    assert.ok(Math.abs(Math.atan2(Math.sin(facing), Math.cos(facing))) < 0.7, "the zebra faces it");
});

test("no danger in the claim: nobody is invented, the script is word for word the one without, and so is the file", async () => {
    const calm = await film(ZEBRA, FLEE);
    assert.equal("hunter" in calm.file, false);
    assert.equal("hunterPoses" in decodeReplay(calm.file)!, false);
    const p = planOrderReplay(decodeReplay(calm.file)!);
    assert.equal(p.hunter, undefined);
    assert.deepEqual(p.drawn.map((x) => x.id), [ZEBRA]);
    const terrain = new GridTerrain("wild");
    const a = abilitiesOf("plains-zebra");
    const g = {terrain, a, facts: {id: ZEBRA, slug: "plains-zebra", zone: "grassland" as const, area: null, enclosure: null, pen: null}, from: {x: HOME.x, y: 0.5, z: HOME.z, mode: "ground" as const}, home: {...HOME, r: homeRadius(a)}, slug: "plains-zebra", orderId: "900", decision: "accept" as const, yaw: 0, shows: () => true};
    assert.deepEqual(orderScript(FLEE, g as never), orderScript(FLEE, {...g, hunter: null} as never));
});

test("a catch is only shown where the engine ended it with one: then it is on the animal, else never", () => {
    const terrain = new GridTerrain("wild");
    const prey = abilitiesOf("plains-zebra");
    const y = restingY(prey, "ground", terrain.cell(-10, -30)!, 0.5, 0.5);
    const trail = Array.from({length: 80}, (_, n) => ({t: n * 100, x: -10 + Math.max(0, n - 10) * 0.35, y, z: -30, mode: "ground" as const}));
    const start = hunterStart(terrain, HOME, prey, claimed("african-lion", 10, -Math.PI / 2), "7")!;
    const way = (reason: "caught" | "player") => hunterWay({terrain, hunter: start, how: "chase", prey, trail, end: 7900, reason: reason as never});
    const near = (w: ReturnType<typeof way>) => w.map((h) => {
        const p = trail[Math.min(trail.length - 1, Math.round(h.t / 100))];
        return Math.hypot(p.x - h.x, p.z - h.z);
    });
    const least = hunterGap(abilitiesOf("african-lion"), prey);
    assert.ok(near(way("caught")).at(-1)! < least, "caught: it is there at the end");
    assert.ok(Math.min(...near(way("player"))) >= least * 0.85, "not caught: it never is");
    assert.deepEqual(way("player"), way("player"), "the same danger gives the same way");
});

test("where it starts: the engine's side and distance; a tiny one nearer on the same side; nowhere without a kind", () => {
    const terrain = new GridTerrain("wild");
    const zebra = abilitiesOf("plains-zebra"), rabbit = abilitiesOf("european-rabbit");
    const lion = hunterStart(terrain, HOME, zebra, claimed("african-lion", 16, 0.5), "1")!;
    assert.ok(Math.abs(Math.hypot(lion.x - HOME.x, lion.z - HOME.z) - 16) < 1.5);
    const far = hunterStart(terrain, HOME, rabbit, claimed("least-weasel", 16, 0.5), "1");
    if (far) assert.ok(Math.hypot(far.x - HOME.x, far.z - HOME.z) <= Math.max(abilitiesOf("least-weasel").D * HUNTER_FAR_L, 5) + 1.5);
    assert.equal(hunterStart(terrain, HOME, zebra, {...claimed("african-lion", 16, 0.5), slug: null} as never, "1"), null);
    // (No place given: on a side of its own, the same for the same order.)
    const lost = {...claimed("african-lion", 12, 0), x: null, z: null};
    assert.deepEqual(hunterStart(terrain, HOME, zebra, lost, "44"), hunterStart(terrain, HOME, zebra, lost, "44"));
    assert.deepEqual([hunterHow(FLEE), hunterHow(HIDE), hunterHow(FIGHT)], ["chase", "search", "face"] satisfies HunterHow[]);
    assert.equal(huntsOnTheWing(abilitiesOf("red-tailed-hawk")), true);
    assert.equal(huntsOnTheWing(abilitiesOf("african-lion")), false);
});

test("the claim's hunter is read like its target, with the engine's distance and place; a bad one is none; its id goes to the roster", async () => {
    const row = {animal_id: HUNTER, species_profile_id: "p", slot: 3, slot_rank: 0, zone: "grassland", slug: "red-fox", d: 12.4, x: 3, z: -8};
    const h = readClaimHunter(row);
    assert.ok(h && h.animalId === HUNTER && h.slug === "red-fox" && h.d === 12.4 && h.x === 3 && h.z === -8);
    assert.equal(readClaimHunter(null), null);
    assert.equal(readClaimHunter({...row, animal_id: "x"}), null);
    assert.deepEqual([readClaimHunter({...row, d: -1, x: "3", z: 1e9})!].map((x) => [x.d, x.x, x.z]), [[null, null, null]]);
    const {file} = await film(ZEBRA, FLEE, claimed("african-lion", 14, 0.9));
    const pack = await packReplay(file);
    assert.deepEqual(replayFacts(Buffer.from(pack.bytes).toString("base64"), pack.sha256).ids, [ZEBRA, HUNTER]);
});

test("the film's plan: the hunter is drawn, named as the predator, and the film's picture is where the two are nearest", async () => {
    const {file} = await film(ZEBRA, FLEE, claimed("african-lion", 14, 0.9));
    const pack = await packReplay(file);
    const read = await readReplayFile(pack.bytes, pack.sha256);
    assert.ok(read.ok);
    const p = planOrderReplay(read.replay);
    assert.equal(p.drawn[1]?.id, HUNTER);
    assert.equal(p.hunter?.hunts, true);
    assert.equal(labelsOf(p).get(HUNTER)?.rel, "predator");
    const at = huntMoment(p)!;
    assert.equal(turningMoment(p, null), at);
    const gap = (t: number) => { const a = drawnPoseAt(p, p.subject, t)!, b = drawnPoseAt(p, p.hunter!, t)!; return Math.hypot(a.x - b.x, a.z - b.z); };
    assert.ok(gap(at) < gap(0) && drawnPoseAt(p, p.subject, at)!.speed > 1, "while it runs");
    assert.equal(huntMoment({...p, hunter: undefined}), null);
});

const DEG = Math.PI / 180;
type Body = {D: number; height: number};
/** The picture the camera gives: where a body's feet and head are in it (-1 to 1 across and up), and the share of its height that body has. */
function shot(P: HuntPoint, H: HuntPoint, a: Body, b: Body, height: (x: number, z: number) => number, aspect = 0.8) {
    const ground = {floor: height, soil: height};
    const angle = huntAngles()[0], d = huntAway(angle, P, H, a, b, ground, aspect).distance;
    const eye = huntEye(P, d, huntPolar(angle, P, H, d), huntAzimuth(angle, P, H, d, a, b), ground);
    const f = huntFrame(eye, P, H, a, b, huntTogether(P, H), aspect), v = huntView(P, eye, P.y - a.height / 2, f), half = Math.tan((f.lens * DEG) / 2);
    const at = {x: (v.target.x - eye.x) / v.distance, y: (v.target.y - eye.y) / v.distance, z: (v.target.z - eye.z) / v.distance}, flat = Math.hypot(at.x, at.z);
    const put = (p: HuntPoint) => {
        const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, deep = x * at.x + y * at.y + z * at.z, fore = (x * at.x + z * at.z) / flat;
        return {x: (z * at.x - x * at.z) / flat / deep / half / aspect, y: (y * flat - fore * at.y) / deep / half};
    };
    const body = (p: HuntPoint, s: Body) => {
        const foot = put({...p, y: p.y - s.height / 2}), head = put({...p, y: p.y + s.height / 2});
        return {foot, head, tall: (head.y - foot.y) / 2, inside: Math.abs(foot.x) < 0.95 && Math.abs(head.x) < 0.95 && head.y < 0.95 && foot.y > -0.55};
    };
    return {eye, d, lens: f.lens, prey: body(P, a), hunter: body(H, b)};
}

test("the camera: both are whole in the picture while the hunter is within its 20 m, the animal clear of the bar at its foot", async () => {
    for (const [animal, p, h] of [[ZEBRA, FLEE, claimed("african-lion", 14, 0.9)], [RABBIT, FLEE, claimed("red-fox", 9, -1.2)], [PIGEON, FLEE, claimed("red-tailed-hawk", 12, Math.PI)]] as const) {
        const {file} = await film(animal, p, h);
        const pl = planOrderReplay(decodeReplay(file)!);
        const terrain = new GridTerrain("wild");
        const ground = (x: number, z: number) => terrain.height(x, z);
        const a = abilitiesOf(pl.subject.slug), b = abilitiesOf(pl.hunter!.slug);
        for (let t = 0; t <= pl.duration; t += 250) {
            const s = drawnPoseAt(pl, pl.subject, t)!, k = drawnPoseAt(pl, pl.hunter!, t)!;
            const P = {x: s.x, y: s.y + a.height / 2, z: s.z}, H = {x: k.x, y: k.y + b.height / 2, z: k.z};
            const v = shot(P, H, a, b, ground), who = `${pl.subject.slug} at ${t}`;
            assert.ok(v.eye.y >= ground(v.eye.x, v.eye.z) + 0.05, "over the ground");
            assert.ok(v.prey.inside, `${who}: the animal`);
            if (Math.hypot(P.x - H.x, P.y - H.y, P.z - H.z) <= HUNT_NEAR) assert.ok(v.hunter.inside, `${who}: its hunter`);
        }
    }
});

test("the camera: sizes and distance alone decide, and the smaller one can still be made out", () => {
    const flat = () => 0, on = (x: number, b: Body): HuntPoint => ({x, y: b.height / 2, z: 0});
    const bodies: Record<string, Body> = {fly: {D: 0.018, height: 0.012}, toad: {D: 0.09, height: 0.075}, duck: {D: 0.42, height: 0.38}, zebra: {D: 2.3, height: 1.4}, otter: {D: 0.9, height: 0.34}, heron: {D: 0.84, height: 1.07}, lion: {D: 1.9, height: 1.1}};
    for (const [prey, hunter, metres, least] of [["duck", "otter", 20, 0.05], ["duck", "otter", 8, 0.08], ["toad", "heron", 16, 0.09], ["toad", "heron", 3, 0.1], ["fly", "heron", 10, 0.04], ["fly", "heron", 3, 0.03], ["zebra", "lion", 18, 0.09], ["zebra", "lion", 5, 0.12]] as const) {
        const a = bodies[prey], b = bodies[hunter], v = shot(on(0, a), on(metres, b), a, b, flat), who = `${prey} before ${hunter} at ${metres} m`;
        assert.ok(v.prey.inside && v.hunter.inside, `${who}: both in it`);
        assert.ok(Math.min(v.prey.tall, v.hunter.tall) >= least, `${who}: the smaller one ${(Math.min(v.prey.tall, v.hunter.tall) * 100).toFixed(1)}% of the picture's height`);
        assert.ok(v.prey.tall < 0.4, `${who}: the animal doesn't fill it`);
    }
    // Under the sea with a fish: the camera is under it too, over its floor, and level with it.
    for (const angle of huntAngles("sea")) {
        const eye = huntEye({x: 0, y: -0.2, z: 0}, 1.4, huntPolar(angle, {x: 0, y: -0.2, z: 0}, {x: 7, y: 0.1, z: 0}, 1.4), 0.4, {floor: () => -4, soil: () => -4}, angle.dive);
        assert.ok(eye.y < -0.1 && eye.y > -0.5);
        assert.ok(huntEye({x: 0, y: -0.5, z: 0}, 1.4, 1.6, 0.4, {floor: () => -0.9, soil: () => -0.9}, true).y > -0.4, "clear of its floor");
    }
    // Low in the grass a hunter far off is not made out, over it it is; one overhead is from anywhere.
    const land = {floor: flat, soil: flat}, low = {x: 0, y: 0.1, z: 0}, knee = {x: 0, y: 0.4, z: 0};
    assert.ok(huntClear(low, {x: 12, y: 0.5, z: 0}, 1, land) < 0.25 && huntClear(knee, {x: 12, y: 0.5, z: 0}, 1, land) === 1 && huntClear(low, {x: 1, y: 6, z: 0}, 1, land) > 0.9);
    // So a toad and a heron 14 m off are looked at from over the grass.
    assert.ok(shot(on(0, {D: 0.12, height: 0.08}), on(14, {D: 1, height: 1}), {D: 0.12, height: 0.08}, {D: 1, height: 1}, flat).eye.y > 0.25);
    // The leaves dissolve past the animal toward its hunter: the bush it hides in, never as far as the hunter itself.
    assert.equal(huntCover({x: 0, y: 0, z: 0}, {x: 10, y: 0, z: 0}), 1.5);
    assert.ok(Math.abs(huntCover({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0.8}) - 0.4) < 1e-9);
    // On its way up over its hunter it has more room over its head than on the ground: it is always a little ahead of the camera.
    const up = shot({x: 0, y: 3, z: 0}, on(6, bodies.otter), bodies.duck, bodies.otter, flat);
    assert.ok(up.prey.inside && up.hunter.inside && up.prey.head.y < 0.66, `room over it: ${up.prey.head.y.toFixed(2)}`);
    // Its hunter lost: the animal alone, from as near as ever, in the middle, never through a long lens.
    const {duck, otter} = bodies, far = shot(on(0, duck), on(45, otter), duck, otter, flat);
    assert.equal(far.d, huntDistance(duck.D, otter.D));
    assert.ok(far.prey.inside && Math.abs(far.prey.foot.x) < 0.02 && far.lens >= 15 && far.lens <= HUNT_LENS);
    // On the way from the one to the other nothing jumps.
    let was: ReturnType<typeof shot> | null = null;
    for (let m = 17; m <= 30; m += 0.25) {
        const v = shot(on(0, duck), on(m, otter), duck, otter, flat);
        assert.ok(v.prey.inside, `the duck at ${m} m`);
        if (was && m > 20.5) assert.ok(Math.abs(Math.log(v.d / was.d)) < 0.35 && Math.abs(Math.log(v.lens / was.lens)) < 0.35, `no jump at ${m} m`);
        was = v;
    }
});
