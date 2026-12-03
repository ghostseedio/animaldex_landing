import assert from "node:assert/strict";
import test from "node:test";
import {ACT_TIMEOUT_MS, AREA_EVERY_MS, ENGINE_DEADLINE_MS, homeRadius, LIMIT_MARGIN_S, Room, STRIKE_CLIP_MS, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {noEngine} from "@/ark-control/engine";
import {decodeBinary, encodePing, encodePose, METER_FLAG, type Clip, type StartPose} from "@/ark-control/protocol";
import {signTicket} from "@/ark-control/ticket";
import {SESSION_LIMIT_S, DAY_LIMIT_S} from "@/ark-control/session";
import type {IslandId} from "@/ark-control/islands";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {
    ACT_ID,
    ANIMAL_EAGLE,
    ANIMAL_FOX,
    ANIMAL_FOX2,
    ANIMAL_GOAT,
    ANIMAL_PREY,
    ANIMAL_SALMON,
    ANIMAL_ZOO,
    FakeClock,
    FakeEngine,
    FakeLink,
    GridTerrain,
    sendControl,
    settle,
    TEST_KEY,
    USER_A,
    USER_B
} from "@/lib/ark-control-fixtures";

/** Homes on the test island (`GridTerrain`). */
const HOMES: Record<string, {x: number; z: number}> = {grassland: {x: -10, z: -30}, desert: {x: -40, z: 0}, polar: {x: 0, z: 40}, open_ocean: {x: 40, z: 0}, farm_garden: {x: 17, z: -45}, mountains: {x: -10, z: -30}};
const homeOf = (facts: AnimalFacts, a: Abilities) => ({...(HOMES[facts.zone] ?? HOMES.grassland), r: homeRadius(a)});

/** The server's epoch base in these tests: the fake clock's start less 5 s. Wire times count from it. */
const EPOCH_BASE = new FakeClock().ms - 5000;
const wireT = (clock: FakeClock) => clock.ms - EPOCH_BASE;

function world(extra: Partial<RoomOptions> = {}, island: IslandId = "wild") {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine(store);
    const add = (id: string, slug: string, zone: string, owners: string[], more: Record<string, unknown> = {}) => store.addAnimal({id, slug, zone: zone as never, area: null, island, enclosure: null, owners, ...more});
    add(ANIMAL_FOX, "red-fox", "grassland", [USER_A, USER_B]);
    add(ANIMAL_FOX2, "red-fox", "grassland", [USER_A]);
    add(ANIMAL_EAGLE, "golden-eagle", "mountains", [USER_A]);
    add(ANIMAL_SALMON, "atlantic-salmon", "open_ocean", [USER_A]);
    add(ANIMAL_ZOO, "red-fox", "grassland", [USER_A], {enclosure: "big_cat-1"});
    add(ANIMAL_GOAT, "domestic-goat", "farm_garden", [USER_A], {area: "farm"});
    add(ANIMAL_PREY, "european-rabbit", "grassland", [USER_B]);
    const room = new Room({island, terrain: new GridTerrain(island), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, ...extra});
    return {clock, store, engine, room};
}

const FOX_START: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};

/** A socket past its hello. */
function join(room: Room, tier = "high", link = new FakeLink()) {
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: room.island, tier, client: "web", appVersion: "3.4.0"}));
    return {id, link};
}

async function control(room: Room, store: MemoryStore, user: string, animal: string, start: StartPose = FOX_START) {
    const {id, link} = join(room);
    const minted = await store.mint(user, animal, room.island, TEST_KEY);
    assert.ok(minted.ok, JSON.stringify(minted));
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", start);
    return {id, link};
}

function snapshots(link: FakeLink) {
    return link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d): d is Extract<ReturnType<typeof decodeBinary>, {type: "snapshot"}> => d?.type === "snapshot");
}

function meters(link: FakeLink) {
    return link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d): d is Extract<ReturnType<typeof decodeBinary>, {type: "meter"}> => d?.type === "meter");
}

/** Tick for `ms` of the fake clock, letting the store's answers land between ticks as real time would (its heartbeats). */
async function tickFor(room: Room, clock: FakeClock, ms: number) {
    for (let t = 0; t < ms; t += 100) {
        clock.advance(100);
        room.tick();
        await settle(1);
    }
}

const act = (room: Room, id: number, body: Record<string, unknown>) => room.message(id, JSON.stringify({t: "act", ...body}));

test("room: a hello comes first (welcome after it); anything else closes 4001, another proto 4002", () => {
    const {room} = world();
    const quiet = new FakeLink();
    const id = room.connect(quiet);
    assert.equal(quiet.texts.length, 0, "nothing before the hello");
    room.message(id, JSON.stringify({t: "view", x: 0, z: 0}));
    assert.equal(quiet.closed, 4001);
    assert.equal(room.clientCount(), 0);
    const binary = new FakeLink();
    room.message(room.connect(binary), encodePing(1));
    assert.equal(binary.closed, 4001, "a binary frame before the hello");
    const stale = new FakeLink();
    room.message(room.connect(stale), JSON.stringify({t: "hello", proto: 1, island: "wild"}));
    assert.equal(stale.closed, 4002, "a v1 page reloads for the current build");
    const elsewhere = new FakeLink();
    room.message(room.connect(elsewhere), JSON.stringify({t: "hello", proto: 2, island: "town"}));
    assert.equal(elsewhere.closed, 4001, "a hello for another island's room");
    const {link} = join(room, "low");
    assert.deepEqual(link.last("welcome"), {t: "welcome", proto: 2, island: "wild", epochBase: EPOCH_BASE, unit: 0.01, rate: 5, aoi: 12, tier: "low"});
    assert.equal(link.closed, null);
});

test("room: a ticket starts control; every viewer is told who joined, with the presence label, and sees it in the snapshots", async () => {
    const {clock, store, engine, room} = world();
    store.presence.set(USER_A, {label: "@fern", named: true});
    const watcher = join(room).link;
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    const ok = link.last("control-ok");
    assert.ok(ok, JSON.stringify(link.texts));
    assert.equal(ok!.animalId, ANIMAL_FOX);
    assert.deepEqual(watcher.last("joined"), {t: "joined", idx: ok!.idx, animalId: ANIMAL_FOX, slug: "red-fox", island: "wild", label: "@fern", named: true});
    // Watchers never get a user id on the wire (decision 531: the label only).
    assert.ok(!JSON.stringify(watcher.texts).includes(USER_A));
    // engine-live's session check came first, with no session id yet (live-intents §3.3).
    const [check] = engine.of("session-check");
    assert.equal(check.userId, USER_A);
    assert.equal(check.animalId, ANIMAL_FOX);
    assert.equal(check.minutes, 20);
    assert.equal(check.sessionId, undefined);
    await tickFor(room, clock, 1000);
    const snaps = snapshots(watcher);
    assert.ok(snaps.length >= 9 && snaps.length <= 11, `10 Hz: ${snaps.length}`);
    assert.equal(snaps[0].snapshot.entities[0].idx, ok!.idx);
    assert.equal(store.locks.get(ANIMAL_FOX)?.userId, USER_A);
    // A late watcher is told on its hello.
    const late = join(room).link;
    assert.equal(late.last("joined")?.label, "@fern");
    assert.equal(store.sessions.get(ok!.sessionId as string)?.client, "web");
});

