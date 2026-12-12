/**
 * Animal Bond live autopilot (lane bond-live step 3): server-driven sessions for physical-goal intents, through the
 * room's own start, mover and validator. The test island is `GridTerrain` (a fresh lake round (−20, −20), radius 8; a
 * wall at x ∈ [0, 1), z ∈ [−10, 10); a tree at (5.5, −19.5)).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {AUTOPILOT_LABEL, homeRadius, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {AUTO_DT, AUTOPILOT_MAX_PER_ROOM, AUTOPILOT_POLL_MS, autoInput, autopilotGoal, nestKindOf, nestTarget, newPlan, standable} from "@/ark-control/autopilot";
import type {AutopilotIntent} from "@/ark-control/autopilot-intents";
import {startMover, stepMover} from "@/ark-control/movement";
import {decodeBinary, type StartPose} from "@/ark-control/protocol";
import {DAY_LIMIT_S} from "@/ark-control/session";
import {abilitiesOf} from "@/ark-control/species";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {ANIMAL_FOX, ANIMAL_FOX2, FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";

const HOME = {x: -10, z: -30};
const homeOf = (facts: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});
const EPOCH_BASE = new FakeClock().ms - 5000;
const INTENT_1 = "00000000-0000-4000-8000-0000000001a1";
const INTENT_2 = "00000000-0000-4000-8000-0000000001a2";
const ANIMAL_DEER = "00000000-0000-4000-8000-0000000000d1";

function world(extra: Partial<RoomOptions> = {}) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.autopilotOn = true;
    store.addAnimal({id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    store.addAnimal({id: ANIMAL_FOX2, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A, USER_B]});
    const engine = new FakeEngine(store);
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, autopilot: true, ...extra});
    return {clock, store, engine, room};
}

function watch(room: Room) {
    const link = new FakeLink();
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: room.island, tier: "high", client: "web", appVersion: "3.4.0"}));
    room.message(id, JSON.stringify({t: "view", x: -10, z: -30, r: 200}));
    return link;
}

/** Ticks until the room has polled and started what is waiting. */
async function launch(room: Room, clock: FakeClock) {
    clock.advance(AUTOPILOT_POLL_MS);
    room.tick();
    await settle(20);
}

async function run(room: Room, clock: FakeClock, seconds: number, until?: () => boolean) {
    for (let i = 0; i < seconds * 10; i++) {
        clock.advance(100);
        room.tick();
        await settle(1);
        if (until?.()) return;
    }
}

const want = (store: MemoryStore, intent: AutopilotIntent, animalId = ANIMAL_FOX, intentId = INTENT_1, userId = USER_A) => store.autopilotWaiting.push({intentId, intent, userId, animalId, island: "wild"});

const autoSession = (store: MemoryStore) => Array.from(store.sessions.values()).find((s) => s.autopilot);

function poses(link: FakeLink) {
    return link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d): d is Extract<ReturnType<typeof decodeBinary>, {type: "snapshot"}> => d?.type === "snapshot").flatMap((s) => s.snapshot.entities);
}

// MARK: Goals

const FOX_A = abilitiesOf("red-fox");
const FOX_F: AnimalFacts = {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null, enclosure: null, pen: null};

test("autopilot goals: water's edge by the lake, cover by the tree, its den for rest and its group; nothing it cannot stand on", () => {
    const terrain = new GridTerrain("wild");
    const g = (intent: AutopilotIntent, from = HOME) => autopilotGoal(intent, {terrain, a: FOX_A, facts: FOX_F, from, home: {...HOME, r: 20}});
    const water = g("go_to_water")!;
    assert.ok(water, "a shore");
    const d = Math.hypot(water.x + 20, water.z + 20);
    assert.ok(d >= 7 && d <= 9.6, `by the lake's edge (${d})`);
    assert.ok(standable(FOX_A, FOX_F, terrain.cell(water.x, water.z)), "on dry ground");
    const hide = g("hide", {x: 3, z: -19})!;
    assert.ok(Math.hypot(hide.x - 5.5, hide.z + 19.5) < 3, "among the tree's climbable cells");
    assert.deepEqual([g("rest")!.x, g("rest")!.z], [HOME.x, HOME.z]);
    assert.equal(g("join_group")!.intent, "join_group");
    assert.deepEqual([g("build_nest")!.x, g("build_nest")!.z], [HOME.x, HOME.z], "a fox dens: its earth at home (step 5)");
    assert.equal(autopilotGoal("go_to_water", {terrain, a: abilitiesOf("atlantic-salmon"), facts: {...FOX_F, slug: "atlantic-salmon"}, from: {x: 40, z: 0}, home: {x: 40, z: 0, r: 20}}), null, "a swimmer: no autopilot");
});

