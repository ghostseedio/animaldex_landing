/**
 * Orders, lane orders-scene (~/AnimalDex-work/animal-commands/DESIGN.md §7): the Will engine's decision acted out on the
 * Ark as an autopilot session (`order-plans.ts`), through the room's own start, mover and validator, seen by every
 * viewer. The test island is `GridTerrain` (a lake round (−20, −20), radius 8; a wall at x ∈ [0, 1), z ∈ [−10, 10); a
 * tree at (5.5, −19.5)).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {AUTOPILOT_LABEL, homeRadius, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {AUTO_DT, AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import {startMover, stepMover} from "@/ark-control/movement";
import {decodeBinary, parseServerText, type StartPose} from "@/ark-control/protocol";
import {DAY_LIMIT_S} from "@/ark-control/session";
import {abilitiesOf} from "@/ark-control/species";
import {newMotion, validatePose} from "@/ark-control/validate";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {
    ALARM_CALL_S,
    beatOf,
    newOrderRun,
    orderClipsAt,
    orderInput,
    orderLeanAt,
    orderScript,
    readOrderPlan,
    readOrderWire,
    voidOrder,
    wireOrder,
    type OrderClaim,
    type OrderDecision,
    type OrderPlan,
    type OrderRun,
    type OrderWire
} from "@/ark-control/order-plans";
import {readOrderClaims} from "../../ark-control/store-pg";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";

const HOME = {x: -10, z: -30};
const homeOf = (facts: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});
const EPOCH_BASE = new FakeClock().ms - 5000;
const OTTER = "00000000-0000-4000-8000-0000000000a7";
const ZEBRA = "00000000-0000-4000-8000-0000000000a8";
const ORANG = "00000000-0000-4000-8000-0000000000a9";
const FOX = "00000000-0000-4000-8000-0000000000aa";

// MARK: Plans (lane will's shapes, as the §12 acceptance tests decide them)

const plan = (over: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, engine: false, ...over});
const OTTER_SPIN_10 = plan({kind: "routine", act: "spin", asked: 10, count: 10});
const ZEBRA_SPIN_10 = plan({kind: "routine", act: "spin", asked: 10, count: 5, give_up_at: 5, beat: "dizzy"});
const ZEBRA_ALARM = plan({kind: "alarm", act: "warn_group", beat: "alarm_call", engine: true});
const ORANG_REFUSE = plan({kind: "none", act: "fight", count: 0, beat: "look_at_owner", target: "brown-bear"});

const terrain = new GridTerrain("wild");
const factsOf = (slug: string): AnimalFacts => ({id: "x", slug, zone: "grassland", area: null, enclosure: null, pen: null});
const START: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};

/** A plan run through the page's mover, every pose through `validatePose` as the room checks a client's. */
function drive(slug: string, p: OrderPlan, decision: OrderDecision = "accept", orderId = "4242", start: StartPose = START) {
    const a = abilitiesOf(slug);
    const facts = factsOf(slug);
    const steps = orderScript(p, {terrain, a, facts, from: start, home: {...HOME, r: 20}, slug, orderId, decision, yaw: start.yaw});
    assert.ok(steps, `${slug} ${p.kind}: a script`);
    const ctx = {a, facts, terrain, sig: null};
    let mover = startMover(start, ctx);
    const motion = newMotion({x: start.x, y: start.y, z: start.z, yaw: start.yaw, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0}, 0);
    let run: OrderRun = newOrderRun(orderId, p, steps!, start);
    const trace: string[] = [];
    const beats: string[] = [];
    let rejected = 0;
    let poses = 0;
    for (let i = 1; i < 3000 && run.phase !== "done"; i++) {
        const step = orderInput(run, motion.last, mover.blocked !== null);
        run = step.run;
        if (run.changed) beats.push(beatOf(run).beat);
        const next = stepMover(mover, step.input, AUTO_DT, ctx);
        const t = i * 100;
        // (validatePose mutates the motion record on an accept, as the room's.)
        const verdict = validatePose(motion, {...next, seq: i & 0xffff, t, flags: 0}, t, {a, facts, terrain, sig: null});
        poses++;
        if (verdict.kind === "accept") {
            mover = next;
        } else if (verdict.kind === "reject") {
            rejected++;
            mover = startMover({x: motion.last.x, y: motion.last.y, z: motion.last.z, yaw: motion.last.yaw, mode: motion.last.mode}, ctx);
        }
        trace.push(`${mover.x.toFixed(3)},${mover.z.toFixed(3)},${mover.yaw.toFixed(4)},${mover.clip}`);
    }
    return {run, trace, beats, rejected, poses, steps: steps!, last: motion.last};
}

