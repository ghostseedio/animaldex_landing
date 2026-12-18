/**
 * Animal Bond, lane bond-live: with autopilot off (the default), ark-control's protocol frames are byte-identical to
 * origin/main bba3d4ca6. The digest below was recorded by running this exact scenario on origin/main before any
 * autopilot code existed. The scenario has a watcher and a controller: control, 40 poses walking north, ticks with
 * heartbeats, a release. It hashes every frame both sockets got, text and binary.
 *
 * The same scenario runs three ways, all of which must match the recorded digest:
 * - no `autopilot` option (production today);
 * - the option present but the store's claim answering nothing (the DB flag `ark_intent_autopilot` off);
 * - the option present with no claim method on the store.
 * Orders (lane orders-scene) adds the same three for the room's `orders` switch and the DB flag `ark_orders`.
 * Order replays (lane R1) adds two with the recorder attached (`ARK_CONTROL_ORDER_REPLAYS=1`): it only observes, so the
 * frames are the same whether the DB flag `ark_order_replays` is off or on, and a human's session is never recorded.
 * Session ids and resume tokens are random, so they are replaced by placeholders before hashing.
 */

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {homeRadius, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {encodePose, type StartPose} from "@/ark-control/protocol";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {OrderRecorder} from "@/ark-control/order-recorder";
import {ANIMAL_FOX, FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";

/** Recorded on origin/main bba3d4ca6 (no autopilot code). */
const MAIN_DIGEST = "db8813ef8bdebdae0ad961035b2b59bce3bd5ef16ccfc303ef789ccb97af1343";

const homeOf = (facts: AnimalFacts, a: Abilities) => ({x: -10, z: -30, r: homeRadius(a)});
const EPOCH_BASE = new FakeClock().ms - 5000;
const START: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};

function join(room: Room, link: FakeLink) {
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: room.island, tier: "high", client: "web", appVersion: "3.4.0"}));
    return id;
}

export async function scenarioDigest(extra: (store: MemoryStore) => Partial<RoomOptions>): Promise<string> {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.addAnimal({id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    const engine = new FakeEngine(store);
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, ...extra(store)});
    const watcher = new FakeLink();
    join(room, watcher);
    room.message(watcher.clientId!, JSON.stringify({t: "view", x: -10, z: -30, r: 200}));
    const driver = new FakeLink();
    const id = join(room, driver);
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(room, id, driver, minted.ok ? minted.ticket : "", START);
    let z = START.z;
    for (let i = 1; i <= 40; i++) {
        clock.advance(100);
        z += 0.1;
        room.message(id, encodePose({x: START.x, y: 0.5, z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 1, seq: i, t: clock.ms - EPOCH_BASE, flags: 0}, 0.01));
        room.tick();
        await settle(2);
    }
    for (let i = 0; i < 120; i++) {
        clock.advance(100);
        room.tick();
        await settle(1);
    }
    room.message(id, JSON.stringify({t: "release"}));
    await settle(10);
    clock.advance(100);
    room.tick();
    await settle(5);
    // (The scenario really steered: control-ok, the watcher told joined and left, snapshots both ways, a heartbeat.)
    assert.equal(driver.all("control-ok").length, 1);
    assert.equal(watcher.all("joined").length, 1);
    assert.equal(watcher.all("left").length, 1);
    assert.ok(watcher.binaries.length > 50 && driver.binaries.length > 50);
    const h = createHash("sha256");
    const norm = (m: Record<string, unknown>) => JSON.stringify(m).replace(/"sessionId":"[^"]+"/g, '"sessionId":"S"').replace(/"resumeToken":"[^"]+"/g, '"resumeToken":"T"');
    for (const link of [watcher, driver]) {
        h.update("texts:");
        for (const m of link.texts) h.update(norm(m) + "\n");
        h.update("binaries:");
        for (const b of link.binaries) h.update(Buffer.from(b).toString("hex") + "\n");
    }
    return h.digest("hex");
}

test("autopilot off: frames are byte-identical to origin/main (no option)", async () => {
    const digest = await scenarioDigest(() => ({}));
    assert.equal(digest, MAIN_DIGEST);
});

test("autopilot off: frames are byte-identical with the room's autopilot on but the DB flag off (the claim answers nothing)", async () => {
    const digest = await scenarioDigest((store) => {
        store.autopilotOn = false;
        return {autopilot: true};
    });
    assert.equal(digest, MAIN_DIGEST);
});

test("autopilot off: frames are byte-identical with the room's autopilot on and a store with no claim (an older store)", async () => {
    const digest = await scenarioDigest((store) => {
        (store as unknown as {autopilotClaim?: unknown}).autopilotClaim = undefined;
        return {autopilot: true, autopilotOpen: () => true};
    });
    assert.equal(digest, MAIN_DIGEST);
});

// Orders (lane orders-scene): the same scenario, the same digest, with the room's orders switch on but nothing to act.

test("orders off: frames are byte-identical with the room's orders on but the DB flag ark_orders off (the claim answers nothing)", async () => {
    const digest = await scenarioDigest((store) => {
        store.ordersOn = false;
        return {orders: true};
    });
    assert.equal(digest, MAIN_DIGEST);
});

test("orders off: frames are byte-identical with the room's orders on and a store with no order claim (an older store)", async () => {
    const digest = await scenarioDigest((store) => {
        (store as unknown as {orderClaim?: unknown}).orderClaim = undefined;
        return {orders: true, autopilotOpen: () => true};
    });
    assert.equal(digest, MAIN_DIGEST);
});

test("orders off: frames are byte-identical with autopilot and orders both on and both flags off", async () => {
    const digest = await scenarioDigest((store) => {
        store.autopilotOn = false;
        store.ordersOn = false;
        return {autopilot: true, orders: true, autopilotOpen: () => true};
    });
    assert.equal(digest, MAIN_DIGEST);
});

// Order replays (lane R1): the recorder attached (the server's ARK_CONTROL_ORDER_REPLAYS=1), the same digest.

test("replays off: frames are byte-identical with an order recorder attached, orders on and ark_orders off (the database answers off)", async () => {
    let calls = 0;
    const recorder = new OrderRecorder({island: "wild", sink: {orderResult: async () => (calls++, {ok: false, code: "off"})}});
    const digest = await scenarioDigest((store) => {
        store.ordersOn = false;
        return {orders: true, autopilotOpen: () => true, orderRecorder: recorder};
    });
    assert.equal(digest, MAIN_DIGEST);
    assert.equal(recorder.counters.recorded, 0, "nothing recorded: no order session");
    assert.equal(calls, 0, "no database call");
});

test("replays: frames are byte-identical with a recorder that writes attached while a person steers (a human's session is never recorded)", async () => {
    let calls = 0;
    const recorder = new OrderRecorder({island: "wild", sink: {orderResult: async () => (calls++, {ok: true, outcome: "done", replay: "ready"})}});
    const digest = await scenarioDigest(() => ({orderRecorder: recorder}));
    assert.equal(digest, MAIN_DIGEST);
    assert.equal(recorder.counters.recorded, 0);
    assert.equal(calls, 0);
});