test("room: bad, expired, reused and wrong-island tickets are refused; so is someone else's animal", async () => {
    const {clock, store, room} = world();
    const {id, link} = join(room);
    const forged = await signTicket({user: USER_A, animal: ANIMAL_FOX, island: "wild", exp: Math.floor(clock.ms / 1000) + 100, nonce: "00000000-0000-4000-8000-000000000009"}, "AQECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=");
    await sendControl(room, id, link, forged, FOX_START);
    assert.equal(link.last("control-denied")?.reason, "bad_ticket");
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    clock.advance(121_000);
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", FOX_START);
    assert.equal(link.last("control-denied")?.reason, "expired");
    const nonce = "00000000-0000-4000-8000-00000000000c";
    const first = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY, nonce);
    await sendControl(room, id, link, first.ok ? first.ticket : "", FOX_START);
    assert.ok(link.last("control-ok"));
    room.message(id, JSON.stringify({t: "release"}));
    await settle(10);
    // The same ticket again (single use), from another connection.
    const second = join(room);
    clock.advance(70_000);
    await sendControl(room, second.id, second.link, first.ok ? first.ticket : "", FOX_START);
    assert.equal(second.link.last("control-denied")?.reason, "used");
    // A ticket for another island.
    const town = await signTicket({user: USER_A, animal: ANIMAL_FOX, island: "town", exp: Math.floor(clock.ms / 1000) + 100, nonce: "00000000-0000-4000-8000-00000000000d"}, TEST_KEY);
    await sendControl(room, second.id, second.link, town, FOX_START);
    assert.equal(second.link.last("control-denied")?.reason, "wrong_island");
    // Not theirs: the store says no.
    assert.deepEqual(await store.mint(USER_B, ANIMAL_FOX2, "wild", TEST_KEY), {ok: false, reason: "not_yours"});
});

test("room: no control without engine-live's session check (not_now), and no lock is taken", async () => {
    const {store, engine, room} = world();
    engine.check = {ok: false, code: "not_now"};
    const refused = await control(room, store, USER_A, ANIMAL_FOX);
    assert.equal(refused.link.last("control-denied")?.reason, "not_now");
    assert.equal(store.locks.size, 0);
    const off = world({engine: noEngine});
    const stub = await control(off.room, off.store, USER_A, ANIMAL_FOX);
    assert.equal(stub.link.last("control-denied")?.reason, "not_now", "the stub engine: nothing starts");
    engine.check = {ok: true, until: 1, hunter: null, court: false, moves: []};
    const fine = await control(room, store, USER_A, ANIMAL_FOX);
    assert.ok(fine.link.last("control-ok"));
});

test("room: a start refused for a reason the wire doesn't carry answers 'off' (decision 541: no 'canary' anywhere)", async () => {
    const lines: string[] = [];
    const {store, room} = world({log: (line) => lines.push(line)});
    store.start = async () => ({ok: false, reason: "canary" as never});
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    assert.equal(link.last("control-denied")?.reason, "off");
    assert.ok(!JSON.stringify(link.texts).includes("canary"), "the word never reaches the wire");
    assert.ok(lines.some((line) => line.includes("does not carry")), "logged for the operator");
});

test("room: one controlled animal per person (D2) and one controller per animal", async () => {
    const {store, room} = world();
    // Tickets minted before the first start (the database refuses them once it holds the locks: M1's ticket reasons).
    const early = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY);
    const shared = await store.mint(USER_B, ANIMAL_FOX, "wild", TEST_KEY);
    await control(room, store, USER_A, ANIMAL_FOX);
    assert.deepEqual(await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY), {ok: false, reason: "other_animal"});
    assert.deepEqual(await store.mint(USER_B, ANIMAL_FOX, "wild", TEST_KEY), {ok: false, reason: "busy"});
    const use = async (ticket: string) => {
        const {id, link} = join(room);
        await sendControl(room, id, link, ticket, FOX_START);
        return link.last("control-denied")?.reason;
    };
    assert.equal(await use(early.ok ? early.ticket : ""), "other_animal");
    // User B co-owns the fox (a shared young, D1: first come, first served).
    assert.equal(await use(shared.ok ? shared.ticket : ""), "busy");
});

test("room: accepted poses reach everyone; a cheat gets a correction back and nobody sees it", async () => {
    const {clock, store, room} = world();
    const watcher = join(room).link;
    const {id, link} = await control(room, store, USER_A, ANIMAL_FOX);
    const send = (seq: number, z: number, clip: "walk" | "sprint" = "walk") => room.message(id, encodePose({seq, t: wireT(clock), x: -10, y: 0.5, z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip, speed: 1, flags: 0}, 0.01));
    clock.advance(100);
    send(1, -29.9);
    room.tick();
    clock.advance(100);
    send(2, -24); // 5.9 m in 100 ms
    room.tick();
    const corrections = link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d) => d?.type === "correction");
    assert.equal(corrections.length, 1);
    const last = snapshots(watcher).pop()!.snapshot.entities[0];
    assert.ok(Math.abs(last.z + 29.9) < 0.02, `watchers see the last accepted pose (${last.z})`);
    // Ping → pong on the server's clock.
    room.message(id, encodePing(1234));
    const pong = link.binaries.map((b) => decodeBinary(b, 0.01)).find((d) => d?.type === "pong");
    assert.ok(pong && pong.type === "pong" && pong.c0 === 1234 && pong.s === wireT(clock), JSON.stringify(pong));
});

/** Walk the controlled fox north at 1 m/s for `ms`, a pose each tick (the page's 10 Hz); its last pose's z. */
async function walkNorth(room: Room, clock: FakeClock, id: number, from: {seq: number; z: number}, ms: number): Promise<{seq: number; z: number}> {
    let {seq, z} = from;
    for (let t = 0; t < ms; t += 100) {
        clock.advance(100);
        z += 0.1;
        room.message(id, encodePose({seq: ++seq, t: wireT(clock), x: -10, y: 0.5, z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 1, flags: 0}, 0.01));
        room.tick();
        await settle(1);
    }
    return {seq, z};
}

