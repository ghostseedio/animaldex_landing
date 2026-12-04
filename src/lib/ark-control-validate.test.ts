import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf, ACCEL_TIME_S} from "@/ark-control/species";
import {CLAMP_M, crossedCells, HELD_GRACE_MS, lastShallow, newMotion, SIGNAL_GRACE_MS, surfaceModesAlong, validatePose, type Motion, type ValidateContext} from "@/ark-control/validate";
import {METER_HZ} from "@/ark-control/session";
import {edgeCases, pushEdge} from "@/lib/ark-control-agreement";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Clip, Mode, PoseMessage, WirePose} from "@/ark-control/protocol";
import {signals, type Meters} from "@/ark-control/meters";
import {GridTerrain} from "@/lib/ark-control-fixtures";

const terrain = new GridTerrain();
const T0 = 1_000_000;

function facts(slug: string, extra: Partial<AnimalFacts> = {}): AnimalFacts {
    return {id: "a", slug, zone: "grassland", area: null, enclosure: null, ...extra};
}

function ctx(slug: string, extra: Partial<AnimalFacts> = {}, meters: Meters | null = null, nowS = 0): ValidateContext {
    return {a: abilitiesOf(slug), facts: facts(slug, extra), terrain, sig: meters ? signals(meters, nowS) : null};
}

function start(x: number, z: number, mode: Mode = "ground", y = 0.5, yaw = 0): WirePose {
    return {x, y, z, yaw, pitch: 0, roll: 0, mode, clip: "idle", speed: 0};
}

let seq = 0;
function pose(m: Motion, dx: number, dz: number, dtMs: number, extra: Partial<PoseMessage> = {}): PoseMessage {
    const last = m.last;
    seq = (last.seq + 1) & 0xffff;
    const x = last.x + dx;
    const z = last.z + dz;
    const yaw = dx || dz ? Math.atan2(dx, dz) : last.yaw;
    return {seq, t: last.t + dtMs, x, y: last.y, z, yaw, pitch: 0, roll: 0, mode: last.mode, clip: "walk" as Clip, speed: 0, flags: 0, ...extra};
}

/** Walk a run of steps; returns the verdict kinds. */
function walk(m: Motion, c: ValidateContext, steps: number, dx: number, dz: number, dtMs: number, extra: Partial<PoseMessage> = {}): string[] {
    const out: string[] = [];
    let now = m.last.received;
    for (let i = 0; i < steps; i++) {
        now += dtMs;
        out.push(validatePose(m, pose(m, dx, dz, dtMs, extra), now, c).kind);
    }
    return out;
}

test("validate: a fox walking at its pace is accepted, and the server sets its height", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(-10, -30), T0);
    const step = c.a.walk * 0.1 * 0.95;
    const kinds = walk(m, c, 30, 0, step, 100);
    assert.deepEqual(new Set(kinds), new Set(["accept"]));
    assert.equal(m.last.y, 0.5, "y from the terrain");
    const lifted = validatePose(m, {...pose(m, 0, step, 100), y: 3}, m.last.received + 100, c);
    assert.equal(lifted.kind, "accept");
    assert.equal(m.last.y, 0.5, "a client's y is ignored on the ground: nothing floats");
});

test("validate: too fast for its mode is corrected; a run needs the run clip; a teleport is refused outright", () => {
    const c = ctx("red-fox");
    let m = newMotion(start(-10, -30), T0);
    // Walk clip at run speed.
    const r = validatePose(m, pose(m, 0, c.a.run * 0.1, 100), T0 + 100, c);
    assert.equal(r.kind, "reject");
    if (r.kind === "reject") assert.equal(r.reason, "speed");
    // The run clip at run speed passes.
    m = newMotion(start(-10, -30), T0);
    assert.equal(validatePose(m, pose(m, 0, c.a.run * 0.1, 100, {clip: "run"}), T0 + 100, c).kind, "accept");
    // A 5 m jump.
    m = newMotion(start(-10, -30), T0);
    const jump = validatePose(m, pose(m, 0, 5, 100, {clip: "sprint"}), T0 + 100, c);
    assert.ok(jump.kind === "reject" && jump.reason === "teleport");
});

test("validate: stretching the client clock buys nothing (stamps clamped, a rolling second of distance)", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(-10, -30), T0);
    // Claim 400 ms passed each time while only 100 ms did: per-step allows it at first, the 1 s window does not.
    const kinds = walk(m, c, 10, 0, c.a.walk * 0.4, 100);
    assert.ok(kinds.includes("reject"), kinds.join(","));
    // A stamp far in the future is clamped (and counted).
    const m2 = newMotion(start(-10, -30), T0);
    validatePose(m2, {...pose(m2, 0, 0.05, 100), t: T0 + 60_000}, T0 + 100, c);
    assert.equal(m2.clamped, 1);
});