test("autopilot build_nest (step 5): from species data, a nesting kind to its nest site, a denning kind to its den, others none", () => {
    const terrain = new GridTerrain("wild");
    const kind = (slug: string) => nestKindOf(abilitiesOf(slug), {...FOX_F, slug});
    const goal = (slug: string, home: {x: number; z: number}) => autopilotGoal("build_nest", {terrain, a: abilitiesOf(slug), facts: {...FOX_F, slug}, from: home, home: {...home, r: 20}});
    // (Species data: the scene's nest profiles for birds, the behaviour profile's den or burrow roost for the rest.)
    assert.deepEqual(kind("grey-heron"), {kind: "nest", site: "tree_top"});
    assert.deepEqual(kind("mute-swan"), {kind: "nest", site: "water_margin"});
    assert.deepEqual(kind("mallard"), {kind: "nest", site: "ground"});
    assert.deepEqual(kind("red-fox"), {kind: "den"});
    assert.deepEqual(kind("european-rabbit"), {kind: "den"});
    assert.equal(kind("red-deer"), null, "neither nests nor dens");
    // A heron's tree nest: the nearest covered ground near its home, at the tree's foot.
    const heron = goal("grey-heron", {x: 12, z: -24})!;
    assert.ok(heron, "a heron walks to its tree");
    assert.ok(Math.hypot(heron.x - 5.5, heron.z + 19.5) < 3, `under the tree (${heron.x}, ${heron.z})`);
    // A swan's nest at the water's margin: beside the lake, on dry ground.
    const swan = goal("mute-swan", HOME)!;
    assert.ok(swan, "a swan walks to the margin");
    const d = Math.hypot(swan.x + 20, swan.z + 20);
    assert.ok(d >= 7 && d <= 9.6, `at the lake's margin (${d})`);
    assert.ok(standable(abilitiesOf("mute-swan"), {...FOX_F, slug: "mute-swan"}, terrain.cell(swan.x, swan.z)));
    // A mallard's ground nest, a fox's earth: home.
    assert.deepEqual([goal("mallard", HOME)!.x, goal("mallard", HOME)!.z], [HOME.x, HOME.z]);
    assert.equal(goal("red-deer", HOME), null, "no nest, no den: no session");
    // (Deterministic, and a site handed in by the caller wins.)
    assert.deepEqual(goal("grey-heron", {x: 12, z: -24}), heron);
    const handed = autopilotGoal("build_nest", {terrain, a: FOX_A, facts: FOX_F, from: HOME, home: {...HOME, r: 20}, nest: {x: -30, z: -40}})!;
    assert.deepEqual([handed.x, handed.z], [-30, -40]);
    assert.equal(nestTarget({terrain, a: abilitiesOf("red-deer"), facts: {...FOX_F, slug: "red-deer"}, from: HOME, home: {...HOME, r: 20}}), null);
});

test("autopilot session: build_nest walks a fox to its den and releases it there; a deer's build_nest starts nothing", async () => {
    const {clock, store, room} = world({autopilotHome: () => ({x: 10, z: -40})});
    want(store, "build_nest");
    await launch(room, clock);
    assert.equal(room.sessionCount(), 1);
    await run(room, clock, 120, () => room.sessionCount() === 0);
    await settle(10);
    const rest = store.rests.get(ANIMAL_FOX)!;
    assert.ok(Math.hypot(rest.x - HOME.x, rest.z - HOME.z) < 2.5, `at its den (${rest.x}, ${rest.z})`);

    const deer = world();
    deer.store.addAnimal({id: ANIMAL_DEER, slug: "red-deer", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_B]});
    want(deer.store, "build_nest", ANIMAL_DEER, INTENT_2, USER_B);
    await launch(deer.room, deer.clock);
    assert.equal(deer.room.sessionCount(), 0);
});