test("room: when control ends, the lock holds the last accepted pose (the closing beat), so M2's rest is exactly where it was left (decision 554)", async () => {
    const {clock, store, room} = world();
    const {id, link} = await control(room, store, USER_A, ANIMAL_FOX);
    // 3.4 s of walking: no 10 s heartbeat has carried any of it yet.
    const at = await walkNorth(room, clock, id, {seq: 0, z: -30}, 3400);
    assert.ok(at.z > -26.7, `it walked (${at.z})`);
    room.message(id, JSON.stringify({t: "release", reason: "player"}));
    await settle(10);
    assert.equal(link.last("released")?.reason, "player");
    assert.equal(store.locks.has(ANIMAL_FOX), false);
    const rest = store.rests.get(ANIMAL_FOX);
    assert.ok(rest, "a rest was kept");
    assert.equal(rest.mode, "ground");
    assert.equal(rest.yaw, 0, "its heading goes too (for LOCATION's release rule, once M1's lock keeps it)");
    assert.ok(Math.abs(rest.z - at.z) < 0.011 && Math.abs(rest.x + 10) < 0.011, `the rest is the last accepted pose (${JSON.stringify(rest)} vs z ${at.z})`);
});

test("room: a watcher's area is chosen at most every AREA_EVERY_MS, but its poses go out at its tier's 10 Hz; a new view applies at the next snapshot", async () => {
    assert.equal(AREA_EVERY_MS, 200);
    const {clock, store, room} = world();
    const watcher = join(room);
    room.message(watcher.id, JSON.stringify({t: "view", x: -10, z: -30, r: 50}));
    const {id} = await control(room, store, USER_A, ANIMAL_FOX);
    const before = snapshots(watcher.link).length;
    await walkNorth(room, clock, id, {seq: 0, z: -30}, 1000);
    const got = snapshots(watcher.link).slice(before);
    assert.ok(got.length >= 9 && got.length <= 11, `10 Hz: ${got.length} in a second`);
    const zs = got.map((g) => g.snapshot.entities[0]?.z ?? NaN);
    assert.ok(zs.every((z, i) => i === 0 || z > zs[i - 1]), "a fresh pose in every one");
    // Looking away: the next snapshot already knows (left), not up to 200 ms later.
    room.message(watcher.id, JSON.stringify({t: "view", x: 400, z: 400, r: 10}));
    clock.advance(100);
    room.tick();
    assert.ok(watcher.link.texts.some((m) => m.t === "left"), "left at once");
});

test("room: a shutdown sends the closing beats in batches of at most 200 first, then every end; each rest is the last accepted pose", async () => {
    const {clock, store, room} = world();
    const {id} = await control(room, store, USER_A, ANIMAL_FOX);
    const at = await walkNorth(room, clock, id, {seq: 0, z: -30}, 1500);
    const calls: number[] = [];
    const beat = store.heartbeat.bind(store);
    store.heartbeat = async (beats) => {
        calls.push(beats.length);
        return beat(beats);
    };
    await room.shutdown();
    assert.deepEqual(calls, [1], "one batched call, no per-session beat after it");
    assert.ok(Math.abs(store.rests.get(ANIMAL_FOX)!.z - at.z) < 0.011);
    assert.equal(Array.from(store.sessions.values())[0].reason, "shutdown");
});

test("room: a session or day limit ends LIMIT_MARGIN_S before M1's own, so the closing beat still writes the pose (M1 writes none once it answers a limit)", async () => {
    assert.equal(LIMIT_MARGIN_S, 2);
    const {clock, store, room} = world();
    const {id, link} = await control(room, store, USER_A, ANIMAL_FOX);
    await tickFor(room, clock, (SESSION_LIMIT_S - 6) * 1000);
    assert.equal(link.last("released"), undefined);
    let at = await walkNorth(room, clock, id, {seq: 0, z: -30}, 3000);
    // Walking on, a pose a tick, until the room lets go: the last pose before it is the last accepted.
    let lastBefore = at.z;
    for (let i = 0; i < 40 && !link.last("released"); i++) {
        lastBefore = at.z;
        at = await walkNorth(room, clock, id, at, 100);
    }
    await settle(10);
    assert.equal(link.last("released")?.reason, "session_limit");
    const rest = store.rests.get(ANIMAL_FOX);
    assert.ok(rest && (Math.abs(rest.z - lastBefore) < 0.011 || Math.abs(rest.z - at.z) < 0.011), `the rest is the last accepted pose (${JSON.stringify(rest)} vs ${lastBefore} / ${at.z})`);
    assert.ok(rest.z > -27.05, "a pose from after the last 10 s heartbeat");
    const ended = Array.from(store.sessions.values()).find((x) => x.animalId === ANIMAL_FOX);
    assert.equal(ended?.reason, "session_limit", "ended by the room's end call, not by M1's heartbeat");
});

test("room: a session ends at 20 minutes, then a 10 minute cooldown (D3)", async () => {
    const {clock, store, room} = world();
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    await tickFor(room, clock, SESSION_LIMIT_S * 1000 + 300);
    await settle(10);
    assert.equal(link.last("released")?.reason, "session_limit");
    assert.deepEqual(Object.keys(link.last("released")!), ["t", "reason"], "no release plan in v2");
    assert.equal(store.locks.has(ANIMAL_FOX), false, "the lock is gone");
    assert.deepEqual(await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY), {ok: false, reason: "cooldown"});
    clock.advance(10 * 60 * 1000 + 1000);
    assert.ok((await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY)).ok, "after the cooldown");
});

test("room: at most 60 minutes per animal per real day (D3)", async () => {
    const {clock, store, room} = world();
    // 59.5 minutes already used today.
    const dayStart = Math.floor(clock.ms / 86_400_000) * 86_400_000;
    clock.ms = Math.max(clock.ms, dayStart + 3 * 3600_000);
    store.sessions.set("old", {id: "old", userId: USER_A, animalId: ANIMAL_FOX, island: "wild", startedAt: clock.ms - 3570_000, endedAt: clock.ms - 0, reason: "player", stats: null, client: null, appVersion: null});
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    assert.ok(link.last("control-ok"));
    assert.ok((link.last("control-ok")!.dayLeft as number) <= 31);
    await tickFor(room, clock, 31_000);
    await settle(10);
    assert.equal(link.last("released")?.reason, "daily_limit");
    assert.equal(DAY_LIMIT_S, 3600);
});

test("room: a dropped controller keeps its animal 30 s (and may resume), then it is released", async () => {
    const {clock, store, room} = world();
    const {id, link} = await control(room, store, USER_A, ANIMAL_FOX);
    const ok = link.last("control-ok")!;
    room.disconnect(id);
    await tickFor(room, clock, 10_000);
    const back = join(room);
    room.message(back.id, JSON.stringify({t: "resume", sessionId: ok.sessionId, token: ok.resumeToken}));
    await settle(5);
    assert.ok(back.link.last("control-ok"), "resumed");
    room.message(back.id, JSON.stringify({t: "resume", sessionId: ok.sessionId, token: "f".repeat(32)}));
    await settle(5);
    assert.equal(back.link.last("control-denied")?.reason, "bad_ticket");
    room.disconnect(back.id);
    await tickFor(room, clock, 31_000);
    await settle(10);
    const session = Array.from(store.sessions.values()).find((s) => s.animalId === ANIMAL_FOX)!;
    assert.equal(session.reason, "disconnect");
    assert.equal(store.locks.size, 0);
});