test("orders plan: readOrderPlan takes the will's Plan and drops anything malformed", () => {
    assert.deepEqual(readOrderPlan({kind: "routine", act: "spin", asked: 10, count: 5, give_up_at: 5, beat: "dizzy", engine: false}), ZEBRA_SPIN_10);
    assert.equal(readOrderPlan({kind: "dance", act: "spin"}), null);
    assert.equal(readOrderPlan({kind: "goto", act: "DROP TABLE"}), null);
    assert.equal(readOrderPlan(null), null);
    const odd = readOrderPlan({kind: "goto", act: "go_to", place: "moon", asked: 900, count: -4, beat: "sing", engine: "yes"})!;
    assert.deepEqual(odd, {kind: "goto", act: "go_to", asked: 50, count: 0, give_up_at: null, engine: false}, "clamped, unknown fields dropped");
});

test("orders planner: deterministic (the same order gives the same script and the same walk, pose for pose)", () => {
    for (const [slug, p] of [["sea-otter", OTTER_SPIN_10], ["plains-zebra", ZEBRA_ALARM], ["red-fox", plan({kind: "goto", act: "go_to", place: "water", engine: true})], ["plains-zebra", plan({kind: "turn_back", act: "approach", turn_back: true, beat: "turn_back"})]] as const) {
        const a = drive(slug, p, "accept");
        const b = drive(slug, p, "accept");
        assert.deepEqual(a.steps, b.steps, `${slug} ${p.kind}: the same script`);
        assert.deepEqual(a.trace, b.trace, `${slug} ${p.kind}: the same poses`);
    }
    // (Another order id: its own seeded choices (which way it spins), still deterministic.)
    const other = drive("sea-otter", OTTER_SPIN_10, "accept", "777");
    assert.deepEqual(other.trace, drive("sea-otter", OTTER_SPIN_10, "accept", "777").trace);
});

test("orders spin: an otter spins 10 times in place; a zebra stops at exactly 5 (give_up_at) and staggers", () => {
    const otter = drive("sea-otter", OTTER_SPIN_10);
    assert.equal(otter.run.did[0], 10, "ten whole turns");
    assert.equal(otter.run.outcome, "done");
    assert.ok(Math.hypot(otter.last.x - START.x, otter.last.z - START.z) < 0.6, "on the spot");
    assert.ok(otter.trace.some((t) => t.endsWith(",walk")), "its gait clip as it turns, not a statue");
    assert.deepEqual(otter.beats.filter((b, i, all) => b !== all[i - 1]), ["settle"], "the settle after (no give-up beat: it did them all)");

    const zebra = drive("plains-zebra", ZEBRA_SPIN_10, "partial");
    assert.equal(zebra.run.did[0], 5, "five turns, the will's give_up_at, exactly");
    assert.equal(zebra.steps[1].do, "wobble");
    assert.ok(zebra.beats.includes("dizzy"), "then its dizzy beat");
    assert.ok(Math.hypot(zebra.last.x - START.x, zebra.last.z - START.z) < 2.5, "a stagger, not a walk away");
    for (const slug of ["sea-otter", "plains-zebra"]) {
        const n = slug === "sea-otter" ? 10 : 5;
        for (const give of [1, 3, 7]) {
            if (give > n) continue;
            const r = drive(slug, plan({kind: "routine", act: "spin", asked: 12, count: give, give_up_at: give, beat: "dizzy"}), "partial");
            assert.equal(r.run.did[0], give, `${slug}: gives up at ${give} exactly`);
        }
    }
});