test("validate: the sprint is a 3 s burst from a bucket that refills a second every five", () => {
    // On dry, open ground (v1's run went north from (−20, −40) into the lake at z ≈ −28, so its "burst" was a depth
    // rejection: with today's slower fox it reached the water only after 36 steps). East along z = −45 nothing is in the way.
    // At its full sprint every step pays its whole 0.1 s (a step at 0.97 of it pays 0.96 of that: each step pays the least
    // time over its run that covers its distance, `rules.ts` burstCost).
    const c = ctx("red-fox");
    const m = newMotion(start(-28, -45, "ground", 0.5, Math.PI / 2), T0);
    const step = c.a.sprint * 0.1;
    const out: Array<{kind: string; reason?: string}> = [];
    let now = m.last.received;
    for (let i = 0; i < 45; i++) {
        now += 100;
        const v = validatePose(m, pose(m, step, 0, 100, {clip: "sprint"}), now, c);
        out.push({kind: v.kind, reason: v.kind === "reject" ? v.reason : undefined});
        if (v.kind === "reject") break;
    }
    const firstReject = out.findIndex((v) => v.kind === "reject");
    assert.equal(out[firstReject]?.reason, "speed", "the bucket ran out, nothing else");
    // 3 s of tokens, paid at 0.1 s a step while it refills 0.02 s a step: 3 / 0.08 = 37.5 steps of continuous sprint.
    assert.ok(firstReject >= 36 && firstReject <= 38, `sprint ran out after ${firstReject} steps`);
});

test("validate: turning faster than the species can is corrected", () => {
    const c = ctx("african-bush-elephant");
    const m = newMotion(start(-10, -30), T0);
    const r = validatePose(m, {...pose(m, 0, 0, 100), yaw: 2.5}, T0 + 100, c);
    assert.ok(r.kind === "reject" && r.reason === "turn");
});

test("validate: nothing passes through a wall, a trunk or a ridge", () => {
    const c = ctx("red-fox");
    // The wall at x ∈ [0, 1): a cheetah's 1.5 m sprint step from x = -0.3 is under its speed and teleport caps but crosses it.
    const cheetah = ctx("cheetah");
    const m = newMotion(start(-0.3, 0, "ground", 0.5, Math.PI / 2), T0);
    const r = validatePose(m, pose(m, 1.5, 0, 200, {clip: "sprint"}), T0 + 200, cheetah);
    assert.ok(r.kind === "reject" && r.reason === "terrain", JSON.stringify(r));
    // Up the cliff (2.25 rise over run): too steep.
    const m2 = newMotion(start(9.8, -35, "ground", 0.5, Math.PI / 2), T0);
    const r2 = walk(m2, c, 6, 0.1, 0, 100);
    assert.ok(r2.includes("reject"));
    assert.ok(m2.last.x < 10.02, `stopped at the foot of the cliff (x ${m2.last.x.toFixed(3)}): the clamp never creeps up it`);
    // A mountain animal climbs it.
    const goat = ctx("domestic-goat", {zone: "mountains"});
    const m3 = newMotion(start(9.8, -35, "ground", 0.5, Math.PI / 2), T0);
    assert.ok(walk(m3, goat, 4, 0.1, 0, 100).every((k) => k === "accept"));
});

test("validate: no fish out of water, no fox in the air, no fox swimming under", () => {
    const fish = ctx("atlantic-salmon", {zone: "open_ocean"});
    const m = newMotion(start(40, 0, "swim", -2, -Math.PI / 2), T0);
    assert.equal(validatePose(m, pose(m, -0.1, 0, 100, {clip: "swim"}), T0 + 100, fish).kind, "accept");
    // Swim up onto the beach: the step itself stays short, but the cell is land. (Within `CLAMP_M` of where the water
    // stops holding it, the server keeps it at that edge: lane PC-EDGES; past it, corrected.)
    const m2 = newMotion(start(30.4, 0, "swim", -0.2, -Math.PI / 2), T0);
    const r2 = validatePose(m2, pose(m2, -0.6, 0, 400, {clip: "swim"}), T0 + 400, fish);
    assert.equal(r2.kind, "reject");
    const fox = ctx("red-fox");
    const m3 = newMotion(start(-10, -30), T0);
    const r3 = validatePose(m3, {...pose(m3, 0, 0.1, 100), mode: "air", y: 3}, T0 + 100, fox);
    assert.ok(r3.kind === "reject" && r3.reason === "mode");
    const m4 = newMotion(start(40, 0, "paddle", -0.3), T0);
    const r4 = validatePose(m4, {...pose(m4, 0, 0.05, 100), mode: "swim", y: -2}, T0 + 100, fox);
    assert.ok(r4.kind === "reject" && r4.reason === "mode");
});

test("validate: a non-swimmer paddles 15 m of deep water, then only back toward the shallows", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(31, 0, "paddle", -0.5), T0);
    const step = c.a.paddle * 0.1 * 0.9;
    const kinds = walk(m, c, Math.ceil(25 / step), step, 0, 100, {mode: "paddle", clip: "paddle"});
    assert.ok(kinds.includes("reject"), "out past its limit");
    assert.ok(m.last.x < 31 + 17, `stopped at ${m.last.x.toFixed(1)}`);
    // Back toward the shore is fine.
    const back = walk(m, c, 5, -step, 0, 100, {mode: "paddle", clip: "paddle"});
    assert.ok(back.slice(-3).every((k) => k === "accept" || k === "drop"), back.join(","));
});

