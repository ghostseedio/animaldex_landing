import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import {request} from "node:http";
import test from "node:test";
import {ControlApp, topCounts, type AppOptions} from "../../ark-control/app";
import {Gate} from "../../ark-control/ws";
import {EgressMeter} from "../../ark-control/meter";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {decodeBinary, encodePing, encodePose, type StartPose} from "@/ark-control/protocol";
import {FakeEngine, GridTerrain, TEST_KEY} from "@/lib/ark-control-fixtures";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";

/**
 * The server over real sockets (the room core is tested on its own in ark-control-room.test.ts): the door (Origin,
 * caps, a ticket in the URL), the hello deadline, the silence drop, the frame bucket, the area-of-interest relay, the
 * byte meter's cutover, the HTTP routes and the shutdown. Node's own WebSocket is the client, with the Origin a browser
 * would send.
 */

const ORIGIN = "https://animaldex.app";
const HOME = {x: -10, z: -30};
const START: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function app(extra: Partial<AppOptions> = {}, watcherHz: number | null = 5) {
    const store = new MemoryStore(Date.now);
    const epochBase = Date.now() - 5000;
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine: new FakeEngine(store), now: Date.now, epochBase, watcherHz: watcherHz ?? undefined, homeOf: (_f: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)})});
    const meter = extra.meter ?? new EgressMeter({file: null});
    const control = new ControlApp({
        rooms: new Map([["wild", room]]),
        gate: new Gate({origins: [ORIGIN], allowNoOrigin: false, maxSockets: 6, perAddress: 3}),
        meter,
        trustRealIp: true,
        statsToken: "stats-token",
        stamp: "test-stamp",
        idleMs: 600,
        helloMs: 400,
        meteredGraceMs: 400,
        ...extra
    });
    const address = await control.listen(0, "127.0.0.1");
    control.start(50);
    return {control, room, store, meter, epochBase, port: address.port};
}

type Client = {ws: WebSocket; texts: Array<Record<string, unknown>>; binaries: ArrayBuffer[]; closed: Promise<number>; opened: Promise<boolean>};

/** Each client its own visitor address (nginx's X-Real-IP), unless the test names one. */
let nextVisitor = 10;

