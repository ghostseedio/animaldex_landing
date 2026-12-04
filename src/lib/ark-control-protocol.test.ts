import assert from "node:assert/strict";
import test from "node:test";
import {
    angleDelta,
    CLIPS,
    decodeBinary,
    encodeCorrection,
    encodeMeter,
    encodePing,
    encodePong,
    encodePose,
    encodeSnapshot,
    MODES,
    MSG,
    MSG_RESERVED_NPC,
    POSE_BYTES,
    SNAPSHOT_ENTITY_BYTES,
    SNAPSHOT_ENTITY_PITCH_BYTES,
    SNAPSHOT_FLAG,
    SNAPSHOT_HEADER_BYTES,
    parseClientText,
    unwrapMs,
    wrapAngle
} from "@/ark-control/protocol";
import {ClockSync} from "@/ark-control/clock";
import {EXTRAPOLATE_MS, INTERP_DELAY_MS, RemoteTrack, SmoothTrack, type Sample} from "@/ark-control/interp";

const near = (a: number, b: number, eps: number, what = "") => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} vs ${b} (±${eps})`);

test("protocol: a pose survives the wire to a centimetre and a fraction of a degree", () => {
    const pose = {seq: 65535, t: 4_000_000_123, x: -131.23, y: 12.34, z: 87.65, yaw: 5.9, pitch: -0.4, roll: 0.3, mode: "air" as const, clip: "bank_l" as const, speed: 12.3, flags: 5};
    const buffer = encodePose(pose, 0.01);
    assert.equal(buffer.byteLength, POSE_BYTES);
    const decoded = decodeBinary(buffer, 0.01);
    assert.equal(decoded?.type, "pose");
    if (decoded?.type !== "pose") return;
    const p = decoded.pose;
    assert.equal(p.seq, 65535);
    assert.equal(p.t, 4_000_000_123);
    near(p.x, pose.x, 0.006, "x");
    near(p.z, pose.z, 0.006, "z");
    near(p.y, pose.y, 0.006, "y");
    near(Math.abs(angleDelta(p.yaw, pose.yaw)), 0, 0.0002, "yaw");
    near(p.pitch, pose.pitch, 0.007, "pitch");
    assert.equal(p.mode, "air");
    assert.equal(p.clip, "bank_l");
    near(p.speed, 12.3, 0.051, "speed");
    assert.equal(p.flags, 5);
});

test("protocol: a 2 cm island unit carries ±655 m", () => {
    const decoded = decodeBinary(encodePose({seq: 1, t: 1, x: 640, y: 0, z: -640, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 1, flags: 0}, 0.02), 0.02);
    assert.ok(decoded?.type === "pose");
    if (decoded?.type === "pose") {
        near(decoded.pose.x, 640, 0.011);
        near(decoded.pose.z, -640, 0.011);
    }
});

test("protocol: a snapshot is 9 B plus 14 B an animal, and round-trips every mode and clip", () => {
    const entities = MODES.map((mode, i) => ({idx: 1000 + i, x: i * 3.21 - 10, y: -i * 0.5, z: 50 - i, yaw: i * 0.7, roll: 0.1 * i - 0.3, mode, clip: CLIPS[(i * 5) % CLIPS.length], phase: i / 10, speed: i * 1.5, flags: i}));
    const buffer = encodeSnapshot({tick: 123456, ack: 42, flags: 3, entities}, 0.01);
    assert.equal(buffer.byteLength, SNAPSHOT_HEADER_BYTES + entities.length * SNAPSHOT_ENTITY_BYTES);
    const decoded = decodeBinary(buffer, 0.01);
    assert.ok(decoded?.type === "snapshot");
    if (decoded?.type !== "snapshot") return;
    assert.equal(decoded.snapshot.tick, 123456);
    assert.equal(decoded.snapshot.ack, 42);
    assert.equal(decoded.snapshot.entities.length, entities.length);
    decoded.snapshot.entities.forEach((e, i) => {
        assert.equal(e.idx, entities[i].idx);
        assert.equal(e.mode, entities[i].mode);
        assert.equal(e.clip, entities[i].clip);
        near(e.x, entities[i].x, 0.006);
        near(Math.abs(angleDelta(e.yaw, wrapAngle(entities[i].yaw))), 0, 0.025);
        assert.equal(e.flags, entities[i].flags);
    });
});

test("protocol: a snapshot with SNAPSHOT_FLAG.PITCH carries each animal's pitch (15 B); without it, none and 14 B", () => {
    const e = {idx: 7, x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.9, roll: 0.2, mode: "swim" as const, clip: "swim" as const, phase: 0, speed: 2, flags: 0};
    const withPitch = encodeSnapshot({tick: 1, ack: 0, flags: SNAPSHOT_FLAG.PITCH, entities: [e, {...e, idx: 8, pitch: 1.2}]}, 0.01);
    assert.equal(withPitch.byteLength, SNAPSHOT_HEADER_BYTES + 2 * SNAPSHOT_ENTITY_PITCH_BYTES);
    const d = decodeBinary(withPitch, 0.01);
    assert.ok(d?.type === "snapshot");
    if (d?.type !== "snapshot") return;
    near(d.snapshot.entities[0].pitch!, -0.9, 0.013);
    near(d.snapshot.entities[1].pitch!, 1.2, 0.013);
    near(d.snapshot.entities[1].roll, 0.2, 0.013);
    const without = encodeSnapshot({tick: 1, ack: 0, flags: 0, entities: [e]}, 0.01);
    assert.equal(without.byteLength, SNAPSHOT_HEADER_BYTES + SNAPSHOT_ENTITY_BYTES);
    const w = decodeBinary(without, 0.01);
    assert.ok(w?.type === "snapshot" && w.snapshot.entities[0].pitch === undefined);
    assert.equal(parseClientText(JSON.stringify({t: "hello", proto: 1, island: "wild", pitch: true}))?.t === "hello" && (parseClientText(JSON.stringify({t: "hello", proto: 1, island: "wild", pitch: true})) as {pitch?: true}).pitch, true);
    assert.equal((parseClientText(JSON.stringify({t: "hello", proto: 1, island: "wild", pitch: "yes"})) as {pitch?: true}).pitch, undefined);
});

test("protocol: corrections, meters, ping and pong round-trip", () => {
    const c = decodeBinary(encodeCorrection({seq: 9, reason: "teleport", x: 1.5, y: 2, z: -3, yaw: 1, mode: "swim", clip: "swim"}, 0.01), 0.01);
    assert.ok(c?.type === "correction" && c.correction.reason === "teleport" && c.correction.mode === "swim" && c.correction.seq === 9);
    const m = decodeBinary(encodeMeter({stamina: 0.5, exposure: 0.25, habitat: 0.3, cause: "cold", flags: 9, sessionLeft: 1199, dayLeft: 3000}), 0.01);
    assert.ok(m?.type === "meter");
    if (m?.type === "meter") {
        near(m.meter.stamina, 0.5, 0.003);
        assert.equal(m.meter.cause, "cold");
        assert.equal(m.meter.sessionLeft, 1199);
    }
    const ping = decodeBinary(encodePing(2 ** 32 + 5), 0.01);
    assert.ok(ping?.type === "ping" && ping.c0 === 5);
    const pong = decodeBinary(encodePong(7, 99), 0.01);
    assert.ok(pong?.type === "pong" && pong.c0 === 7 && pong.s === 99);
});

test("protocol: malformed frames are refused, never guessed", () => {
    assert.equal(decodeBinary(new ArrayBuffer(0), 0.01), null);
    assert.equal(decodeBinary(new Uint8Array([99, 0, 0]), 0.01), null);
    const pose = new Uint8Array(encodePose({seq: 1, t: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0, flags: 0}, 0.01));
    assert.equal(decodeBinary(pose.slice(0, POSE_BYTES - 1), 0.01), null, "short pose");
    pose[17] = 99;
    assert.equal(decodeBinary(pose, 0.01), null, "unknown mode");
    const snap = new Uint8Array(encodeSnapshot({tick: 1, ack: 0, flags: 0, entities: [{idx: 1, x: 0, y: 0, z: 0, yaw: 0, roll: 0, mode: "ground", clip: "idle", phase: 0, speed: 0, flags: 0}]}, 0.01));
    snap[7] = 3;
    assert.equal(decodeBinary(snap, 0.01), null, "count past the end");
    // Type 7 (v1's NPC frame) is reserved in v2: never sent, refused on read.
    assert.equal(MSG_RESERVED_NPC, 7);
    assert.ok(!Object.values(MSG).includes(7 as never));
    assert.equal(decodeBinary(new Uint8Array([7, 0, 0, 0, 0, 0, 0]), 0.01), null, "type 7");
});

test("protocol: u32 stamps unwrap to the nearest full time", () => {
    const now = 2 ** 32 * 3 + 1000;
    assert.equal(unwrapMs(900, now), 2 ** 32 * 3 + 900);
    assert.equal(unwrapMs(2 ** 32 - 100, now), 2 ** 32 * 3 - 100);
});

test("clock: the smallest-RTT sample wins, and later changes are slewed at 50 ms a second", () => {
    const clock = new ClockSync();
    // True offset +5000 ms; one slow, asymmetric sample and one quick one.
    clock.add(1000, 6000 + 150, 1400);
    clock.add(2000, 7000 + 20, 2040);
    const best = clock.best()!;
    assert.equal(best.rtt, 40);
    near(best.offset, 5000, 20);
    near(clock.offset(2040)!, 5000, 20, "first applied at once");
    // A new best 300 ms away moves at most 50 ms a second.
    clock.add(3000, 3000 + 5300 + 5, 3010);
    const a = clock.offset(3010)!;
    const b = clock.offset(4010)!;
    near(b - a, 50, 0.5, "slew per second");
    assert.ok(!clock.tooSlow(4010));
});

test("clock: too slow to control only after 10 s over 600 ms", () => {
    const clock = new ClockSync();
    for (let t = 0; t <= 11_000; t += 1000) clock.add(t, t + 300, t + 700);
    assert.ok(clock.tooSlow(11_000));
    clock.add(12_000, 12_050, 12_100);
    assert.ok(!clock.tooSlow(12_100));
});

const sample = (t: number, x: number, z: number, yaw: number, speed: number): Sample => ({t, x, y: 0, z, yaw, roll: 0, speed, mode: "ground", clip: "walk", phase: 0, flags: 0});

test("interpolation: between samples on the path, extrapolated at most 250 ms, then held and marked stale", () => {
    const track = new RemoteTrack();
    // Walking along +z at 2 m/s, a sample every 100 ms.
    for (let i = 0; i <= 5; i++) track.push(sample(i * 100, 0, i * 0.2, 0, 2));
    const mid = track.at(250)!;
    near(mid.z, 0.5, 0.01, "between");
    near(mid.x, 0, 1e-9);
    const ahead = track.at(600)!;
    assert.ok(ahead.extrapolated && !ahead.stale);
    near(ahead.z, 1.2, 0.01, "100 ms ahead");
    const far = track.at(2000)!;
    assert.ok(far.stale);
    near(far.z, 1.5, 0.01, "held at 250 ms past the last");
    // An old or repeated sample changes nothing.
    track.push(sample(300, 9, 9, 0, 0));
    near(track.at(250)!.z, 0.5, 0.01);
});

test("interpolation: a sudden stop never overshoots the stop", () => {
    const track = new RemoteTrack();
    track.push(sample(0, 0, 0, 0, 8));
    track.push(sample(100, 0, 0.1, 0, 0));
    for (let t = 0; t <= 100; t += 10) assert.ok(track.at(t)!.z <= 0.1 + 0.05, `z at ${t}`);
});

// MARK: Never a jump (the owner, 2026-12-01): a viewer's drawn animal under packet loss, jitter and a long gap

/** A seeded random (the same run every time). */
function rng(seed: number): () => number {
    let x = seed >>> 0;
    return () => {
        x = (x * 1664525 + 1013904223) >>> 0;
        return x / 2 ** 32;
    };
}

/**
 * The server's 10 Hz poses of an animal walking a curve at `speed`, delivered with `loss` of them lost, up to `jitterMs`
 * late, and a `gapMs` blackout at 3 s; a viewer draws it at 60 fps, `INTERP_DELAY_MS.high` behind. The biggest move
 * between two drawn frames, against what the animal can cover in a frame.
 */
function viewerRun(o: {loss: number; jitterMs: number; gapMs: number; speed: number; seed: number; correctAtMs?: number}) {
    const r = rng(o.seed);
    const truth = (t: number) => {
        const a = (t / 1000) * 0.4;
        const R = o.speed / 0.4;
        return {x: R * Math.sin(a), z: R * (1 - Math.cos(a)), yaw: Math.atan2(Math.cos(a), Math.sin(a))};
    };
    const arrivals: Array<{at: number; s: Sample}> = [];
    for (let t = 0; t <= 8000; t += 100) {
        if (r() < o.loss) continue;
        if (t > 3000 && t < 3000 + o.gapMs) continue;
        const p = truth(t);
        // (A server correction: one pose 1.2 m off the path, then the path again, as when the validator puts it back.)
        const off = o.correctAtMs !== undefined && t === o.correctAtMs ? 1.2 : 0;
        // (Heading as the wire carries it: the direction of travel.)
        arrivals.push({at: t + 20 + r() * o.jitterMs, s: {t, x: p.x + off, y: 0, z: p.z, yaw: Math.atan2(Math.cos((t / 1000) * 0.4), Math.sin((t / 1000) * 0.4)), roll: 0, speed: o.speed, mode: "ground", clip: "walk", phase: 0, flags: 0}});
    }
    arrivals.sort((a, b) => a.at - b.at);
    const track = new SmoothTrack();
    let i = 0;
    let prev: {x: number; z: number} | null = null;
    let worst = 0;
    let stale = 0;
    let frames = 0;
    let lag = 0;
    for (let now = 0; now <= 8000; now += 1000 / 60) {
        while (i < arrivals.length && arrivals[i].at <= now) track.push(arrivals[i++].s);
        const d = track.draw(now - INTERP_DELAY_MS.high);
        if (!d) continue;
        frames++;
        if (d.stale) stale++;
        if (prev) worst = Math.max(worst, Math.hypot(d.x - prev.x, d.z - prev.z));
        prev = {x: d.x, z: d.z};
        const want = truth(now - INTERP_DELAY_MS.high);
        if (now > 500 && (now < 3000 || now > 3000 + o.gapMs + 600)) lag = Math.max(lag, Math.hypot(d.x - want.x, d.z - want.z));
    }
    return {worst, stale, frames, lag, eased: track.eased, frameMove: o.speed / 60};
}

test("smooth: a clean 10 Hz stream is drawn on the path, 150 ms behind, moving no more per frame than the animal walks", () => {
    assert.equal(INTERP_DELAY_MS.high, 150);
    assert.equal(EXTRAPOLATE_MS, 250);
    const run = viewerRun({loss: 0, jitterMs: 0, gapMs: 0, speed: 3, seed: 1});
    assert.ok(run.worst <= run.frameMove * 1.3, `largest frame step ${run.worst.toFixed(3)} m vs ${run.frameMove.toFixed(3)} m`);
    assert.ok(run.lag < 0.05, `on the path: ${run.lag.toFixed(3)} m off`);
    assert.equal(run.eased, 0, "nothing to ease");
});

test("smooth: 20% packet loss and 60 ms jitter: no frame jumps, still on the path", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
        const run = viewerRun({loss: 0.2, jitterMs: 60, gapMs: 0, speed: 3, seed});
        assert.ok(run.worst <= run.frameMove * 3, `seed ${seed}: largest frame step ${run.worst.toFixed(3)} m vs ${run.frameMove.toFixed(3)} m a frame`);
        // (Three poses lost in a row: 250 ms extrapolated, then it holds until one comes, as the rule says; then eased.)
        assert.ok(run.lag < 0.6, `seed ${seed}: ${run.lag.toFixed(3)} m off the path`);
    }
});

test("smooth: a 1.2 s blackout: it extrapolates 250 ms, holds, then eases back onto the stream (no snap)", () => {
    const run = viewerRun({loss: 0, jitterMs: 0, gapMs: 1200, speed: 3, seed: 9});
    assert.ok(run.stale > 0, "held while nothing came");
    assert.ok(run.eased >= 1, "the return was eased");
    // Back from a hold the gap is about 1 s of walking (3 m); eased, no frame moves more than a sprint would.
    assert.ok(run.worst < 0.25, `largest frame step ${run.worst.toFixed(3)} m (a 3 m gap, closed at most at easeSpeed)`);
    assert.ok(run.lag < 0.05, `on the path again after: ${run.lag.toFixed(3)} m`);
});

test("smooth: a server correction (one pose 1.2 m off) never pops: eased in and out", () => {
    const run = viewerRun({loss: 0, jitterMs: 0, gapMs: 0, speed: 1.5, seed: 4, correctAtMs: 2000});
    assert.ok(run.worst < 0.2, `largest frame step ${run.worst.toFixed(3)} m`);
});