test("validate: flight ceilings and the mode graph's switches take their clip's time", () => {
    const eagle = ctx("golden-eagle", {zone: "mountains"});
    // Take off: then for 0.6 s it may not go fast.
    const m = newMotion(start(-10, -30), T0);
    assert.equal(validatePose(m, {...pose(m, 0, 0.05, 100), mode: "air", y: 0.9, clip: "takeoff"}, T0 + 100, eagle).kind, "accept");
    const fast = validatePose(m, {...pose(m, 0, eagle.a.fly * 0.1, 100), mode: "air", y: 1.2, clip: "flap"}, T0 + 200, eagle);
    assert.ok(fast.kind === "reject" && fast.reason === "speed", "no instant full speed after a take-off");
    // Over the ceiling (high band: 42 m above the ground).
    const m2 = newMotion(start(-10, -30, "air", 42.8), T0);
    const r = validatePose(m2, {...pose(m2, 0, 0.5, 100), y: 43.4, clip: "flap"}, T0 + 100, eagle);
    assert.ok(r.kind === "reject" && r.reason === "altitude");
    // A burrow only in soil, only for a burrower.
    const fox = ctx("red-fox");
    const m3 = newMotion(start(-10, -30), T0);
    const r3 = validatePose(m3, {...pose(m3, 0, 0, 100), mode: "burrow", y: -0.1}, T0 + 100, fox);
    assert.ok(r3.kind === "reject" && r3.reason === "mode");
});

test("validate: pens are walls (a zoo animal stays in its enclosure, a farm animal in its paddock, nobody walks into the zoo)", () => {
    const zoo = ctx("red-fox", {enclosure: "big_cat-1", pen: 7});
    const m = newMotion(start(-7.5, 32.5), T0);
    const out = walk(m, zoo, 40, 0, 0.1, 100);
    assert.ok(out.includes("reject"));
    assert.ok(m.last.z < 35 && m.last.z > 34, `walked to the fence and kept in at z ${m.last.z.toFixed(2)}`);
    const goat = ctx("domestic-goat", {area: "farm", zone: "farm_garden"});
    const m2 = newMotion(start(17.5, -45.5, "ground", 0.5, Math.PI / 2), T0);
    walk(m2, goat, 60, 0.1, 0, 100);
    assert.ok(m2.last.x < 20 && m2.last.x > 19, `farm animal walked to its fence and stopped at x ${m2.last.x.toFixed(2)}`);
    const wild = ctx("red-fox");
    const m3 = newMotion(start(-12, 32.5, "ground", 0.5, Math.PI / 2), T0);
    walk(m3, wild, 40, 0.1, 0, 100);
    assert.ok(m3.last.x < -10 && m3.last.x > -11, `walked up to the zoo's fence and kept out at x ${m3.last.x.toFixed(2)}`);
});

test("validate: three corrections in 5 s stumble it for a second; twenty in a minute end the session; in-flight poses after a correction are dropped, not punished", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(-10, -30), T0);
    let now = T0;
    const verdicts = [];
    for (let i = 0; i < 3; i++) {
        now += 800;
        m.resyncUntil = 0;
        verdicts.push(validatePose(m, {...pose(m, 0, 1.4, 100), t: now}, now, c));
    }
    assert.ok(verdicts.every((v) => v.kind === "reject"));
    assert.ok(verdicts[2].kind === "reject" && verdicts[2].stumble, "the third stumbles");
    // Held: it may not move for a second.
    const held = validatePose(m, {...pose(m, 0, 0.3, 100), t: now + 500}, now + 500, c);
    assert.equal(held.kind, "drop", "within the resync window it's a drop");
    m.resyncUntil = 0;
    const held2 = validatePose(m, {...pose(m, 0, 0.3, 100), t: now + 950}, now + 950, c);
    assert.ok(held2.kind === "reject" && held2.reason === "held");
    let end = false;
    for (let i = 0; i < 20 && !end; i++) {
        now += 1500;
        m.resyncUntil = 0;
        const v = validatePose(m, {...pose(m, 0, 1.4, 100), t: now}, now, c);
        if (v.kind === "reject" && v.end) end = true;
    }
    assert.ok(end, "ends after 20 in a minute");
    // A burst of in-flight poses right after one correction: one rejection, the rest dropped quietly.
    const m2 = newMotion(start(-10, -30), T0);
    const first = validatePose(m2, pose(m2, 0, 1.5, 100), T0 + 100, c);
    assert.equal(first.kind, "reject");
    const next = [1, 2, 3].map((i) => validatePose(m2, pose(m2, 0, 1.5 + 0.1 * i, 100), T0 + 100 + i * 100, c).kind);
    assert.deepEqual(next, ["drop", "drop", "drop"]);
    assert.equal(m2.rejected, 1);
});

test("validate: more than 12 packets a second are dropped and counted", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(-10, -30), T0);
    const kinds = [];
    for (let i = 0; i < 20; i++) kinds.push(validatePose(m, pose(m, 0, 0.01, 40), T0 + i * 40, c).kind);
    assert.ok(kinds.filter((k) => k === "drop").length >= 7);
    assert.ok(m.dropped >= 7);
});

test("validate: a held animal (lying exhausted, a distressed stop) doesn't move", () => {
    const meters: Meters = {stamina: 0, exposure: 0, lyingUntil: (T0 + 20_000) / 1000};
    const c = ctx("red-fox", {}, meters, T0 / 1000);
    const m = newMotion(start(-10, -30), T0);
    const kinds = walk(m, c, 8, 0, 0.1, 100);
    assert.ok(kinds.includes("reject"), kinds.join(","));
});

// MARK: The mover's own poses pass the validator.

type Drive = (t: number) => Partial<ControlInput>;

