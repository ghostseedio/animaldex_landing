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
    BORED_TURN_S,
    DIZZY_DOWN_AT,
    DIZZY_LURCH_S,
    DIZZY_LURCHES,
    DIZZY_OVERRUN_S,
    DIZZY_S,
    DIZZY_SHAKE_AT,
    LOOK_BACK_STAT,
    orderSide,
    SPIN_HEAD,
    SPIN_LEAN,
    spinDir,
    spinRate,
    YAWN_DOZE_AT,
    YAWN_SLUMP_S,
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
        ["red-fox", plan({kind: "goto", act: "befriend", target: "plains-zebra", engine: true}), "accept"],
        ["red-fox", plan({kind: "own_way", act: "befriend", target: "plains-zebra"}), "own_way"],
        ["red-fox", plan({kind: "display", act: "fight", display: "mock_charge", beat: "threat_display", engine: true, target: "red-fox"}), "accept"],
        ["red-fox", plan({kind: "display", act: "fight", display: "threaten", beat: "threat_display", engine: true}), "accept"],
        // (Lane orders-polish: every give-up beat, and the refusals of a sharp and a plain mind.)
        ["sea-otter", plan({kind: "routine", act: "spin", asked: 10, count: 4, give_up_at: 4, beat: "dizzy"}), "partial"],
        ["plains-zebra", plan({kind: "routine", act: "spin", asked: 10, count: 3, give_up_at: 3, beat: "bored"}), "partial"],
        ["african-lion", plan({kind: "routine", act: "spin", asked: 6, count: 2, give_up_at: 2, beat: "yawn"}), "partial"],
        ["plains-zebra", plan({kind: "none", act: "fight", count: 0, beat: "look_at_owner"}), "refuse"],
        ["bornean-orangutan", plan({kind: "none", act: "fly", count: 0}), "cannot"]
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
    // (`me`: no marker the room knows: it comes a few steps from where it is and looks at whoever watches.)
    const come = orderScript(plan({kind: "goto", act: "come", place: "me"}), {terrain, a: abilitiesOf("red-fox"), facts: factsOf("red-fox"), from: START, home: {...HOME, r: 20}, slug: "red-fox", orderId: "1", decision: "accept", yaw: 0});
    assert.deepEqual(come?.map((step) => step.do === "walk" ? "walk" : step.beat), ["walk", "face"]);
});

