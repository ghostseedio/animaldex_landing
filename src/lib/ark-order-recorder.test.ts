/**
 * Order replays, lane R1 (`src/ark-control/order-recorder.ts`): the live room records each order session's accepted
 * poses, beats, cast and end, writes its real result (did, how it ended) and a small replay file. Run through the room's
 * own order sessions (the orders-scene harness: GridTerrain, MemoryStore, FakeEngine), with a fake sink in place of
 * `ark_live_order_result_v1`.
 */

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import {homeRadius, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import {encodePose, type PoseMessage, type StartPose} from "@/ark-control/protocol";
import {DAY_LIMIT_S} from "@/ark-control/session";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import type {Accepted} from "@/ark-control/validate";
import {newOrderRun, type OrderClaim, type OrderDecision, type OrderPlan} from "@/ark-control/order-plans";
import {
    CAST_MAX,
    decodeReplay,
    decodeTrack,
    encodeTrack,
    fromBase64,
    interruptCause,
    OrderRecorder,
    packReplay,
    readReplayFile,
    realDid,
    REPLAY_HEAD_MS,
    REPLAY_MAX_BYTES,
    REPLAY_MAX_MS,
    REPLAY_TAIL_MS,
    replayPoseAt,
    sha256Hex,
    type OrderResult,
    type LiveBeat,
    type RecSession,
    type ReplayFile,
    type ReplaySink,
    type ReplayUpload,
    type SinkAnswer
} from "@/ark-control/order-recorder";
import {PgStore, readOrderResult, type Param} from "../../ark-control/store-pg";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";

const HOME = {x: -10, z: -30};
const homeOf = (facts: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});
const EPOCH_BASE = new FakeClock().ms - 5000;
const OTTER = "00000000-0000-4000-8000-0000000000a7";
const ZEBRA = "00000000-0000-4000-8000-0000000000a8";
const ORANG = "00000000-0000-4000-8000-0000000000a9";
const FOX = "00000000-0000-4000-8000-0000000000aa";

const plan = (over: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, engine: false, ...over});
const OTTER_SPIN_10 = plan({kind: "routine", act: "spin", asked: 10, count: 10});
const ZEBRA_SPIN_10 = plan({kind: "routine", act: "spin", asked: 10, count: 5, give_up_at: 5, beat: "dizzy"});
const ZEBRA_ALARM = plan({kind: "alarm", act: "warn_group", beat: "alarm_call", engine: true});
const ORANG_REFUSE = plan({kind: "none", act: "fight", count: 0, beat: "look_at_owner", target: "brown-bear"});
const FOX_TO_WATER = plan({kind: "goto", act: "go_to", place: "water", engine: true});

type Written = {file: ReplayFile | null; packed: {bytes: Uint8Array; sha256: string} | null; result: OrderResult; answer: SinkAnswer | null};

/** A sink like the database's: answers `off`, `ok`, or throws; keeps what it was sent. */
class FakeSink implements ReplaySink {
    readonly sent: Array<{sessionId: string; orderId: string; result: OrderResult; replay: ReplayUpload | null}> = [];
    mode: "ok" | "off" | "throw" = "ok";
    async orderResult(sessionId: string, orderId: string, result: OrderResult, replay: ReplayUpload | null): Promise<SinkAnswer> {
        if (this.mode === "throw") throw new Error("store call timed out");
        this.sent.push({sessionId, orderId, result, replay});
        return this.mode === "off" ? {ok: false, code: "off"} : {ok: true, outcome: "done", replay: replay ? "ready" : "none"};
    }
    /** (lane ORDER-EXPERIENCE) live beats, as `ark_live_order_beat_v1` would take them. */
    readonly beats: Array<{sessionId: string; orderId: string; beat: LiveBeat}> = [];
    beatMode: "ok" | "off" | "throw" = "ok";
    async liveBeat(sessionId: string, orderId: string, beat: LiveBeat): Promise<SinkAnswer> {
        if (this.beatMode === "throw") throw new Error("store call timed out");
        this.beats.push({sessionId, orderId, beat});
        return this.beatMode === "off" ? {ok: false, code: "off"} : {ok: true};
    }
}

function world(extra: Partial<RoomOptions> = {}, recorder = true) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    store.addAnimal({id: OTTER, slug: "sea-otter", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    store.addAnimal({id: ZEBRA, slug: "plains-zebra", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_B]});
    store.addAnimal({id: ORANG, slug: "bornean-orangutan", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_B]});
    store.addAnimal({id: FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A, USER_B]});
    const engine = new FakeEngine(store);
    const sink = new FakeSink();
    const written: Written[] = [];
    const rec = recorder ? new OrderRecorder({island: "wild", sink, envAt: (ms) => ({ark_day: Math.round(((ms - EPOCH_BASE) / 3_314_000) * 1000) / 1000, weather: {kind: "clear", cloud: 0.1, rain: 0, wind: 0.2, fog: 0, storm: 0}}), onWritten: (w) => written.push(w)}) : null;
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, orders: true, ...(rec ? {orderRecorder: rec} : {}), ...extra});
    return {clock, store, engine, room, sink, written, rec};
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