test("room: heartbeats keep the lock (30 s TTL, every 10 s) and carry the last pose", async () => {
    const {clock, store, room} = world();
    await control(room, store, USER_A, ANIMAL_FOX);
    await tickFor(room, clock, 45_000);
    await settle(5);
    const lock = store.locks.get(ANIMAL_FOX)!;
    assert.ok(lock.expiresAt > clock.ms + 15_000);
    assert.deepEqual(lock.pose, {x: -10, z: -30, y: 0.5, mode: "ground", yaw: 0});
});

test("room: the heartbeat ends a gone animal with the database's reason, and a lost lock as `lost`", async () => {
    const {clock, store, room} = world();
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    store.animals.get(ANIMAL_FOX)!.status = "recovering";
    await tickFor(room, clock, 10_100);
    await settle(10);
    assert.equal(fox.link.last("released")?.reason, "lying_up");
    assert.equal(Array.from(store.sessions.values()).find((s) => s.animalId === ANIMAL_FOX)!.reason, "lying_up", "ended with that reason through ark_live_end_v1");
    assert.equal(watcher.last("left")?.idx, fox.link.last("control-ok")!.idx);
    clock.advance(1000);
    const eagle = await control(room, store, USER_A, ANIMAL_EAGLE, {x: -10, y: 4, z: -30, yaw: 0, mode: "air"});
    assert.ok(eagle.link.last("control-ok"), JSON.stringify(eagle.link.texts.slice(-2)));
    const sessionId = eagle.link.last("control-ok")!.sessionId as string;
    store.locks.delete(ANIMAL_EAGLE);
    await tickFor(room, clock, 10_100);
    await settle(10);
    assert.equal(eagle.link.last("released")?.reason, "lost");
    assert.equal(store.sessions.get(sessionId)!.reason, null, "the room does not end what the database already closed");
});

test("room: a presence change reaches every watcher within a heartbeat", async () => {
    const {clock, store, room} = world();
    store.presence.set(USER_A, {label: "@fern", named: true});
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    await tickFor(room, clock, 200);
    await settle(5);
    assert.equal(watcher.all("presence").length, 0, "unchanged: nothing sent");
    // Show my name turned off (or the kill switch): the card's bare label at the next beat.
    store.presence.set(USER_A, {label: "Voyager", named: false});
    await tickFor(room, clock, 10_000);
    await settle(5);
    assert.deepEqual(watcher.last("presence"), {t: "presence", idx: fox.link.last("control-ok")!.idx, label: "Voyager", named: false});
    assert.equal(join(room).link.last("joined")?.label, "Voyager", "and a new watcher gets the new label");
});

test("room: exposure past 0.9 no longer ends control (M1 has no end reason for it); the meter says in danger", async () => {
    const {clock, store, room} = world();
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    room.sessionFor(ANIMAL_FOX)!.meters.exposure = 0.95;
    await tickFor(room, clock, 600);
    await settle(10);
    assert.equal(link.last("released"), undefined);
    const last = meters(link).pop()!.meter;
    assert.ok(last.flags & METER_FLAG.IN_DANGER, "in danger on the HUD");
    // HUNGRY comes from the session check's dueFrom, once the room knows the Ark day.
    assert.equal(last.flags & METER_FLAG.HUNGRY, 0);
    const fed = world({arkDay: () => 99.5});
    const hungry = await control(fed.room, fed.store, USER_A, ANIMAL_FOX);
    await tickFor(fed.room, fed.clock, 600);
    assert.ok(meters(hungry.link).pop()!.meter.flags & METER_FLAG.HUNGRY);
});

test("room: the player releases; the session's stats are stored, and no user id reaches a watcher", async () => {
    const {clock, store, room} = world();
    const watcher = join(room).link;
    const first = await control(room, store, USER_A, ANIMAL_FOX);
    const sessionId = first.link.last("control-ok")!.sessionId as string;
    clock.advance(100);
    room.message(first.id, encodePose({seq: 1, t: wireT(clock), x: -10, y: 0.5, z: -29.92, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 0.8, flags: 0}, 0.01));
    room.message(first.id, JSON.stringify({t: "release"}));
    await settle(10);
    assert.equal(first.link.last("released")?.reason, "player");
    const stored = store.sessions.get(sessionId)!;
    assert.equal(stored.reason, "player");
    assert.deepEqual(Object.keys(stored.stats!).sort(), ["distance_m", "max_speed", "rejections"]);
    assert.ok(stored.stats!.distance_m > 0.07 && stored.stats!.distance_m < 0.09, JSON.stringify(stored.stats));
    clock.advance(1000);
    const second = await control(room, store, USER_A, ANIMAL_FOX, {x: 20, y: 0.5, z: 10, yaw: 0, mode: "ground"});
    assert.ok(second.link.last("control-ok"), JSON.stringify(second.link.texts.slice(-2)));
    const wire = JSON.stringify(watcher.texts);
    assert.ok(!wire.includes(USER_A) && !wire.includes(USER_B));
});

test("room: a start far from home and out of its zone is refused; a zoo animal can't start outside its enclosure; neither opens a session", async () => {
    const {store, room} = world();
    // A fox (grassland, home at (−10, −30)) asked to start in the snow at (0, 45): too far, wrong region.
    const far = await control(room, store, USER_A, ANIMAL_FOX, {x: 0, y: 0.5, z: 45, yaw: 0, mode: "ground"});
    // (The polar zone shares no region with grassland, and it is 75 m from home: past 60 m + its home radius.)
    assert.equal(far.link.last("control-denied")?.reason, "start_pose");
    const zoo = await control(room, store, USER_A, ANIMAL_ZOO, {x: -12, y: 0.5, z: 32, yaw: 0, mode: "ground"});
    assert.equal(zoo.link.last("control-denied")?.reason, "start_pose");
    // Refused BEFORE M1's start (decision 546): no session row, no lock, and both tickets unspent.
    assert.equal(store.sessions.size, 0, "no session was opened");
    assert.equal(store.locks.size, 0, "no lock was taken");
    assert.deepEqual(Array.from(store.tickets.values(), (t) => t.redeemed), [false, false], "both tickets unredeemed");
});

test("room: a start a few metres over its zone's edge is its zone's (a shore seal at the river's mouth); deeper in, refused", async () => {
    const {store, room} = world();
    // (28, 32): in the snow, 73 m from the fox's home (past 60 m + its home radius), 12 m from the grassland's edge.
    const edge = await control(room, store, USER_A, ANIMAL_FOX, {x: 28, y: 0.5, z: 32, yaw: 0, mode: "ground"});
    assert.ok(edge.link.last("control-ok"), JSON.stringify(edge.link.texts.slice(-2)));
    // (0, 45): 25 m into it, refused as before (the test above).
});

