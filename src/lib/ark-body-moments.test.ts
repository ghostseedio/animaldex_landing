/**
 * Resume14 items 5, 5b and 5c (owner 2026-12-04: "do animals produce dung btw? i don't see animations for it or anything",
 * "same for animals peeing", "if under player control, it should be automatic when animal needs to poop or pee it blocks
 * control for a moment"): marks sized by the body, urination and territory marking on the same id-and-clock schedule as
 * dung, each kind's stance; a steered animal held for its moment, the server taking a claim only when one is due and
 * holding it still, the watchers told.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {DUNG_LIFE_SECONDS, URINE_LIFE_SECONDS, bodyMoments, dungDrops, dungSize, markerOf, momentIsDung, momentPose, momentSeconds, sexOf, urineDrying, urineSize} from "@/ark-scene/dung";
import {PracticeRoom} from "@/ark-practice/room";
import {calmForMoment, heldStance, hasMoments, momentBits, momentDue, momentOfBits, MOMENT_START_GRACE_S, MOMENT_WAIT_S, nextMoment} from "@/ark-control/moments";
import {abilitiesOf} from "@/ark-control/species";
import {HELD_GRACE_MS, newMotion, validatePose, type Motion, type ValidateContext} from "@/ark-control/validate";
import {decodeBinary, encodePose, ENTITY_FLAG, POSE_FLAG, type PoseMessage, type WirePose} from "@/ark-control/protocol";
import {heldSignals} from "@/ark-scene/control/mover";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
import {remoteMoment, remoteStance} from "@/ark-scene/control/scene-watch";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {ARK_DAY_MS} from "@/lib/ark-clock";

const DAY = ARK_DAY_MS / 1000;
const EPOCH = 1_796_000_000;

test("a mark is the size its body makes it: a fox's a few cm, a cow's a pat, an elephant's over half a metre", () => {
    assert.ok(dungSize(0.7) < 0.1);
    assert.ok(Math.abs(dungSize(2.5) - 0.3) < 0.01);
    assert.equal(dungSize(6), 0.6);
    assert.ok(urineSize("urine", 2.4) > 0.5 && urineSize("urine", 0.5) < 0.15, "a cow's patch over half a metre, a small dog's a hand");
    assert.ok(urineSize("mark", 1.2) < urineSize("urine", 1.2), "a mark is a spray, smaller");
});

test("who marks territory: canids, cats, hippos, rhinos; not the prairie dog, the flying fox, the sea lions", () => {
    for (const slug of ["gray-wolf", "red-fox", "domestic-dog", "maned-wolf", "african-wild-dog", "coyote", "dhole"]) assert.equal(markerOf(slug), "canid", slug);
    for (const slug of ["african-lion", "bengal-tiger", "snow-leopard", "cheetah", "domestic-cat", "domestic-cat-calico", "eurasian-lynx", "bobcat"]) assert.equal(markerOf(slug), "felid", slug);
    assert.equal(markerOf("common-hippopotamus"), "hippo");
    assert.equal(markerOf("black-rhinoceros"), "rhino");
    for (const slug of ["black-tailed-prairie-dog", "large-flying-fox", "california-sea-lion", "aardwolf", "golden-lion-tamarin", "asiatic-rhinoceros-beetle", "red-deer", "portuguese-dogfish"]) assert.equal(markerOf(slug), null, slug);
    assert.equal(momentIsDung("mark", "common-hippopotamus"), true, "a hippo spreads its dung");
    assert.equal(momentIsDung("mark", "gray-wolf"), false, "a wolf's mark is urine");
});

test("urination and marks: the same for every viewer, by diet and kind, dung's keys unchanged, gone after their life", () => {
    const zebra = bodyMoments("zebra-1", "plains-zebra", "plants", null, EPOCH, DAY);
    assert.deepEqual(zebra, bodyMoments("zebra-1", "plains-zebra", "plants", null, EPOCH, DAY));
    const dung = zebra.filter((m) => m.kind === "dung");
    assert.deepEqual(dung.map((m) => m.key), dungDrops("zebra-1", "plants", EPOCH, DAY).map((d) => d.key), "dung as before");
    assert.ok(zebra.some((m) => m.kind === "urine"), "a grazer urinates");
    assert.ok(!zebra.some((m) => m.kind === "mark"), "a zebra does not mark");
    assert.ok(zebra.every((m) => EPOCH - m.at <= (m.kind === "dung" ? DUNG_LIFE_SECONDS : URINE_LIFE_SECONDS) && m.at <= EPOCH));
    // Over an Ark day: a wolf marks often, more as a male; a lion sprays.
    const count = (id: string, slug: string, diet: "plants" | "meat", sex: "m" | "f", kind: string) => {
        let n = 0;
        for (let t = EPOCH; t < EPOCH + DAY; t += URINE_LIFE_SECONDS) n += bodyMoments(id, slug, diet, sex, t, DAY, URINE_LIFE_SECONDS).filter((m) => m.kind === kind && m.at > t - URINE_LIFE_SECONDS).length;
        return n;
    };
    const male = count("w1", "gray-wolf", "meat", "m", "mark");
    const female = count("w1", "gray-wolf", "meat", "f", "mark");
    assert.ok(male >= 8 && male <= 12 && female >= 3 && female <= 5, `${male} ${female}`);
    assert.ok(count("c1", "plains-zebra", "plants", "m", "urine") >= 8, "about 9 a day for a grazer");
    assert.ok(count("l1", "african-lion", "meat", "m", "mark") >= 6, "a lion sprays");
    assert.equal(sexOf("x", "f"), "f");
    assert.equal(sexOf("x", null), sexOf("x", undefined), "the coin by its id");
});

test("a wet patch dries from its edge in minutes; none after", () => {
    assert.ok(urineDrying(1) > 0 && urineDrying(1) < 1, "spreading at first");
    assert.ok(urineDrying(10) > 0.95);
    assert.ok(urineDrying(URINE_LIFE_SECONDS * 0.75) < 0.55);
    assert.equal(urineDrying(URINE_LIFE_SECONDS), 0);
    assert.ok(URINE_LIFE_SECONDS <= 10 * 60);
});

test("stances: a male canid lifts a leg (a roll), a squat for others, a cat's spray stands, a horse's standing stretch; eased in and out", () => {
    const p = {x: 0, z: 0};
    const mid = (kind: "urine" | "mark", slug: string, diet: "plants" | "meat", length: number, sex: "m" | "f") => momentPose(kind, p, 0, 0, diet, length, slug, sex, momentSeconds(kind, length) / 2)!;
    assert.ok(mid("mark", "gray-wolf", "meat", 1.4, "m").roll > 0.15);
    assert.ok(mid("mark", "gray-wolf", "meat", 1.4, "f").pitch < -0.1 && mid("mark", "gray-wolf", "meat", 1.4, "f").roll === 0);
    assert.ok(mid("urine", "domestic-dog", "meat", 0.9, "m").pitch < -0.1, "a plain urination: a squat");
    assert.ok(mid("mark", "bengal-tiger", "meat", 2.8, "m").pitch > 0, "a spray: rear raised");
    const horse = mid("urine", "domestic-horse", "plants", 2.2, "m");
    assert.ok(horse.pitch < 0 && horse.pitch > -0.1, "the standing stretch");
    assert.equal(Math.abs(momentPose("urine", p, 0, 0, "plants", 2.2, "domestic-horse", "m", 0)!.pitch), 0, "eased in from standing");
    assert.equal(momentPose("urine", p, 0, 0, "plants", 2.2, "domestic-horse", "m", momentSeconds("urine", 2.2)), null, "over");
    assert.ok(momentSeconds("urine", 2.2) > momentSeconds("urine", 0.8), "a big grazer stands longer");
});

test("steered: who has moments, the next one, and the server's check agree; one taken is not taken again", () => {
    assert.equal(hasMoments("red-deer", 1.8), true);
    assert.equal(hasMoments("bald-eagle", 0.9), false, "a bird: none");
    assert.equal(hasMoments("house-mouse", 0.09), false, "too small to see");
    let found = 0;
    for (let t = EPOCH; t < EPOCH + DAY && found < 5; t += 7) {
        const next = nextMoment("deer-1", "red-deer", 1.8, t, -Infinity);
        if (!next) continue;
        found++;
        assert.ok(next.at <= t && t - next.at <= MOMENT_WAIT_S);
        const due = momentDue("deer-1", "red-deer", 1.8, next.kind, t + 0.3, -Infinity);
        assert.equal(due?.key, next.key, "the server finds the same moment");
        assert.equal(momentDue("deer-1", "red-deer", 1.8, next.kind, t + 0.3, next.at), null, "taken: not again");
        assert.notEqual(nextMoment("deer-1", "red-deer", 1.8, t, next.at)?.key, next.key);
    }
    assert.ok(found >= 5);
    const walk = abilitiesOf("red-deer").walk;
    assert.equal(calmForMoment({mode: "ground", speed: walk, clip: "walk"}, walk, false), true);
    assert.equal(calmForMoment({mode: "ground", speed: walk * 2, clip: "run"}, walk, false), false, "running");
    assert.equal(calmForMoment({mode: "swim", speed: 0, clip: "swim"}, walk, false), false, "in the water");
    assert.equal(calmForMoment({mode: "climb", speed: 0, clip: "climb"}, walk, false), false, "on a climb");
    assert.equal(calmForMoment({mode: "ground", speed: 0, clip: "leap", leaping: true}, walk, false), false, "in a jump");
    assert.equal(calmForMoment({mode: "ground", speed: 0, clip: "idle"}, walk, true), false, "hunting or hunted");
    for (const kind of ["dung", "urine", "mark"] as const) {
        const b = momentBits(kind);
        assert.equal(momentOfBits(b.dung, b.urine), kind);
    }
    assert.equal(momentOfBits(false, false), null);
});

test("steered: held, the stick is ignored and it slows to a stop", () => {
    const terrain = new GridTerrain();
    const a = abilitiesOf("red-deer");
    const c: MoveContext = {a, facts: {id: "deer-1", slug: "red-deer", zone: "grassland", area: null, enclosure: null}, terrain, sig: heldSignals(null)} as MoveContext;
    let s = startMover({x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, c);
    s = {...s, speed: a.walk};
    for (let i = 0; i < 60; i++) s = stepMover(s, {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1, run: true}, 1 / 60, c);
    assert.ok(s.speed < 0.01, `stopped: ${s.speed}`);
    assert.ok(Math.abs(s.z + 30) < a.walk, "no further than its stop");
});

/** The server's side: a deer on the validator, at the epoch (s) of a moment due for it. */
function serverCase(): {m: Motion; c: ValidateContext; now: number; kind: "dung" | "urine" | "mark"; seconds: number} {
    let t = EPOCH;
    let next = nextMoment("deer-1", "red-deer", 1.8, t, -Infinity);
    while (!next) next = nextMoment("deer-1", "red-deer", 1.8, (t += 5), -Infinity);
    const c: ValidateContext = {a: abilitiesOf("red-deer"), facts: {id: "deer-1", slug: "red-deer", zone: "grassland", area: null, enclosure: null}, terrain: new GridTerrain(), sig: null};
    const start: WirePose = {x: -10, y: 0.5, z: -30, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0};
    return {m: newMotion(start, t * 1000), c, now: t * 1000, kind: next.kind, seconds: next.seconds};
}