function drive(slug: string, from: WirePose, seconds: number, steer: Drive, extra: Partial<AnimalFacts> = {}): {rejects: number; accepted: number; last: WirePose; modes: Set<Mode>} {
    const a = abilitiesOf(slug);
    const f = facts(slug, extra);
    const mc: MoveContext = {a, facts: f, terrain, sig: null};
    let s = startMover({x: from.x, y: from.y, z: from.z, yaw: from.yaw, mode: from.mode}, mc);
    const m = newMotion(from, T0);
    let rejects = 0;
    let accepted = 0;
    const modes = new Set<Mode>();
    for (let i = 1; i <= seconds * 60; i++) {
        s = stepMover(s, {...NO_INPUT, ...steer(i / 60)}, 1 / 60, mc);
        if (i % 6 === 0) {
            const now = T0 + Math.round((i / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, {a, facts: f, terrain, sig: null});
            if (v.kind === "reject") {
                rejects++;
                s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
            } else if (v.kind === "accept") accepted++;
            modes.add(s.mode);
        }
    }
    return {rejects, accepted, last: m.last, modes};
}

const dirOf = (angle: number) => ({dirX: Math.sin(angle), dirZ: Math.cos(angle), amount: 1});

test("mover: a fox wandering, running and sprinting for a minute is never corrected; the wall stops it", () => {
    const r = drive("red-fox", start(-10, -30), 60, (t) => ({...dirOf(t * 0.4), run: t % 10 > 5, sprint: t % 20 > 18}));
    assert.equal(r.rejects, 0);
    assert.ok(r.accepted > 500);
    const wall = drive("red-fox", start(-4, 0, "ground", 0.5, Math.PI / 2), 6, () => ({...dirOf(Math.PI / 2), run: true}));
    assert.equal(wall.rejects, 0);
    assert.ok(wall.last.x < 0, "the wall stopped it");
});

test("mover: an eagle takes off, flies, glides, banks and lands without a correction", () => {
    const r = drive("golden-eagle", start(-10, -30), 40, (t) => ({...dirOf(t * 0.3), takeoff: t > 0.5 && t < 0.55, vertical: t < 8 ? 1 : t > 30 ? -1 : 0, flap: t < 10, land: t > 35}), {zone: "mountains"});
    assert.equal(r.rejects, 0);
    assert.ok(r.modes.has("air") && r.modes.has("ground"), Array.from(r.modes).join(","));
});

test("mover: a salmon swims the sea and turns back at the shore; a duck walks in, paddles and dives", () => {
    const fish = drive("atlantic-salmon", start(40, 0, "swim", -2, -Math.PI / 2), 20, () => ({...dirOf(-Math.PI / 2), vertical: 0.2}), {zone: "open_ocean"});
    assert.equal(fish.rejects, 0);
    assert.ok(fish.last.x > 30, "still in the sea");
    const duck = drive("mallard", start(26, 5, "ground", 0.5, Math.PI / 2), 30, (t) => ({...dirOf(Math.PI / 2), vertical: t > 15 && t < 17 ? -1 : 0}), {zone: "river_lake"});
    assert.equal(duck.rejects, 0);
    assert.ok(duck.modes.has("paddle"), Array.from(duck.modes).join(","));
});

test("mover: a mole digs in and comes up; a gibbon climbs the tree", () => {
    const mole = drive("american-badger", start(-10, -30), 10, (t) => ({...dirOf(0), amount: t > 2 && t < 6 ? 1 : 0, dig: (t > 1 && t < 1.02) || (t > 7 && t < 7.02)}));
    assert.equal(mole.rejects, 0);
    assert.ok(mole.modes.has("burrow"));
    const gibbon = drive("lar-gibbon", start(4.5, -19.5, "ground", 0.5, Math.PI / 2), 8, (t) => ({climb: t > 0.5 && t < 0.52, vertical: t > 1 && t < 5 ? 1 : t > 5 ? -1 : 0}), {zone: "rainforest"});
    assert.equal(gibbon.rejects, 0);
    assert.ok(gibbon.modes.has("climb"));
});

// MARK: Edges (lane PC-EDGES)

test("validate: a tiring the server has just begun holds the rested caps for SIGNAL_GRACE_MS (the page hears the meters at 2 Hz), then not", () => {
    const rested = ctx("red-fox");
    const tired = ctx("red-fox", {}, {stamina: 0.3, exposure: 0, lyingUntil: 0});
    assert.ok(tired.sig?.noRun, "stamina 0.3: no run");
    const m = newMotion(start(-10, -30), T0);
    const step = rested.a.run * 0.1 * 0.9;
    let now = T0;
    const go = (c: ValidateContext) => {
        now += 100;
        return validatePose(m, pose(m, 0, step, 100, {clip: "run"}), now, c).kind;
    };
    for (let i = 0; i < 10; i++) assert.equal(go(rested), "accept");
    // Tired now on the server; the page runs on until it hears (≤ 0.5 s + a round trip).
    const within = Math.floor(SIGNAL_GRACE_MS / 100) - 1;
    for (let i = 0; i < within; i++) assert.equal(go(tired), "accept", `run pose ${i} inside the grace`);
    now += SIGNAL_GRACE_MS;
    const late = [0, 1, 2, 3].map(() => {
        m.resyncUntil = 0;
        return go(tired);
    });
    assert.ok(late.includes("reject"), `past the grace a tired run is too fast (${late.join(", ")})`);
    // Breaking into a run from a walk just as the tiring starts (nothing carried: the grace alone allows it).
    const w = newMotion(start(-10, -30), T0);
    let at = T0;
    for (let i = 0; i < 5; i++) {
        at += 100;
        assert.equal(validatePose(w, pose(w, 0, rested.a.walk * 0.1 * 0.8, 100), at, rested).kind, "accept");
    }
    at += 100;
    const breaks = validatePose(w, pose(w, 0, rested.a.run * 0.1 * 0.9, 100, {clip: "run"}), at, tired);
    assert.equal(breaks.kind, "accept", `a run begun inside the grace: ${JSON.stringify(breaks)}`);
    // A lying-down the page hasn't heard of: it keeps moving for the grace (longer than a stumble's, which the page
    // hears at once), then it is held.
    const lying = ctx("red-fox", {}, {stamina: 0, exposure: 0, lyingUntil: 1e9});
    assert.ok(lying.sig?.held, "lying: held");
    const h = newMotion(start(-10, -30), T0);
    let hn = T0;
    const runStep = () => pose(h, 0, rested.a.run * 0.1 * 0.9, 100, {clip: "run"});
    for (let i = 0; i < 5; i++) assert.equal(validatePose(h, runStep(), (hn += 100), rested).kind, "accept");
    for (let i = 0; i < 8; i++) {
        const v = validatePose(h, runStep(), (hn += 100), lying);
        assert.equal(v.kind, "accept", `moving ${(i + 1) * 100} ms into the lying-down: ${JSON.stringify(v)}`);
    }
    assert.ok(8 * 100 > HELD_GRACE_MS, "past a stumble's grace");
    hn += SIGNAL_GRACE_MS;
    const held = validatePose(h, runStep(), hn, lying);
    assert.ok(held.kind === "reject" && held.reason === "exhausted", `then held: ${JSON.stringify(held)}`);
    // (The grace is for its start: still tired, still capped.)
    assert.ok(SIGNAL_GRACE_MS >= 1000 / METER_HZ + 300, "longer than the meters' interval and a round trip");
});

test("validate: a non-swimmer's paddle count starts again where its step touches water it wades in", () => {
    // (A grey wolf: it wades to its belly, 27 cm, the scene's own depth; the cell at 30.5 is 25 cm.)
    const c = ctx("gray-wolf");
    assert.ok(lastShallow(c.a, terrain, {x: 30.5, z: 0}, {x: 31.5, z: 0})! > 0.2, "the wading cell is on the way");
    assert.equal(lastShallow(c.a, terrain, {x: 31.5, z: 0}, {x: 32.5, z: 0}), null, "all deep");
    // Far over its limit (PERF 12-04: a wolf's own reach, `paddle-reach.json`), from the wading cell's edge out to a
    // deeper one: its count is the step past the shallows.
    const over = c.a.paddleReach + 25;
    assert.ok(c.a.paddleReach > 1000, "a wolf swims kilometres");
    const m = newMotion(start(30.95, 0, "paddle", -0.05, Math.PI / 2), T0);
    m.paddled = over;
    const v = validatePose(m, pose(m, 0.15, 0, 400, {mode: "paddle", clip: "paddle"}), T0 + 400, c);
    assert.equal(v.kind, "accept", JSON.stringify(v));
    assert.ok(m.paddled < 0.2, `counted from the shallows (${m.paddled.toFixed(2)} m)`);
    // Past its limit, further out into deeper water: corrected each time, an edge, never toward a stumble.
    const far = newMotion(start(31.95, 0, "paddle", -0.05, Math.PI / 2), T0);
    for (let i = 0; i < 4; i++) {
        far.paddled = over;
        far.resyncUntil = 0;
        const r = validatePose(far, pose(far, 0.15, 0, 400, {mode: "paddle", clip: "paddle"}), far.last.t + 400, c);
        assert.ok(r.kind === "reject" && r.reason === "depth" && !r.stumble, `push ${i}: ${JSON.stringify(r)}`);
    }
    assert.equal(far.rejections.length, 0, "the paddle limit is an edge");
    assert.equal(far.edgeRejected, 4);
});

test("validate: an edge is corrected but never counts: thirty pushes into a wall stumble nothing and end nothing; a speeding cheat still does", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(-0.5, 0, "ground", 0.5, Math.PI / 2), T0);
    let now = T0;
    for (let i = 0; i < 30; i++) {
        now += 1000;
        m.resyncUntil = 0;
        const v = validatePose(m, {...pose(m, 0.6, 0, 1000), x: 0.3, yaw: Math.PI / 2, clip: "run"}, now, c);
        assert.ok(v.kind === "reject" && v.reason === "terrain" && !v.stumble && !v.end, `push ${i}: ${JSON.stringify(v)}`);
    }
    assert.equal(m.edgeRejected, 30);
    assert.equal(m.rejected, 30, "the audit still counts them");
    assert.equal(m.heldUntil, 0, "never held");
    // A cheat's speed: three stumble it, as before.
    const kinds = [];
    for (let i = 0; i < 3; i++) {
        now += 800;
        m.resyncUntil = 0;
        kinds.push(validatePose(m, {...pose(m, 0, 1.4, 100), t: now}, now, c));
    }
    assert.ok(kinds[2].kind === "reject" && kinds[2].stumble, "speed still stumbles");
});

