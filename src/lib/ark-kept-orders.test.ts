/**
 * Orders for kept animals (switch `ark_kept_orders`; the server's claim says `kept`): acted inside their real walls, or
 * said not shown; without the claim's keys, exactly as before. Pens of the made-up island: a zoo enclosure (pen 7) and a
 * paddock (pen 100).
 */
import test from "node:test";
import assert from "node:assert/strict";

import {nothingShows} from "@/ark-control/order-seen";
import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import {AUTO_JOIN_S, joinOffset, joinSeconds} from "@/ark-scene/control/scene-watch";
import {townKeptPlace} from "@/ark-control/kept-place";
import type {KeptPlace} from "@/ark-control/kept-orders";
import {MemoryStore} from "@/ark-control/memory-store";
import type {OrderClaim, OrderPlan} from "@/ark-control/order-plans";
import {Room, type KeptAnimal} from "@/ark-control/room";
import type {Terrain} from "@/ark-control/terrain";
import {readOrderClaims} from "../../ark-control/store-pg";
import {FakeClock, FakeEngine, GridTerrain, TEST_KEY, settle} from "@/lib/ark-control-fixtures";

const ID = "00000000-0000-4000-8000-0000000000c1";
const USER = "00000000-0000-4000-8000-00000000000a";

const plan = (p: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, ...p}) as OrderPlan;

type Kind = {slug: string; area: "zoo" | "farm" | "house"; enclosure: string | null; at: {x: number; z: number}; box: [number, number, number, number]};
const ZOO: Kind = {slug: "meerkat", area: "zoo", enclosure: "big_cat-1", at: {x: -7.5, z: 32.5}, box: [-10, -5, 30, 35]};
const FARM: Kind = {slug: "domestic-chicken", area: "farm", enclosure: null, at: {x: 17.5, z: -45.5}, box: [15, 20, -48, -43]};
const HOUSE: Kind = {slug: "domestic-cat", area: "house", enclosure: null, at: {x: -40, z: -40}, box: [-43, -37, -43, -37]};

function world(k: Kind) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    store.addAnimal({id: ID, slug: k.slug, zone: "grassland", area: k.area, island: "wild", enclosure: k.enclosure, owners: [USER]});
    const asked: KeptAnimal[] = [];
    const log: string[] = [];
    const keptPlace = (_t: Terrain, a: KeptAnimal): KeptPlace => {
        asked.push(a);
        const [x0, x1, z0, z1] = k.box;
        return {x: k.at.x, y: 0.5, z: k.at.z, reach: 8, bound: "fenced", keep: (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1};
    };
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine: new FakeEngine(store), now: clock.now, epochBase: clock.ms - 5000, orders: true, keptPlace, log: (l) => log.push(l)});
    const poses: Array<{x: number; z: number}> = [];
    const r = room as unknown as {takePose: (s: unknown, w: {x: number; z: number}, now: number, c: unknown) => boolean};
    const orig = r.takePose.bind(room);
    r.takePose = (s, w, now, c) => {
        const ok = orig(s, w, now, c);
        if (ok) poses.push({x: w.x, z: w.z});
        return ok;
    };
    const order = (p: OrderPlan, keys: Partial<OrderClaim> = {kept: true, reportUnshown: true, askedMs: clock.ms}) =>
        store.ordersWaiting.push({orderId: "9001", userId: USER, animalId: ID, island: "wild", decision: "accept", layer: "scene", plan: p, ...keys});
    const launch = async () => {
        clock.advance(AUTOPILOT_POLL_MS);
        room.tick();
        await settle(20);
    };
    const run = async () => {
        for (let i = 0; i < 1200 && room.sessionCount() > 0; i++) {
            clock.advance(100);
            room.tick();
            await settle(1);
        }
    };
    return {store, room, asked, poses, log, order, launch, run};
}

const within = (k: Kind, p: {x: number; z: number}) => p.x >= k.box[0] && p.x <= k.box[1] && p.z >= k.box[2] && p.z <= k.box[3];

for (const [name, k] of [["zoo", ZOO], ["farm", FARM], ["house", HOUSE]] as const) {
    test(`a ${name} animal spins where it is, inside its walls`, async () => {
        const w = world(k);
        w.order(plan({kind: "routine", act: "spin"}));
        await w.launch();
        assert.equal(w.room.sessionCount(), 1);
        await w.run();
        assert.ok(w.poses.length > 5);
        assert.ok(w.poses.every((p) => within(k, p)));
        assert.deepEqual(w.store.ordersUnshown, []);
        assert.ok(w.log.some((l) => /^order-timing id=9001 claim_ms=\d+ open_ms=\d+ visible_ms=\d+$/.test(l)), w.log.join("\n"));
    });

    test(`a ${name} animal told to explore walks, and never past its walls`, async () => {
        const w = world(k);
        w.order(plan({kind: "goto", act: "explore"}));
        await w.launch();
        await w.run();
        assert.ok(w.poses.every((p) => within(k, p)), JSON.stringify(w.poses.filter((p) => !within(k, p)).slice(0, 3)));
        assert.ok(Math.max(...w.poses.map((p) => Math.hypot(p.x - k.at.x, p.z - k.at.z))) > 0.5);
    });

    test(`a ${name} animal with no water inside is not walked to any: said not shown`, async () => {
        const w = world(k);
        w.order(plan({kind: "goto", act: "go_to", place: "water"}));
        await w.launch();
        assert.equal(w.room.sessionCount(), 0);
        assert.deepEqual(w.store.ordersUnshown, ["9001"]);
    });
}