test("orders: each plan kind makes only valid poses (validatePose accepts every one) and ends", () => {
    const kinds: Array<[string, OrderPlan, OrderDecision]> = [
        ["sea-otter", OTTER_SPIN_10, "accept"],
        ["plains-zebra", ZEBRA_SPIN_10, "partial"],
        ["plains-zebra", ZEBRA_ALARM, "accept"],
        ["bornean-orangutan", ORANG_REFUSE, "refuse"],
        ["bornean-orangutan", plan({kind: "none", act: "go_to_biome", count: 0, beat: "look_at_owner", zone: "polar"}), "refuse"],
        ["red-fox", plan({kind: "none", act: "fly", count: 0}), "cannot"],
        ["red-fox", plan({kind: "none", act: "spin", count: 0, beat: "yawn"}), "refuse"],
        ["red-fox", plan({kind: "goto", act: "go_to", place: "water", engine: true}), "accept"],
        ["red-fox", plan({kind: "goto", act: "hide", place: "cover", engine: true}), "accept"],
        ["red-fox", plan({kind: "goto", act: "explore"}), "accept"],
        ["red-fox", plan({kind: "goto", act: "run"}), "accept"],
        ["red-fox", plan({kind: "routine", act: "jump", asked: 3, count: 3}), "accept"],
        ["red-fox", plan({kind: "routine", act: "call", asked: 4, count: 4}), "accept"],
        ["red-fox", plan({kind: "routine", act: "circle", asked: 2, count: 2}), "accept"],
        ["red-fox", plan({kind: "stay", act: "rest", engine: true}), "accept"],
        ["red-fox", plan({kind: "stay", act: "groom"}), "accept"],
        ["red-fox", plan({kind: "stay", act: "build_nest", engine: true}), "accept"],
        ["plains-zebra", plan({kind: "turn_back", act: "approach", turn_back: true, beat: "turn_back"}), "partial"],
        ["red-fox", plan({kind: "own_way", act: "rest", engine: true}), "own_way"],
        ["red-fox", plan({kind: "own_way", act: "look_out"}), "own_way"],
        ["red-fox", plan({kind: "display", act: "fight", display: "mock_charge", beat: "threat_display", engine: true, target: "red-fox"}), "accept"],
        ["red-fox", plan({kind: "display", act: "fight", display: "threaten", beat: "threat_display", engine: true}), "accept"]
    ];
    for (const [slug, p, decision] of kinds) {
        const r = drive(slug, p, decision);
        assert.equal(r.rejected, 0, `${slug} ${p.kind} ${p.act}: ${r.rejected} of ${r.poses} poses refused`);
        assert.equal(r.run.phase, "done", `${slug} ${p.kind} ${p.act}: ends`);
        assert.ok(r.poses * AUTO_DT <= 181, `${slug} ${p.kind} ${p.act}: within the session's bound`);
    }
});

test("orders: a refusal or a cannot never walks: a turn away (or a look round) where it stands", () => {
    for (const [p, decision] of [[ORANG_REFUSE, "refuse"], [plan({kind: "none", act: "fly", count: 0}), "cannot"]] as const) {
        const r = drive("bornean-orangutan", p, decision);
        assert.ok(Math.hypot(r.last.x - START.x, r.last.z - START.z) < 0.5, `${decision}: stays where it is`);
        assert.ok(r.poses * AUTO_DT < 6, `${decision}: a short beat (${r.poses * AUTO_DT} s)`);
    }
    const refuse = drive("bornean-orangutan", ORANG_REFUSE, "refuse");
    assert.ok(refuse.beats[0] === "refuse" || refuse.steps[0].beat === "refuse");
    const turned = Math.abs(Math.atan2(Math.sin(refuse.last.yaw - START.yaw), Math.cos(refuse.last.yaw - START.yaw)));
    assert.ok(turned > 0.8, `it turned away (${turned.toFixed(2)} rad)`);
    // (`me`: no marker the room knows: a come order acts nothing.)
    assert.equal(orderScript(plan({kind: "goto", act: "come", place: "me"}), {terrain, a: abilitiesOf("red-fox"), facts: factsOf("red-fox"), from: START, home: {...HOME, r: 20}, slug: "red-fox", orderId: "1", decision: "accept", yaw: 0}), null);
});