test("autopilot planner: deterministic (the same walk twice), and it reaches the water round the room's own rules", () => {
    const terrain = new GridTerrain("wild");
    const walk = () => {
        const start: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};
        const goal = autopilotGoal("go_to_water", {terrain, a: FOX_A, facts: FOX_F, from: start, home: {...HOME, r: 20}})!;
        const ctx = {a: FOX_A, facts: FOX_F, terrain, sig: null};
        let mover = startMover(start, ctx);
        let plan = newPlan(goal, start);
        const trace: string[] = [];
        for (let i = 0; i < 1800 && plan.phase !== "done"; i++) {
            const step = autoInput(plan, mover, mover.blocked !== null);
            plan = step.plan;
            mover = stepMover(mover, step.input, AUTO_DT, ctx);
            trace.push(`${mover.x.toFixed(3)},${mover.z.toFixed(3)},${mover.yaw.toFixed(4)}`);
        }
        return {trace, plan};
    };
    const a = walk();
    const b = walk();
    assert.deepEqual(a.trace, b.trace);
    assert.equal(a.plan.outcome, "arrived");
    assert.equal(a.plan.phase, "done");
});

test("autopilot planner: walled off, it detours round the wall rather than through it, and gives up if it cannot", () => {
    const terrain = new GridTerrain("wild");
    const start: StartPose = {x: -3, y: 0.5, z: 0, yaw: Math.PI / 2, mode: "ground"};
    const goal = {intent: "rest" as const, x: 5, z: 0, r: 1.5};
    const ctx = {a: FOX_A, facts: FOX_F, terrain, sig: null};
    let mover = startMover(start, ctx);
    let plan = newPlan(goal, start);
    for (let i = 0; i < 1800 && plan.phase !== "done"; i++) {
        const step = autoInput(plan, mover, mover.blocked !== null);
        plan = step.plan;
        mover = stepMover(mover, step.input, AUTO_DT, ctx);
        assert.ok(!(mover.x >= 0 && mover.x < 1 && mover.z >= -10 && mover.z < 10), `never inside the wall (${mover.x}, ${mover.z})`);
    }
    assert.ok(plan.outcome === "arrived" || plan.outcome === "stuck", String(plan.outcome));
    const boxed = newPlan({intent: "rest", x: 0, z: 0, r: 1}, {x: 10, z: 10});
    let p = boxed;
    for (let i = 0; i < 400; i++) p = autoInput(p, {x: 10, z: 10}, true).plan;
    assert.equal(p.outcome, "stuck", "no progress for AUTOPILOT_STUCK_S: it gives up where it is");
});

// MARK: Sessions

test("autopilot session: claimed, started through the store with the claim's ticket, walked to the water and released there", async () => {
    const {clock, store, room} = world();
    const watcher = watch(room);
    want(store, "go_to_water");
    await launch(room, clock);
    assert.equal(room.sessionCount(), 1);
    const s = autoSession(store)!;
    assert.ok(s, "a store session from the claim's ticket");
    assert.deepEqual(s.autopilot, {intentId: INTENT_1});
    assert.equal(s.client, null);
    await run(room, clock, 120, () => room.sessionCount() === 0);
    await settle(10);
    assert.equal(room.sessionCount(), 0, "released at the goal");
    assert.equal(store.sessions.get(s.id)!.reason, "player");
    const rest = store.rests.get(ANIMAL_FOX)!;
    assert.ok(Math.abs(Math.hypot(rest.x + 20, rest.z + 20) - 8) < 2.5, `kept by the water (${rest.x}, ${rest.z})`);
    assert.equal(watcher.all("joined").length, 1);
    assert.equal(watcher.all("left").length, 1);
    const seen = poses(watcher);
    assert.ok(seen.length > 20, "viewers saw it walk live");
    // (Viewers' poses: a smooth walk toward the water, no jump between snapshots, ending where it was kept.)
    for (let i = 1; i < seen.length; i++) assert.ok(Math.hypot(seen[i].x - seen[i - 1].x, seen[i].z - seen[i - 1].z) < 1.5, `no jump at snapshot ${i}`);
    const last = seen[seen.length - 1];
    assert.ok(Math.hypot(last.x - rest.x, last.z - rest.z) < 1, "the last pose seen is where it rests");
    assert.ok(Math.hypot(last.x + 20, last.z + 20) < Math.hypot(seen[0].x + 20, seen[0].z + 20), "it ended nearer the water than it began");
});

