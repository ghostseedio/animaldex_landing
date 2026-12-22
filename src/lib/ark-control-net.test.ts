import assert from "node:assert/strict";
import test from "node:test";
import {ControlNet, RETRY_MAX_MS, RETRY_MIN_MS, type SocketLike, type Timers, type VisibilityLike} from "@/ark-scene/control/net";
import {ControlWorld} from "@/ark-scene/control/mover";
import {relayedBehaviour, remoteAt, remoteDoing, remoteLine, roomFor, ROOM_EDGE_M, ROOM_LINGER_MS, SHOW_STEERER_NAME, startSceneWatch, steererName, WATCH_VIEW_MS} from "@/ark-scene/control/scene-watch";
import {courtAnswerLine} from "@/ark-scene/control/scene-live";
import type {ArkPuppet} from "@/ark-scene/types";
import {LiveDriver, PlayerControl, type ControlEvent} from "@/ark-scene/control/index";
import {behaviourWord, HUD_WORDS} from "@/ark-scene/control/hud";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {NO_INPUT} from "@/ark-control/movement";
import {behaviourClipsAt, buttonsOf, courtDisplayOf} from "@/ark-control/behaviours";
import {decodeBinary, encodePose} from "@/ark-control/protocol";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {ACT_ID, ANIMAL_FOX, ANIMAL_FOX2, ANIMAL_PREY, factsFrom, FakeClock, FakeEngine, FakeLink, GridTerrain, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";

// The page's socket against the real room (`src/ark-control/room.ts`, the server's): what it sends is what the room
// takes, and what the room answers is what it shows.

const homeOf = (facts: AnimalFacts, a: Abilities) => ({x: -10, z: -30, r: homeRadius(a)});

class FakeTimers implements Timers {
    private next = 1;
    readonly due = new Map<number, {at: number; fn: () => void; every?: number}>();
    constructor(private readonly clock: FakeClock) {}
    setTimeout(fn: () => void, ms: number) {
        const id = this.next++;
        this.due.set(id, {at: this.clock.ms + ms, fn});
        return id;
    }
    clearTimeout(h: unknown) {
        this.due.delete(h as number);
    }
    setInterval(fn: () => void, ms: number) {
        const id = this.next++;
        this.due.set(id, {at: this.clock.ms + ms, fn, every: ms});
        return id;
    }
    clearInterval(h: unknown) {
        this.due.delete(h as number);
    }
    /** Runs everything due now. */
    run(): void {
        for (const [id, t] of Array.from(this.due.entries())) {
            if (t.at > this.clock.ms) continue;
            if (t.every) t.at += t.every;
            else this.due.delete(id);
            t.fn();
        }
    }
    waits(): number[] {
        return Array.from(this.due.values()).filter((t) => !t.every).map((t) => t.at - this.clock.ms);
    }
}

/** A socket wired to the room, as ws.ts would: the room's sends come back as the socket's messages. */
class RoomSocket implements SocketLike {
    readyState = 0;
    binaryType = "blob";
    onopen: ((e: unknown) => void) | null = null;
    onmessage: ((e: {data: unknown}) => void) | null = null;
    onclose: ((e: unknown) => void) | null = null;
    readonly sent: Array<string | ArrayBuffer> = [];
    id: number;
    constructor(readonly room: Room, readonly url: string) {
        const link = new FakeLink();
        link.send = (data) => {
            if (this.readyState === 1) this.onmessage?.({data});
        };
        link.close = () => this.close();
        this.id = room.connect(link);
    }
    open(): void {
        this.readyState = 1;
        this.onopen?.({});
    }
    send(data: string | ArrayBuffer): void {
        this.sent.push(data);
        this.room.message(this.id, data);
    }
    close(): void {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.room.disconnect(this.id);
        this.onclose?.({});
    }
}

function setup(extra: {arkDay?: (ms: number) => number} = {}) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine();
    store.addAnimal({id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    store.addAnimal({id: ANIMAL_PREY, slug: "european-rabbit", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_B]});
    const room = new Room({island: "wild", terrain: new GridTerrain(), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: clock.ms - 5000, homeOf, ...extra});
    const timers = new FakeTimers(clock);
    const sockets: RoomSocket[] = [];
    const socket = (url: string) => {
        const s = new RoomSocket(room, url);
        sockets.push(s);
        return s;
    };
    return {clock, store, engine, room, timers, sockets, socket};
}

async function until(test: () => boolean, what: string): Promise<void> {
    const end = Date.now() + 5000;
    while (!test()) {
        if (Date.now() > end) throw new Error(`no ${what} within 5 s`);
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await settle(5);
}

test("net: hello with protocol 2 and the island, the room's welcome opens it; the URL carries only the island", () => {
    const {clock, timers, sockets, socket} = setup();
    const statuses: string[] = [];
    const net = new ControlNet({url: "wss://example.test/live/v1/live/", island: "wild", tier: "high", client: "web", socket, timers, now: clock.now}, {onStatus: (s) => statuses.push(s)});
    assert.equal(sockets[0].url, "wss://example.test/live/v1/live?island=wild");
    sockets[0].open();
    assert.deepEqual(JSON.parse(sockets[0].sent[0] as string), {t: "hello", proto: 2, island: "wild", tier: "high", client: "web", pitch: true}, "it reads snapshot pitch (PC-FEEL 12-04)");
    assert.equal(net.statusNow(), "open");
    // The clock's first pings, then one every 10 s; the room answers each with a pong.
    timers.run();
    assert.ok(sockets[0].sent.filter((d) => typeof d !== "string").length >= 1);
    net.dispose();
    assert.deepEqual(statuses, ["open"]);
});

test("net: a ticket starts control; the mover's poses go to the room at 10 Hz and every watcher sees them; a cheat is corrected", async () => {
    const {clock, store, room, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    const driver = new LiveDriver(world, {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null}, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now}, {}, (e) => events.push(e));
    // A watcher (another page) on the same room.
    const watcher = new FakeLink();
    const wid = room.connect(watcher);
    room.message(wid, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high"}));
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    assert.equal(driver.abilities()?.slug, "red-fox");
    const posesSent = () => sockets[0].sent.filter((d) => typeof d !== "string" && new Uint8Array(d as ArrayBuffer)[0] === 3).length;
    for (let i = 0; i < 60; i++) {
        clock.advance(1000 / 60);
        driver.step({...NO_INPUT, dirZ: 1, amount: 0.6}, 1 / 60);
    }
    assert.ok(posesSent() >= 9 && posesSent() <= 11, `10 Hz: ${posesSent()} in a second`);
    room.tick();
    const snaps = watcher.binaries.map((b) => decodeBinary(b, 0.01)).filter((d) => d?.type === "snapshot");
    assert.ok(snaps.length > 0, "the watcher sees it");
    const seen = snaps.at(-1)!.type === "snapshot" ? (snaps.at(-1) as Extract<ReturnType<typeof decodeBinary>, {type: "snapshot"}>).snapshot.entities[0] : null;
    assert.ok(seen && seen.z > -30 + 0.3, `where the page moved it: ${seen?.z}`);
    // A pose the room can't accept (a 10 m jump) comes back as a correction, and the mover goes there.
    const s = driver.net.ownSession()!;
    assert.equal(s.animalId, ANIMAL_FOX);
    clock.advance(100);
    sockets[0].send(encodePose({seq: 999, t: clock.ms - (clock.ms - 5000) + 0, x: -10, y: 0.5, z: -20, yaw: 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 1, flags: 0}, 0.01));
    await settle(3);
    const z = driver.step(NO_INPUT, 0.2)!.pose.z;
    assert.ok(z < -25, `corrected back near where it was: ${z.toFixed(2)}`);
    driver.stop();
    await settle(3);
    assert.ok(watcher.texts.some((m) => m.t === "left"), "released: the watcher is told it left");
});

test("watch (PC-FEEL launch blocker): another page's steered animal is drawn on a watcher's screen from the room's feed, where it is and moving; let go, it is handed back", async () => {
    const {clock, store, room, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const driver = new LiveDriver(world, {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null}, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now}, {}, (e) => events.push(e));
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    // The watcher: another page, nobody steering there.
    const frames: Array<() => void> = [];
    const g = globalThis as unknown as {requestAnimationFrame?: (fn: () => void) => number; cancelAnimationFrame?: (n: number) => void};
    const had = {raf: g.requestAnimationFrame, caf: g.cancelAnimationFrame};
    g.requestAnimationFrame = (fn) => frames.push(fn);
    g.cancelAnimationFrame = () => undefined;
    const puppets = new Map<string, ArkPuppet>();
    const watch = startSceneWatch(
        {setRemotePuppet: (id, p) => (p ? puppets.set(id, p) : puppets.delete(id)), watchView: () => ({island: "wild", x: -10, z: -30, townOrigin: null}), controlling: () => null},
        {url: "wss://x/live/v1/live", tier: "high", socket, timers, now: clock.now, visibility: null}
    );
    const frame = () => {
        const fn = frames.shift();
        fn?.();
    };
    try {
        sockets[1].open();
        await settle(3);
        for (let i = 0; i < 90; i++) {
            clock.advance(1000 / 60);
            driver.step({...NO_INPUT, dirZ: 1, amount: 0.6}, 1 / 60);
            if (i % 6 === 0) room.tick();
            await settle(1);
            frame();
        }
        await settle(3);
        frame();
        assert.deepEqual(watch.drawn(), [ANIMAL_FOX], "the steered fox, drawn from the feed");
        const at = puppets.get(ANIMAL_FOX)!.at()!;
        const own = driver.step(NO_INPUT, 0)!.pose;
        assert.ok(Math.hypot(at.x - own.x, at.z - own.z) < 1, `where its player has it (behind by the buffer): ${at.z.toFixed(2)} vs ${own.z.toFixed(2)}`);
        assert.ok(at.z > -30 + 0.3, "it moved on the watcher's screen");
        assert.equal(at.moving, true);
        assert.equal(puppets.get(ANIMAL_FOX)!.live, true);
        driver.stop();
        for (let i = 0; i < 10; i++) {
            clock.advance(100);
            room.tick();
            await settle(1);
            frame();
        }
        assert.equal(puppets.has(ANIMAL_FOX), false, "let go: back to its own day on the watcher's screen");
    } finally {
        watch.stop();
        g.requestAnimationFrame = had.raf;
        g.cancelAnimationFrame = had.caf;
    }
});

test("watch (SURFACES prod smoke 12-04): a camera touring both islands keeps its rooms open, no reconnect per hop; the edge keeps the room; a room left 90 s is closed", () => {
    // (The edge rule alone.)
    assert.equal(roomFor(null, {island: "town", edge: 3}), "town", "the first room: where it is");
    assert.equal(roomFor("wild", {island: "town", edge: ROOM_EDGE_M - 1}), "wild", "just inside the town: kept");
    assert.equal(roomFor("town", {island: "wild", edge: -(ROOM_EDGE_M - 1)}), "town", "just outside it: kept");
    assert.equal(roomFor("wild", {island: "town", edge: ROOM_EDGE_M + 1}), "town");
    assert.equal(roomFor("wild", {island: "town"}), "town", "no edge known: where it is");
    const clock = new FakeClock();
    const timers = new FakeTimers(clock);
    const urls: string[] = [];
    const closed: string[] = [];
    const socket = (url: string): SocketLike => {
        urls.push(url);
        return {readyState: 0, binaryType: "", send: () => undefined, close: () => closed.push(url), onopen: null, onmessage: null, onclose: null};
    };
    const g = globalThis as unknown as {requestAnimationFrame?: (fn: () => void) => number; cancelAnimationFrame?: (n: number) => void};
    const had = {raf: g.requestAnimationFrame, caf: g.cancelAnimationFrame};
    g.requestAnimationFrame = () => 0;
    g.cancelAnimationFrame = () => undefined;
    let view: {island: "wild" | "town"; x: number; z: number; townOrigin: {x: number; z: number}; edge: number} = {island: "wild", x: 0, z: 0, townOrigin: {x: 600, z: -250}, edge: -500};
    const watch = startSceneWatch({setRemotePuppet: () => undefined, watchView: () => view, controlling: () => null}, {url: "wss://x/live/v1/live", tier: "high", socket, timers, now: clock.now, visibility: null});
    const tick = (s = 1) => {
        for (let i = 0; i < s; i++) {
            clock.advance(WATCH_VIEW_MS);
            timers.run();
        }
    };
    try {
        tick();
        assert.deepEqual(watch.rooms(), {watched: "wild", open: ["wild"]});
        // The tour: an animal in the town, one on the wild island, again, for five minutes: two sockets in all.
        for (let hop = 0; hop < 12; hop++) {
            view = hop % 2 === 0 ? {...view, island: "town", x: 610, z: -240, edge: 150} : {...view, island: "wild", x: 0, z: 0, edge: -500};
            tick(25);
            assert.equal(watch.rooms().watched, view.island, `hop ${hop}`);
        }
        assert.equal(urls.length, 2, `one socket per island, not one per hop: ${urls.length}`);
        assert.deepEqual(closed, []);
        // At the edge, inside the town by a few metres: the wild room kept.
        view = {...view, island: "town", edge: 5};
        tick(10);
        assert.equal(watch.rooms().watched, "wild", "straddling: kept");
        // Left alone on the wild island: the town's room is closed 90 s after it was left.
        view = {...view, island: "wild", edge: -500};
        tick(Math.ceil(ROOM_LINGER_MS / WATCH_VIEW_MS) + 1);
        assert.deepEqual(watch.rooms(), {watched: "wild", open: ["wild"]});
        assert.equal((closed as string[]).length, 1, "the town's room, closed");
    } finally {
        watch.stop();
        g.requestAnimationFrame = had.raf;
        g.cancelAnimationFrame = had.caf;
    }
    assert.deepEqual(watch.rooms(), {watched: "wild", open: []}, "stopped: every room closed");
});

test("watch: a remote's pose in the world frame; a remote bat on its branch hangs (its clip hang)", () => {
    const d = {x: 1, y: 3, z: 2, yaw: 0.5, roll: 0, speed: 0, mode: "climb" as const, clip: "hang" as const, phase: 0, flags: 0, extrapolated: false, stale: false};
    const at = remoteAt(d, {x: 100, z: -50});
    assert.equal(at.x, 101);
    assert.equal(at.z, -48);
    assert.equal(at.base, 3, "off the ground: at its own height");
    assert.equal(remoteAt({...d, mode: "ground", clip: "walk", speed: 1}, {x: 0, z: 0}).base, undefined, "on the ground: grounded by the scene");
    assert.equal(remoteAt({...d, mode: "air", clip: "flap", speed: 4}, {x: 0, z: 0}).aloft, true);
    assert.equal(remoteAt({...d, mode: "swim", clip: "dive", speed: 2, pitch: -0.7}, {x: 0, z: 0}).pitch, -0.7, "a remote dive tilts (its pitch from the snapshot)");
    assert.equal(remoteAt({...d, mode: "air", clip: "flap", speed: 4}, {x: 0, z: 0}).pitch, 0, "no pitch on the wire (an older room): level");
});

test("watch: a remote's card says a player steers it and what it is doing live, never its schedule; no name (decision 547 pending)", () => {
    const d = {x: 0, y: 0, z: 0, yaw: 0, roll: 0, speed: 0, mode: "ground" as const, clip: "idle" as const, phase: 0, flags: 0, extrapolated: false, stale: false};
    assert.equal(remoteLine({...d, clip: "run", speed: 6}, null), "Being guided by a player · Running");
    assert.equal(remoteLine({...d, clip: "strike", speed: 6}, null), "Being guided by a player · Hunting");
    assert.equal(remoteLine({...d, clip: "walk", speed: 1}, null), "Being guided by a player · Walking");
    assert.equal(remoteLine(d, null), "Being guided by a player · Standing");
    assert.equal(remoteDoing({...d, mode: "air", clip: "flap", speed: 5}), "Flying");
    assert.equal(remoteDoing({...d, mode: "swim", clip: "dive", speed: 2, pitch: -0.8}), "Diving");
    assert.equal(remoteDoing({...d, mode: "climb", clip: "hang"}), "Hanging");
    assert.equal(SHOW_STEERER_NAME, true, "decision 547, owner-approved 12-04");
    assert.equal(steererName({label: "@sam", named: true}), "@sam", "named: its presence label");
    assert.equal(steererName({label: "Voyager 12", named: false}), null, "not named (Show my name off, under 18, no username): a player");
    assert.equal(steererName({label: "", named: true}), null);
    assert.equal(remoteLine(d, steererName({label: "@sam", named: true})), "Being guided by @sam · Standing");
    assert.equal(remoteLine({...d, clip: "strike", speed: 6}, steererName({label: "Voyager 12", named: false})), "Being guided by a player · Hunting");
});

test("net: a strike shows nothing until the engine's outcome; a not_now refusal then a late outcome: the outcome is shown", async () => {
    const {clock, store, engine, room, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    let target = true;
    const driver = new LiveDriver(world, {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null}, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now}, {strike: () => (target ? {kind: "contact"} : null)}, (e) => events.push(e));
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    const keys = new EventTarget();
    const pc = new PlayerControl(driver, {targets: {keys, pointer: new EventTarget(), now: clock.now}, camera: {ground: () => 0.5, water: () => null}, name: "Red Fox", touch: false, look: true, now: clock.now});
    engine.hang = true;
    pc.act({kind: "button", index: driver.buttons.findIndex((b) => b.kind === "hunt")});
    await settle(5);
    assert.equal(engine.of("hunt").length, 1, "the strike went to engine-live");
    assert.equal(events.filter((e) => e.kind === "outcome").length, 0, "nothing shown before the engine answers");
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.enabled, false, "one in flight: Hunt waits");
    for (let t = 0; t < 16_000; t += 250) {
        clock.advance(250);
        room.tick();
    }
    await settle(3);
    const refused = events.find((e) => e.kind === "refused");
    assert.ok(refused && refused.kind === "refused" && refused.line === "Not just now", "refused not_now at the deadline");
    for (const e of events) pc.heard(e);
    engine.flush();
    await settle(5);
    const outcome = events.find((e) => e.kind === "outcome");
    assert.ok(outcome && outcome.kind === "outcome" && outcome.mine && outcome.act.actId === ACT_ID && outcome.act.result === "missed", "the late outcome is shown, to the actor");
    pc.heard(outcome!);
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.enabled, true, "settled: Hunt again");
    target = false;
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.enabled, false, "no prey in reach: Hunt greyed");
    pc.stop();
});