test("orders: lost nerve walks out short of the goal, freezes, and walks back to where it began", () => {
    const r = drive("plains-zebra", plan({kind: "turn_back", act: "approach", turn_back: true, beat: "turn_back"}), "partial");
    const out = r.steps[0];
    assert.equal(out.do, "walk");
    assert.ok(r.beats.includes("lost_nerve") && r.beats.includes("walk_back"));
    assert.ok(Math.hypot(r.last.x - START.x, r.last.z - START.z) < 2.5, "back where it began");
});

// MARK: What viewers draw from the wire

test("orders wire: the beat round-trips through the frame reader; malformed ones are dropped", () => {
    const run = newOrderRun("123", ZEBRA_ALARM, orderScript(ZEBRA_ALARM, {terrain, a: abilitiesOf("plains-zebra"), facts: factsOf("plains-zebra"), from: START, home: {...HOME, r: 20}, slug: "plains-zebra", orderId: "123", decision: "accept", yaw: 0})!, START);
    const w = wireOrder(run, 1_000);
    assert.deepEqual(w, {id: "123", kind: "alarm", act: "warn_group", beat: "alert", at: 1_000, s: 1.2, n: 1});
    assert.deepEqual(readOrderWire(JSON.parse(JSON.stringify(w))), w);
    const joined = parseServerText(JSON.stringify({t: "joined", idx: 3, animalId: ZEBRA, slug: "plains-zebra", island: "wild", label: "Voyager", named: false, order: w}));
    assert.ok(joined && joined.t === "joined" && joined.order?.beat === "alert");
    const presence = parseServerText(JSON.stringify({t: "presence", idx: 3, label: "Voyager", named: false, order: {...w, beat: "alarm_call"}}));
    assert.ok(presence && presence.t === "presence" && presence.order?.beat === "alarm_call");
    for (const bad of [{...w, id: "abc"}, {...w, beat: "dance"}, {...w, at: "now"}, {...w, act: "Rm -rf"}]) assert.equal(readOrderWire(bad), undefined);
    const dropped = parseServerText(JSON.stringify({t: "joined", idx: 3, animalId: ZEBRA, slug: "plains-zebra", island: "wild", label: "Voyager", named: false, order: {...w, beat: "dance"}}));
    assert.ok(dropped && dropped.t === "joined" && !("order" in dropped), "a bad beat is dropped, the frame kept");
});

test("orders clips: each beat's clips from the wire alone (the same for every viewer), with graceful fallbacks", () => {
    const at = (w: Partial<OrderWire>, slug: string, age: number) => orderClipsAt({beat: "acts", act: "spin", ...w}, slug, age);
    assert.deepEqual(at({beat: "dizzy", s: 3.2}, "plains-zebra", 0.5), ["stagger", "wobble"]);
    assert.deepEqual(at({beat: "dizzy", s: 3.2}, "plains-zebra", 3), ["shake", "shake_off"], "it shakes it off at the end");
    assert.deepEqual(at({beat: "yawn"}, "red-fox", 0.5), ["yawn", "stretch", "rest"]);
    assert.deepEqual(at({beat: "alarm_call"}, "plains-zebra", 1), ["alarm", "call", "display"]);
    assert.equal(at({beat: "spin"}, "sea-otter", 1), null, "a spin's clip is its gait, from the pose");
    assert.equal(at({beat: "walk"}, "red-fox", 1), null);
    // (A catalog act plays its kind's own steps, n reps, then nothing.)
    assert.deepEqual(at({beat: "acts", act: "rest", n: 2}, "red-fox", 0.5), ["lie_down", "lie", "rest"]);
    assert.deepEqual(at({beat: "acts", act: "rest", n: 2}, "red-fox", 6.5), ["lie_down", "lie", "rest"], "the second rep");
    assert.equal(at({beat: "acts", act: "rest", n: 2}, "red-fox", 12.5), null, "done after its reps");
    assert.ok(at({beat: "threat"}, "plains-zebra", 0.5)?.length, "a threat display from today's clips");
    // (A dizzy one sways, less as it comes out of it.)
    const lean0 = Math.abs(orderLeanAt({beat: "dizzy", s: 3.2}, 0.3).roll);
    const lean1 = Math.abs(orderLeanAt({beat: "dizzy", s: 3.2}, 2.9).roll);
    assert.ok(lean0 > 0.05 && lean1 < lean0, `sways ${lean0.toFixed(3)} then ${lean1.toFixed(3)}`);
    assert.deepEqual(orderLeanAt({beat: "walk"}, 1), {roll: 0, pitch: 0});
    assert.ok(ALARM_CALL_S >= 2);
});