function poseAt(m: Motion, dz: number, dtMs: number, flags: number): PoseMessage {
    const last = m.last;
    return {seq: (last.seq + 1) & 0xffff, t: last.t + dtMs, x: last.x, y: last.y, z: last.z + dz, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: dz ? "walk" : "idle", speed: dz ? dz * 10 : 0, flags};
}

test("server: a claim for a moment due now holds it still for the moment's time; moving then is refused as held", () => {
    const {m, c, now, kind, seconds} = serverCase();
    const bits = momentBits(kind);
    const flags = (bits.dung ? POSE_FLAG.MOMENT_DUNG : 0) | (bits.urine ? POSE_FLAG.MOMENT_URINE : 0);
    let t = now;
    // Still in the moment: accepted, and the server keeps it.
    for (let i = 0; i < 5; i++) assert.equal(validatePose(m, poseAt(m, 0, 100, flags), (t += 100), c).kind, "accept");
    assert.equal(m.moment?.kind, kind);
    assert.ok(Math.abs(m.moment!.until - m.moment!.since - seconds * 1000) < 1e-6);
    t = Math.max(t, m.moment!.since + HELD_GRACE_MS + 50);
    const moved = validatePose(m, poseAt(m, 0.3, 100, flags), (t += 100), c);
    assert.ok(moved.kind === "reject" && moved.reason === "held", JSON.stringify(moved));
    // After its time: free again, and the same moment is not taken a second time.
    t = m.moment!.until + 2000;
    const free = validatePose(m, poseAt(m, 0.15, 100, flags), (t += 100), c);
    assert.equal(free.kind, "accept");
    assert.ok(!m.moment || t >= m.moment.until, "not taken again");
});