function client(port: number, o: {origin?: string; ip?: string; island?: string} = {}): Client {
    const headers: Record<string, string> = {Origin: o.origin ?? ORIGIN, "X-Real-IP": o.ip ?? `192.0.2.${nextVisitor++ % 250}`};
    const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/live?island=${o.island ?? "wild"}`, {headers} as never);
    ws.binaryType = "arraybuffer";
    const texts: Array<Record<string, unknown>> = [];
    const binaries: ArrayBuffer[] = [];
    const opened = new Promise<boolean>((resolve) => {
        ws.addEventListener("open", () => resolve(true));
        ws.addEventListener("error", () => resolve(false));
    });
    const closed = new Promise<number>((resolve) => ws.addEventListener("close", (e) => resolve(e.code)));
    ws.addEventListener("message", (e) => {
        if (typeof e.data === "string") texts.push(JSON.parse(e.data) as Record<string, unknown>);
        else binaries.push(e.data as ArrayBuffer);
    });
    return {ws, texts, binaries, closed, opened};
}

const hello = (c: Client) => c.ws.send(JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web"}));
const last = (c: Client, t: string) => c.texts.filter((m) => m.t === t).pop();
const snapshotsOf = (c: Client) => c.binaries.map((b) => decodeBinary(b, 0.01)).filter((d): d is Extract<ReturnType<typeof decodeBinary>, {type: "snapshot"}> => d?.type === "snapshot");

async function until(check: () => boolean, ms = 2000): Promise<void> {
    const end = Date.now() + ms;
    while (!check()) {
        if (Date.now() > end) throw new Error("timed out waiting");
        await wait(10);
    }
}

/** The status an upgrade gets (101, or the refusal's), from a raw HTTP request. */
function upgradeStatus(port: number, path: string, headers: Record<string, string>): Promise<number> {
    return new Promise((resolve, reject) => {
        const req = request({host: "127.0.0.1", port, path, headers: {Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": randomBytes(16).toString("base64"), ...headers}});
        req.on("upgrade", (_res, socket) => {
            socket.destroy();
            resolve(101);
        });
        req.on("response", (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
        });
        req.on("error", reject);
        req.end();
    });
}

async function controller(port: number, store: MemoryStore, epochBase: number, n: number, ip?: string, pitch = 0) {
    const user = uuid(0xa00 + n);
    const animal = uuid(0xf00 + n);
    store.addAnimal({id: animal, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [user]});
    const minted = await store.mint(user, animal, "wild", TEST_KEY);
    assert.ok(minted.ok);
    const c = client(port, {ip});
    await c.opened;
    hello(c);
    c.ws.send(JSON.stringify({t: "control", ticket: minted.ok ? minted.ticket : "", start: START}));
    await until(() => Boolean(last(c, "control-ok") || last(c, "control-denied")));
    let seq = 0;
    const timer: ReturnType<typeof setInterval> = setInterval(() => {
        if (c.ws.readyState !== 1) return clearInterval(timer);
        seq++;
        c.ws.send(encodePose({x: START.x, y: START.y, z: START.z, yaw: 0, pitch, roll: 0, mode: "ground", clip: "idle", speed: 0, seq, t: Date.now() - epochBase, flags: 0}, 0.01));
    }, 100);
    return {c, user, animal, idx: last(c, "control-ok")?.idx as number, stop: () => clearInterval(timer)};
}

test("door: a foreign or missing Origin gets 403 before any socket opens; a ticket in the URL 400; an unknown island 404", async () => {
    const {control, port} = await app();
    try {
        assert.equal(await upgradeStatus(port, "/v1/live?island=wild", {Origin: "https://evil.example"}), 403);
        assert.equal(await upgradeStatus(port, "/v1/live?island=wild", {}), 403, "no Origin");
        assert.equal(await upgradeStatus(port, "/v1/live?island=wild&ticket=v1.x", {Origin: ORIGIN}), 400, "the ticket never goes in a URL");
        assert.equal(await upgradeStatus(port, "/v1/live?island=moon", {Origin: ORIGIN}), 404);
        assert.equal(await upgradeStatus(port, "/v1/other?island=wild", {Origin: ORIGIN}), 404);
        assert.equal(await upgradeStatus(port, "/v1/live?island=wild", {Origin: ORIGIN}), 400, "with the real IP trusted, one that did not come through nginx");
        assert.equal(await upgradeStatus(port, "/v1/live?island=wild", {Origin: ORIGIN, "X-Real-IP": "198.51.100.9"}), 101);
        assert.equal(control.counts.refusedOrigin, 2);
        assert.equal(control.counts.refusedNoRealIp, 1);
        assert.equal(control.socketCount() <= 1, true);
    } finally {
        await control.stop();
    }
});

test("door: past the socket cap, or one address's cap (X-Real-IP), a socket opens and is closed 4003 (full)", async () => {
    const {control, port} = await app();
    try {
        const same = [client(port, {ip: "198.51.100.1"}), client(port, {ip: "198.51.100.1"}), client(port, {ip: "198.51.100.1"})];
        await Promise.all(same.map((c) => c.opened));
        const fourth = client(port, {ip: "198.51.100.1"});
        assert.equal(await fourth.closed, 4003, "the fourth from one address");
        const others = [client(port, {ip: "198.51.100.2"}), client(port, {ip: "198.51.100.3"}), client(port, {ip: "198.51.100.4"})];
        await Promise.all(others.map((c) => c.opened));
        const seventh = client(port, {ip: "198.51.100.5"});
        assert.equal(await seventh.closed, 4003, "past the socket cap");
        assert.deepEqual([control.counts.refusedAddress, control.counts.refusedFull], [1, 1]);
        same[0].ws.close();
        await same[0].closed;
        await until(() => control.socketCount() === 5);
        const again = client(port, {ip: "198.51.100.1"});
        assert.equal(await again.opened, true, "a place freed is a place");
        for (const c of [...same, ...others, again]) c.ws.close();
    } finally {
        await control.stop();
    }
});

test("door: a hello comes first and soon (4001); silence drops a socket; a flood of frames is dropped, then closed 1008", async () => {
    const {control, port} = await app();
    try {
        const mute = client(port);
        await mute.opened;
        assert.equal(await mute.closed, 4001, "never said hello");
        const quiet = client(port);
        await quiet.opened;
        hello(quiet);
        await until(() => Boolean(last(quiet, "welcome")));
        const t0 = Date.now();
        assert.equal(await quiet.closed, 1000, "silent past the idle time");
        assert.ok(Date.now() - t0 >= 500, `dropped after its silence (${Date.now() - t0} ms)`);
        assert.equal(control.counts.closedIdle, 1);
        const pinging = client(port);
        await pinging.opened;
        hello(pinging);
        for (let i = 0; i < 10; i++) {
            await wait(100);
            pinging.ws.send(encodePing(i));
        }
        assert.equal(pinging.ws.readyState, 1, "a socket that keeps pinging stays");
        pinging.ws.close();
        const flood = client(port);
        await flood.opened;
        hello(flood);
        for (let i = 0; i < 400 && flood.ws.readyState === 1; i++) flood.ws.send(encodePing(i));
        assert.equal(await flood.closed, 1008);
    } finally {
        await control.stop();
    }
});

test("door: a silent controller's session ends `silence` (not `disconnect` after the grace), and then its socket closes 1000", async () => {
    const {control, store, epochBase, port} = await app();
    try {
        const fox = await controller(port, store, epochBase, 4);
        assert.ok(last(fox.c, "control-ok"), JSON.stringify(fox.c.texts));
        fox.stop();
        assert.equal(await fox.c.closed, 1000);
        assert.equal(last(fox.c, "released")?.reason, "silence", "told before the close");
        await until(() => Array.from(store.sessions.values()).some((s) => s.reason !== null));
        assert.deepEqual(Array.from(store.sessions.values(), (s) => s.reason), ["silence"], "ended through the store as silence");
    } finally {
        await control.stop();
    }
});

test("relay: a controller's poses reach the watcher whose view holds it (at the watcher's 5 Hz), never one looking elsewhere", async () => {
    // (Watchers here say nothing after their view: a longer silence than the door test's.)
    const {control, store, epochBase, port} = await app({idleMs: 10_000});
    try {
        const near = client(port);
        const far = client(port);
        await Promise.all([near.opened, far.opened]);
        hello(near);
        hello(far);
        near.ws.send(JSON.stringify({t: "view", x: HOME.x, z: HOME.z, r: 30}));
        far.ws.send(JSON.stringify({t: "view", x: 20, z: 40, r: 10}));
        await until(() => Boolean(last(near, "welcome") && last(far, "welcome")));
        assert.equal(last(near, "welcome")?.rate, 5, "a watcher is told its rate");
        await wait(100);
        const fox = await controller(port, store, epochBase, 1);
        assert.ok(last(fox.c, "control-ok"), JSON.stringify(fox.c.texts));
        await until(() => near.texts.some((m) => m.t === "joined" && m.idx === fox.idx));
        const from = snapshotsOf(near).length;
        await wait(1000);
        const seen = snapshotsOf(near).slice(from);
        assert.ok(seen.length >= 3 && seen.length <= 7, `about 5 snapshots a second (${seen.length})`);
        assert.ok(seen.every((s) => s.snapshot.entities.some((e) => e.idx === fox.idx)));
        assert.ok(!far.texts.some((m) => m.t === "joined"), "nothing joined outside the far view");
        assert.ok(snapshotsOf(far).every((s) => s.snapshot.entities.length === 0));
        const own = snapshotsOf(fox.c);
        assert.ok(own.length >= 8, `the controller gets its tier's rate (${own.length} in ~1.2 s)`);
        assert.ok(!JSON.stringify(near.texts).includes(fox.user), "no user id reaches a watcher");
        fox.stop();
        for (const c of [near, far, fox.c]) c.ws.close();
        // (Each close completes its handshake: the server answers with its own close frame, then FIN.)
        assert.deepEqual(await Promise.all([near, far, fox.c].map((c) => c.closed)), [1000, 1000, 1000]);
    } finally {
        await control.stop();
    }
});