test("autopilot session: every pose goes through the room's validator (counted), and none came from a socket", async () => {
    const {clock, store, room} = world();
    want(store, "go_to_water");
    await launch(room, clock);
    const before = {...room.counters};
    await run(room, clock, 120, () => room.sessionCount() === 0);
    const posesIn = room.counters.posesIn - before.posesIn;
    const checked = room.counters.accepted - before.accepted + (room.counters.corrections - before.corrections);
    assert.ok(posesIn > 50);
    assert.ok(checked >= posesIn - 2 && checked <= posesIn, `checked ${checked} of ${posesIn}`);
    assert.equal(room.counters.bytesIn, before.bytesIn, "no client frames");
});

test("autopilot presence: the anonymous label and the intent's goal, never the owner's name, even after heartbeats", async () => {
    const {clock, store, room} = world();
    store.presence.set(USER_A, {label: "@alice", named: true});
    const watcher = watch(room);
    want(store, "go_to_water");
    await launch(room, clock);
    await run(room, clock, 25);
    const joined = watcher.last("joined")!;
    assert.equal(joined.label, AUTOPILOT_LABEL);
    assert.equal(joined.named, false);
    assert.equal(joined.goal, "go_to_water");
    assert.equal(watcher.all("presence").length, 0, "the heartbeat's named label is ignored");
    assert.ok(!JSON.stringify(watcher.texts).includes("alice"));
    assert.ok(!JSON.stringify(watcher.texts).includes(USER_A), "no user id on the wire");
});

test("autopilot takeover: the owner's ticket for the same animal ends the autopilot (replaced) and control starts", async () => {
    const {clock, store, room} = world();
    want(store, "go_to_water", ANIMAL_FOX2);
    await launch(room, clock);
    const auto = autoSession(store)!;
    const link = new FakeLink();
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const minted = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY);
    assert.ok(minted.ok, "a human ticket while the autopilot holds the lock");
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.equal(link.all("control-ok").length, 1, JSON.stringify(link.texts));
    assert.equal(store.sessions.get(auto.id)!.reason, "replaced");
    assert.equal(room.sessionCount(), 1);
    assert.equal(room.sessionFor(ANIMAL_FOX2)?.auto, undefined);
});

