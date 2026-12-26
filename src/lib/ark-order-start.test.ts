/**
 * No order ends without a word (26 December 2026: "need to make this 100% robust"). The live room gave up on 763 of 14,304 orders the
 * chat had offered, and nobody was told: the animal was in a tank or on the lake's bed, lived free in town with no home in the atlas, had
 * an enclosure opened after the room's map was made, or its person or the engine was busy for a moment. Each of these begins now, where
 * the animal is drawn, or is said not shown with its reason in the log. (All animals on the Ark at once: ~/AnimalDex-work/kept-acts/drive.)
 *
 * The made-up island is `GridTerrain`: a lake round (−20, −20), 8 m wide each way and 2 m deep; the zoo's one pen, 7, at x ∈ [−10, −5),
 * z ∈ [30, 35).
 */
import assert from "node:assert/strict";
import test from "node:test";

import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import type {KeptPlace} from "@/ark-control/kept-orders";
import {MemoryStore} from "@/ark-control/memory-store";
import {bedGround, inTank, livesOnBed, penGround, tankGround, tankMargin} from "@/ark-control/order-ground";
import type {OrderPlan} from "@/ark-control/order-plans";
import {ORDER_AGAIN_MOST, ORDER_AGAIN_MS, Room, type RoomOptions} from "@/ark-control/room";
import {abilitiesOf} from "@/ark-control/species";
import {CELL, WATER_KIND} from "@/ark-control/terrain";
import type {Accepted} from "@/ark-control/validate";
import {TankIndex, type WaterTank} from "@/ark-control/water-tanks";
import {FakeClock, FakeEngine, GridTerrain, settle, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";

const ID = "00000000-0000-4000-8000-0000000000d7";
const LAKE = {x: -20, z: -20};
const goTo = (act: string, place?: string): OrderPlan => ({kind: "goto", act, asked: 1, count: 1, give_up_at: null, engine: false, ...(place ? {place: place as OrderPlan["place"]} : {})});

/** A hall with one tank in it, over dry floor. */
const TANK: WaterTank = {id: "tank-1", x: 20.5, z: 5.5, rot: 0.4, hw: 2, hd: 1.2, floor: 0.9, top: 2.3, salt: true};
class Hall extends GridTerrain {
    readonly tanks = new TankIndex([TANK]);
}

type World = {slug: string; plan: OrderPlan; terrain?: GridTerrain; area?: "house" | "farm" | "zoo"; enclosure?: string; kept?: KeptPlace; home?: {x: number; z: number}; free?: RoomOptions["freePlace"]; engine?: (e: FakeEngine, clock: FakeClock) => void};

function world(o: World) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    store.addAnimal({id: ID, slug: o.slug, zone: "grassland", area: o.area ?? null, island: "wild", enclosure: o.enclosure ?? null, owners: [USER_A]});
    const engine = new FakeEngine(store);
    o.engine?.(engine, clock);
    const log: string[] = [];
    const room = new Room({
        island: "wild", terrain: o.terrain ?? new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: clock.ms - 5000,
        homeOf: () => ({...(o.home ?? {x: 45, z: 45}), r: 0.01}), orders: true, log: (l) => log.push(l),
        ...(o.kept ? {keptPlace: () => o.kept as KeptPlace} : {}), ...(o.free ? {freePlace: o.free} : {})
    });
    const poses: Accepted[] = [];
    const r = room as unknown as {takePose: (s: {motion: {last: Accepted}}, w: unknown, now: number, c: unknown) => boolean};
    const orig = r.takePose.bind(room);
    r.takePose = (s, w, now, c) => {
        const ok = orig(s, w, now, c);
        if (ok) poses.push({...s.motion.last});
        return ok;
    };
    const order = (id = "7001") => store.ordersWaiting.push({orderId: id, userId: USER_A, animalId: ID, island: "wild", decision: "accept", layer: "scene", plan: o.plan, askedMs: clock.ms, reportUnshown: true, ...(o.area ? {kept: true as const} : {})});
    const pass = async (seconds: number, until: () => boolean = () => false) => {
        for (let i = 0; i < seconds * 10 && !until(); i++) {
            clock.advance(100);
            room.tick();
            await settle(2);
        }
    };
    return {clock, store, room, poses, log, order, pass};
}