test("room: just released far from home, it starts again where it was left, not once the world has walked it home", async () => {
    // PC-FEEL (coordinator 70: a harbor seal driven up the river, let go, and refused "no start after 3 tries"): every
    // viewer draws a released animal where the player left it for RELEASE_HOLD_S, then walks it home.
    const {clock, store, room} = world();
    const first = await control(room, store, USER_A, ANIMAL_FOX);
    const s = room.sessionFor(ANIMAL_FOX)!;
    s.motion.last = {...s.motion.last, x: 0, z: 45};
    room.message(first.id, JSON.stringify({t: "release"}));
    await settle(10);
    assert.equal(first.link.last("released")?.reason, "player");
    clock.advance(60_000);
    const again = await control(room, store, USER_A, ANIMAL_FOX, {x: 0, y: 0.5, z: 45, yaw: 0, mode: "ground"});
    assert.ok(again.link.last("control-ok"), JSON.stringify(again.link.texts.slice(-2)));
    room.message(again.id, JSON.stringify({t: "release"}));
    await settle(10);
    // A quarter of an hour on, the world has it home: a start out there is refused as before.
    clock.advance(16 * 60_000);
    const late = await control(room, store, USER_A, ANIMAL_FOX, {x: 0, y: 0.5, z: 45, yaw: 0, mode: "ground"});
    assert.equal(late.link.last("control-denied")?.reason, "start_pose");
    // Nor does another animal's rest open a start for this one.
    const other = await control(room, store, USER_A, ANIMAL_FOX2, {x: 0, y: 0.5, z: 45, yaw: 0, mode: "ground"});
    assert.equal(other.link.last("control-denied")?.reason, "start_pose");
});

// MARK: Starts (decisions 544, 546 and 548)

const BARNACLE = "00000000-0000-4000-8000-0000000000b1";
const LIMPET = "00000000-0000-4000-8000-0000000000b2";
/** Many animals and people (the cap tests): ids no fixture uses. */
const manyId = (group: string, i: number) => `00000000-0000-4000-${group}-${(0x100000 + i).toString(16).padStart(12, "0")}`;