test("autopilot takeover: the owner steering ANOTHER animal ends their autopilot; a co-owner's ticket takes over too", async () => {
    const {clock, store, room} = world();
    want(store, "go_to_water", ANIMAL_FOX);
    await launch(room, clock);
    const first = autoSession(store)!;
    const link = new FakeLink();
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const minted = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.equal(link.all("control-ok").length, 1);
    assert.equal(store.sessions.get(first.id)!.reason, "replaced");

    const w2 = world();
    want(w2.store, "go_to_water", ANIMAL_FOX2, INTENT_2, USER_A);
    await launch(w2.room, w2.clock);
    const auto2 = autoSession(w2.store)!;
    const l2 = new FakeLink();
    const id2 = w2.room.connect(l2);
    l2.room = w2.room;
    l2.clientId = id2;
    w2.room.message(id2, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const m2 = await w2.store.mint(USER_B, ANIMAL_FOX2, "wild", TEST_KEY);
    assert.ok(m2.ok);
    await sendControl(w2.room, id2, l2, m2.ok ? m2.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.equal(l2.all("control-ok").length, 1);
    assert.equal(w2.store.sessions.get(auto2.id)!.reason, "replaced");
});

test("autopilot limits: its time counts in the animal's day; none starts past the day's limit, and one ends at it", async () => {
    const {clock, store, room} = world();
    want(store, "go_to_water");
    await launch(room, clock);
    await run(room, clock, 120, () => room.sessionCount() === 0);
    assert.ok(store.quota(USER_A, ANIMAL_FOX).dayUsed > 3, "the autopilot's seconds are the animal's day's");

    const full = world();
    full.store.sessions.set("00000000-0000-4000-8000-00000000d1d1", {id: "00000000-0000-4000-8000-00000000d1d1", userId: USER_A, animalId: ANIMAL_FOX, island: "wild", startedAt: full.clock.ms - DAY_LIMIT_S * 1000 - 1000, endedAt: full.clock.ms, reason: "player", stats: null, client: "web", appVersion: null});
    want(full.store, "go_to_water");
    await launch(full.room, full.clock);
    assert.equal(full.room.sessionCount(), 0, "the claim refuses an animal at its day's limit");

    const near = world();
    near.store.sessions.set("00000000-0000-4000-8000-00000000d1d2", {id: "00000000-0000-4000-8000-00000000d1d2", userId: USER_A, animalId: ANIMAL_FOX, island: "wild", startedAt: near.clock.ms - (DAY_LIMIT_S - 8) * 1000, endedAt: near.clock.ms - 1, reason: "player", stats: null, client: "web", appVersion: null});
    want(near.store, "go_to_water");
    await launch(near.room, near.clock);
    assert.equal(near.room.sessionCount(), 1);
    const s = autoSession(near.store)!;
    await run(near.room, near.clock, 20, () => near.room.sessionCount() === 0);
    await settle(10);
    assert.equal(near.store.sessions.get(s.id)!.reason, "daily_limit");
});

test("autopilot: rest where it already is (its den) starts no session: nothing to walk", async () => {
    const {clock, store, room} = world();
    want(store, "rest");
    await launch(room, clock);
    assert.equal(room.sessionCount(), 0);
});

test("autopilot bounds: off unless the room's switch and the store's flag are both on; paused by the egress gate; capped per room", async () => {
    const off = world({autopilot: false});
    want(off.store, "go_to_water");
    await launch(off.room, off.clock);
    assert.equal(off.room.sessionCount(), 0);
    assert.equal(off.store.autopilotWaiting.length, 1, "never even asked");

    const flagOff = world();
    flagOff.store.autopilotOn = false;
    want(flagOff.store, "go_to_water");
    await launch(flagOff.room, flagOff.clock);
    assert.equal(flagOff.room.sessionCount(), 0);

    let open = false;
    const gated = world({autopilotOpen: () => open});
    want(gated.store, "go_to_water");
    await launch(gated.room, gated.clock);
    assert.equal(gated.room.sessionCount(), 0);
    open = true;
    await launch(gated.room, gated.clock);
    assert.equal(gated.room.sessionCount(), 1);

    const small = world({maxControllers: 2});
    want(small.store, "go_to_water");
    await launch(small.room, small.clock);
    assert.equal(small.room.sessionCount(), 1, "80 % of 2 is 1");
    assert.ok(AUTOPILOT_MAX_PER_ROOM <= 20);
});

test("autopilot: no act is ever put for it (the act gate's check 6 stays strict)", async () => {
    const {clock, store, engine, room} = world();
    want(store, "go_to_water");
    await launch(room, clock);
    await run(room, clock, 120, () => room.sessionCount() === 0);
    const acts = engine.calls.filter((c) => c.endpoint !== "session-check");
    assert.deepEqual(acts, []);
    assert.equal(engine.of("session-check").length, 1);
});

test("autopilot void: the engine voids its intent mid-walk; it stops where it is and settles, then is let go there (no snap)", async () => {
    // (It starts ~25 m from any water (the lake round (−20, −20), the sea past x 30), so the walk outlasts the void's beat.)
    const {clock, store, room} = world({autopilotHome: () => ({x: 5, z: -45})});
    const watcher = watch(room);
    room.message(watcher.clientId!, JSON.stringify({t: "view", x: 20, z: -25, r: 200}));
    want(store, "go_to_water");
    await launch(room, clock);
    assert.equal(room.sessionCount(), 1);
    const s = autoSession(store)!;
    await run(room, clock, 2);
    store.autopilotVoided.add(INTENT_1);
    const voidedAt = clock.ms;
    await run(room, clock, 40, () => room.sessionCount() === 0);
    await settle(10);
    assert.equal(room.sessionCount(), 0, "released after the void");
    assert.ok(clock.ms - voidedAt <= 16_000, "within a heartbeat and the settle, not at the goal");
    assert.equal(store.sessions.get(s.id)!.reason, "player");
    const rest = store.rests.get(ANIMAL_FOX)!;
    assert.ok(Math.hypot(rest.x + 20, rest.z + 20) > 15 && rest.x < 25, `let go where it gave up, short of any water (${rest.x}, ${rest.z})`);
    assert.ok(Math.hypot(rest.x - 5, rest.z + 45) > 1, "it had set off before the void");
    const seen = poses(watcher);
    assert.ok(seen.length > 20);
    for (let i = 1; i < seen.length; i++) assert.ok(Math.hypot(seen[i].x - seen[i - 1].x, seen[i].z - seen[i - 1].z) < 1.5, `no snap at snapshot ${i}`);
    const last = seen[seen.length - 1];
    assert.ok(Math.hypot(last.x - rest.x, last.z - rest.z) < 1, "kept where it was last seen");
});