test("net: a species button (decision 550) goes to the room as its kind's behaviour id and reaches a watcher near by; an id its kind lacks sends nothing", async () => {
    const {clock, store, room, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const driver = new LiveDriver(world, {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null}, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now}, {}, (e) => events.push(e));
    const watcher = new FakeLink();
    const wid = room.connect(watcher);
    room.message(wid, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high"}));
    room.message(wid, JSON.stringify({t: "view", x: -10, z: -30, r: 50}));
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    clock.advance(100);
    room.tick();
    const acts = () => sockets[0].sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d)).filter((m) => m.t === "act");
    assert.equal(driver.behaviour("dig_burrow"), null, "the rabbit's, not the fox's: nothing sent");
    assert.equal(driver.behaviour("share"), null, "538's fixed kinds are gone");
    assert.equal(acts().length, 0);
    const seq = driver.behaviour("pounce");
    assert.ok(seq !== null);
    await settle(3);
    assert.deepEqual(acts(), [{t: "act", act: "behaviour", seq, behaviour: "pounce"}]);
    assert.deepEqual(watcher.texts.filter((m) => m.t === "act").map((m) => m.behaviour), ["pounce"], "relayed to the area");
    // The HUD's or a key's press (the kind's `buttonsOf` list, key 2 = its second button) sends the same act and plays
    // it on the actor's own screen at once, the steer waiting while it plays.
    assert.deepEqual(driver.buttons, buttonsOf("red-fox"));
    const second = driver.buttons[1];
    assert.ok(second.kind === "behaviour");
    clock.advance(1100);
    driver.act({kind: "button", index: 1}, clock.ms);
    await settle(3);
    assert.deepEqual(acts().at(-1), {t: "act", act: "behaviour", seq: acts().at(-1).seq, behaviour: second.behaviour.id});
    const frame = driver.step(NO_INPUT, 1 / 60, clock.ms + 16)!;
    assert.deepEqual(frame.clips, behaviourClipsAt(second.behaviour, 0.016));
    const still = driver.step({...NO_INPUT, dirZ: 1, amount: 1}, 1 / 60, clock.ms + 100)!;
    assert.equal(still.pose.z, frame.pose.z, "the steer waits while it plays (the grace)");
    assert.equal(driver.actions()[1].label, behaviourWord(second.behaviour), "its short word (UI clean-up, 12-05)");
    driver.stop();
});