test("server: a claim with no moment due is ignored (moving accepted)", () => {
    const {m, c, now} = serverCase();
    // A urine claim an hour later than any moment's wait: nothing due of that key.
    const late = newMotion(m.last, now + 3_600_000);
    let t = now + 3_600_000;
    let accepted = 0;
    for (let i = 0; i < 10; i++) {
        const due = momentDue("deer-1", "red-deer", 1.8, "mark", t / 1000, -Infinity);
        assert.equal(due, null, "a deer never marks");
        if (validatePose(late, poseAt(late, 0.12, 100, POSE_FLAG.MOMENT_DUNG | POSE_FLAG.MOMENT_URINE), (t += 100), c).kind === "accept") accepted++;
    }
    assert.equal(accepted, 10);
    assert.equal(late.moment ?? null, null);
});

test("the wire: a pose's moment bits reach the server, and the watchers' flags say which", () => {
    const pose: PoseMessage = {seq: 1, t: 5, x: 1, y: 0.5, z: 2, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0, flags: POSE_FLAG.MOMENT_URINE | POSE_FLAG.STILL};
    const back = decodeBinary(encodePose(pose, 0.01), 0.01);
    assert.ok(back && back.type === "pose" && (back.pose.flags & POSE_FLAG.MOMENT_URINE) !== 0 && (back.pose.flags & POSE_FLAG.MOMENT_DUNG) === 0);
    assert.equal(remoteMoment({flags: ENTITY_FLAG.MOMENT_DUNG}), "dung");
    assert.equal(remoteMoment({flags: ENTITY_FLAG.MOMENT_DUNG | ENTITY_FLAG.MOMENT_URINE | ENTITY_FLAG.HELD}), "mark");
    assert.equal(remoteMoment({flags: ENTITY_FLAG.HELD}), null);
    // A watcher's remote in a wolf's mark stands with a leg lifted (by its id's coin, the same as the steerer's).
    const ids = ["w-1", "w-2", "w-3", "w-4", "w-5", "w-6"];
    const lifted = ids.map((id) => remoteStance({x: 0, z: 0, yaw: 0, moving: false} as {x: number; z: number; yaw: number; moving: boolean; pitch?: number; roll?: number}, {kind: "mark", since: Date.now() / 1000 - 1}, "gray-wolf", id, 1.4)).filter((p) => (p.roll ?? 0) > 0.1);
    assert.ok(lifted.length > 0 && lifted.length < ids.length, "males lift a leg, females squat");
    assert.equal(remoteStance({x: 0, z: 0, yaw: 0, moving: true} as {x: number; z: number; yaw: number; moving: boolean; pitch?: number; roll?: number}, {kind: "dung", since: 0}, "red-deer", "d", 1.8).pitch, undefined, "moving: as it is");
});