/** The recorder's write is real async work (gzip, SHA-256): wait for it on the real clock. */
async function written(list: Written[], n = 1): Promise<Written[]> {
    for (let i = 0; i < 400 && list.length < n; i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(list.length >= n, `waited for ${n} file(s), got ${list.length}`);
    return list;
}

let nextOrder = 500;
function order(store: MemoryStore, animalId: string, p: OrderPlan, o: {decision?: OrderDecision; layer?: "engine" | "scene"; userId?: string} = {}): string {
    const orderId = String(nextOrder++);
    const c: Omit<OrderClaim, "nonce" | "slot" | "slotRank" | "speciesProfileId"> = {orderId, userId: o.userId ?? (animalId === OTTER || animalId === FOX ? USER_A : USER_B), animalId, island: "wild", decision: o.decision ?? "accept", layer: o.layer ?? (p.engine ? "engine" : "scene"), plan: p};
    store.ordersWaiting.push(c);
    return orderId;
}

/** Every accepted pose of every session, as the room kept it (s.motion.last after an accept), by session id. */
function spyAccepted(room: Room, corruptEvery = 0): {accepted: Map<string, Accepted[]>; corrupted: Array<{x: number; z: number}>} {
    const accepted = new Map<string, Accepted[]>();
    const corrupted: Array<{x: number; z: number}> = [];
    const r = room as unknown as {takePose: (s: {id: string; motion: {last: Accepted}}, wire: PoseMessage, now: number, client: unknown) => boolean};
    const orig = r.takePose.bind(room);
    let n = 0;
    r.takePose = (s, wire, now, client) => {
        n++;
        // (A teleport the validator must refuse: 30 m in a tenth of a second.)
        const bad = corruptEvery > 0 && n % corruptEvery === 0;
        const w = bad ? {...wire, x: wire.x + 30} : wire;
        if (bad) corrupted.push({x: w.x, z: w.z});
        const ok = orig(s, w, now, client);
        if (ok) {
            const list = accepted.get(s.id) ?? [];
            list.push({...s.motion.last});
            accepted.set(s.id, list);
        }
        return ok;
    };
    return {accepted, corrupted};
}

const q = (p: {x: number; y: number; z: number}) => `${Math.round(p.x * 100)}|${Math.round(p.y * 100)}|${Math.round(p.z * 100)}`;

// MARK: The format

test("replay format: delta-coded tracks decode to the accepted poses within the quantisation; a 10-turn spin does not drift", () => {
    const poses: Array<{at: number; p: Accepted}> = [];
    let yaw = 0;
    for (let i = 0; i < 300; i++) {
        yaw += 0.21;
        poses.push({at: 1000 + i * 100, p: {x: -10 + Math.sin(i / 7) * 0.03, y: 0.5 + i * 0.001, z: -30 + i * 0.002, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), pitch: 0.01 * Math.sin(i), roll: -0.02, mode: "ground", clip: i % 2 ? "walk" : "idle", speed: 0.1 + (i % 5) * 0.01, seq: i, t: i, received: i}});
    }
    const track = encodeTrack(poses, 1000);
    const back = decodeTrack(JSON.parse(JSON.stringify(track)))!;
    assert.equal(back.length, poses.length);
    for (let i = 0; i < poses.length; i++) {
        const a = poses[i].p, b = back[i];
        assert.ok(Math.abs(a.x - b.x) <= 0.005 + 1e-9 && Math.abs(a.y - b.y) <= 0.005 + 1e-9 && Math.abs(a.z - b.z) <= 0.005 + 1e-9, `position ${i}`);
        assert.ok(Math.abs(Math.atan2(Math.sin(a.yaw - b.yaw), Math.cos(a.yaw - b.yaw))) <= 0.0006, `yaw ${i} (no drift after ${(yaw / (2 * Math.PI)).toFixed(1)} turns)`);
        assert.equal(b.t, poses[i].at - 1000);
        assert.equal(b.clip, a.clip);
        assert.equal(b.mode, a.mode);
    }
    assert.equal(decodeTrack({...track, x: track.x.slice(1)}), null, "ragged columns are not a track");
    assert.equal(decodeTrack({...track, clip: track.clip.map(() => 99)}), null, "an unknown clip index is not a track");
});