/** Wait in real time (the ticket check runs on Web Crypto, off the event loop) until `done` holds. */
async function waitFor(done: () => boolean, ms = 5_000): Promise<void> {
    const end = Date.now() + ms;
    while (!done()) {
        if (Date.now() > end) throw new Error("timed out waiting");
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await settle(10);
}

test("room: every start refusal comes before M1's start (decision 546): the session check, the sessile gate and the start pose on its facts; M1 is told the mover class", async () => {
    const {clock, store, engine, room} = world();
    const moves: Array<string | null> = [];
    const start = store.start.bind(store);
    store.start = (args) => {
        moves.push(args.move);
        return start(args);
    };
    // A sessile kind is watch-only: refused `sessile` once engine-live's check names it, and M1 is never asked.
    store.addAnimal({id: BARNACLE, slug: "acorn-barnacle", zone: "seashore", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    const barnacle = await control(room, store, USER_A, BARNACLE);
    assert.equal(barnacle.link.last("control-denied")?.reason, "sessile");
    assert.equal(engine.of("session-check").length, 1, "engine-live was asked first");
    // The mover class engine-live answers is the gate too: "sessile" refuses even a kind the core could move.
    clock.advance(21_000);
    engine.check = {ok: true, until: 100.5, hunter: null, court: false, moves: [], move: "sessile"};
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    assert.equal(fox.link.last("control-denied")?.reason, "sessile");
    engine.check = {ok: true, until: 100.5, hunter: null, court: false, moves: []};
    assert.deepEqual(moves, [], "M1's start was never called for a refused start");
    assert.equal(store.sessions.size, 0, "no session opened");
    assert.ok(Array.from(store.tickets.values()).every((t) => !t.redeemed), "every ticket still unspent");
    // Decision 440's creeper limpets are controllable (decision 540), and M1 gets the check's mover class as p_move.
    clock.advance(21_000);
    store.addAnimal({id: LIMPET, slug: "common-limpet", zone: "seashore", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    const limpet = await control(room, store, USER_A, LIMPET);
    assert.ok(limpet.link.last("control-ok"), JSON.stringify(limpet.link.texts.slice(-2)));
    assert.deepEqual(moves, ["crawl"], "p_move is the session check's mover class");
    assert.equal(room.sessionFor(LIMPET)?.slug, "common-limpet");
});

test("room: an animal that changed between the session check and M1's start ends `moved` at once (its checks ran on facts that no longer hold)", async () => {
    const lines: string[] = [];
    const {store, engine, room} = world({log: (line) => lines.push(line)});
    // engine-live's last committed world still has it in the desert; M1 reads it on the grassland now.
    engine.check = {ok: true, until: 100.5, hunter: null, court: false, moves: [], zone: "desert"};
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    assert.equal(fox.link.last("control-denied")?.reason, "moved");
    const [session] = Array.from(store.sessions.values());
    assert.equal(session.reason, "moved", "ended through ark_live_end_v1 with that reason");
    assert.equal(store.locks.size, 0);
    assert.equal(room.sessionCount(), 0);
    assert.ok(lines.some((line) => line.includes("changed between")));
});

test("room: a second control frame on a socket is refused at once (other_animal); only one start goes out", async () => {
    const {store, engine, room} = world();
    const {id, link} = join(room);
    const first = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const second = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY);
    assert.ok(first.ok && second.ok);
    room.message(id, JSON.stringify({t: "control", ticket: first.ok ? first.ticket : "", start: FOX_START}));
    room.message(id, JSON.stringify({t: "control", ticket: second.ok ? second.ticket : "", start: FOX_START}));
    assert.deepEqual(link.all("control-denied"), [{t: "control-denied", reason: "other_animal"}], "refused before any await");
    await waitFor(() => Boolean(link.last("control-ok")));
    assert.equal(link.last("control-ok")!.animalId, ANIMAL_FOX);
    assert.equal(engine.of("session-check").length, 1, "one session check");
    assert.equal(store.sessions.size, 1, "one start");
    assert.deepEqual(Array.from(store.tickets.values(), (t) => t.redeemed), [true, false], "the second ticket is unspent");
});

test("room: 201 starts at once: 200 controlled, the 201st refused full (the slots are held across the awaits)", async () => {
    const {store, engine, room} = world();
    const players: Array<{id: number; link: FakeLink; ticket: string}> = [];
    for (let i = 0; i < 201; i++) {
        const animal = manyId("8000", i);
        const user = manyId("9000", i);
        store.addAnimal({id: animal, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [user]});
        const minted = await store.mint(user, animal, "wild", TEST_KEY);
        assert.ok(minted.ok);
        players.push({...join(room), ticket: minted.ok ? minted.ticket : ""});
    }
    // engine-live answers slowly: every start is out at once, past its cap check, before any session exists.
    engine.hang = true;
    for (const p of players) room.message(p.id, JSON.stringify({t: "control", ticket: p.ticket, start: FOX_START}));
    const denied = () => players.filter((p) => p.link.last("control-denied")).length;
    await waitFor(() => engine.of("session-check").length + denied() >= 201, 30_000);
    assert.equal(engine.of("session-check").length, 200, "the 201st was refused before its session check");
    engine.hang = false;
    engine.flush();
    await waitFor(() => players.every((p) => p.link.last("control-ok") || p.link.last("control-denied")), 30_000);
    assert.equal(players.filter((p) => p.link.last("control-ok")).length, 200);
    assert.deepEqual(players.filter((p) => p.link.last("control-denied")).map((p) => p.link.last("control-denied")!.reason), ["full"]);
    assert.equal(room.sessionCount(), 200);
    assert.equal(store.locks.size, 200, "and no 201st lock");
});

test("room: with the store down, control ends `lost` once the lock is 30 s past its last extension, with no end call", async () => {
    const lines: string[] = [];
    const {clock, store, room} = world({log: (line) => lines.push(line)});
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    // Beats at 0.1 s and 10.1 s extend the lock; then the store goes down.
    await tickFor(room, clock, 12_000);
    store.down = true;
    let ends = 0;
    const end = store.end.bind(store);
    store.end = (...args) => {
        ends++;
        return end(...args);
    };
    await tickFor(room, clock, 27_500);
    assert.equal(fox.link.last("released"), undefined, "still controlled inside the lock's 30 s");
    await tickFor(room, clock, 1_000);
    assert.equal(fox.link.last("released")?.reason, "lost");
    assert.equal(room.sessionCount(), 0);
    assert.equal(ends, 0, "no end call: the database closes a lost lock itself");
    assert.ok(lines.some((line) => line.startsWith("heartbeat failed")), "each failed beat logged");
});

test("room: heartbeats go in calls of at most 200 (M1's limit), one after another: 201 sessions all keep their locks", async () => {
    const {clock, store, room} = world({maxControllers: 250});
    const sizes: number[] = [];
    let open = 0;
    let most = 0;
    const heartbeat = store.heartbeat.bind(store);
    store.heartbeat = async (beats) => {
        sizes.push(beats.length);
        most = Math.max(most, ++open);
        try {
            return await heartbeat(beats);
        } finally {
            open--;
        }
    };
    for (let i = 0; i < 201; i++) {
        const animal = manyId("8000", i);
        const user = manyId("9000", i);
        store.addAnimal({id: animal, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [user]});
        await control(room, store, user, animal);
    }
    const startedAt = clock.ms;
    await tickFor(room, clock, 12_000);
    assert.deepEqual(sizes, [200, 1, 200, 1], "two rounds of two calls");
    assert.equal(most, 1, "one call in flight at a time");
    assert.equal(room.sessionCount(), 201);
    assert.ok(Array.from(store.locks.values()).every((l) => l.expiresAt >= startedAt + 40_000), "every lock extended by the second round");
});

test("room: a beat carries the facing M2 keeps (lane PC-RESTS-READ's pose_yaw), wrapped to [0, 2π) so M2's ±1000 rad bound never drops it", async () => {
    for (const [asked, sent] of [[1.234, 1.234], [-1, Math.round((2 * Math.PI - 1) * 1000) / 1000], [5000, Math.round((5000 % (2 * Math.PI)) * 1000) / 1000]] as const) {
        const {clock, store, room} = world();
        const beats: Array<{yaw: number}> = [];
        const heartbeat = store.heartbeat.bind(store);
        store.heartbeat = async (b) => {
            beats.push(...b);
            return await heartbeat(b);
        };
        await control(room, store, USER_A, ANIMAL_FOX, {...FOX_START, yaw: asked});
        await tickFor(room, clock, 10_500);
        assert.ok(beats.length >= 1, "a beat went out");
        for (const b of beats) {
            assert.ok(b.yaw >= 0 && b.yaw < 2 * Math.PI, `yaw ${b.yaw} in [0, 2π)`);
            assert.ok(Math.abs(b.yaw - sent) <= 0.0015, `asked ${asked}: sent ${b.yaw}, expected ${sent}`);
        }
    }
});

test("room: a page's release says why (decision 540): cover and sign_out are kept, lost is recorded as disconnect, none is the player's", async () => {
    for (const [reason, kept] of [["cover", "cover"], ["sign_out", "sign_out"], ["lost", "disconnect"], [undefined, "player"]] as const) {
        const {store, room} = world();
        const fox = await control(room, store, USER_A, ANIMAL_FOX);
        const sessionId = fox.link.last("control-ok")!.sessionId as string;
        room.message(fox.id, JSON.stringify(reason ? {t: "release", reason} : {t: "release"}));
        await settle(10);
        assert.equal(fox.link.last("released")?.reason, kept, String(reason));
        assert.equal(store.sessions.get(sessionId)!.reason, kept, String(reason));
    }
    const {store, room} = world();
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    room.message(fox.id, JSON.stringify({t: "release", reason: "bored"}));
    await settle(5);
    assert.equal(fox.link.last("released"), undefined, "a reason the contract doesn't name is no release");
});

test("memory store: the ticket is matched before access (M1's order): an unminted ticket is `used` while control is off; a real one is `off` and stays unspent", async () => {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.addAnimal({id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    assert.ok((await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY)).ok);
    const [nonce] = Array.from(store.tickets.keys());
    const args = {sessionId: "00000000-0000-4000-8000-0000000005e1", userId: USER_A, animalId: ANIMAL_FOX, island: "wild" as const, client: null, appVersion: null, move: "walk"};
    store.on = false;
    assert.deepEqual(await store.start({...args, nonce: "00000000-0000-4000-8000-0000000000ee"}), {ok: false, reason: "used"}, "an unminted ticket says nothing about access");
    assert.deepEqual(await store.start({...args, nonce}), {ok: false, reason: "off"});
    assert.equal(store.tickets.get(nonce)!.redeemed, false, "refused off, the ticket is left unspent");
    store.on = true;
    assert.ok((await store.start({...args, nonce})).ok, "and it starts once control is on again");
});

test("room: each viewer gets only the nearest controlled animals (the AOI cap) at its tier's rate", async () => {
    const {clock, store, room} = world();
    for (let i = 0; i < 20; i++) {
        const id = `00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`;
        const user = `00000000-0000-4000-9000-${String(100 + i).padStart(12, "0")}`;
        store.addAnimal({id, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [user]});
        await control(room, store, user, id, {x: -20 + i, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    }
    const low = join(room, "low");
    room.message(low.id, JSON.stringify({t: "view", x: -20, z: -30}));
    await settle(2);
    await tickFor(room, clock, 1000);
    const snaps = snapshots(low.link);
    assert.ok(snaps.length >= 4 && snaps.length <= 6, `5 Hz: ${snaps.length}`);
    assert.equal(snaps[0].snapshot.entities.length, 12, "the low tier's cap");
    // The nearest to its view.
    const xs = snaps[0].snapshot.entities.map((e) => e.x).sort((a, b) => a - b);
    assert.ok(xs[xs.length - 1] <= -20 + 11 + 0.01);
});

// MARK: The act channel

test("acts: a strike at unowned prey sends the validated pose to engine-live; its outcome goes to the actor (with seq) and every watcher", async () => {
    const {clock, store, engine, room} = world();
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    const idx = fox.link.last("control-ok")!.idx;
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 47219, at: 491.86, t: 491.8551, result: "caught", preyId: ANIMAL_PREY}});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(5);
    const [hunt] = engine.of("hunt");
    assert.deepEqual(hunt.target, {kind: "contact"});
    assert.deepEqual(hunt.contact, {x: -10, z: -30, y: 0.5, at: clock.ms});
    assert.equal(hunt.evidence, "disc");
    assert.equal(hunt.sessionId, fox.link.last("control-ok")!.sessionId);
    assert.equal(hunt.seq, 1);
    const outcome = {t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "caught", hunterIdx: idx, at: 491.86, preyId: ANIMAL_PREY};
    assert.deepEqual(fox.link.acts("outcome")[0], {...outcome, seq: 1});
    assert.deepEqual(watcher.acts("outcome")[0], outcome);
    // A move shares the engine's seq; a refusal comes back with the act's own seq, to the actor only.
    engine.moved = () => ({ok: false, code: "cooling_down"});
    act(room, fox.id, {act: "move", seq: 7, move: "food_cache"});
    await settle(5);
    assert.equal(engine.of("move")[0].seq, 2, "one rising seq per session for engine-live");
    assert.deepEqual(fox.link.acts("refusal")[0], {t: "act", act: "refusal", seq: 7, code: "cooling_down"});
    assert.equal(watcher.acts("refusal").length, 0);
});

test("acts: strike and plunge clips are shown only just after an outcome for that animal's act", async () => {
    const {clock, store, engine, room} = world();
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    let seq = 0;
    let z = -30;
    const pose = (clip: Clip) => {
        clock.advance(100);
        z += 0.05;
        room.message(fox.id, encodePose({seq: ++seq, t: wireT(clock), x: -10, y: 0.5, z, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip, speed: 0.5, flags: 0}, 0.01));
        room.tick();
        return snapshots(watcher).pop()!.snapshot.entities[0].clip;
    };
    assert.equal(pose("walk"), "walk");
    assert.equal(pose("strike"), "walk", "no outcome yet: the last other clip");
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(5);
    assert.equal(engine.of("hunt").length, 1);
    assert.equal(pose("strike"), "strike", "after the outcome");
    clock.advance(STRIKE_CLIP_MS);
    assert.equal(pose("strike"), "walk", "and only just after it");
    // A plunge (decision 544's test) is held back the same way: the last other clip until its act's outcome.
    assert.equal(pose("plunge"), "walk", "a plunge with no outcome");
    act(room, fox.id, {act: "strike", seq: 2, target: {kind: "contact"}});
    await settle(5);
    assert.equal(pose("plunge"), "plunge", "after its outcome");
    clock.advance(STRIKE_CLIP_MS);
    assert.equal(pose("plunge"), "walk", "and only just after it");
});

test("acts: one request in flight per session until it settles; seq must rise; only the controller acts; a silent engine is not_now after 15 s, and an act it reports later is still shown", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    const idx = fox.link.last("control-ok")!.idx;
    assert.equal(engine.of("session-check")[0].notAfter, undefined, "the session check puts nothing, so it carries no deadline");
    const watcher = join(room);
    act(room, watcher.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(3);
    assert.equal(engine.of("hunt").length, 0, "a watcher's act is dropped");
    const asked = () => engine.calls.filter((c) => c.endpoint !== "session-check").length;
    engine.hang = true;
    const pressed = clock.ms;
    act(room, fox.id, {act: "strike", seq: 5, target: {kind: "contact"}});
    act(room, fox.id, {act: "move", seq: 6, move: "display"});
    act(room, fox.id, {act: "move", seq: 6, move: "display"});
    act(room, fox.id, {act: "move", seq: 4, move: "display"});
    await settle(3);
    assert.equal(asked(), 1, "one in flight");
    // The act's deadline goes with it: engine-live starts no put at or after it (live-intents §3.1, lane PC-ENGINE-LIVE).
    assert.equal(engine.of("hunt")[0].notAfter, pressed + ENGINE_DEADLINE_MS);
    assert.deepEqual(fox.link.acts("refusal"), [{t: "act", act: "refusal", seq: 6, code: "not_now"}], "the second is refused; repeats and older seqs are dropped");
    await tickFor(room, clock, ACT_TIMEOUT_MS - 200);
    assert.equal(fox.link.acts("refusal").length, 1, "nothing before the deadline and its margin");
    await tickFor(room, clock, 300);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 5, code: "not_now"});
    // Given up, but still in flight until it settles: no second request for this session meanwhile.
    act(room, fox.id, {act: "move", seq: 7, move: "display"});
    await settle(3);
    assert.equal(asked(), 1, "still one in flight");
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 7, code: "not_now"});
    await tickFor(room, clock, 1000);
    assert.equal(fox.link.acts("refusal").length, 3, "one not_now per press");
    // The answer comes after all. engine-live put it, so the tick applies it, and so it is shown (rule book §1.3, condition 3).
    engine.flush();
    await settle(3);
    const late = {t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "missed", hunterIdx: idx, at: 491.86};
    assert.deepEqual(fox.link.acts("outcome"), [{...late, seq: 5}], "the actor, with its seq");
    assert.deepEqual(watcher.link.acts("outcome"), [late], "and every watcher");
    // Settled: the next press is asked again.
    engine.hang = false;
    engine.fail = true;
    act(room, fox.id, {act: "move", seq: 8, move: "display"});
    await settle(5);
    assert.equal(asked(), 2);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 8, code: "not_now"}, "a transport failure is not_now");
});