test("net: reconnects after 1, 2, 4 … 30 s, each jittered; closes while the page is hidden and opens again when it shows", () => {
    const {clock, timers, socket, sockets} = setup();
    let hidden = false;
    let onChange: (() => void) | null = null;
    const visibility: VisibilityLike = {
        get hidden() {
            return hidden;
        },
        addEventListener: (_t, fn) => (onChange = fn),
        removeEventListener: () => (onChange = null)
    };
    let r = 0;
    const randoms = [0, 1, 0.5];
    const net = new ControlNet({url: "wss://x/live/v1/live", island: "wild", tier: "low", socket, timers, now: clock.now, visibility, random: () => randoms[r++ % randoms.length]});
    assert.equal(net.retryDelay(0), RETRY_MIN_MS / 2, "half the wait at the jitter's low end");
    assert.equal(net.retryDelay(10), RETRY_MAX_MS, "never past 30 s (the jitter's high end)");
    sockets[0].open();
    sockets[0].close();
    assert.equal(net.statusNow(), "closed");
    const waits = timers.waits();
    assert.equal(waits.length, 1);
    assert.ok(waits[0] >= RETRY_MIN_MS / 2 && waits[0] <= RETRY_MIN_MS, `jittered: ${waits[0]}`);
    clock.advance(waits[0]);
    timers.run();
    assert.equal(sockets.length, 2, "tried again");
    sockets[1].open();
    hidden = true;
    onChange!();
    assert.equal(sockets[1].readyState, 3, "closed while hidden");
    assert.equal(net.statusNow(), "hidden");
    clock.advance(60_000);
    timers.run();
    assert.equal(sockets.length, 2, "no retry while hidden");
    hidden = false;
    onChange!();
    assert.equal(sockets.length, 3, "open again once shown");
    net.dispose();
    assert.equal(onChange, null);
});