test("validate: a pose within CLAMP_M of where the server's own path check stops it is kept there, uncorrected; further in is corrected", () => {
    const c = ctx("red-fox");
    const m = newMotion(start(-0.3, 0, "ground", 0.5, Math.PI / 2), T0);
    // (The wall's cells are x 0-1: 3 cm in.)
    const v = validatePose(m, {...pose(m, 0.33, 0, 300), yaw: Math.PI / 2}, T0 + 300, c);
    assert.equal(v.kind, "accept", JSON.stringify(v));
    assert.ok(m.last.x <= 0 && m.last.x >= -0.01 - 1e-9, `kept at the server's clamp (x ${m.last.x.toFixed(4)})`);
    assert.equal(m.clampedAtEdge, 1);
    // On the wire's grid: the pose a correction would send is the clamp, and a page standing there is accepted.
    const onCm = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
    assert.ok(onCm(m.last.x) && onCm(m.last.z), `the clamp on the grid (${m.last.x}, ${m.last.z})`);
    const back = {x: Math.round(m.last.x * 100) / 100, z: Math.round(m.last.z * 100) / 100};
    const stand = validatePose(m, {...pose(m, 0, 0, 100), ...back, yaw: Math.PI / 2, speed: 0, clip: "idle"}, T0 + 400, c);
    assert.equal(stand.kind, "accept", JSON.stringify(stand));
    const far = validatePose(m, {...pose(m, 0.3, 0, 300), yaw: Math.PI / 2}, T0 + 600, c);
    assert.ok(far.kind === "reject" && far.reason === "terrain", JSON.stringify(far));
    assert.ok(CLAMP_M >= 0.02 && CLAMP_M <= 0.1, "a hair, not a step");
});