test("acts: a late refusal or failure is dropped after the give-up (nothing was put), and a caught controlled prey loses control even after it", async () => {
    const {clock, store, engine, room} = world();
    const hunter = await control(room, store, USER_A, ANIMAL_FOX);
    const prey = await control(room, store, USER_B, ANIMAL_PREY, {x: -12, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    engine.hang = true;
    engine.moved = () => ({ok: false, code: "cooling_down"});
    act(room, hunter.id, {act: "move", seq: 1, move: "display"});
    await settle(3);
    await tickFor(room, clock, ACT_TIMEOUT_MS + 100);
    engine.flush();
    await settle(3);
    assert.deepEqual(hunter.link.acts("refusal"), [{t: "act", act: "refusal", seq: 1, code: "not_now"}], "only the give-up's not_now");
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 3, at: 4, t: 4, result: "caught", preyId: ANIMAL_PREY}});
    act(room, hunter.id, {act: "strike", seq: 2, target: {kind: "contact"}});
    await settle(3);
    await tickFor(room, clock, ACT_TIMEOUT_MS + 100);
    assert.equal(prey.link.last("released"), undefined, "no outcome yet: the prey keeps control");
    engine.flush();
    await settle(10);
    assert.equal(hunter.link.acts("outcome").pop()?.result, "caught");
    assert.equal(prey.link.last("released")?.reason, "caught");
    assert.equal(store.sessions.get(prey.link.last("control-ok")!.sessionId as string)!.reason, "caught");
});