test("replay hash: the viewer refuses bytes whose SHA-256 is not the row's, and a gzip that is not a replay", async () => {
    const {clock, store, room, written: w} = world();
    order(store, OTTER, OTTER_SPIN_10);
    await launch(room, clock);
    await run(room, clock, 60, () => room.sessionCount() === 0);
    const [first] = await written(w);
    const {bytes, sha256} = first.packed!;
    const ok = await readReplayFile(bytes, sha256);
    assert.ok(ok.ok, "the file as written reads");
    const flipped = new Uint8Array(bytes);
    flipped[Math.floor(flipped.length / 2)] ^= 1;
    assert.deepEqual(await readReplayFile(flipped, sha256), {ok: false, code: "bad_hash"}, "one bit changed");
    assert.deepEqual(await readReplayFile(bytes, "0".repeat(64)), {ok: false, code: "bad_hash"}, "another row's hash");
    assert.deepEqual(await readReplayFile(bytes, "not a hash"), {ok: false, code: "bad_hash"});
    const other = (await packReplay({...first.file!, f: "something-else" as "ark-order-replay"})).bytes;
    assert.deepEqual(await readReplayFile(other, await sha256Hex(other)), {ok: false, code: "bad_file"}, "a gzip that is not a replay");
});

// MARK: Recording through the room

test("recorder: an otter's 10 spins: the real result (did 10, ran to its end), its beats, env, and a file whose poses are exactly the accepted ones", async () => {
    const {clock, store, room, sink, written: w} = world();
    const watcher = watch(room);
    const spy = spyAccepted(room);
    const id = order(store, OTTER, OTTER_SPIN_10);
    await launch(room, clock);
    const sessionId = room.sessionFor(OTTER)!.id;
    await run(room, clock, 60, () => room.sessionCount() === 0);
    const [out] = await written(w);
    assert.deepEqual({...out.result, t0: 0, t1: 0}, {did: 10, planned: 10, ran_to_end: true, end: "player", by: null, t0: 0, t1: 0});
    assert.equal(sink.sent.length, 1);
    assert.equal(sink.sent[0].orderId, id);
    assert.equal(sink.sent[0].sessionId, sessionId);
    assert.equal(sink.sent[0].replay!.sha256, out.packed!.sha256);
    assert.deepEqual(fromBase64(sink.sent[0].replay!.base64), out.packed!.bytes, "the sink gets the file's bytes as base64");
    const file = decodeReplay(out.file)!;
    assert.equal(file.order, id);
    assert.equal(file.slug, "sea-otter");
    assert.equal(file.animal, OTTER);
    assert.equal(file.cut, null);
    assert.deepEqual(file.beats.map((b) => b.beat), ["spin", "settle"], "the beats the viewers were told");
    assert.equal(file.beats[0].at, 0);
    assert.equal(file.env?.weather?.kind, "clear");
    // Every recorded pose is one the room accepted (start + each accepted pose), in order, none missing.
    const acc = spy.accepted.get(sessionId)!;
    assert.equal(file.poses.length, acc.length + 1, "the start and every accepted pose");
    for (let i = 1; i < file.poses.length; i++) assert.equal(q(file.poses[i]), q(acc[i - 1]), `pose ${i}`);
    let turned = 0;
    for (let i = 1; i < file.poses.length; i++) turned += Math.abs(Math.atan2(Math.sin(file.poses[i].yaw - file.poses[i - 1].yaw), Math.cos(file.poses[i].yaw - file.poses[i - 1].yaw)));
    assert.ok(turned / (2 * Math.PI) >= 9.9, `ten turns in the file (${(turned / (2 * Math.PI)).toFixed(2)})`);
    // No label, no user id, no session id anywhere in the file.
    const text = JSON.stringify(out.file);
    for (const secret of [USER_A, USER_B, sessionId, "Voyager", "label"]) assert.ok(!text.includes(secret), `no ${secret}`);
    assert.ok(watcher.all("joined").length === 1);
});

test("recorder: a replay never contains a pose the validator refused (forced teleports every 13th pose)", async () => {
    const {clock, store, room, written: w} = world();
    const spy = spyAccepted(room, 13);
    order(store, FOX, plan({kind: "routine", act: "spin", asked: 6, count: 6}));
    await launch(room, clock);
    const sessionId = room.sessionFor(FOX)!.id;
    const before = room.counters.corrections;
    await run(room, clock, 90, () => room.sessionCount() === 0);
    const [out] = await written(w);
    assert.ok(room.counters.corrections - before >= 5, `the validator refused the teleports (${room.counters.corrections - before})`);
    assert.ok(spy.corrupted.length >= 5);
    const file = decodeReplay(out.file)!;
    const acceptedKeys = new Set(spy.accepted.get(sessionId)!.map(q));
    for (let i = 1; i < file.poses.length; i++) assert.ok(acceptedKeys.has(q(file.poses[i])), `pose ${i} was accepted`);
    for (const bad of spy.corrupted) for (const p of file.poses) assert.ok(Math.hypot(p.x - bad.x, p.z - bad.z) > 1, "no refused teleport in the file");
    assert.equal(file.poses.length, spy.accepted.get(sessionId)!.length + 1, "every accepted pose, nothing else");
});