test("without the claim's keys a kept animal is skipped and nothing is said, as before", async () => {
    const w = world(ZOO);
    w.order(plan({kind: "routine", act: "spin"}), {});
    await w.launch();
    assert.equal(w.room.sessionCount(), 0);
    assert.deepEqual(w.asked, []);
    assert.deepEqual(w.store.ordersUnshown, []);
    assert.ok(!w.log.some((l) => l.startsWith("order-timing")));
});

test("the claim's keys are read only when the server sends them", () => {
    const row = {order_id: 5, user_id: USER, animal_id: ID, island: "town", nonce: ID, slot: 1, slot_rank: 0, species_profile_id: null, decision: "accept", layer: "scene", plan: {kind: "routine", act: "spin", asked: 1, count: 1, give_up_at: null}};
    const [off] = readOrderClaims([row]);
    assert.ok(off && !("kept" in off) && !("reportUnshown" in off) && !("askedMs" in off));
    const [on] = readOrderClaims([{...row, kept: true, report_unshown: true, asked_ms: 1766470000000, origin: "arrived", container: "house-3#0"}]);
    assert.deepEqual([on.kept, on.reportUnshown, on.askedMs, on.origin, on.container], [true, true, 1766470000000, "arrived", "house-3#0"]);
});

test("the town's placement holds a house, a farm and a tank animal where the page draws them", () => {
    const town = {island: "town"} as Terrain;
    const base = {zone: "grassland" as const, enclosure: null, speciesProfileId: null, slot: 0, slotRank: 0};
    for (const [slug, area] of [["domestic-cat", "house"], ["domestic-chicken", "farm"], ["goldfish", "house"]] as const) {
        const place = townKeptPlace(town, {...base, id: ID, slug, area});
        assert.ok(place, slug);
        assert.ok(place.keep(place.x, place.z), `${slug} ${place.bound}`);
        assert.ok(!place.keep(place.x + 60, place.z + 60), slug);
    }
    assert.equal(townKeptPlace(town, {...base, id: ID, slug: "goldfish", area: "house"})!.bound, "display");
    assert.equal(townKeptPlace({island: "wild"} as Terrain, {...base, id: ID, slug: "domestic-cat", area: "house"}), null);
});

test("the quick join keeps a whole turn: the offset eases away on top of the room's pose", () => {
    const off = {x: 1, z: 0, yaw: 0.5};
    assert.deepEqual(joinOffset(off, {x: 0, z: 0, yaw: 0}, 0), {x: 1, z: 0, yaw: 0.5});
    assert.equal(joinOffset(off, {x: 0, z: 0, yaw: 6.2}, 1).yaw, 6.2);
    assert.ok(joinOffset(off, {x: 0, z: 0, yaw: 6.2}, 0.5).yaw > 6.2);
    assert.equal(joinSeconds({q: 1}, 0), 0.2);
    assert.equal(joinSeconds(null, 0), AUTO_JOIN_S);
});

test("an act its rig has no clip for, done where it stands, is not shown; a walk, a turn, a jump or a clip is", () => {
    const hold = (act: string) => ({do: "hold" as const, s: 8, reps: 1, beat: "acts" as const, act});
    // (A look out turns the head of any rig, told to sleep any body takes its sleep posture: drawn without a clip.)
    assert.equal(nothingShows("meerkat", [hold("look_out")]), false);
    assert.equal(nothingShows("meerkat", [hold("wag_tail")]), true);
    assert.equal(nothingShows("meerkat", [hold("sleep")]), false);
    assert.equal(nothingShows("domestic-cat", [hold("stretch_yawn")]), false);
    assert.equal(nothingShows("meerkat", [{do: "spin", turns: 1, dir: 1, rate: 3, amount: 1, beat: "spin"}]), false);
    assert.equal(nothingShows("meerkat", [{do: "jump", beat: "jump"} as never, hold("roll")]), false);
    assert.equal(nothingShows("meerkat", [hold("stay")]), false);
    // (A kind in no list has no clips to show, nor a head to turn.)
    assert.equal(nothingShows("a-kind-not-listed", [hold("roll")]), true);
    assert.equal(nothingShows("a-kind-not-listed", [hold("look_out")]), true);
    // (Seen in the real scene: a puffin's graze added after loading, a heron's drink as its graze, a fox's posed lie.)
    assert.equal(nothingShows("atlantic-puffin", [hold("eat")]), false);
    assert.equal(nothingShows("grey-heron", [hold("drink")]), false);
    assert.equal(nothingShows("arctic-fox", [hold("sleep")]), false);
    // (26 Dec 2026, a gecko told to roll over: it lay down, its film said "I did it". What stands around an act is not the act: the lying
    // down after a roll or a yawn, a bird preening on dry ground for a bath, the look round before a pounce.)
    for (const [slug, act] of [["common-house-gecko", "roll"], ["african-bush-elephant", "roll"], ["aardvark", "stretch_yawn"], ["american-robin", "bathe"], ["american-robin", "roll"], ["abyssinian-cat", "pounce"], ["agile-wallaby", "groom_self"]]) {
        assert.equal(nothingShows(slug, [hold(act)]), true, `${slug}: ${act}`);
    }
    for (const [slug, act] of [["common-raccoon", "roll"], ["domestic-dog", "roll"], ["domestic-dog", "stretch_yawn"], ["domestic-cat", "pounce"], ["american-robin", "preen_stretch"]]) {
        assert.equal(nothingShows(slug, [hold(act)]), false, `${slug}: ${act}`);
    }
});