test("acts: a hunter released while its strike is out: the act it reports goes to every socket (no seq), a controlled prey it caught loses control, and its idx is kept until then", async () => {
    const {store, engine, room} = world();
    const watcher = join(room).link;
    const hunter = await control(room, store, USER_A, ANIMAL_FOX);
    const hunterIdx = hunter.link.last("control-ok")!.idx;
    const prey = await control(room, store, USER_B, ANIMAL_PREY, {x: -12, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    const preyIdx = prey.link.last("control-ok")!.idx;
    engine.hang = true;
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 3, at: 4, t: 4, result: "caught", preyId: ANIMAL_PREY}});
    act(room, hunter.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(3);
    room.message(hunter.id, JSON.stringify({t: "release"}));
    await settle(10);
    assert.equal(hunter.link.last("released")?.reason, "player");
    assert.equal(watcher.last("left")?.idx, hunterIdx);
    // A new session meanwhile gets another idx: the released hunter's is not given out while its strike is out.
    engine.hang = false;
    const next = await control(room, store, USER_A, ANIMAL_FOX2);
    assert.notEqual(next.link.last("control-ok")!.idx, hunterIdx);
    engine.flush();
    await settle(10);
    const outcome = {t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "caught", hunterIdx, at: 4, preyIdx, preyId: ANIMAL_PREY};
    assert.deepEqual(watcher.acts("outcome"), [outcome]);
    assert.deepEqual(hunter.link.acts("outcome"), [outcome], "its old socket too, without seq: no actor any more");
    assert.equal(hunter.link.acts("refusal").length, 0);
    assert.equal(prey.link.last("released")?.reason, "caught");
});

test("acts: a controlled prey caught or spared loses control at once; a bite leaves it", async () => {
    const {store, engine, room} = world();
    const hunter = await control(room, store, USER_A, ANIMAL_FOX);
    const prey = await control(room, store, USER_B, ANIMAL_PREY, {x: -12, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.ok(prey.link.last("control-ok"), JSON.stringify(prey.link.texts.slice(-2)));
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 1, at: 2, t: 2, result: "wounded", preyId: ANIMAL_PREY}});
    act(room, hunter.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(5);
    assert.equal(prey.link.acts("outcome")[0].preyIdx, prey.link.last("control-ok")!.idx);
    assert.equal(prey.link.last("released"), undefined, "a bite leaves control in place");
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 2, at: 3, t: 3, result: "caught", preyId: ANIMAL_PREY}});
    act(room, hunter.id, {act: "strike", seq: 2, target: {kind: "contact"}});
    await settle(10);
    assert.equal(prey.link.last("released")?.reason, "caught");
    assert.equal(store.sessions.get(prey.link.last("control-ok")!.sessionId as string)!.reason, "caught");
});

test("acts: PvP is off by default (not_now, no threat); a farm raid needs the town's pen (ark-control-acts.test.ts has the rest); an offline partner's Court is recorded at once", async () => {
    const {store, engine, room} = world();
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    const prey = await control(room, store, USER_B, ANIMAL_PREY, {x: -12, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: ANIMAL_PREY}});
    act(room, fox.id, {act: "strike", seq: 2, target: {kind: "farm", container: "farm-1", speciesProfileId: ANIMAL_GOAT}});
    act(room, fox.id, {act: "strike", seq: 4, target: {kind: "animal", id: ANIMAL_FOX}});
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal").map((r) => [r.seq, r.code]), [[1, "not_now"], [2, "not_here"], [4, "not_here"]], "PvP off (no player_pvp source yet); a farm raid off the town island; itself");
    assert.equal(engine.calls.filter((c) => c.endpoint !== "session-check").length, 0, "none of them reached engine-live");
    assert.equal(prey.link.acts("threat").length, 0, "no lock-on, no threat");
    // An offline owned animal: its disc is engine-live's to check, so the pose goes as `disc` evidence.
    act(room, fox.id, {act: "strike", seq: 5, target: {kind: "animal", id: ANIMAL_FOX2}});
    await settle(5);
    assert.equal(engine.of("hunt")[0].evidence, "disc");
    act(room, fox.id, {act: "court", seq: 6, partnerId: ANIMAL_FOX2});
    await settle(5);
    const [bond] = engine.of("bond");
    assert.equal(bond.mode, "record");
    assert.equal(bond.partnerId, ANIMAL_FOX2);
    assert.equal(bond.consent, undefined, "no consent for an offline partner");
    assert.deepEqual(fox.link.acts("outcome").pop(), {t: "act", act: "outcome", actId: ACT_ID, kind: "bond", result: "bond", hunterIdx: fox.link.last("control-ok")!.idx, preyId: ANIMAL_FOX2, at: 492, decidesAt: 492, seq: 6});
});

test("acts: engine moves come back as outcomes; narration is relayed to the others only, never to engine-live, at most every 3 s; voids reach the act's area", async () => {
    const {clock, store, engine, room} = world();
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    const idx = fox.link.last("control-ok")!.idx;
    act(room, fox.id, {act: "move", seq: 1, move: "food_cache"});
    await settle(5);
    assert.deepEqual(watcher.acts("outcome")[0], {t: "act", act: "outcome", actId: ACT_ID, kind: "move", result: "made", hunterIdx: idx, at: 491.9});
    act(room, fox.id, {act: "narrate", seq: 2, recipe: "groom"});
    act(room, fox.id, {act: "narrate", seq: 3, recipe: "dig"});
    await settle(3);
    assert.deepEqual(watcher.acts("narrate"), [{t: "act", act: "narrate", idx, recipe: "groom"}]);
    assert.equal(fox.link.acts("narrate").length, 0);
    clock.advance(3000);
    act(room, fox.id, {act: "narrate", seq: 4, recipe: "curl"});
    await settle(3);
    assert.equal(watcher.acts("narrate").length, 2);
    assert.equal(engine.calls.filter((c) => c.endpoint === "move").length, 1, "narration never reaches engine-live");
    room.relayVoid(ACT_ID, "hunter_fed");
    assert.deepEqual(watcher.acts("void"), [{t: "act", act: "void", actId: ACT_ID, reason: "hunter_fed"}]);
    assert.deepEqual(fox.link.acts("void").length, 1);
});