test("validate EDGES on the test island: the core mover leaning on its wall, cliff, lake, sea and pens sends nothing the server corrects", () => {
    const cases = edgeCases("wild", terrain);
    assert.ok(cases.length >= 12, `${cases.length} edge cases`);
    const results = cases.map((c) => ({name: c.name, ...pushEdge(c, terrain)}));
    assert.deepEqual(results.filter((r) => r.rejections.length || r.ended).map((r) => `${r.name}: ${r.rejections.join("; ")}`), []);
    assert.ok(results.filter((r) => r.stopped).length >= 10, "stopped by its edge");
});

test("mover: its x and z are on the wire's grid (what the server is sent); a slow start's sub-centimetre steps carry over; practice's room (wire: false) keeps floats", () => {
    const a = abilitiesOf("red-fox");
    const c: MoveContext = {a, facts: facts("red-fox"), terrain, sig: null};
    let s = startMover({x: -10, y: 0.5, z: -30, yaw: 0.3, mode: "ground"}, c);
    const onCm = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
    const stalk = {...NO_INPUT, dirX: Math.sin(0.3), dirZ: Math.cos(0.3), amount: 1, stalk: true};
    for (let i = 0; i < 120; i++) {
        s = stepMover(s, stalk, 1 / 60, c);
        assert.ok(onCm(s.x) && onCm(s.z), `on the grid (${s.x}, ${s.z})`);
    }
    // A stalk (under a centimetre a frame) still gets where it goes: two seconds at its pace.
    const gone = Math.hypot(s.x + 10, s.z + 30);
    assert.ok(gone > a.walk * 0.5 * 1.2, `stalked ${gone.toFixed(3)} m`);
    let f = startMover({x: -10, y: 0.5, z: -30, yaw: 0.3, mode: "ground"}, {...c, wire: false});
    for (let i = 0; i < 10; i++) f = stepMover(f, stalk, 1 / 60, {...c, wire: false});
    assert.ok(!onCm(f.x) || !onCm(f.z), "floats without a wire");
});

test("mover: a sprint into the water brakes there at least as hard as on land (a splash, not a skate across it)", () => {
    const a = abilitiesOf("red-fox");
    const c: MoveContext = {a, facts: facts("red-fox"), terrain, sig: null};
    let s = startMover({x: 20, y: 0.5, z: 0, yaw: Math.PI / 2, mode: "ground"}, c);
    const sprint = {...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, run: true, sprint: true};
    let wet = -1;
    for (let i = 0; i < 180; i++) {
        s = stepMover(s, sprint, 1 / 60, c);
        if (wet < 0 && s.mode !== "ground") wet = i;
        if (wet >= 0 && i - wet === Math.ceil(ACCEL_TIME_S * 60) + 2) break;
    }
    assert.ok(wet > 0, "into the sea");
    assert.ok(s.speed <= Math.max(a.wade, a.paddle) + 0.05, `slowed to its water pace within ${ACCEL_TIME_S} s (${s.speed.toFixed(2)} m/s)`);
});

test("validate: a walker breaking into a run as it reaches the water is capped by the run it covered the step in, not the paddle it ends in", () => {
    const c = ctx("red-fox");
    // The fixture's lake (round (-20, -20), radius 8, 2 m deep: no wading edge): from its feet at a walk to paddling, at a run.
    const m = newMotion({...start(-11.9, -20, "ground", 0.5, -Math.PI / 2), clip: "walk", speed: c.a.walk}, T0);
    m.last.speed = c.a.walk;
    const v = validatePose(m, {...pose(m, -0.16, 0, 100), mode: "paddle", clip: "run"}, T0 + 100, c);
    assert.equal(v.kind, "accept", JSON.stringify(v));
    assert.deepEqual(Array.from(surfaceModesAlong(c.a, terrain, {x: -11.9, z: -20}, {x: -12.06, z: -20})).sort(), ["ground", "paddle"]);
    // Not a way to sprint across the water: paddle to paddle, a sprint's distance, is too fast.
    const m2 = newMotion(start(-20, -20, "paddle", -0.25, -Math.PI / 2), T0);
    const fast = validatePose(m2, {...pose(m2, -1.2, 0, 100), mode: "paddle", clip: "sprint"}, T0 + 100, c);
    assert.ok(fast.kind === "reject" && fast.reason === "speed", JSON.stringify(fast));
});