test("relay (PC-FEEL 12-04): a watcher whose hello asks for pitch gets each animal's (a climb tilts); its bytes a second with 0, 1 and 5 steered in view, at the tier's 10 Hz", async () => {
    const {control, store, epochBase, port} = await app({idleMs: 10_000}, null);
    try {
        const w = client(port, {ip: "198.51.100.50"});
        await w.opened;
        w.ws.send(JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", pitch: true}));
        w.ws.send(JSON.stringify({t: "view", x: HOME.x, z: HOME.z, r: 200}));
        await until(() => Boolean(last(w, "welcome")));
        assert.equal(last(w, "welcome")?.rate, 10);
        const rate = async () => {
            const b0 = w.binaries.length;
            const t0 = w.texts.length;
            await wait(2000);
            const bins = w.binaries.slice(b0);
            const payload = bins.reduce((a, b) => a + b.byteLength, 0) + w.texts.slice(t0).reduce((a, m) => a + JSON.stringify(m).length, 0);
            const frames = bins.length + (w.texts.length - t0);
            return {payload: payload / 2, frames: frames / 2, metered: (payload + frames * 66) / 2};
        };
        await wait(300);
        const none = await rate();
        const foxes: Array<Awaited<ReturnType<typeof controller>>> = [];
        for (let n = 1; n <= 5; n++) {
            foxes.push(await controller(port, store, epochBase, n, `198.51.100.${10 + n}`, n === 1 ? 0.6 : 0));
            if (n === 1) {
                await until(() => snapshotsOf(w).some((s) => s.snapshot.entities.some((e) => e.idx === foxes[0].idx)));
                await wait(300);
                const e = snapshotsOf(w).pop()!.snapshot.entities.find((x) => x.idx === foxes[0].idx)!;
                assert.ok(Math.abs((e.pitch ?? 0) - 0.6) < 0.02, `pitch reaches the watcher: ${e.pitch}`);
                const one = await rate();
                (globalThis as {egress?: unknown[]}).egress = [none, one];
            }
        }
        await until(() => (snapshotsOf(w).pop()?.snapshot.entities.length ?? 0) === 5, 3000);
        await wait(300);
        const five = await rate();
        const [, one] = (globalThis as {egress?: Array<{metered: number}>}).egress!;
        console.log(`egress (watcher, 10 Hz, metered incl. 66 B a frame): 0 steered ${JSON.stringify(none)}; 1 ${JSON.stringify(one)}; 5 ${JSON.stringify(five)}`);
        assert.ok(one.metered > none.metered && five.metered > one.metered);
        for (const f of foxes) f.stop();
        for (const c of [w, ...foxes.map((f) => f.c)]) c.ws.close();
    } finally {
        await control.stop();
    }
});

test("meter: past the month's cap a new watcher sees nothing and is closed 4003; controllers keep working; open watchers keep their feed", async () => {
    const meter = new EgressMeter({file: null, capUsd: 1e-9});
    const {control, store, epochBase, port} = await app({meter, idleMs: 10_000});
    try {
        const before = client(port);
        await before.opened;
        hello(before);
        before.ws.send(JSON.stringify({t: "view", x: HOME.x, z: HOME.z, r: 30}));
        await until(() => meter.over());
        const late = client(port);
        await late.opened;
        hello(late);
        late.ws.send(JSON.stringify({t: "view", x: HOME.x, z: HOME.z, r: 30}));
        const fox = await controller(port, store, epochBase, 2);
        assert.ok(last(fox.c, "control-ok"), "a new controller past the cap still starts");
        await until(() => before.texts.some((m) => m.t === "joined" && m.idx === fox.idx));
        assert.equal(await late.closed, 4003, "the new watcher is refused");
        assert.ok(!late.texts.some((m) => m.t === "joined"), "and saw nobody");
        assert.ok(snapshotsOf(late).every((s) => s.snapshot.entities.length === 0));
        await wait(600);
        assert.equal(fox.c.ws.readyState, 1, "the controller keeps working past the grace");
        const mine = snapshotsOf(fox.c);
        assert.ok(mine.length > 5 && mine[mine.length - 1].snapshot.entities.some((e) => e.idx === fox.idx));
        assert.equal(before.ws.readyState, 1, "a watcher already open keeps its feed");
        assert.equal(control.counts.refusedMeter, 1);
        assert.equal(control.health().watchers, false, "/health tells the page not to open a watcher");
        fox.stop();
        for (const c of [before, fox.c]) c.ws.close();
        await Promise.all([before, fox.c].map((c) => c.closed));
    } finally {
        await control.stop();
    }
});

test("http: /health has the stamp and no counts; /stats only with its token; /dev/ticket only in development", async () => {
    const {control, port} = await app();
    const get = async (path: string, headers: Record<string, string> = {}) => {
        const res = await fetch(`http://127.0.0.1:${port}${path}`, {headers});
        return {status: res.status, body: (await res.json()) as Record<string, unknown>};
    };
    try {
        const health = await get("/health");
        assert.deepEqual(health, {status: 200, body: {ok: true, stamp: "test-stamp", islands: ["wild"], available: true, watchers: true}});
        assert.equal((await get("/stats")).status, 404);
        assert.equal((await get("/stats", {authorization: "Bearer wrong-token"})).status, 404);
        const stats = await get("/stats", {authorization: "Bearer stats-token"});
        assert.equal(stats.status, 200);
        for (const key of ["cpu_user_ms", "rss_mb", "sockets", "rooms", "tick", "meter", "refusals"]) assert.ok(key in stats.body, key);
        assert.deepEqual((stats.body.rooms as Record<string, {corrections_by_reason: unknown}>).wild.corrections_by_reason, {}, "why poses were corrected, by reason");
        assert.equal((await get(`/dev/ticket?user=${uuid(1)}&animal=${uuid(2)}`)).status, 404);
        assert.equal((await fetch(`http://127.0.0.1:${port}/health`, {method: "POST"})).status, 405);
    } finally {
        await control.stop();
    }
    assert.equal(control.health().ok, false);
});

test("stop (SIGTERM): every session ends `shutdown` through the store, and every socket closes 1001", async () => {
    const {control, store, epochBase, port} = await app();
    const fox = await controller(port, store, epochBase, 3);
    const watcher = client(port);
    await watcher.opened;
    hello(watcher);
    await until(() => Boolean(last(watcher, "welcome")));
    fox.stop();
    await control.stop();
    assert.equal(await fox.c.closed, 1001);
    assert.equal(await watcher.closed, 1001);
    const ended = Array.from(store.sessions.values());
    assert.equal(ended.length, 1);
    assert.equal(ended[0].reason, "shutdown");
    assert.ok(ended[0].endedAt);
    assert.equal(await upgradeStatus(port, "/v1/live?island=wild", {Origin: ORIGIN}).catch(() => 0), 0, "nothing listens after the stop");
});

test("fail closed: the server itself refuses to start without its database config (no memory fallback)", async () => {
    const run = (env: Record<string, string>) =>
        new Promise<{code: number | null; out: string}>((resolve) => {
            // (NODE_ENV: the web's types make it a required part of any env; the server itself never reads it.)
            const child = spawn(process.execPath, ["--import", "tsx", "ark-control/server.mts"], {cwd: process.cwd(), env: {PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", NODE_ENV: "test", ...env}});
            let out = "";
            child.stdout.on("data", (d) => (out += d));
            child.stderr.on("data", (d) => (out += d));
            child.on("exit", (code) => resolve({code, out}));
        });
    const bare = await run({});
    assert.equal(bare.code, 1);
    assert.match(bare.out, /refusing to start: ARK_LIVE_TICKET_KEY is required/);
    const noDb = await run({ARK_LIVE_TICKET_KEY: TEST_KEY, ARK_ENGINE_LIVE_URL: "http://127.0.0.1:9", ARK_ENGINE_LIVE_KEY: TEST_KEY});
    assert.equal(noDb.code, 1);
    assert.match(noDb.out, /ARK_CONTROL_DATABASE_URL is required .*no memory fallback/);
    assert.ok(!noDb.out.includes(TEST_KEY), "the key is never printed");
});

test("stats: corrections by reason keep the commonest, largest first", () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 30; i++) counts[`speed:fox-${i}:ground>ground`] = i;
    const top = topCounts(counts, 20);
    assert.equal(Object.keys(top).length, 20);
    assert.deepEqual(Object.values(top).slice(0, 3), [29, 28, 27]);
    assert.deepEqual(topCounts({}, 20), {});
});