test("net: live auto-hunt (PC-FEEL steering item 2): Hunt with prey near walks it there on the autopilot and strikes in reach; steering takes over; pressed again calls it off", async () => {
    const {clock, engine, store, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const PREY = {x: -10, z: -24};
    let me = {x: -10, z: -30};
    const target = {id: ANIMAL_PREY, name: "rabbit", length: 0.35, flight: 3};
    const driver = new LiveDriver(world, {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null}, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now}, {
        strike: () => (Math.hypot(PREY.x - me.x, PREY.z - me.z) < 0.6 ? {kind: "animal", id: ANIMAL_PREY} : null),
        prey: () => target,
        preyAt: () => PREY
    }, (e) => events.push(e));
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    const hunt = driver.buttons.findIndex((b) => b.kind === "hunt");
    assert.ok(hunt >= 0);
    assert.equal(driver.actions()[hunt].enabled, true, "prey near (not in reach): Hunt is usable");
    driver.act({kind: "button", index: hunt});
    assert.ok(events.some((e) => e.kind === "line" && /Hunting the rabbit/.test(e.line)));
    assert.match(driver.actions()[hunt].why ?? "", /call it off/);
    engine.hang = true;
    for (let i = 0; i < 60 * 20 && engine.of("hunt").length === 0; i++) {
        clock.advance(1000 / 60);
        const f = driver.step(NO_INPUT, 1 / 60);
        if (f) me = {x: f.pose.x, z: f.pose.z};
        if (i % 6 === 0) await settle(1);
    }
    await settle(3);
    assert.ok(Math.hypot(PREY.x - me.x, PREY.z - me.z) < 1, `walked to it: ${me.x.toFixed(2)}, ${me.z.toFixed(2)}`);
    assert.equal(engine.of("hunt").length, 1, "struck in reach");
    assert.equal(driver.chasing, false, "the autopilot ends with its strike");
    // Again, then called off.
    me = {x: -10, z: -30};
    PREY.z = -10;
    engine.flush();
    await settle(3);
    driver.act({kind: "button", index: hunt});
    driver.act({kind: "button", index: hunt});
    assert.ok(events.some((e) => e.kind === "line" && /Left the rabbit alone/.test(e.line)));
});

