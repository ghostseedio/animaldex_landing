import assert from "node:assert/strict";
import test from "node:test";
import {ACT_TIMEOUT_MS, ENGINE_DEADLINE_MS, homeRadius, Room, STRIKE_CLIP_MS, type RoomOptions} from "@/ark-control/room";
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
    const engine = new FakeEngine();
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

function tickFor(room: Room, clock: FakeClock, ms: number) {
    for (let t = 0; t < ms; t += 100) {
        clock.advance(100);
        room.tick();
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
    tickFor(room, clock, 1000);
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

test("room: a session ends at 20 minutes, then a 10 minute cooldown (D3)", async () => {
    const {clock, store, room} = world();
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    tickFor(room, clock, SESSION_LIMIT_S * 1000 + 300);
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
    tickFor(room, clock, 31_000);
    await settle(10);
    assert.equal(link.last("released")?.reason, "daily_limit");
    assert.equal(DAY_LIMIT_S, 3600);
});

test("room: a dropped controller keeps its animal 30 s (and may resume), then it is released", async () => {
    const {clock, store, room} = world();
    const {id, link} = await control(room, store, USER_A, ANIMAL_FOX);
    const ok = link.last("control-ok")!;
    room.disconnect(id);
    tickFor(room, clock, 10_000);
    const back = join(room);
    room.message(back.id, JSON.stringify({t: "resume", sessionId: ok.sessionId, token: ok.resumeToken}));
    await settle(5);
    assert.ok(back.link.last("control-ok"), "resumed");
    room.message(back.id, JSON.stringify({t: "resume", sessionId: ok.sessionId, token: "f".repeat(32)}));
    await settle(5);
    assert.equal(back.link.last("control-denied")?.reason, "bad_ticket");
    room.disconnect(back.id);
    tickFor(room, clock, 31_000);
    await settle(10);
    const session = Array.from(store.sessions.values()).find((s) => s.animalId === ANIMAL_FOX)!;
    assert.equal(session.reason, "disconnect");
    assert.equal(store.locks.size, 0);
});

test("room: heartbeats keep the lock (30 s TTL, every 10 s) and carry the last pose", async () => {
    const {clock, store, room} = world();
    await control(room, store, USER_A, ANIMAL_FOX);
    tickFor(room, clock, 45_000);
    await settle(5);
    const lock = store.locks.get(ANIMAL_FOX)!;
    assert.ok(lock.expiresAt > clock.ms + 15_000);
    assert.deepEqual(lock.pose, {x: -10, z: -30, y: 0.5, mode: "ground"});
});

test("room: the heartbeat ends a gone animal with the database's reason, and a lost lock as `lost`", async () => {
    const {clock, store, room} = world();
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    store.animals.get(ANIMAL_FOX)!.status = "recovering";
    tickFor(room, clock, 10_100);
    await settle(10);
    assert.equal(fox.link.last("released")?.reason, "lying_up");
    assert.equal(Array.from(store.sessions.values()).find((s) => s.animalId === ANIMAL_FOX)!.reason, "lying_up", "ended with that reason through ark_live_end_v1");
    assert.equal(watcher.last("left")?.idx, fox.link.last("control-ok")!.idx);
    clock.advance(1000);
    const eagle = await control(room, store, USER_A, ANIMAL_EAGLE, {x: -10, y: 4, z: -30, yaw: 0, mode: "air"});
    assert.ok(eagle.link.last("control-ok"), JSON.stringify(eagle.link.texts.slice(-2)));
    const sessionId = eagle.link.last("control-ok")!.sessionId as string;
    store.locks.delete(ANIMAL_EAGLE);
    tickFor(room, clock, 10_100);
    await settle(10);
    assert.equal(eagle.link.last("released")?.reason, "lost");
    assert.equal(store.sessions.get(sessionId)!.reason, null, "the room does not end what the database already closed");
});

test("room: a presence change reaches every watcher within a heartbeat", async () => {
    const {clock, store, room} = world();
    store.presence.set(USER_A, {label: "@fern", named: true});
    const watcher = join(room).link;
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    tickFor(room, clock, 200);
    await settle(5);
    assert.equal(watcher.all("presence").length, 0, "unchanged: nothing sent");
    // Show my name turned off (or the kill switch): the card's bare label at the next beat.
    store.presence.set(USER_A, {label: "Voyager", named: false});
    tickFor(room, clock, 10_000);
    await settle(5);
    assert.deepEqual(watcher.last("presence"), {t: "presence", idx: fox.link.last("control-ok")!.idx, label: "Voyager", named: false});
    assert.equal(join(room).link.last("joined")?.label, "Voyager", "and a new watcher gets the new label");
});

test("room: exposure past 0.9 no longer ends control (M1 has no end reason for it); the meter says in danger", async () => {
    const {clock, store, room} = world();
    const {link} = await control(room, store, USER_A, ANIMAL_FOX);
    room.sessionFor(ANIMAL_FOX)!.meters.exposure = 0.95;
    tickFor(room, clock, 600);
    await settle(10);
    assert.equal(link.last("released"), undefined);
    const last = meters(link).pop()!.meter;
    assert.ok(last.flags & METER_FLAG.IN_DANGER, "in danger on the HUD");
    // HUNGRY comes from the session check's dueFrom, once the room knows the Ark day.
    assert.equal(last.flags & METER_FLAG.HUNGRY, 0);
    const fed = world({arkDay: () => 99.5});
    const hungry = await control(fed.room, fed.store, USER_A, ANIMAL_FOX);
    tickFor(fed.room, fed.clock, 600);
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

test("room: a start far from home and out of its zone is refused; a zoo animal can't start outside its enclosure", async () => {
    const {store, room} = world();
    // A fox (grassland, home at (−10, −30)) asked to start in the snow at (0, 45): too far, wrong region.
    const far = await control(room, store, USER_A, ANIMAL_FOX, {x: 0, y: 0.5, z: 45, yaw: 0, mode: "ground"});
    // (The polar zone shares no region with grassland, and it is 75 m from home: past 60 m + its home radius.)
    assert.equal(far.link.last("control-denied")?.reason, "start_pose");
    const zoo = await control(room, store, USER_A, ANIMAL_ZOO, {x: -12, y: 0.5, z: 32, yaw: 0, mode: "ground"});
    assert.equal(zoo.link.last("control-denied")?.reason, "start_pose");
    assert.equal(store.locks.size, 0, "both sessions ended at once");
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
    tickFor(room, clock, 1000);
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
    tickFor(room, clock, ACT_TIMEOUT_MS - 200);
    assert.equal(fox.link.acts("refusal").length, 1, "nothing before the deadline and its margin");
    tickFor(room, clock, 300);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 5, code: "not_now"});
    // Given up, but still in flight until it settles: no second request for this session meanwhile.
    act(room, fox.id, {act: "move", seq: 7, move: "display"});
    await settle(3);
    assert.equal(asked(), 1, "still one in flight");
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 7, code: "not_now"});
    tickFor(room, clock, 1000);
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
    tickFor(room, clock, ACT_TIMEOUT_MS + 100);
    engine.flush();
    await settle(3);
    assert.deepEqual(hunter.link.acts("refusal"), [{t: "act", act: "refusal", seq: 1, code: "not_now"}], "only the give-up's not_now");
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 3, at: 4, t: 4, result: "caught", preyId: ANIMAL_PREY}});
    act(room, hunter.id, {act: "strike", seq: 2, target: {kind: "contact"}});
    await settle(3);
    tickFor(room, clock, ACT_TIMEOUT_MS + 100);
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

test("acts: PvP needs contact on the room's poses, a farm raid the town's pen (ark-control-acts.test.ts has the rest); an offline partner's Court is recorded at once", async () => {
    const {store, engine, room} = world();
    const fox = await control(room, store, USER_A, ANIMAL_FOX);
    const prey = await control(room, store, USER_B, ANIMAL_PREY, {x: -12, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: ANIMAL_PREY}});
    act(room, fox.id, {act: "strike", seq: 2, target: {kind: "farm", container: "farm-1", speciesProfileId: ANIMAL_GOAT}});
    act(room, fox.id, {act: "strike", seq: 4, target: {kind: "animal", id: ANIMAL_FOX}});
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal").map((r) => [r.seq, r.code]), [[1, "not_here"], [2, "not_here"], [4, "not_here"]], "2 m apart is out of reach; a farm raid off the town island; itself");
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