test("recorder determinism: the same order on the same clock gives the same bytes; the same file plays identically twice", async () => {
    const shas: string[] = [];
    const plays: string[] = [];
    for (let k = 0; k < 2; k++) {
        const {clock, store, room, written: w} = world();
        nextOrder = 9000;
        order(store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
        await launch(room, clock);
        await run(room, clock, 60, () => room.sessionCount() === 0);
        const [out] = await written(w);
        shas.push(out.packed!.sha256);
        for (let pass = 0; pass < 2; pass++) {
            const read = await readReplayFile(out.packed!.bytes, out.packed!.sha256);
            assert.ok(read.ok);
            const h = createHash("md5");
            const r = read.ok ? read.replay : null;
            for (let ms = 0; ms <= r!.t1 - r!.t0; ms += 33) {
                const p = replayPoseAt(r!.poses, ms)!;
                h.update(`${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)},${p.yaw.toFixed(5)},${p.clip};`);
            }
            plays.push(h.digest("hex"));
        }
    }
    assert.equal(shas[0], shas[1], "same order, same clock: same bytes");
    assert.equal(new Set(plays).size, 1, "locate() md5 equal on every play");
});

test("recorder: the zebra gives up at 5 (did 5 of 5, its judged give-up); a refusal's file is its beat alone; the alarm's call counts", async () => {
    const z = world();
    order(z.store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
    await launch(z.room, z.clock);
    await run(z.room, z.clock, 60, () => z.room.sessionCount() === 0);
    const [zout] = await written(z.written);
    assert.equal(zout.result.did, 5);
    assert.equal(zout.result.ran_to_end, true);
    assert.deepEqual(decodeReplay(zout.file)!.beats.map((b) => b.beat), ["spin", "dizzy", "settle"]);

    const o = world();
    order(o.store, ORANG, ORANG_REFUSE, {decision: "refuse"});
    await launch(o.room, o.clock);
    await run(o.room, o.clock, 30, () => o.room.sessionCount() === 0);
    const [oout] = await written(o.written);
    assert.equal(oout.result.did, 0);
    const of = decodeReplay(oout.file)!;
    assert.deepEqual(of.beats.map((b) => b.beat), ["face", "refuse", "look_back", "refuse", "settle"], "only its refusal");
    for (const p of of.poses) assert.ok(Math.hypot(p.x - of.poses[0].x, p.z - of.poses[0].z) < 0.6, "it never walked");

    const a = world();
    order(a.store, ZEBRA, ZEBRA_ALARM);
    await launch(a.room, a.clock);
    await run(a.room, a.clock, 30, () => a.room.sessionCount() === 0);
    const [aout] = await written(a.written);
    assert.equal(aout.result.did, 1);
    assert.equal(aout.result.ran_to_end, true);
});

test("live beats (ORDER-EXPERIENCE): each new beat goes to the sink as it happens, in order, on the file's clock; settle and refusal looks are not sent; a repeat is not sent", async () => {
    const z = world();
    const id = order(z.store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
    await launch(z.room, z.clock);
    const sessionId = z.room.sessionFor(ZEBRA)!.id;
    await run(z.room, z.clock, 60, () => z.room.sessionCount() === 0);
    const [zout] = await written(z.written);
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(z.sink.beats.map((b) => b.beat.k), ["spin", "dizzy"], "spin, then the give-up beat (no settle)");
    assert.ok(z.sink.beats.every((b) => b.sessionId === sessionId && b.orderId === id));
    const file = decodeReplay(zout.file)!;
    // (The file's beats are ms from t0; the live ones are the same moments on the same clock, epoch ms.)
    assert.equal(z.sink.beats[0].beat.at - file.t0, file.beats[0].at);
    assert.equal(z.sink.beats[1].beat.at - file.t0, file.beats.find((b) => b.beat === "dizzy")!.at);
    assert.equal(z.sink.beats[0].beat.n, 5, "the spin's turns ride along");
    for (const b of z.sink.beats) assert.deepEqual(Object.keys(b.beat).filter((k) => !["k", "at", "n", "a"].includes(k)), [], "closed keys");

    const o = world();
    order(o.store, ORANG, ORANG_REFUSE, {decision: "refuse"});
    await launch(o.room, o.clock);
    await run(o.room, o.clock, 30, () => o.room.sessionCount() === 0);
    await written(o.written);
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(o.sink.beats.map((b) => b.beat.k), ["refuse"], "a refusal: its one refusal beat (the looks and the repeat are not sent)");
});

test("live beats: once the database answers off, none are sent for a minute; a failing call changes nothing in the file", async () => {
    const z = world();
    z.sink.beatMode = "off";
    order(z.store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
    await launch(z.room, z.clock);
    await run(z.room, z.clock, 60, () => z.room.sessionCount() === 0);
    const [first] = await written(z.written);
    await new Promise((r) => setImmediate(r));
    assert.equal(z.sink.beats.length, 1, "the first answer was off: the rest of this order's beats are not sent");
    const t = world();
    t.sink.beatMode = "throw";
    order(t.store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
    await launch(t.room, t.clock);
    await run(t.room, t.clock, 60, () => t.room.sessionCount() === 0);
    const [second] = await written(t.written);
    assert.deepEqual(decodeReplay(second.file)!.beats.map((b) => b.beat), decodeReplay(first.file)!.beats.map((b) => b.beat));
    assert.equal(second.result.did, 5);
});

test("store-pg: ark_live_order_beat_v1 is called with the session, the order and the beat as jsonb; its answers read", async () => {
    const calls: Array<{text: string; params: Param[]}> = [];
    const pg = new PgStore(async (text, params) => {
        calls.push({text, params});
        return [{r: calls.length === 1 ? {ok: true, kept: true} : {ok: false, code: "off"}}];
    });
    const beat: LiveBeat = {k: "dizzy", at: 1_700_000_000_000};
    assert.deepEqual(await pg.liveBeat("00000000-0000-4000-8000-0000000000ee", "812", beat), {ok: true});
    assert.match(calls[0].text, /ark_live_order_beat_v1\(\$1::uuid, \$2::bigint, \$3::jsonb\)/);
    assert.deepEqual(calls[0].params.slice(0, 2), ["00000000-0000-4000-8000-0000000000ee", "812"]);
    assert.deepEqual((calls[0].params[2] as unknown as {value: unknown}).value, beat);
    assert.deepEqual(await pg.liveBeat("00000000-0000-4000-8000-0000000000ee", "812", beat), {ok: false, code: "off"});
});

test("recorder: cut short: a person taking over is steered; its owner's newer order is superseded; the day's limit is quota; the engine's void is engine", async () => {
    // (Steered: the owner's own ticket mid-spin.)
    const s = world();
    order(s.store, FOX, plan({kind: "routine", act: "spin", asked: 10, count: 10}));
    await launch(s.room, s.clock);
    await run(s.room, s.clock, 4);
    const link = new FakeLink();
    const lid = s.room.connect(link);
    link.room = s.room;
    link.clientId = lid;
    s.room.message(lid, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const minted = await s.store.mint(USER_A, FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(s.room, lid, link, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    const [sout] = await written(s.written);
    assert.equal(sout.result.ran_to_end, false);
    assert.equal(sout.result.by, "steered");
    assert.equal(sout.result.end, "replaced");
    assert.ok(sout.result.did >= 1 && sout.result.did < 10, `cut short at ${sout.result.did}`);

    // (Superseded: a new order of its owner replaces a scene-only routine.)
    const r = world();
    order(r.store, OTTER, OTTER_SPIN_10);
    await launch(r.room, r.clock);
    await run(r.room, r.clock, 3);
    order(r.store, OTTER, plan({kind: "stay", act: "groom"}));
    await launch(r.room, r.clock);
    const [rout] = await written(r.written);
    assert.equal(rout.result.by, "superseded");
    assert.equal(r.rec!.recording, 1, "the new order is being recorded");

    // (Quota: the animal's day runs out mid-spin.)
    const n = world();
    n.store.sessions.set("00000000-0000-4000-8000-00000000d1d2", {id: "00000000-0000-4000-8000-00000000d1d2", userId: USER_A, animalId: OTTER, island: "wild", startedAt: n.clock.ms - (DAY_LIMIT_S - 8) * 1000, endedAt: n.clock.ms - 1, reason: "player", stats: null, client: "web", appVersion: null});
    order(n.store, OTTER, OTTER_SPIN_10);
    await launch(n.room, n.clock);
    await run(n.room, n.clock, 20, () => n.room.sessionCount() === 0);
    const [nout] = await written(n.written);
    assert.equal(nout.result.by, "quota");
    assert.equal(nout.result.end, "daily_limit");

    // (Engine: the engine voided its order mid-walk.)
    const v = world({autopilotHome: () => ({x: 5, z: -45})});
    const vid = order(v.store, FOX, FOX_TO_WATER, {layer: "engine"});
    await launch(v.room, v.clock);
    await run(v.room, v.clock, 2);
    v.store.ordersVoided.add(vid);
    await run(v.room, v.clock, 40, () => v.room.sessionCount() === 0);
    const [vout] = await written(v.written);
    assert.equal(vout.result.by, "engine");
    assert.equal(vout.result.did, 0);
});

test("recorder: the cast: another live animal near is in the file (its kind and poses), never a label or a user id", async () => {
    const {clock, store, room, written: w} = world();
    order(store, OTTER, OTTER_SPIN_10);
    order(store, ZEBRA, ZEBRA_ALARM);
    await launch(room, clock);
    assert.equal(room.sessionCount(), 2);
    await run(room, clock, 60, () => room.sessionCount() === 0);
    const outs = await written(w, 2);
    const otter = outs.find((o) => o.file!.slug === "sea-otter")!;
    const f = decodeReplay(otter.file)!;
    assert.equal(f.cast.length, 1);
    assert.deepEqual({animal: f.cast[0].animal, slug: f.cast[0].slug, steered: f.cast[0].steered}, {animal: ZEBRA, slug: "plains-zebra", steered: false});
    assert.ok(f.castPoses[0]!.length >= 2, "its start and its poses while near");
    assert.ok(f.castPoses[0]!.every((p, i, all) => i === 0 || i === all.length - 1 || p.t - all[i - 1].t >= 499), "at most 2 Hz (and its last pose when it left)");
    assert.ok(f.castPoses[0]![f.castPoses[0]!.length - 1].t <= 9_500, "the zebra's alarm ended first: its last pose is where it was let go");
    const text = JSON.stringify(otter.file);
    assert.ok(!text.includes(USER_A) && !text.includes(USER_B) && !text.includes("Voyager"));
});

test("recorder size: each kind of order's file is within the bound (a walk past 20 s is cut); sizes measured", async (t) => {
    const sizes: Record<string, {bytes: number; seconds: number; poses: number}> = {};
    const one = async (name: string, animal: string, p: OrderPlan, decision: OrderDecision, extra: Partial<RoomOptions> = {}) => {
        const x = world(extra);
        order(x.store, animal, p, {decision});
        await launch(x.room, x.clock);
        await run(x.room, x.clock, 190, () => x.room.sessionCount() === 0);
        const [out] = await written(x.written);
        const f = decodeReplay(out.file)!;
        sizes[name] = {bytes: out.packed!.bytes.length, seconds: Math.round((f.t1 - f.t0) / 100) / 10, poses: f.poses.length};
        assert.ok(out.packed!.bytes.length <= REPLAY_MAX_BYTES, name);
        return f;
    };
    await one("otter spin 10", OTTER, OTTER_SPIN_10, "accept");
    await one("zebra spin, gives up at 5", ZEBRA, ZEBRA_SPIN_10, "partial");
    await one("zebra alarm", ZEBRA, ZEBRA_ALARM, "accept");
    await one("orangutan refuses", ORANG, ORANG_REFUSE, "refuse");
    const walk = await one("fox walks to water", FOX, FOX_TO_WATER, "accept", {autopilotHome: () => ({x: 40, z: -60})});
    if (walk.t1 - walk.t0 > REPLAY_MAX_MS) {
        assert.deepEqual(walk.cut, {from: REPLAY_HEAD_MS, to: Math.round(walk.t1 - walk.t0 - REPLAY_TAIL_MS)});
        assert.ok(walk.poses.every((p) => p.t <= REPLAY_HEAD_MS || p.t >= walk.cut!.to), "nothing from the cut");
        assert.ok(walk.poses.length <= (REPLAY_MAX_MS / 100) + 3, `at most ~20 s of poses (${walk.poses.length})`);
    }
    t.diagnostic(`replay sizes (gzip bytes): ${JSON.stringify(sizes)}`);
});

test("recorder size: the worst case (a 3-minute session, the full cast moving every pose) stays within the bound", async (t) => {
    const sink = new FakeSink();
    const outs: Written[] = [];
    const rec = new OrderRecorder({island: "wild", sink, onWritten: (w) => outs.push(w)});
    const pose = (x: number, z: number, yaw: number, i: number): Accepted => ({x, y: 0.5 + Math.sin(i) * 0.3, z, yaw, pitch: Math.sin(i * 0.3) * 0.2, roll: Math.cos(i * 0.7) * 0.2, mode: "ground", clip: i % 3 ? "walk" : "run", speed: 1 + (i % 7) * 0.3, seq: i, t: i, received: i});
    const steps = [{do: "walk" as const, to: {x: 0, z: 0, r: 1}, gait: "walk" as const, most: 180, beat: "walk" as const}];
    const subject: RecSession = {id: "s0", animalId: OTTER, slug: "sea-otter", motion: {last: pose(0, 0, 0, 0)}, auto: {order: {run: newOrderRun("777", FOX_TO_WATER, steps, {x: 0, z: 0, yaw: 0}), layer: "engine"}}};
    const cast: RecSession[] = Array.from({length: CAST_MAX + 3}, (_, k) => ({id: `c${k}`, animalId: `00000000-0000-4000-8000-0000000001${String(k).padStart(2, "0")}`, slug: "plains-zebra", motion: {last: pose(k, k, 0, 0)}, auto: k % 2 ? null : undefined}));
    const t0 = 1_800_000_000_000;
    rec.begin(subject, t0, [subject, ...cast]);
    for (let i = 1; i <= 1800; i++) {
        const now = t0 + i * 100;
        subject.motion.last = pose(Math.sin(i / 50) * 30, Math.cos(i / 70) * 30, (i * 0.37) % 6, i);
        rec.pose(subject, now);
        for (const c of cast) {
            c.motion.last = pose(subject.motion.last.x + Math.sin(i + c.id.length) * 10, subject.motion.last.z + 5, i * 0.1, i);
            rec.pose(c, now);
        }
        if (i % 40 === 0) rec.beat(subject, {id: "777", kind: "goto", act: "go_to", beat: i % 80 ? "walk" : "run", at: now}, now);
    }
    rec.end(subject, "player", t0 + 180_000);
    await written(outs);
    const out = outs[0];
    assert.deepEqual(out.file!.cut, {from: REPLAY_HEAD_MS, to: 180_000 - REPLAY_TAIL_MS}, "a 3-minute session keeps its first 3 s and its last 17 s");
    assert.ok(decodeReplay(out.file)!.poses.every((p) => p.t <= REPLAY_HEAD_MS || p.t >= 180_000 - REPLAY_TAIL_MS), "nothing from the cut");
    assert.ok(out.packed, "a file was made");
    assert.ok(out.packed!.bytes.length <= REPLAY_MAX_BYTES, `${out.packed!.bytes.length} bytes`);
    assert.ok(out.file!.cast.length <= CAST_MAX, "the cast is capped");
    assert.ok(decodeReplay(out.file)!.poses.length <= REPLAY_MAX_MS / 100 + 3);
    t.diagnostic(`worst case: ${out.packed!.bytes.length} gzip bytes, ${JSON.stringify(out.file).length} raw, cast ${out.file!.cast.length}`);
});

// MARK: Switch-off identity and the account path

/** Every frame two sockets got, hashed (session ids and tokens replaced: they are random). */
function framesDigest(links: FakeLink[]): string {
    const h = createHash("sha256");
    const norm = (m: Record<string, unknown>) => JSON.stringify(m).replace(/"sessionId":"[^"]+"/g, '"sessionId":"S"').replace(/"resumeToken":"[^"]+"/g, '"resumeToken":"T"');
    for (const link of links) {
        for (const m of link.texts) h.update(norm(m) + "\n");
        for (const b of link.binaries) h.update(Buffer.from(b).toString("hex") + "\n");
    }
    return h.digest("hex");
}

test("switch-off identity: the frames of order sessions are byte-identical with no recorder, a recorder the database answers off, one that writes, and one whose store fails", async () => {
    const digests: string[] = [];
    for (const mode of ["none", "off", "ok", "throw"] as const) {
        const x = world({}, mode !== "none");
        x.sink.mode = mode === "none" ? "ok" : mode;
        const viewer = watch(x.room);
        nextOrder = 7000;
        order(x.store, OTTER, OTTER_SPIN_10);
        order(x.store, ZEBRA, ZEBRA_SPIN_10, {decision: "partial"});
        await launch(x.room, x.clock);
        await run(x.room, x.clock, 60, () => x.room.sessionCount() === 0);
        await settle(10);
        digests.push(framesDigest([viewer]));
        // (Every session ended as before, and its span was closed through the store: the room does not wait for the file.)
        assert.deepEqual(Array.from(x.store.sessions.values()).map((s) => s.reason), ["player", "player"], mode);
    }
    assert.equal(new Set(digests).size, 1, "the same frames every way");
});

test("off backoff: once the database answers off, nothing is recorded for a minute; a failed store call is only counted", async () => {
    const x = world();
    x.sink.mode = "off";
    order(x.store, OTTER, OTTER_SPIN_10);
    await launch(x.room, x.clock);
    await run(x.room, x.clock, 60, () => x.room.sessionCount() === 0);
    await written(x.written);
    assert.equal(x.rec!.counters.off, 1);
    order(x.store, OTTER, plan({kind: "stay", act: "groom"}));
    await launch(x.room, x.clock);
    assert.equal(x.room.sessionCount(), 1, "the order is still acted");
    assert.equal(x.rec!.recording, 0, "but not recorded while the switch is off");
    await run(x.room, x.clock, 30, () => x.room.sessionCount() === 0);

    const y = world();
    y.sink.mode = "throw";
    order(y.store, OTTER, OTTER_SPIN_10);
    await launch(y.room, y.clock);
    await run(y.room, y.clock, 60, () => y.room.sessionCount() === 0);
    await written(y.written);
    assert.equal(y.rec!.counters.failed, 1);
    assert.equal(y.written[0].answer, null);
});

// MARK: Pure pieces and the store

test("realDid and interruptCause: counted from the run (a hold under way counts its finished holds); release reasons mapped", () => {
    const steps = [{do: "hold" as const, s: 2, reps: 5, beat: "acts" as const, act: "groom"}];
    const run = newOrderRun("1", plan({kind: "stay", act: "groom", count: 5, asked: 5}), steps, {x: 0, z: 0, yaw: 0});
    assert.equal(realDid({...run, tick: 45, stepFrom: 0}), 2, "4.5 s into 2 s holds: 2 done");
    assert.equal(realDid({...run, i: 1, did: [5], phase: "settle", outcome: "done"}), 5);
    assert.equal(realDid(newOrderRun("2", ORANG_REFUSE, [{do: "hold", s: 1, reps: 1, beat: "face"}], {x: 0, z: 0, yaw: 0})), 0);
    const cut = {...run, outcome: null};
    assert.equal(interruptCause({...run, outcome: "done"}, "player", {superseded: false, steeredNear: false}), null);
    assert.equal(interruptCause(cut, "replaced", {superseded: true, steeredNear: false}), "superseded");
    assert.equal(interruptCause(cut, "replaced", {superseded: false, steeredNear: false}), "steered");
    assert.equal(interruptCause(cut, "caught", {superseded: false, steeredNear: false}), "predator");
    assert.equal(interruptCause(cut, "caught", {superseded: false, steeredNear: true}), "other_animal");
    assert.equal(interruptCause(cut, "session_limit", {superseded: false, steeredNear: false}), "quota");
    assert.equal(interruptCause(cut, "died", {superseded: false, steeredNear: false}), "gone");
    assert.equal(interruptCause(cut, "shutdown", {superseded: false, steeredNear: false}), "server");
    assert.equal(interruptCause({...run, outcome: "timeout"}, "player", {superseded: false, steeredNear: false}), "timeout");
    assert.equal(interruptCause({...run, outcome: "void"}, "player", {superseded: false, steeredNear: false}), "engine");
});

test("store-pg: ark_live_order_result_v1 is called with the session, the order, the result as jsonb and the file as base64 text; its answers read", async () => {
    const calls: Array<{text: string; params: Param[]}> = [];
    const pg = new PgStore(async (text, params) => {
        calls.push({text, params});
        return [{r: {ok: true, outcome: "interrupted", replay: "ready", settled: true}}];
    });
    const result: OrderResult = {did: 2, planned: 10, ran_to_end: false, end: "replaced", by: "steered", t0: 1, t1: 2};
    const answer = await pg.orderResult("00000000-0000-4000-8000-0000000000ee", "812", result, {base64: "AAEC", sha256: "a".repeat(64), bytes: 3});
    assert.deepEqual(answer, {ok: true, outcome: "interrupted", replay: "ready"});
    assert.match(calls[0].text, /ark_live_order_result_v1\(\$1::uuid, \$2::bigint, \$3::jsonb, \$4::text, \$5::text\)/);
    assert.equal(calls[0].params[0], "00000000-0000-4000-8000-0000000000ee");
    assert.equal(calls[0].params[1], "812");
    assert.deepEqual((calls[0].params[2] as unknown as {value: unknown}).value, result);
    assert.deepEqual(calls[0].params.slice(3), ["AAEC", "a".repeat(64)]);
    await pg.orderResult("00000000-0000-4000-8000-0000000000ee", "813", result, null);
    assert.deepEqual(calls[1].params.slice(3), [null, null], "no file: nulls");
    assert.deepEqual(readOrderResult({ok: false, code: "off"}), {ok: false, code: "off"});
    assert.throws(() => readOrderResult("nope"));
});

// MARK: Wiring: the recorder is only there when asked for, and only ever observes

test("wiring: the server builds a recorder only with ARK_CONTROL_ORDER_REPLAYS=1, orders on and a database; the room only calls it through optional chaining; the recorder holds no network or timer", () => {
    const server = readFileSync(new URL("../../ark-control/server.mts", import.meta.url), "utf8");
    // Unset (the production default) means no recorder at all: every hook in the room is then a no-op.
    assert.match(server, /const replays = orders && process\.env\.ARK_CONTROL_ORDER_REPLAYS === "1" && pg !== null;/);
    assert.match(server, /\.\.\.\(replays && pg \? \{orderRecorder: new OrderRecorder\(\{island, sink: pg, envAt: replayEnv, terrain, log\}\)\} : \{\}\)/);
    assert.equal(server.match(/new OrderRecorder\(/g)?.length, 1, "built in exactly one place");
    const room = readFileSync(new URL("../ark-control/room.ts", import.meta.url), "utf8");
    const hooks = room.match(/\borderRecorder\b/g) ?? [];
    const optional = room.match(/\borderRecorder\?\./g) ?? [];
    // (One mention is the option's declaration, one asks whether there is one at all: without a film nothing is acted for an order
    // it can't do. Every other is a call through `?.`, so no recorder, no call.)
    assert.equal((room.match(/\bthis\.o\.orderRecorder \? atALoss\(/g) ?? []).length, 1);
    assert.equal(hooks.length, optional.length + 2, "the room never calls the recorder without `?.`");
    const recorder = readFileSync(new URL("../ark-control/order-recorder.ts", import.meta.url), "utf8");
    for (const banned of [/\bfetch\(/, /\bsetTimeout\(/, /\bsetInterval\(/, /\.send\(/, /Math\.random/, /process\.env/]) assert.doesNotMatch(recorder, banned, String(banned));
    // The Ark page's static bundle never imports it (page weight budget; it is the live server's).
    for (const page of ["src/ark-scene/index.ts", "src/ark-scene/golden-entry.ts"]) {
        const src = readFileSync(new URL(`../../${page}`, import.meta.url), "utf8");
        assert.doesNotMatch(src, /order-recorder/, page);
    }
});