test("orders void: it stops where it is and looks round, then ends", () => {
    let run = newOrderRun("9", OTTER_SPIN_10, orderScript(OTTER_SPIN_10, {terrain, a: abilitiesOf("sea-otter"), facts: factsOf("sea-otter"), from: START, home: {...HOME, r: 20}, slug: "sea-otter", orderId: "9", decision: "accept", yaw: 0})!, START);
    for (let i = 0; i < 20; i++) run = orderInput(run, {x: START.x, z: START.z, yaw: i * 0.3}, false).run;
    run = voidOrder(run);
    assert.equal(run.outcome, "void");
    assert.equal(beatOf(run).beat, "look");
    let ticks = 0;
    while (run.phase !== "done" && ticks < 100) {
        run = orderInput(run, {x: START.x, z: START.z, yaw: 0}, false).run;
        ticks++;
    }
    assert.ok(ticks <= 30, "it settles within its look");
});

// MARK: The room (claims, sessions, viewers, limits)

function world(extra: Partial<RoomOptions> = {}) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    store.addAnimal({id: OTTER, slug: "sea-otter", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    store.addAnimal({id: ZEBRA, slug: "plains-zebra", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    store.addAnimal({id: ORANG, slug: "bornean-orangutan", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_B]});
    store.addAnimal({id: FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A, USER_B]});
    const engine = new FakeEngine(store);
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, orders: true, ...extra});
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

let nextOrder = 100;
function order(store: MemoryStore, animalId: string, p: OrderPlan, o: {decision?: OrderDecision; layer?: "engine" | "scene"; userId?: string} = {}): string {
    const orderId = String(nextOrder++);
    const c: Omit<OrderClaim, "nonce" | "slot" | "slotRank" | "speciesProfileId"> = {orderId, userId: o.userId ?? (animalId === ORANG ? USER_B : USER_A), animalId, island: "wild", decision: o.decision ?? "accept", layer: o.layer ?? (p.engine ? "engine" : "scene"), plan: p};
    store.ordersWaiting.push(c);
    return orderId;
}

const orderSession = (store: MemoryStore) => Array.from(store.sessions.values()).find((s) => s.order);
const poses = (link: FakeLink) => link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d): d is Extract<ReturnType<typeof decodeBinary>, {type: "snapshot"}> => d?.type === "snapshot").flatMap((s) => s.snapshot.entities);