/** One order, from its claim to its end. */
async function acted(o: World) {
    const w = world(o);
    w.order();
    w.clock.advance(AUTOPILOT_POLL_MS);
    w.room.tick();
    await settle(20);
    assert.equal(w.room.sessionCount(), 1, `it begins: ${w.log.join(" | ")}`);
    await w.pass(190, () => w.room.sessionCount() === 0);
    assert.equal(w.room.sessionCount(), 0, "it ends");
    assert.deepEqual(w.store.ordersUnshown, [], w.log.join(" | "));
    assert.ok(w.poses.length > 5, "and is seen");
    return w;
}
const moved = (poses: Accepted[]) => Math.max(...poses.map((p) => Math.hypot(p.x - poses[0].x, p.z - poses[0].z)));

test("in a tank: a fish swims in its water, a crab goes about on its bed, and neither leaves the glass", async () => {
    const terrain = new Hall("wild");
    for (const [slug, mode] of [["clown-triggerfish", "swim"], ["goldfish", "swim"], ["brown-crab", "ground"]] as const) {
        const a = abilitiesOf(slug);
        const {poses} = await acted({slug, plan: goTo("come", "me"), terrain, area: "house", kept: {x: TANK.x + 0.5, y: TANK.floor, z: TANK.z, reach: 3, bound: "display", keep: (x, z) => TankIndex.inside(TANK, x, z)}});
        assert.ok(poses.every((p) => p.mode === mode), `${slug}: ${[...new Set(poses.map((p) => p.mode))].join()}`);
        assert.ok(poses.every((p) => TankIndex.inside(TANK, p.x, p.z) && p.y >= TANK.floor - 0.05 && p.y <= TANK.top), `${slug} stays in its tank`);
        assert.ok(moved(poses) > Math.min(0.1, a.D), `${slug} goes ${moved(poses).toFixed(2)} m`);
    }
});

test("on the lake's bed: a sea star creeps there, under water it can neither wade nor swim", async () => {
    const a = abilitiesOf("blue-linckia-sea-star");
    assert.ok(livesOnBed(a, 2) && !livesOnBed(a, 0) && !livesOnBed(abilitiesOf("mallard"), 2) && !livesOnBed(abilitiesOf("clown-triggerfish"), 2));
    const {poses} = await acted({slug: "blue-linckia-sea-star", plan: goTo("come", "me"), home: LAKE, free: () => ({...LAKE, y: -2})});
    assert.ok(poses.every((p) => p.mode === "ground" && Math.abs(p.y + 2) < 0.1), "on the bed");
});

test("free in town with no home in the atlas: found where the page draws it", async () => {
    let asked = 0;
    const {poses} = await acted({slug: "mallard", plan: goTo("come", "me"), free: (_t, k) => (asked++, assert.equal(k.slug, "mallard"), {...LAKE, y: 0.3})});
    assert.equal(asked, 1);
    assert.ok(Math.hypot(poses[0].x - LAKE.x, poses[0].z - LAKE.z) < 1, "on the lake it is drawn on, not in its zone's middle");
});

test("a water strider runs on the water's skin", async () => {
    const {poses} = await acted({slug: "water-strider", plan: goTo("come", "me"), free: () => ({...LAKE, y: 0})});
    assert.ok(poses.every((p) => p.mode === "paddle"), [...new Set(poses.map((p) => p.mode))].join());
});

test("a home it can't be at itself: the nearest spot it can", async () => {
    // (In the lake's middle, for a fox: its bank is 8 m off.)
    const {poses} = await acted({slug: "red-fox", plan: goTo("come", "me"), free: () => ({x: -20, z: -13.5, y: 0.5})});
    assert.ok(Math.hypot(poses[0].x + 20, poses[0].z + 13.5) < 7 && poses[0].mode === "ground");
});

test("a zoo enclosure opened after the room's map was made: as far as its fence, on bare floor", async () => {
    // (No pen of that name on this ground; its plot stands where the wall is.)
    const box = {x0: -3, x1: 4, z0: 0, z1: 6};
    const keep = (x: number, z: number) => x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1;
    const {poses} = await acted({slug: "jaguar", plan: goTo("come", "me"), area: "zoo", enclosure: "big_cats-1", kept: {x: 0.5, y: 0.5, z: 3, reach: 6, bound: "fenced", keep}});
    assert.ok(poses.every((p) => keep(p.x, p.z)), "inside its fence");
    assert.ok(moved(poses) > 0.5, `it goes ${moved(poses).toFixed(2)} m, where the old map has a wall`);
});