test("net (PC-FEEL resume12): the session check's searchM reaches the page; prompts one at a time, highest first, never a press that will be refused", async () => {
    const {clock, store, engine, room, timers, socket, sockets} = setup();
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [], dueFrom: 99, townKind: null, searchM: 35}, court: true, moves: ["food_cache", "display"]};
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const asked: Array<number | undefined> = [];
    let threat: {id: string; name: string; distance: number} | null = {id: "w", name: "gray wolf", distance: 40};
    let prey: {id: string; name: string; length: number; flight: number} | null = {id: "r", name: "rabbit", length: 0.4, flight: 20};
    let partner: {id: string; name: string; inSeason: boolean} | null = {id: "v", name: "coyote", inSeason: true};
    const driver = new LiveDriver(
        world,
        {id: ANIMAL_FOX, slug: "coyote", zone: "grassland", area: null},
        minted.ok ? minted.ticket : "",
        {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"},
        {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now},
        {prey: (within) => (asked.push(within), prey), threat: () => threat, partner: () => partner, court: () => (partner?.inSeason ? partner.id : null)},
        (e) => events.push(e),
        {},
        {acts: {hunting: true, mating: true}}
    );
    assert.equal(driver.prompt(), null, "nothing before the body is there");
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    assert.equal(driver.net.ownSession()!.searchM, 35, "control-ok carries the check's searchM");
    // (This room has no Ark day: the server doesn't know its hunger, so Fed is not known and Hunt claims nothing about it.)
    assert.equal(driver.net.ownSession()!.hunger, undefined);
    assert.equal(driver.fed(), null);
    room.tick();
    await settle(3);
    const has = (id: string) => driver.buttons.some((b) => b.kind === id);
    assert.ok(has("hunt") && has("court"), "a coyote hunts and courts (its buttons by its kind)");
    // A predator near: get away, first of all; no button glows.
    assert.deepEqual(driver.prompt(), {tone: "danger", text: "A gray wolf is near: get away", glow: null});
    threat = null;
    // Prey in its detection range (the check's 35 m, not 80): press Hunt.
    assert.deepEqual(driver.prompt(), {tone: "hunt", text: "Rabbit in reach: press Hunt", glow: "hunt"});
    assert.equal(asked.at(-1), 35);
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.why, null, "no \"Not hungry\" while Fed is not known");
    prey = null;
    // A partner the engine would let it court, in season: Court glows, and Court is usable.
    assert.deepEqual(driver.prompt(), {tone: "court", text: "Coyote nearby: press Court", glow: "court"});
    assert.equal(driver.actions().find((a) => a.id === "court")!.enabled, true);
    // Out of season: said, no press offered (no glow); Court stays usable: its display plays and she walks away, "not in
    // season" (the owner, 12-04: "COURT SHOWS THE COURTSHIP"; the engine is not asked, so never refused at the press).
    partner = {id: "v", name: "coyote", inSeason: false};
    assert.deepEqual(driver.prompt(), {tone: "info", text: "Coyote nearby, not in season", glow: null});
    assert.equal(driver.actions().find((a) => a.id === "court")!.enabled, true);
    // (Coordinator 70, 12-05: its own catch eaten, no prey is pointed out while it eats (the scene plays its meal), nor
    // till 8 s after it is steered off it.)
    partner = null;
    prey = {id: "r2", name: "rabbit", length: 0.4, flight: 20};
    assert.equal(driver.prompt()?.glow, "hunt");
    (driver as unknown as {onAct: (a: unknown) => void}).onAct({t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "caught", hunterIdx: 0, at: 1, seq: 7, preyId: "r"});
    assert.equal(driver.prompt(), null, "eating: no prey pointed out");
    clock.advance(60_000);
    assert.equal(driver.prompt(), null, "still on its meal (not steered off it)");
    driver.stop();
    await settle(3);
});