test("orders session: claimed, started with the claim's ticket, acted (an otter spins 10) and released; viewers saw it", async () => {
    const {clock, store, room} = world();
    const watcher = watch(room);
    const id = order(store, OTTER, OTTER_SPIN_10);
    await launch(room, clock);
    assert.equal(room.sessionCount(), 1);
    const s = orderSession(store)!;
    assert.deepEqual(s.order, {orderId: id});
    assert.equal(s.client, null);
    const live = room.sessionFor(OTTER)!;
    await run(room, clock, 60, () => room.sessionCount() === 0);
    await settle(10);
    assert.equal(room.sessionCount(), 0, "released when it is done");
    assert.equal(store.sessions.get(s.id)!.reason, "player");
    assert.equal(live.auto!.order!.run.did[0], 10, "ten turns, counted from the poses the server kept");
    const joined = watcher.last("joined")!;
    assert.equal(joined.label, AUTOPILOT_LABEL);
    assert.equal(joined.named, false);
    assert.equal((joined.order as OrderWire).beat, "spin");
    assert.equal((joined.order as OrderWire).n, 10);
    assert.equal((joined.order as OrderWire).id, id);
    assert.equal(joined.goal, undefined, "no intent goal on an order");
    const beats = watcher.all("presence").map((m) => (m.order as OrderWire).beat);
    assert.deepEqual(beats, ["settle"], "each new beat told once");
    const seen = poses(watcher);
    assert.ok(seen.length > 100, "viewers saw it turn live");
    let turned = 0;
    for (let i = 1; i < seen.length; i++) turned += Math.abs(Math.atan2(Math.sin(seen[i].yaw - seen[i - 1].yaw), Math.cos(seen[i].yaw - seen[i - 1].yaw)));
    assert.ok(turned / (2 * Math.PI) > 9.5, `ten turns seen (${(turned / (2 * Math.PI)).toFixed(2)})`);
    for (let i = 1; i < seen.length; i++) assert.ok(Math.hypot(seen[i].x - seen[i - 1].x, seen[i].z - seen[i - 1].z) < 0.5, "in place, no jump");
});

test("orders session: every pose goes through the room's validator (counted), none refused, none from a socket", async () => {
    for (const [animal, p, decision] of [[ZEBRA, ZEBRA_SPIN_10, "partial"], [ZEBRA, ZEBRA_ALARM, "accept"], [ORANG, ORANG_REFUSE, "refuse"], [FOX, plan({kind: "goto", act: "go_to", place: "water", engine: true}), "accept"]] as const) {
        const {clock, store, room} = world();
        order(store, animal, p, {decision});
        await launch(room, clock);
        assert.equal(room.sessionCount(), 1, `${p.kind}: started`);
        const before = {...room.counters};
        await run(room, clock, 150, () => room.sessionCount() === 0);
        const posesIn = room.counters.posesIn - before.posesIn;
        assert.ok(posesIn > 10, `${p.kind}: ${posesIn} poses`);
        assert.equal(room.counters.corrections - before.corrections, 0, `${p.kind}: none corrected`);
        assert.ok(room.counters.accepted - before.accepted >= posesIn - 2, `${p.kind}: accepted`);
        assert.equal(room.counters.bytesIn, before.bytesIn, "no client frames");
    }
});

test("orders session: the zebra's alarm tells viewers its beats in order (alert, the call, its look round)", async () => {
    const {clock, store, room} = world();
    const watcher = watch(room);
    order(store, ZEBRA, ZEBRA_ALARM);
    await launch(room, clock);
    await run(room, clock, 30, () => room.sessionCount() === 0);
    const beats = [(watcher.last("joined")!.order as OrderWire).beat, ...watcher.all("presence").map((m) => (m.order as OrderWire).beat)];
    assert.deepEqual(beats, ["alert", "alarm_call", "look", "look", "settle"]);
    const call = watcher.all("presence").find((m) => (m.order as OrderWire).beat === "alarm_call")!.order as OrderWire;
    assert.ok(call.at > 0 && call.s === 3, "the call's moment on the shared clock: the herd's bunch keys on it");
});