test("validate: after a page's hitch (its pose's time covers more than its 0.1 s frame moved) a sprint braking into the water is still carried from the speed its pose said; a claim over its last cap counts for nothing", () => {
    const c = ctx("gray-wolf"); // (wades to 27 cm, the scene's own depth: the fixture's shallows are 25 cm)
    // At a sprint on its feet, east toward the fixture's sea (x > 30: wading, then paddling).
    const m = newMotion({...start(24.5, 0, "ground", 0.5, Math.PI / 2), clip: "sprint"}, T0);
    let now = T0;
    for (let i = 0; i < 3; i++) {
        now += 100;
        assert.equal(validatePose(m, {...pose(m, 1.3, 0, 100), clip: "sprint", speed: 13.5}, now, c).kind, "accept");
    }
    // The hitch: 0.4 s between poses, a 0.1 s frame's distance (its mean speed reads a quarter of what it was going).
    // Its clip already says walk (the sprint key let go): only its claimed speed says how fast it is still going.
    now += 400;
    assert.equal(validatePose(m, {...pose(m, 1.35, 0, 400), clip: "walk", speed: 13.5}, now, c).kind, "accept");
    assert.ok(m.last.speed < 4, `the mean undercounts (${m.last.speed.toFixed(2)} m/s)`);
    // Into the shallows at once, braking at the mover's rate from 13.5: about 12 m/s over this step.
    now += 100;
    const into = validatePose(m, {...pose(m, 1.2, 0, 100), mode: "wade", clip: "walk", speed: 10.5}, now, c);
    assert.equal(into.kind, "accept", JSON.stringify(into));
    // A claim is never more than the cap its step had: a fox standing still saying 25 m/s gets nothing for it.
    const m2 = newMotion(start(-10, -30), T0);
    assert.equal(validatePose(m2, {...pose(m2, 0, 0.05, 100), speed: 25}, T0 + 100, c).kind, "accept");
    const v = validatePose(m2, {...pose(m2, 0, 2, 100), clip: "walk"}, T0 + 200, c);
    assert.ok(v.kind === "reject", "too far for a walk whatever its last pose said");
});

test("validate: a sprint carried into the shallows is braked there as on land: skating on across the water at a sprint is too fast", () => {
    const c = ctx("gray-wolf"); // (wades to 27 cm, the scene's own depth: the fixture's shallows are 25 cm)
    // Wading along the fixture's shallow edge (x 30-31) at a sprint's speed, its last pose saying 14 m/s.
    const m = newMotion({...start(30.5, -20, "wade", 0.25, 0), clip: "sprint", speed: 14}, T0);
    m.lastCap = 14;
    m.lastClaimed = 14;
    let now = T0;
    const kinds: string[] = [];
    for (let i = 0; i < 4; i++) {
        now += 100;
        kinds.push(validatePose(m, {...pose(m, 0, 1.3, 100), mode: "wade", clip: "walk", speed: 13}, now, c).kind);
    }
    assert.ok(kinds.includes("reject"), `braked within 0.4 s (${kinds.join(", ")})`);
});

test("validate: the shore scans visit every cell a step crosses, a corner clipped by a centimetre too", () => {
    const seen: string[] = [];
    // Past the corner of four cells by a hair: z = 1 is crossed 1.2 cm before x = 1, so the step clips cell (0, 0).
    crossedCells({x: 0.97, z: 1.02}, {x: 1.09, z: 0.89}, (x, z) => seen.push(`${Math.floor(x)},${Math.floor(z)}`));
    assert.deepEqual(seen, ["0,1", "0,0", "1,0"]);
    // (An island whose square is not whole metres: its lines are at its −half and whole metres from there.)
    const town: string[] = [];
    crossedCells({x: 0.1, z: 0.5}, {x: 0.3, z: 0.5}, (x) => town.push((x + 0.8).toFixed(2)), -316.8);
    assert.equal(town.length, 2, "crosses x = 0.2 (−316.8 + 317)");
    const one: string[] = [];
    crossedCells({x: 5.2, z: 5.2}, {x: 5.3, z: 5.4}, (x, z, leaves) => one.push(`${Math.floor(x)},${Math.floor(z)},${leaves}`));
    assert.deepEqual(one, ["5,5,1"]);
});

/**
 * The owner, 2026-12-02: "when im a bird flying, i'm unable to land on rooves of houses". A sparrow flown over a town
 * house and asked to land comes down onto its roof (on its feet, at the roof's top), walks on it, and takes off again,
 * every pose (10 Hz) accepted by the server's validator, with the house's solid in place. A fox is never allowed up
 * there, and a rock's top on the wild island is still landed beside, never on.
 */