test("net (PC-FEEL): Fed and Hunt's \"Not hungry\" read one source, the server's HUNGRY flag, once the server knows its hunger", async () => {
    let day = 98;
    const {clock, store, room, timers, socket, sockets} = setup({arkDay: () => day});
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const driver = new LiveDriver(world, {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null}, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"}, {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now}, {prey: () => ({id: "r", name: "rabbit", length: 0.4, flight: 20})}, (e) => events.push(e), {}, {acts: {hunting: true}});
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    assert.equal(driver.net.ownSession()!.hunger, true);
    const tick = async () => {
        clock.advance(1000);
        room.tick();
        await settle(3);
    };
    await tick();
    // Before its due day: fed, and Hunt says it won't eat.
    assert.equal(driver.fed()?.state, "fed");
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.why, HUD_WORDS.sated);
    // Due (the check's dueFrom 99): hungry on both.
    day = 99.5;
    await tick();
    assert.equal(driver.fed()?.state, "hungry");
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.why, null);
    driver.stop();
    await settle(3);
});

test("net (PC-FEEL egg raids): an egg eater with no Hunt (a boar) gets Eat eggs once the egg kinds are in; greyed with why till a nest is near, then the same raid", async () => {
    const {clock, engine, store, timers, socket, sockets, room} = setup();
    const KIND = "11111111-1111-4111-8111-111111111111";
    const BROOD = "22222222-2222-4222-8222-222222222222";
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [], dueFrom: 99, townKind: null, searchM: 35, eggKinds: [KIND]}, court: true, moves: []};
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    let nestHere = false;
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const driver = new LiveDriver(
        world,
        {id: ANIMAL_FOX, slug: "wild-boar", zone: "grassland", area: null},
        minted.ok ? minted.ticket : "",
        {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"},
        {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now},
        {nest: () => (nestHere ? {broodId: BROOD, name: "Red-eared Slider", x: -10, y: 0.5, z: -26, guarded: false, distance: 4} : null), nestAt: () => ({x: -10, z: -26})},
        (e) => events.push(e),
        {},
        {acts: {hunting: true}}
    );
    assert.equal(driver.buttons.some((b) => b.kind === "hunt" || b.kind === "eggs"), false, "no Hunt, and no egg kinds yet");
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    await settle(3);
    room.tick();
    await settle(3);
    const at = driver.buttons.findIndex((b) => b.kind === "eggs");
    assert.ok(at >= 0, "Eat eggs with the egg kinds");
    assert.deepEqual(driver.actions()[at], {index: at, id: "eggs", label: "Eat eggs", enabled: false, why: "No eggs it eats within reach"});
    nestHere = true;
    assert.equal(driver.actions()[at].enabled, true);
    assert.deepEqual(driver.prompt(), {tone: "hunt", text: "Eggs nearby: press Eat eggs", glow: "eggs"});
    driver.act({kind: "button", index: at}, clock.now());
    assert.ok(events.some((e) => e.kind === "line" && e.line === "Going for the eggs: steer to take over"));
    driver.stop();
});

test("net (PC-FEEL egg raids): the check's egg kinds reach the page; Eggs nearby prompts Hunt, the autopilot walks to the nest and raids it; the outcomes say so and a held-off raid plays the parent's defence", async () => {
    const {clock, store, engine, room, timers, socket, sockets} = setup();
    const KIND = "11111111-1111-4111-8111-111111111111";
    const BROOD = "22222222-2222-4222-8222-222222222222";
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [], dueFrom: 99, townKind: null, searchM: 35, eggKinds: [KIND]}, court: true, moves: []};
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    const defended: string[] = [];
    const askedKinds: Array<readonly string[]> = [];
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    const nestAt = {x: -10, z: -26};
    let nestHere = true;
    const nest = () => ({broodId: BROOD, name: "Mallard", x: nestAt.x, y: 0.5, z: nestAt.z, guarded: true, distance: 4});
    const driver = new LiveDriver(
        world,
        {id: ANIMAL_FOX, slug: "red-fox", zone: "grassland", area: null},
        minted.ok ? minted.ticket : "",
        {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"},
        {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now},
        {nest: (kinds, within) => (askedKinds.push(kinds), within === 35 && nestHere ? nest() : null), nestAt: () => (nestHere ? nestAt : null), defended: (b) => defended.push(b)},
        (e) => events.push(e),
        {},
        {acts: {hunting: true}}
    );
    const pc = new PlayerControl(driver, {targets: {keys: new EventTarget(), pointer: new EventTarget(), now: clock.now}, camera: {ground: () => 0.5, water: () => null}, name: "Red Fox", touch: false, look: false, now: clock.now});
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    await settle(3);
    assert.deepEqual(driver.net.eggKinds(), [KIND], "the eggs message after control-ok");
    room.tick();
    await settle(3);
    assert.deepEqual(driver.prompt(), {tone: "hunt", text: "Eggs nearby: press Hunt", glow: "hunt"});
    assert.deepEqual(askedKinds.at(-1), [KIND]);
    assert.equal(driver.actions().find((a) => a.id === "hunt")!.enabled, true, "Hunt usable for the eggs");
    // Hunt: the autopilot walks it to the nest, and raids there.
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 47219, at: 491.86, t: 491.8551, result: "missed", preyId: BROOD}});
    pc.act({kind: "button", index: driver.buttons.findIndex((b) => b.kind === "hunt")});
    for (let i = 0; i < 300 && engine.of("hunt").length === 0; i++) {
        clock.advance(1000 / 60);
        driver.step(NO_INPUT, 1 / 60);
        if (i % 6 === 0) {
            room.tick();
            await settle(1);
        }
    }
    await settle(5);
    const raid = engine.of("hunt")[0];
    assert.ok(raid, "the raid went to engine-live");
    assert.deepEqual(raid.target, {kind: "nest", broodId: BROOD}, "only kind and broodId (never the page's point)");
    assert.equal(raid.evidence, "disc", "the wild island: engine-live's own disc");
    for (let t = 0; t < 4000; t += 250) {
        clock.advance(250);
        room.tick();
        await settle(1);
    }
    await settle(5);
    for (const e of events) pc.heard(e);
    const outcome = events.find((e) => e.kind === "outcome");
    assert.ok(outcome && outcome.kind === "outcome" && outcome.nest === true, "the outcome is the raid's");
    assert.equal(LiveDriver.outcomeText((outcome as Extract<ControlEvent, {kind: "outcome"}>).act, true), "The parent drove it off");
    assert.deepEqual(defended, [BROOD], "the parent's defence plays at the nest");
    assert.equal(LiveDriver.outcomeText({t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "caught", hunterIdx: 0, at: 1}, true), "Ate the eggs");
    assert.match(LiveDriver.outcomeText({t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "caught", hunterIdx: 0, at: 1, ate: false}, true), /isn't hungry/);
    assert.equal(driver.buttons.some((b) => b.kind === "eggs"), false, "a hunter's Hunt raids: no Eat eggs");
    // No egg kinds from the server: no egg prompt, whatever the scene has.
    nestHere = false;
    assert.notEqual(driver.prompt()?.text, "Eggs nearby: press Hunt");
    driver.stop();
    await settle(3);
});