test("orders session: no owner name or user id in any label or frame, even after heartbeats", async () => {
    const {clock, store, room} = world();
    store.presence.set(USER_A, {label: "@alice", named: true});
    const watcher = watch(room);
    order(store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
    await launch(room, clock);
    await run(room, clock, 25);
    const text = JSON.stringify(watcher.texts);
    assert.ok(!text.includes("alice"), "no name");
    assert.ok(!text.includes(USER_A), "no user id");
    for (const m of [...watcher.all("joined"), ...watcher.all("presence")]) {
        assert.equal(m.label, AUTOPILOT_LABEL);
        assert.equal(m.named, false);
    }
});

test("orders takeover: live steering always wins: the owner's ticket ends the order (replaced) and control starts", async () => {
    const {clock, store, room} = world();
    order(store, FOX, plan({kind: "routine", act: "spin", asked: 10, count: 10}));
    await launch(room, clock);
    const auto = orderSession(store)!;
    const link = new FakeLink();
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const minted = await store.mint(USER_A, FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.equal(link.all("control-ok").length, 1, JSON.stringify(link.texts));
    assert.equal(store.sessions.get(auto.id)!.reason, "replaced");
    assert.equal(room.sessionFor(FOX)?.auto, undefined);
    // (A co-owner steering it takes over too.)
    const w2 = world();
    order(w2.store, FOX, plan({kind: "routine", act: "spin", asked: 10, count: 10}));
    await launch(w2.room, w2.clock);
    const a2 = orderSession(w2.store)!;
    const l2 = new FakeLink();
    const id2 = w2.room.connect(l2);
    l2.room = w2.room;
    l2.clientId = id2;
    w2.room.message(id2, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const m2 = await w2.store.mint(USER_B, FOX, "wild", TEST_KEY);
    assert.ok(m2.ok);
    await sendControl(w2.room, id2, l2, m2.ok ? m2.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.equal(l2.all("control-ok").length, 1);
    assert.equal(w2.store.sessions.get(a2.id)!.reason, "replaced");
});

test("orders limits: its time counts in the animal's 60 min day; none starts past it; one ends at it", async () => {
    const {clock, store, room} = world();
    order(store, OTTER, OTTER_SPIN_10);
    await launch(room, clock);
    await run(room, clock, 60, () => room.sessionCount() === 0);
    assert.ok(store.quota(USER_A, OTTER).dayUsed > 10, "the order's seconds are the animal's day's");

    const full = world();
    full.store.sessions.set("00000000-0000-4000-8000-00000000d1d1", {id: "00000000-0000-4000-8000-00000000d1d1", userId: USER_A, animalId: OTTER, island: "wild", startedAt: full.clock.ms - DAY_LIMIT_S * 1000 - 1000, endedAt: full.clock.ms, reason: "player", stats: null, client: "web", appVersion: null});
    order(full.store, OTTER, OTTER_SPIN_10);
    await launch(full.room, full.clock);
    assert.equal(full.room.sessionCount(), 0, "the claim refuses an animal at its day's limit");

    const near = world();
    near.store.sessions.set("00000000-0000-4000-8000-00000000d1d2", {id: "00000000-0000-4000-8000-00000000d1d2", userId: USER_A, animalId: OTTER, island: "wild", startedAt: near.clock.ms - (DAY_LIMIT_S - 8) * 1000, endedAt: near.clock.ms - 1, reason: "player", stats: null, client: "web", appVersion: null});
    order(near.store, OTTER, OTTER_SPIN_10);
    await launch(near.room, near.clock);
    assert.equal(near.room.sessionCount(), 1);
    const s = orderSession(near.store)!;
    await run(near.room, near.clock, 20, () => near.room.sessionCount() === 0);
    await settle(10);
    assert.equal(near.store.sessions.get(s.id)!.reason, "daily_limit");
});

test("orders: one order session per animal; a new order replaces a scene-only routine, never an engine walk", async () => {
    const {clock, store, room} = world();
    const watcher = watch(room);
    order(store, OTTER, OTTER_SPIN_10);
    await launch(room, clock);
    const first = orderSession(store)!;
    await run(room, clock, 3);
    const second = order(store, OTTER, plan({kind: "stay", act: "groom"}));
    await launch(room, clock);
    assert.equal(room.sessionCount(), 1, "one at a time");
    assert.equal(store.sessions.get(first.id)!.reason, "replaced");
    assert.equal(room.sessionFor(OTTER)!.auto!.order!.run.orderId, second);
    assert.equal(watcher.all("joined").length, 2);
    assert.equal(watcher.all("left").length, 1, "the old one left before the new joined");

    // (An engine walk (to the water) is left to finish: the new order waits for the claim to offer it again.)
    const w2 = world();
    order(w2.store, FOX, plan({kind: "goto", act: "go_to", place: "water", engine: true}), {layer: "engine"});
    await launch(w2.room, w2.clock);
    const walk = orderSession(w2.store)!;
    order(w2.store, FOX, plan({kind: "stay", act: "groom"}));
    await launch(w2.room, w2.clock);
    assert.equal(w2.store.sessions.get(walk.id)!.reason, null, "still walking");
    assert.equal(w2.room.sessionFor(FOX)!.auto!.order!.layer, "engine");
});

test("orders void: the engine voids its order mid-walk; it stops where it is, looks round, and is let go there", async () => {
    const {clock, store, room} = world({autopilotHome: () => ({x: 5, z: -45})});
    const id = order(store, FOX, plan({kind: "goto", act: "go_to", place: "water", engine: true}), {layer: "engine"});
    await launch(room, clock);
    const s = orderSession(store)!;
    await run(room, clock, 2);
    store.ordersVoided.add(id);
    const voidedAt = clock.ms;
    await run(room, clock, 40, () => room.sessionCount() === 0);
    await settle(10);
    assert.equal(room.sessionCount(), 0);
    assert.ok(clock.ms - voidedAt <= 16_000, "within a heartbeat and its look, not at the goal");
    assert.equal(store.sessions.get(s.id)!.reason, "player");
});

test("orders bounds: off unless the room's switch and the store's flag are both on; the egress gate pauses it; no acts put", async () => {
    const off = world({orders: false});
    order(off.store, OTTER, OTTER_SPIN_10);
    await launch(off.room, off.clock);
    assert.equal(off.room.sessionCount(), 0);
    assert.equal(off.store.ordersWaiting.length, 1, "never even asked");

    const flagOff = world();
    flagOff.store.ordersOn = false;
    order(flagOff.store, OTTER, OTTER_SPIN_10);
    await launch(flagOff.room, flagOff.clock);
    assert.equal(flagOff.room.sessionCount(), 0);

    let open = false;
    const gated = world({autopilotOpen: () => open});
    order(gated.store, OTTER, OTTER_SPIN_10);
    await launch(gated.room, gated.clock);
    assert.equal(gated.room.sessionCount(), 0);
    open = true;
    await launch(gated.room, gated.clock);
    assert.equal(gated.room.sessionCount(), 1);

    const {clock, store, engine, room} = world();
    order(store, ZEBRA, ZEBRA_ALARM);
    await launch(room, clock);
    await run(room, clock, 30, () => room.sessionCount() === 0);
    assert.deepEqual(engine.calls.filter((c) => c.endpoint !== "session-check"), [], "an order puts no engine act: the engine settles it from the table");
});

test("orders claim reader: store-pg reads ark_live_order_claim_v1's rows, dropping bad ones", () => {
    const good = {order_id: 812, user_id: USER_A, animal_id: OTTER, island: "wild", nonce: "00000000-0000-4000-8000-0000000000cc", slot: 3, slot_rank: 1, species_profile_id: null, decision: "accept", layer: "scene", plan: OTTER_SPIN_10};
    const claims = readOrderClaims([good, {...good, order_id: "x"}, {...good, plan: {kind: "fly"}}, {...good, layer: "both"}, {...good, user_id: "me"}, {...good, order_id: "913", decision: "refuse", plan: ORANG_REFUSE}]);
    assert.equal(claims.length, 2);
    assert.deepEqual(claims[0], {orderId: "812", userId: USER_A, animalId: OTTER, island: "wild", nonce: good.nonce, slot: 3, slotRank: 1, speciesProfileId: null, decision: "accept", layer: "scene", plan: OTTER_SPIN_10});
    assert.equal(claims[1].orderId, "913");
    assert.deepEqual(readOrderClaims({rows: []}), []);
});