test("the engine between two steps: the order waits a moment and begins", async () => {
    let asks = 0;
    const w = world({slug: "red-fox", plan: goTo("come", "me"), home: {x: -10, z: -30}, engine: (e) => {
        const yes = e.check;
        Object.defineProperty(e, "check", {get: () => (++asks <= 3 ? {ok: false, code: "not_now"} : yes)});
    }});
    w.order();
    w.clock.advance(AUTOPILOT_POLL_MS);
    w.room.tick();
    await settle(20);
    assert.equal(w.room.sessionCount(), 0);
    assert.deepEqual(w.store.ordersUnshown, [], "not given up");
    await w.pass(12, () => w.room.sessionCount() > 0);
    assert.equal(w.room.sessionCount(), 1, w.log.join(" | "));
    assert.equal(asks, 4);
});

test("the engine never says yes: tried for less than a ticket's two minutes, then said not shown, with its reason", async () => {
    assert.ok(ORDER_AGAIN_MS * ORDER_AGAIN_MOST < 110_000);
    const w = world({slug: "red-fox", plan: goTo("come", "me"), home: {x: -10, z: -30}, engine: (e) => { e.check = {ok: false, code: "not_now"} as FakeEngine["check"]; }});
    w.order();
    await w.pass(110, () => w.store.ordersUnshown.length > 0);
    assert.deepEqual(w.store.ordersUnshown, ["7001"]);
    assert.ok(w.log.some((l) => l.includes("7001") && l.includes("not_now")), w.log.join(" | "));
    await w.pass(20);
    assert.deepEqual(w.store.ordersUnshown, ["7001"], "said once");
});

test("a newer order to the same animal takes the place of one still waiting for its moment", async () => {
    let no = true;
    const w = world({slug: "red-fox", plan: goTo("come", "me"), home: {x: -10, z: -30}, engine: (e) => {
        const yes = e.check;
        Object.defineProperty(e, "check", {get: () => (no ? {ok: false, code: "not_now"} : yes)});
    }});
    w.order("7001");
    await w.pass(8);
    no = false;
    w.order("7002");
    await w.pass(8, () => w.room.sessionCount() > 0);
    const acting = Array.from((w.room as unknown as {sessions: Map<string, {auto?: {order?: {id?: string}}}>}).sessions.values());
    assert.equal(acting.length, 1);
    await w.pass(190, () => w.room.sessionCount() === 0);
    assert.ok(w.store.ordersUnshown.length <= 1 && !w.store.ordersUnshown.includes("7002"), JSON.stringify(w.store.ordersUnshown));
});

test("an order's own grounds: water to a swimmer, floor to a crawler, a wall past them", () => {
    const base = new Hall("wild");
    const wet = tankGround(base, TANK, true, 0.1, 5), dry = tankGround(base, TANK, false, 0.1, null);
    const mid = wet.cell(TANK.x, TANK.z)!, bed = dry.cell(TANK.x, TANK.z)!, out = wet.cell(TANK.x + 3, TANK.z)!;
    assert.ok(mid.depth === TANK.top - TANK.floor && mid.water === WATER_KIND.SALT && mid.pen === 5 && mid.flags & CELL.WATER);
    assert.ok(bed.depth === 0 && bed.flags & CELL.WALK && !(bed.flags & CELL.WATER) && bed.height === TANK.floor);
    assert.ok(out.flags & CELL.BLOCKED);
    const at = inTank(TANK, TANK.x + 9, TANK.z + 9, 0.2);
    assert.ok(TankIndex.inside(TANK, at.x, at.z, 0.19));
    // (A body wider than its tank still has a point to be at.)
    assert.ok(tankMargin(TANK, 5) < Math.min(TANK.hw, TANK.hd));
    const lake = bedGround(base);
    assert.ok(lake.cell(LAKE.x, LAKE.z)!.flags & CELL.WALK && lake.cell(LAKE.x, LAKE.z)!.depth === 0 && lake.cell(-10, -30)!.flags & CELL.BLOCKED);
    const pen = penGround(base, (x) => x > -2 && x < 2, 3);
    assert.ok(pen.cell(0.5, 0)!.flags & CELL.WALK && !(pen.cell(0.5, 0)!.flags & CELL.BLOCKED) && pen.cell(0.5, 0)!.pen === 3 && pen.cell(3, 0)!.flags & CELL.BLOCKED);
});