test("watch: a remote on its feet upstairs, in an apartment or on a roof is drawn at its own height, not on the street (PC-FEEL item 1)", () => {
    const d = {x: 1, y: 37.75, z: 2, yaw: 0, roll: 0, speed: 1, mode: "ground" as const, clip: "walk" as const, phase: 0, flags: 0, extrapolated: false, stale: false};
    const street = () => 2;
    assert.equal(remoteAt(d, {x: 100, z: -50}, false, street).base, 37.75, "its apartment's floor, 35 m over the street");
    assert.equal(remoteAt({...d, y: 2.15}, {x: 0, z: 0}, false, street).base, undefined, "a ground floor's step over the street: grounded by the scene");
    assert.equal(remoteAt(d, {x: 0, z: 0}).base, undefined, "no ground told: grounded, as before");
});

test("net (PC-FEEL, owner 12-04: COURT SHOWS THE COURTSHIP): Court plays its kind's display at once (relayed), then her answer once it has played: paired, or she walks away and why", async () => {
    const {clock, store, engine, room, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    // (A coyote: its kind courts (Court is its button); a wild female near, her id an animal's, recorded with her offline.)
    store.addAnimal({id: ANIMAL_FOX2, slug: "coyote", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    engine.factsOf = factsFrom(store);
    const minted = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY);
    let partner = {id: ANIMAL_PREY, name: "coyote", inSeason: true};
    const driver = new LiveDriver(
        world,
        {id: ANIMAL_FOX2, slug: "coyote", zone: "grassland", area: null},
        minted.ok ? minted.ticket : "",
        {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"},
        {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now},
        {partner: () => partner, court: () => (partner.inSeason ? partner.id : null)},
        (e) => events.push(e),
        {},
        {acts: {hunting: true, mating: true}}
    );
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    room.tick();
    await settle(3);
    const acts = () => sockets[0].sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d)).filter((m) => m.t === "act");
    const answers = () => events.filter((e): e is Extract<ControlEvent, {kind: "court-answer"}> => e.kind === "court-answer");
    const press = () => driver.act({kind: "button", index: driver.buttons.findIndex((b) => b.kind === "court")});
    // (A coyote's courtship recipe: his display to her, a dance and a call, 15 s: `ark-control-acts` courtDisplayOf.)
    const display = courtDisplayOf("coyote");
    assert.equal(display.id, "court_display");

    // In season: the display goes first (every watcher sees it), then the courtship; the engine's bond comes back, and
    // her answer waits for his display to have played.
    press();
    await until(() => engine.of("bond").length === 1, "the courtship");
    await settle(10);
    assert.deepEqual(acts().map((m) => [m.act, m.behaviour ?? m.partnerId]), [["behaviour", "court_display"], ["court", ANIMAL_PREY]]);
    const courting = events.find((e): e is Extract<ControlEvent, {kind: "courting"}> => e.kind === "courting")!;
    assert.deepEqual([courting.partnerId, courting.display.id], [ANIMAL_PREY, "court_display"]);
    assert.equal(events.filter((e) => e.kind === "refused").length, 0, "its display is never refused (not one of its kind's behaviours)");
    assert.equal(answers().length + events.filter((e) => e.kind === "outcome").length, 0, "the bond is back; nothing said before his display has played");
    assert.deepEqual(driver.prompt(), {tone: "court", text: `${display.label} to the coyote`, glow: null}, "what he is doing, not \"press Court\"");
    clock.advance(display.seconds * 1000);
    timers.run();
    assert.deepEqual(answers().map((a) => [a.partnerId, a.accepted, a.why]), [[ANIMAL_PREY, true, null]]);
    const bond = events.findIndex((e) => e.kind === "outcome");
    assert.ok(bond > events.findIndex((e) => e.kind === "court-answer"), "then the bond's line (\"They paired: ...\")");

    // Refused by the engine: she walks away, its code the why.
    engine.bonded = () => ({ok: false, code: "cooling_down"});
    clock.advance(3000);
    press();
    await until(() => engine.of("bond").length === 2, "the second courtship");
    await settle(10);
    assert.equal(events.filter((e) => e.kind === "refused").length, 0, "no line over his display: her answer says it");
    assert.equal(driver.actions().find((a) => a.id === "court")!.enabled, false, "Court waits for her answer");
    clock.advance(display.seconds * 1000);
    timers.run();
    assert.deepEqual(answers().slice(1).map((a) => [a.accepted, a.why]), [[false, "cooling_down"]]);
    assert.equal(driver.actions().find((a) => a.id === "court")!.enabled, true, "answered: Court again");

    // Out of season: the display plays, the engine is not asked, and she walks away: not in season.
    partner = {...partner, inSeason: false};
    const bonds = engine.of("bond").length;
    clock.advance(3000);
    press();
    await settle(10);
    assert.equal(acts().at(-1)!.act, "behaviour", "only the display");
    assert.equal(engine.of("bond").length, bonds);
    clock.advance(display.seconds * 1000);
    timers.run();
    assert.deepEqual(answers().slice(2).map((a) => [a.accepted, a.why]), [[false, "season"]]);
    driver.stop();
    await settle(3);
});

test("court (PC-FEEL): her answer's line, and a watcher plays a relayed courtship display by the steered kind", () => {
    assert.equal(courtAnswerLine(true, null, {name: "Red fox", sex: "female", paired: false}), "They paired");
    assert.equal(courtAnswerLine(false, "season", {name: "Red fox", sex: "female", paired: false}), "She wasn't interested: not in season");
    assert.equal(courtAnswerLine(false, "cooling_down", {name: "Red fox", sex: "female", paired: true}), "She wasn't interested: already paired");
    assert.equal(courtAnswerLine(false, "not_here", {name: "Red deer", sex: null, paired: false}), "The red deer wasn't interested", "no reason claimed it doesn't know (kin is the engine's)");
    assert.equal(courtAnswerLine(false, "cooling_down", {name: "Red fox", sex: "female", paired: false}), "She wasn't interested: a pairing is already pending");
    assert.equal(courtAnswerLine(false, "not_now", {name: "Red fox", sex: "female", paired: false}), "Not just now", "the Ark's refusal (off, behind, busy), never hers");
    assert.equal(relayedBehaviour("red-deer", "court_display")?.id, "court_display");
    assert.equal(relayedBehaviour("red-fox", "court_call")?.id, "court_call");
    assert.equal(relayedBehaviour("red-fox", "pounce")?.id, "pounce", "its kind's own behaviours as before");
    assert.equal(relayedBehaviour("red-fox", "court_display"), null, "another kind's display: nothing played");
});

test("net (CHALLENGE, app DECISIONS 614): a grown male of a contesting kind gets Challenge; greyed with why; the press plays its contest (relayed), the rival squares up, then the engine's result and its line", async () => {
    const {clock, store, engine, room, timers, socket, sockets} = setup();
    const world = ControlWorld.of({wild: {terrain: new GridTerrain()}});
    const events: ControlEvent[] = [];
    store.addAnimal({id: ANIMAL_FOX2, slug: "red-deer", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A]});
    engine.factsOf = factsFrom(store);
    engine.check = {...engine.check, contest: "rut"} as typeof engine.check;
    engine.challenged = (r) => ({ok: true, act: {id: ACT_ID, kind: "challenge", result: "lost", rivalId: r.rivalId, femaleId: r.femaleId, step: 47221, at: 491.9}});
    const minted = await store.mint(USER_A, ANIMAL_FOX2, "wild", TEST_KEY);
    const HIND = "00000000-0000-4000-8000-0000000000d1";
    let rival: {rivalId: string; rivalName: string; femaleId: string; inSeason: boolean} | {why: string} | null = {rivalId: ANIMAL_PREY, rivalName: "Red Deer", femaleId: HIND, inSeason: false};
    const contests: Array<[string, string, string | null]> = [];
    const driver = new LiveDriver(
        world,
        {id: ANIMAL_FOX2, slug: "red-deer", zone: "grassland", area: null},
        minted.ok ? minted.ticket : "",
        {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"},
        {url: "wss://x/live/v1/live", island: "wild", tier: "high", socket, timers, now: clock.now},
        {rival: () => rival, contest: (r, f, result) => contests.push([r, f, result])},
        (e) => events.push(e),
        {},
        {acts: {hunting: true, mating: true}}
    );
    sockets[0].open();
    await until(() => events.some((e) => e.kind === "started"), "control-ok");
    room.tick();
    await settle(3);
    const state = () => driver.actions().find((a) => a.id === "challenge");
    assert.ok(state(), "Challenge is one of its buttons");
    assert.equal(state()!.why, HUD_WORDS.greyed.notSeason);
    rival = {why: "No rival here"};
    assert.equal(state()!.why, "No rival here");
    rival = null;
    assert.equal(state()!.why, HUD_WORDS.greyed.noFemale);
    rival = {rivalId: ANIMAL_PREY, rivalName: "Red Deer", femaleId: HIND, inSeason: true};
    assert.deepEqual([state()!.enabled, state()!.why], [true, null]);
    assert.deepEqual(driver.prompt(), {tone: "court", text: HUD_WORDS.prompts.rival("Red Deer"), glow: "challenge"}, "Hold ground or Back off");
    driver.act({kind: "button", index: driver.buttons.findIndex((b) => b.kind === "challenge")});
    await until(() => engine.of("challenge").length === 1, "the challenge");
    await settle(10);
    const acts = sockets[0].sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d)).filter((m) => m.t === "act");
    assert.deepEqual(acts.map((m) => [m.act, m.rivalId ?? m.behaviour]), [["challenge", ANIMAL_PREY], ["behaviour", "antler_clash"]]);
    assert.deepEqual(contests, [[ANIMAL_PREY, HIND, null], [ANIMAL_PREY, HIND, "lost"]], "squares up, then the result");
    const outcome = events.find((e): e is Extract<ControlEvent, {kind: "outcome"}> => e.kind === "outcome")!;
    assert.equal(LiveDriver.outcomeText(outcome.act), "He was stronger: back off");
});