test("orders befriend: the animal walks toward the other kind like approach, as an order and as its own way (not left standing)", () => {
    const ctx = (orderId: string) => ({terrain, a: abilitiesOf("red-fox"), facts: factsOf("red-fox"), from: START, home: {...HOME, r: 20}, slug: "red-fox", orderId, decision: "accept" as const, yaw: 0});
    for (const orderId of ["4242", "9", "777"]) {
        const asked = orderScript(plan({kind: "goto", act: "befriend", target: "plains-zebra"}), ctx(orderId));
        const approach = orderScript(plan({kind: "goto", act: "approach", target: "plains-zebra"}), ctx(orderId));
        assert.ok(asked && asked[0].do === "walk", `${orderId}: a walk, not a stand`);
        assert.deepEqual(asked, approach, `${orderId}: the very walk of an approach`);
        // (An own_way befriend, the animal's own choice of it: still a goto, not the stay an act the table did not know became.)
        const own = orderScript(plan({kind: "own_way", act: "befriend", target: "plains-zebra"}), ctx(orderId));
        assert.ok(own && own[0].do === "walk", `${orderId}: own way walks too`);
        assert.deepEqual(own, orderScript(plan({kind: "own_way", act: "approach", target: "plains-zebra"}), ctx(orderId)), `${orderId}: as an own-way approach`);
        assert.equal(JSON.stringify(own).includes('"do":"walk"'), true);
    }
    const r = drive("red-fox", plan({kind: "goto", act: "befriend", target: "plains-zebra", engine: true}), "accept");
    assert.equal(r.rejected, 0);
    assert.equal(r.run.phase, "done");
    assert.ok(Math.hypot(r.last.x - START.x, r.last.z - START.z) > 2, "it moved toward the other kind");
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
    assert.deepEqual(w, {id: "123", kind: "alarm", act: "warn_group", beat: "alert", at: 1_000, s: 1, n: 1});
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
    assert.deepEqual(at({beat: "dizzy", s: DIZZY_S}, "plains-zebra", 0.5), ["stagger", "wobble"]);
    assert.deepEqual(at({beat: "dizzy", s: DIZZY_S}, "plains-zebra", DIZZY_DOWN_AT + 0.5), ["stumble", "sit", "lie"], "down a moment: a sit or a flop where its rig has one");
    assert.deepEqual(at({beat: "dizzy", s: DIZZY_S}, "plains-zebra", DIZZY_SHAKE_AT + 0.2), ["shake_off", "shake"], "it shakes it off at the end");
    assert.equal(at({beat: "yawn"}, "red-fox", 0.5), null, "a slump first (drawn)");
    assert.deepEqual(at({beat: "yawn"}, "red-fox", YAWN_SLUMP_S + 0.5), ["yawn", "stretch"]);
    assert.deepEqual(at({beat: "yawn"}, "plains-zebra", YAWN_DOZE_AT + 0.5), ["lie", "sleep_stand", "rest", "sleep"], "then dozes (a zebra on its feet)");
    assert.deepEqual(at({beat: "alarm_call"}, "plains-zebra", 1), ["alarm", "call"]);
    assert.deepEqual(at({beat: "alert"}, "plains-zebra", 0.5), ["alert", "idle"], "frozen: no scan wagging its head");
    assert.equal(at({beat: "bored"}, "plains-zebra", 0.5), null, "its look away is its turn");
    assert.deepEqual(at({beat: "bored", n: 1}, "plains-zebra", 0.5), ["graze", "browse", "eat", "groom", "idle"], "then it gets on with its own day");
    assert.equal(at({beat: "spin"}, "sea-otter", 1), null, "a spin's clip is its gait, from the pose");
    assert.equal(at({beat: "walk"}, "red-fox", 1), null);
    // (A catalog act plays its kind's own steps, n reps, then nothing.)
    assert.deepEqual(at({beat: "acts", act: "rest", n: 2}, "red-fox", 0.5), ["lie_down", "lie", "rest"]);
    assert.deepEqual(at({beat: "acts", act: "rest", n: 2}, "red-fox", 6.5), ["lie_down", "lie", "rest"], "the second rep");
    assert.equal(at({beat: "acts", act: "rest", n: 2}, "red-fox", 12.5), null, "done after its reps");
    assert.ok(at({beat: "threat"}, "plains-zebra", 0.5)?.length, "a threat display from today's clips");
    // (A dizzy one sways, less as it comes out of it.)
    const lurch = (k: number) => Math.abs(orderLeanAt({beat: "dizzy", s: DIZZY_S}, DIZZY_OVERRUN_S + (k + 0.45) * DIZZY_LURCH_S).roll);
    assert.ok(lurch(0) > 0.15 && lurch(2) < lurch(0), `sways ${lurch(0).toFixed(3)} then ${lurch(2).toFixed(3)}`);
    assert.deepEqual(orderLeanAt({beat: "walk"}, 1), {roll: 0, pitch: 0, side: 0, head: null});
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

// MARK: Lane orders-polish: the beats read at a glance

const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (line: string) => Number(line.split(",")[2]);
const xzOf = (line: string) => line.split(",").slice(0, 2).map(Number);

test("polish spin: at its kind's full turn rate (a zebra a turn in under 3 s, an otter under 2 s), every pose valid, the count exact", () => {
    for (const [slug, most] of [["plains-zebra", 3], ["sea-otter", 2]] as const) {
        const a = abilitiesOf(slug);
        assert.equal(spinRate(a.turnRate), Math.min(a.turnRate, 2 * Math.PI), `${slug}: its own turn rate`);
        const r = drive(slug, plan({kind: "routine", act: "spin", asked: 4, count: 4}));
        assert.equal(r.rejected, 0);
        assert.equal(r.run.did[0], 4, `${slug}: four, exactly`);
        // (The spin's ticks: until its settle.)
        const spinTicks = r.trace.length - Math.round(1 / AUTO_DT) - 1;
        const perTurn = (spinTicks * AUTO_DT) / 4;
        assert.ok(perTurn <= most, `${slug}: ${perTurn.toFixed(2)} s a turn`);
        // (Each pose's turn within the validator's cap: the mover's own rate.)
        for (let i = 1; i < r.trace.length; i++) assert.ok(Math.abs(wrapA(yawOf(r.trace[i]) - yawOf(r.trace[i - 1]))) <= a.turnRate * AUTO_DT * 1.3 + 0.15 + 1e-6);
    }
});

test("polish spin: it leans into the turn and its head turns in (the same way its yaw goes), from the wire alone", () => {
    for (const id of ["4242", "777", "9001"]) {
        const dir = spinDir(id);
        // (Its script turns the same way the viewers lean.)
        const r = drive("plains-zebra", plan({kind: "routine", act: "spin", asked: 1, count: 1}), "accept", id);
        assert.ok(Math.sign(wrapA(yawOf(r.trace[3]) - yawOf(r.trace[0]))) === dir, `${id}: turns ${dir}`);
        const l = orderLeanAt({beat: "spin", id}, 1);
        assert.ok(Math.abs(l.roll + dir * SPIN_LEAN) < 1e-9, "rolled into the turn (+roll is its right side down; +yaw turns it left)");
        assert.ok(l.pitch > 0 && l.head && Math.abs(l.head.yaw - dir * SPIN_HEAD) < 1e-9, "head turned into the turn, a little down");
        assert.deepEqual(orderLeanAt({beat: "spin", id}, 1), orderLeanAt(JSON.parse(JSON.stringify({beat: "spin", id})), 1), "the same on every page");
    }
});

test("polish dizzy: it overruns, lurches either way (a misstep each), stumbles, shakes it off; stays near; every pose valid", () => {
    const r = drive("plains-zebra", ZEBRA_SPIN_10, "partial");
    assert.equal(r.run.did[0], 5);
    assert.equal(r.rejected, 0);
    const wob = r.steps[1];
    assert.ok(wob.do === "wobble" && wob.s === DIZZY_S);
    // (Its lurches: the poses during the wobble swing its heading both ways off its line.)
    const start = r.trace.length - Math.round((DIZZY_S + 1) / AUTO_DT);
    const lurches = r.trace.slice(start, start + Math.round(DIZZY_DOWN_AT / AUTO_DT) + 2).map(yawOf);
    const swing = lurches.map((y) => wrapA(y - lurches[0]));
    assert.ok(Math.max(...swing) - Math.min(...swing) > 0.8, `swings off its line (${Math.min(...swing).toFixed(2)}..${Math.max(...swing).toFixed(2)})`);
    let reversals = 0;
    let way = 0;
    for (let i = 1; i < swing.length; i++) {
        const d = Math.sign(Math.round((swing[i] - swing[i - 1]) * 100));
        if (d && way && d !== way) reversals++;
        if (d) way = d;
    }
    assert.ok(reversals >= 2, `this way, that way, and back (${reversals} reversals)`);
    const [x0, z0] = xzOf(r.trace[start]);
    const moved = Math.max(...r.trace.slice(start).map((l) => Math.hypot(xzOf(l)[0] - x0, xzOf(l)[1] - z0)));
    assert.ok(moved > 0.15 && moved < 1.5, `missteps, not a walk away (${moved.toFixed(2)} m)`);
    // (Drawn: lurch k rolls toward its side, the next the other way; the stumble buckles nose down; the shake shakes.)
    const at = (age: number) => orderLeanAt({beat: "dizzy", s: DIZZY_S, id: "4242"}, age);
    const mid = (k: number) => DIZZY_OVERRUN_S + (k + 0.45) * DIZZY_LURCH_S;
    for (let k = 0; k + 1 < DIZZY_LURCHES; k++) {
        assert.ok(Math.sign(at(mid(k)).roll) === -Math.sign(at(mid(k + 1)).roll), `lurch ${k} and ${k + 1} lean opposite ways`);
        assert.ok(Math.sign(at(mid(k)).side) === -Math.sign(at(mid(k)).roll), "swayed out the way it rolls down");
        assert.ok(at(mid(k)).head!.pitch < -0.2, "head low");
    }
    assert.ok(at(DIZZY_DOWN_AT + 0.35).pitch > 0.2, "the stumble: forequarters buckle, nose down");
    assert.ok(Math.abs(at(DIZZY_SHAKE_AT + 0.07).head!.shake ?? 0) > 0.2, "a head shake");
    assert.deepEqual(at(DIZZY_S), {roll: 0, pitch: 0, side: 0, head: null}, "over");
});

test("polish bored: it looks away, wanders off a few steps (2-5 m) and gets on with its day; tired slumps, yawns, dozes", () => {
    const r = drive("plains-zebra", plan({kind: "routine", act: "spin", asked: 10, count: 3, give_up_at: 3, beat: "bored"}), "partial");
    assert.equal(r.rejected, 0);
    assert.deepEqual(r.steps.slice(1).map((s) => s.beat), ["bored", "wander_off", "bored"]);
    assert.deepEqual(r.beats.slice(-4), ["bored", "wander_off", "bored", "settle"]);
    const amble = r.steps[2];
    assert.ok(amble.do === "amble" && amble.m >= 2 && amble.m <= 5);
    assert.ok(Math.hypot(r.last.x - START.x, r.last.z - START.z) >= 1.5, "walked off a few steps");
    const away = orderLeanAt({beat: "bored", s: BORED_TURN_S, id: "4242"}, 1);
    assert.ok(Math.sign(away.head!.yaw) === orderSide("4242"), "its head away, the way it turns");
    // (Tired: nose down and head low, then head up for the yawn, then down again.)
    const tired = (age: number) => orderLeanAt({beat: "yawn", s: 6}, age);
    assert.ok(tired(1).pitch > 0.05 && tired(1).head!.pitch < -0.25, "slumped");
    assert.ok(tired((YAWN_SLUMP_S + YAWN_DOZE_AT) / 2).head!.pitch > 0.3, "the yawn: head up");
    assert.ok(tired(YAWN_DOZE_AT + 1.5).head!.pitch < -0.3, "dozing");
});

test("polish refusal: it looks at you, turns deliberately away; a sharp mind looks back; cannot looks round, puzzled", () => {
    const orang = drive("bornean-orangutan", ORANG_REFUSE, "refuse");
    assert.ok(orang.steps.length === 4 && orang.steps[0].beat === "face" && orang.steps[2].beat === "look_back", "a sharp mind looks back");
    const zebra = drive("plains-zebra", plan({kind: "none", act: "fight", count: 0, beat: "look_at_owner"}), "refuse");
    assert.deepEqual(zebra.steps.map((s) => s.beat), ["face", "refuse", "refuse"], "a plain one just turns away");
    assert.ok(LOOK_BACK_STAT > 42, "a zebra's 42 is not sharp enough to look back");
    for (const r of [orang, zebra]) {
        assert.equal(r.rejected, 0);
        const turned = Math.abs(wrapA(r.last.yaw - START.yaw));
        assert.ok(turned > 1.8, `turned well away (${turned.toFixed(2)} rad)`);
    }
    const face = orderLeanAt({beat: "face", s: 1.3, n: 1, id: "4242"}, 0.6);
    assert.ok(face.head?.camera === true && face.head.weight > 0.9, "the look at you: each page's own camera");
    const back = orderLeanAt({beat: "look_back", s: 1.2, n: 1, id: "4242"}, 0.6);
    assert.ok(Math.sign(back.head!.yaw) === -orderSide("4242") && Math.abs(back.head!.yaw) > 1, "over its shoulder, back the way it turned from");
    const cannot = drive("bornean-orangutan", plan({kind: "none", act: "fly", count: 0}), "cannot");
    assert.deepEqual(cannot.steps.map((s) => s.beat), ["cannot", "cannot", "cannot", "cannot"]);
    const first = orderLeanAt({beat: "cannot", s: 0.8, n: 1, id: "4242"}, 0.6);
    assert.ok(Math.abs(first.roll) > 0.05 && first.head!.pitch < 0, "a puzzled tilt, looking down");
    const one = orderLeanAt({beat: "cannot", s: 0.8, id: "4242"}, 0.3).head!.yaw;
    const two = orderLeanAt({beat: "cannot", s: 1.3, id: "4242"}, 0.3).head!.yaw;
    assert.ok(Math.sign(one) === -Math.sign(two), "its head leads each look round");
});

test("polish alarm: the head snaps up in 0.15 s, nose up, frozen on its idle; head up through the call and the stare", () => {
    const at = (beat: "alert" | "alarm_call" | "look", age: number) => orderLeanAt({beat, s: 1, n: 1, id: "1"}, age);
    assert.ok(at("alert", 0.15).head!.pitch >= 0.39, "snapped up");
    assert.ok(at("alert", 0.05).head!.pitch < at("alert", 0.15).head!.pitch);
    assert.ok(at("alert", 0.5).pitch < 0, "nose up (+pitch is nose down)");
    for (const beat of ["alarm_call", "look"] as const) assert.ok(at(beat, 1).head!.pitch > 0.15 && at(beat, 1).pitch < 0, `${beat}: head up`);
    const r = drive("plains-zebra", ZEBRA_ALARM);
    assert.equal(r.rejected, 0);
    assert.ok(Math.hypot(r.last.x - START.x, r.last.z - START.z) < 0.5, "where it stands");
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
    assert.deepEqual(beats, ["alert", "alarm_call", "look", "look", "look", "settle"], "head up and frozen, the call, a turn to look, a stare, back round");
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