test("practice as live: its moment holds it on its world clock, the stick ignored, then control returns; stance eased", () => {
    // (The first moment of the deer's day, and the world's clock just after it came.)
    let t = EPOCH;
    let next = nextMoment("deer-1", "red-deer", 1.8, t, -Infinity);
    while (!next) next = nextMoment("deer-1", "red-deer", 1.8, (t += 5), -Infinity);
    // (Taken a little before it came: none in a steer's first seconds, `MOMENT_START_GRACE_S`.)
    let clockMs = (t - MOMENT_START_GRACE_S) * 1000;
    const room = new PracticeRoom({animal: {id: "deer-1", slug: "red-deer", zone: "grassland", area: null}, start: {x: -10, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0, clock: () => clockMs});
    const push = {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1};
    let now = 0;
    assert.equal(room.step(NO_INPUT, 1 / 30, (now += 33)).moment ?? null, null);
    clockMs = t * 1000;
    let f = room.step(push, 1 / 30, (now += 33));
    assert.equal(f.moment?.kind, next.kind);
    assert.ok(Math.abs(f.moment!.until - f.moment!.start - next.seconds) < 1e-9);
    const z0 = f.z;
    for (let i = 0; i < 30 * (next.seconds - 0.5); i++) {
        clockMs += 33;
        f = room.step(push, 1 / 30, (now += 33));
        assert.ok(f.moment, `held at ${i}`);
    }
    assert.ok(Math.abs(f.z - z0) < 0.05, `stayed put: moved ${f.z - z0}`);
    // Its time over: the stick moves it again, and the same moment is not taken twice.
    for (let i = 0; i < 60; i++) {
        clockMs += 33;
        f = room.step(push, 1 / 30, (now += 33));
    }
    assert.ok(!f.moment || f.moment.key !== next.key, "not the same moment again");
    assert.ok(f.z - z0 > 0.5, `walks on: ${f.z - z0}`);
    // The stance: nothing before or after, eased at its ends, the most in its middle.
    assert.equal(heldStance(next.kind, -0.1, next.seconds, "red-deer", "deer-1", 1.8), null);
    assert.equal(heldStance(next.kind, next.seconds, next.seconds, "red-deer", "deer-1", 1.8), null);
    const mid = heldStance("dung", 2, 5, "red-deer", "deer-1", 1.8)!;
    const edge = heldStance("dung", 0.1, 5, "red-deer", "deer-1", 1.8)!;
    assert.ok(Math.abs(mid.pitch) > Math.abs(edge.pitch) && mid.pitch < 0);
});

test("practice: no moment begins while it runs, and a running one waits till it walks", () => {
    let t = EPOCH;
    let next = nextMoment("deer-1", "red-deer", 1.8, t, -Infinity);
    while (!next) next = nextMoment("deer-1", "red-deer", 1.8, (t += 5), -Infinity);
    let clockMs = (t - 5 - MOMENT_START_GRACE_S) * 1000;
    const room = new PracticeRoom({animal: {id: "deer-1", slug: "red-deer", zone: "grassland", area: null}, start: {x: -10, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0, clock: () => clockMs});
    const run = {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1, run: true};
    let now = 0;
    // (Up to speed before it comes.)
    for (let i = 0; i < 90; i++) room.step(run, 1 / 30, (now += 33));
    clockMs = (t + 1) * 1000;
    for (let i = 0; i < 30; i++) assert.equal(room.step(run, 1 / 30, (now += 33)).moment ?? null, null, "not while running");
    // Let go: it slows to a walk, then the moment that waited comes.
    let f = room.step(NO_INPUT, 1 / 30, (now += 33));
    for (let i = 0; i < 120 && !f.moment; i++) f = room.step(NO_INPUT, 1 / 30, (now += 33));
    assert.equal(f.moment?.key, next.key);
});

test("SURFACES resume15: none in a steer's first seconds: a moment waiting when it was taken comes only after MOMENT_START_GRACE_S, then as before", () => {
    let t = EPOCH;
    let next = nextMoment("deer-1", "red-deer", 1.8, t, -Infinity);
    while (!next) next = nextMoment("deer-1", "red-deer", 1.8, (t += 5), -Infinity);
    // Taken just after its moment came, standing still (calm): before, held at once for its seconds.
    let clockMs = (t + 1) * 1000;
    const room = new PracticeRoom({animal: {id: "deer-1", slug: "red-deer", zone: "grassland", area: null}, start: {x: -10, z: -30, yaw: 0}, terrain: new GridTerrain(), now: 0, clock: () => clockMs});
    let now = 0;
    for (let i = 0; i < 30 * (MOMENT_START_GRACE_S - 1); i++) {
        clockMs += 33;
        assert.equal(room.step(NO_INPUT, 1 / 30, (now += 33)).moment ?? null, null, `none at ${(i / 30).toFixed(1)} s`);
    }
    let f = room.step(NO_INPUT, 1 / 30, (now += 33));
    for (let i = 0; i < 90 && !f.moment; i++) {
        clockMs += 33;
        f = room.step(NO_INPUT, 1 / 30, (now += 33));
    }
    assert.equal(f.moment?.key, next.key, "the one that waited, once its first seconds are over");
});