test("roofs: a flyer lands on a town house's roof, walks on it and takes off, every pose validated; never a walker", async () => {
    const {CELL, WATER_KIND, SolidIndex, standingCell} = await import("@/ark-control/terrain").then(async (t) => ({...t, SolidIndex: (await import("@/ark-control/solids")).SolidIndex}));
    const {canSwitch, cellAllows} = await import("@/ark-control/rules");
    type Cell = import("@/ark-control/terrain").TerrainCell;
    type Ter = import("@/ark-control/terrain").Terrain;
    // A house 10 × 10 m, its roof's top 6 m over flat ground (its flight floor 0.3 m over it, as the town bakes it).
    const inHouse = (x: number, z: number) => Math.abs(x) < 5 && z > 0 && z < 10;
    const street: Cell = {height: 0, flags: CELL.WALK, zone: "farm_garden", depth: 0, water: WATER_KIND.NONE, slope: 0, pen: 0, climbTop: 0, surface: 0, floor: 0};
    const house: Cell = {...street, flags: CELL.BLOCKED | CELL.ROOF, floor: 6.3};
    const solid = {kind: "building" as const, id: "house", y0: 0, y1: 6, gap: 0, shape: "box" as const, x: 0, z: 5, cos: 1, sin: 0, hx0: -5, hx1: 5, hz0: -5, hz1: 5};
    const town: Ter = {island: "town", half: 300, cell: (x, z) => (Math.abs(x) < 300 && Math.abs(z) < 300 ? (inHouse(x, z) ? house : street) : null), height: () => 0, solids: new SolidIndex([solid])};
    const sparrow = abilitiesOf("house-sparrow");
    const fox = abilitiesOf("red-fox");
    const f = facts("house-sparrow", {zone: "farm_garden"});
    for (const smooth of [false, true]) {
        const c = {a: sparrow, facts: f, terrain: town, sig: null, smooth};
        let s = startMover({x: 0, y: 8, z: -6, yaw: 0, mode: "air"}, c);
        const m = newMotion({x: 0, y: 8, z: -6, yaw: 0, pitch: 0, roll: 0, mode: "air", clip: "flap", speed: 0}, T0);
        const rejected: string[] = [];
        let i = 0;
        const run = (seconds: number, input: (t: number) => ControlInput) => {
            for (let k = 0; k < seconds * 60; k++) {
                i++;
                s = stepMover(s, input(i / 60), 1 / 60, c);
                if (i % 6 !== 0) continue;
                const now = T0 + Math.round((i / 60) * 1000);
                const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
                if (v.kind === "reject") {
                    rejected.push(`${(i / 60).toFixed(2)} ${v.reason} ${s.mode} ${s.clip} y ${s.y.toFixed(2)} z ${s.z.toFixed(2)}`);
                    s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0};
                }
            }
        };
        // Over the roof (flapping, level), then asked to land there.
        run(2, () => ({...NO_INPUT, dirZ: 1, amount: 0.5, flap: true}));
        assert.ok(inHouse(s.x, s.z) && String(s.mode) === "air", `${smooth}: over the house (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) ${s.mode}`);
        run(3, () => ({...NO_INPUT, land: true}));
        assert.equal(s.mode, "ground", `${smooth}: landed (${rejected.join("; ")})`);
        assert.ok(inHouse(s.x, s.z) && Math.abs(s.y - 6) < 0.01 && Math.abs(m.last.y - 6) < 0.01, `${smooth}: on the roof's top: y ${s.y}, the server's ${m.last.y}`);
        // A short walk along the roof: on its feet at the roof's height.
        const z0 = s.z;
        run(1.5, () => ({...NO_INPUT, dirZ: 1, amount: 0.5}));
        assert.ok(s.mode === "ground" && s.z > z0 + 0.1 && inHouse(s.x, s.z) && Math.abs(s.y - 6) < 0.01, `${smooth}: walked on the roof to z ${s.z.toFixed(2)}, y ${s.y.toFixed(2)}`);
        // Take-off from the roof.
        const t0 = i / 60;
        run(1.5, (t) => ({...NO_INPUT, takeoff: t < t0 + 0.02, flap: true, vertical: 0.6}));
        assert.ok(String(s.mode) === "air" && s.y > 6.3, `${smooth}: took off: ${s.mode} y ${s.y.toFixed(2)}`);
        assert.deepEqual(rejected, [], `${smooth}: no pose of it corrected`);
    }
    // Never a walker on the roof; not a rock's top on the wild island (no ROOF landing there, as before).
    const roof = standingCell(town, 0, 5, "ground", 6);
    assert.ok(roof.cell?.onRoof && roof.ground === 6, "a body on its feet at the roof's height stands on it");
    assert.equal(standingCell(town, 0, 5, "ground", 0).cell?.onRoof, undefined, "at the ground's height it is in the building (blocked)");
    assert.ok(cellAllows(sparrow, f, "ground", roof.cell, 6, 6).ok, "a sparrow may stand there");
    assert.equal(cellAllows(fox, facts("red-fox"), "ground", roof.cell, 6, 6).ok, false, "a fox may not");
    const m = newMotion({x: 0, y: 0, z: -0.05, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0}, T0);
    const v = validatePose(m, {seq: 1, t: T0 + 100, x: 0, y: 6, z: 0.05, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 0.5, flags: 0}, T0 + 100, {a: fox, facts: facts("red-fox"), terrain: town, sig: null});
    // (Refused, or kept at the house's wall on the ground: the server's clamp.)
    assert.ok(v.kind === "reject" || (m.last.y < 0.01 && !inHouse(m.last.x, m.last.z)), `a fox's pose up on the roof is never kept there: ${JSON.stringify(v)}`);
    const wild: Ter = {...town, island: "wild"};
    assert.equal(standingCell(wild, 0, 5, "ground", 6).cell?.onRoof, undefined, "the wild island's rocks: no standing on their tops");
    assert.equal(canSwitch(sparrow, "air", "ground", standingCell(wild, 0, 5, "ground", 6).cell, 6.3, 0), false, "it lands beside a rock, as before");
});
