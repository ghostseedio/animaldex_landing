import assert from "node:assert/strict";
import {createHash, createHmac, timingSafeEqual} from "node:crypto";
import {createServer, type IncomingMessage, type Server, type ServerResponse} from "node:http";
import type {AddressInfo} from "node:net";
import test from "node:test";
import {ACT_ANSWER_GRACE_MS, CHECK_TIMEOUT_MS, HttpEngine, MAX_ACT_WAIT_MS, MAX_RESENDS, RESEND_AFTER_MS, canonicalV1, signV1} from "../../ark-control/engine-client";
import {ACT_TIMEOUT_MS, ENGINE_DEADLINE_MS} from "@/ark-control/room";

/** live-intents §2.2's test vector. */
const VECTOR = {
    key: "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=",
    path: "/v1/hunt",
    ts: "1800000000",
    nonce: "00000000-0000-4000-8000-000000000004",
    body: '{"seq":1}',
    sha: "b41e95c43f388d561b146326d84e3a6b9e31c4ef32ab97c04774c31aada3246a",
    sig: "ZeaBP_M_q3d9EJrGwfkYA6f5jzIt8FcNez9vNhNlfoQ"
};

const USER = "00000000-0000-4000-8000-0000000000aa";
const ANIMAL = "00000000-0000-4000-8000-0000000000f0";
const SESSION = "00000000-0000-4000-8000-0000000000c5";
const ACT = "00000000-0000-4000-8000-0000000000ac";
const PREY = "00000000-0000-4000-8000-0000000000e1";

test("engine-client: HMAC v1 matches live-intents §2.2's vector", () => {
    assert.equal(createHash("sha256").update(VECTOR.body).digest("hex"), VECTOR.sha);
    assert.equal(canonicalV1("POST", VECTOR.path, VECTOR.ts, VECTOR.nonce, VECTOR.body), `v1\nPOST\n/v1/hunt\n1800000000\n${VECTOR.nonce}\n${VECTOR.sha}`);
    assert.equal(signV1(VECTOR.key, "POST", VECTOR.path, VECTOR.ts, VECTOR.nonce, VECTOR.body), VECTOR.sig);
});

test("engine-client: a session check waits 14.5 s (past engine-live's 13 s cold-cache check); an act waits to its notAfter plus 6 s, past the room's own give-up", () => {
    assert.equal(CHECK_TIMEOUT_MS, 14_500);
    assert.ok(CHECK_TIMEOUT_MS > 13_000 && CHECK_TIMEOUT_MS < 15_000, "longer than engine-live's CHECK_DEADLINE_MS (13 s), inside its 15 s answer bound");
    assert.equal(ACT_ANSWER_GRACE_MS, 6_000);
    assert.ok(ENGINE_DEADLINE_MS + ACT_ANSWER_GRACE_MS > ACT_TIMEOUT_MS, "a put begun just before the deadline is still heard, and shown late");
    let now = 1_000_000;
    const engine = new HttpEngine({url: "http://10.0.0.7:8790", keyBase64: Buffer.alloc(32, 1).toString("base64"), now: () => now});
    assert.equal(engine.actWait({notAfter: now + ENGINE_DEADLINE_MS}), ENGINE_DEADLINE_MS + ACT_ANSWER_GRACE_MS);
    now += 20_000;
    assert.equal(engine.actWait({notAfter: now - 1}), ACT_ANSWER_GRACE_MS, "a deadline already past still waits the grace");
    assert.equal(engine.actWait({notAfter: now + 3_600_000}), MAX_ACT_WAIT_MS);
    assert.equal(engine.actWait({}), ENGINE_DEADLINE_MS + ACT_ANSWER_GRACE_MS, "no deadline: the room's");
});

/**
 * A fake engine-live that authenticates exactly as §2.2 says (the canonical string, the ±30 s window, a fresh lower-case
 * v4 nonce, a JSON body of at most 8 KB) and answers what the test asks; it decides nothing itself.
 */
/** `destroy`: the socket dies before any answer (a lost call). */
type Answer = {status?: number; body?: unknown; raw?: string; delayMs?: number; destroy?: boolean};
class FakeEngineLive {
    readonly server: Server;
    readonly seen: Array<{path: string; headers: IncomingMessage["headers"]; body: Record<string, unknown>}> = [];
    readonly nonces = new Set<string>();
    rejected = 0;
    answer: (path: string, body: Record<string, unknown>) => Answer = () => ({status: 500});
    constructor(readonly key: string, readonly now: () => number = Date.now) {
        this.server = createServer((req, res) => this.handle(req, res));
    }
    async listen(): Promise<string> {
        await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
        return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    }
    close(): Promise<void> {
        this.server.closeAllConnections();
        return new Promise((r) => this.server.close(() => r()));
    }
    private handle(req: IncomingMessage, res: ServerResponse): void {
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
            const raw = Buffer.concat(chunks);
            const path = req.url ?? "";
            const ts = String(req.headers["x-ark-ts"] ?? "");
            const nonce = String(req.headers["x-ark-nonce"] ?? "");
            const sig = String(req.headers["x-ark-sig"] ?? "");
            const want = createHmac("sha256", Buffer.from(this.key, "base64")).update(`v1\nPOST\n${path}\n${ts}\n${nonce}\n${createHash("sha256").update(raw).digest("hex")}`).digest("base64url");
            const fresh = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(nonce) && !this.nonces.has(nonce);
            const inWindow = Math.abs(Number(ts) - this.now() / 1000) <= 30;
            const authentic = sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want));
            if (req.method !== "POST" || !authentic || !fresh || !inWindow || raw.length > 8192 || req.headers["content-type"] !== "application/json") {
                this.rejected++;
                res.writeHead(401).end();
                return;
            }
            this.nonces.add(nonce);
            const body = JSON.parse(raw.toString("utf8")) as Record<string, unknown>;
            this.seen.push({path, headers: req.headers, body});
            const a = this.answer(path, body);
            if (a.destroy) {
                req.socket.destroy();
                return;
            }
            const send = () => {
                if (res.destroyed) return;
                const text = a.raw ?? JSON.stringify(a.body ?? {});
                res.writeHead(a.status ?? 200, {"content-type": "application/json"}).end(text);
            };
            if (a.delayMs) setTimeout(send, a.delayMs);
            else send();
        });
    }
}

const KEY = Buffer.alloc(32, 7).toString("base64");
/** The animal's facts a session check answers (decision 548). */
const FACTS = {move: "walk", slug: "red-fox", zone: "grassland", area: null, enclosure: null};
const hunt = {requestId: "00000000-0000-4000-8000-000000000101", sessionId: SESSION, userId: USER, animalId: ANIMAL, island: "wild" as const, seq: 3, notAfter: Date.now() + 60_000, target: {kind: "contact" as const}, contact: {x: 1, z: 2, y: 0.5, at: 10}, evidence: "disc" as const};

test("engine-client: signed requests with the envelope's v and voyage; answers read into the room's shapes", async () => {
    const fake = new FakeEngineLive(KEY);
    const url = await fake.listen();
    const lines: string[] = [];
    const engine = new HttpEngine({url, keyBase64: KEY, keyId: "k1", log: (l) => lines.push(l)});
    try {
        fake.answer = (path) => {
            if (path === "/v1/session-check") return {body: {ok: true, until: 812.5, ...FACTS, hunter: {preyKinds: ["european-rabbit"], dueFrom: 811, townKind: null}, court: true, moves: ["food_cache", "fly_away", "display"]}};
            if (path === "/v1/hunt") return {body: {ok: true, act: {id: ACT, step: 47219, at: 491.86, t: 491.8551, result: "caught", preyId: PREY}}};
            if (path === "/v1/bond") return {body: {ok: true, offer: {partnerId: PREY, decidesAt: 500}}};
            if (path === "/v1/move") return {body: {ok: false, code: "cooling_down"}};
            return {status: 404};
        };
        const check = await engine.sessionCheck({requestId: "00000000-0000-4000-8000-000000000100", userId: USER, animalId: ANIMAL, island: "wild", minutes: 10});
        assert.deepEqual(check, {ok: true, until: 812.5, ...FACTS, hunter: {preyKinds: ["european-rabbit"], dueFrom: 811, townKind: null}, court: true, moves: ["food_cache", "display"]}, "a move the wire does not know is dropped");
        assert.deepEqual(fake.seen[0].body, {v: 1, voyage: "first", requestId: "00000000-0000-4000-8000-000000000100", userId: USER, animalId: ANIMAL, island: "wild", minutes: 10});
        assert.equal(fake.seen[0].headers["x-ark-key"], "k1");
        assert.deepEqual(await engine.hunt(hunt), {ok: true, act: {id: ACT, step: 47219, at: 491.86, t: 491.8551, result: "caught", preyId: PREY}});
        assert.deepEqual(fake.seen[1].body, {v: 1, voyage: "first", ...hunt});
        assert.deepEqual(await engine.bond({...hunt, mode: "check", partnerId: PREY} as never), {ok: true, offer: {partnerId: PREY, decidesAt: 500}});
        assert.deepEqual(await engine.move({...hunt, move: "display"} as never), {ok: false, code: "cooling_down"});
        assert.equal(fake.rejected, 0, "every request authenticated");
        assert.equal(new Set(fake.seen.map((s) => s.headers["x-ark-nonce"])).size, 4, "a fresh nonce each time");
        assert.deepEqual(engine.counters, {ok: 3, refused: 1, status: 0, timeout: 0, transport: 0, badAnswer: 0, resent: 0});
    } finally {
        await fake.close();
    }
    assert.equal(lines.length, 0);
});

test("engine-client: a non-200, a refusal it does not know, a wrong shape, a dead port or a timeout are all not_now; logs carry no user id", async () => {
    const fake = new FakeEngineLive(KEY);
    const url = await fake.listen();
    const lines: string[] = [];
    const engine = new HttpEngine({url, keyBase64: KEY, checkTimeoutMs: 150, actGraceMs: 250, log: (l) => lines.push(l)});
    // (An act due now waits only the grace: 250 ms here.)
    const due = () => ({...hunt, notAfter: Date.now()});
    try {
        fake.answer = () => ({status: 503, body: {ok: false, code: "not_due"}});
        assert.deepEqual(await engine.hunt(due()), {ok: false, code: "not_now"}, "a decision only ever comes with a 200");
        fake.answer = () => ({body: {ok: false, code: "lost_its_way"}});
        assert.deepEqual(await engine.hunt(due()), {ok: false, code: "not_now"});
        fake.answer = () => ({body: {ok: true, act: {id: "not-a-uuid", step: 1, at: 1, t: 1, result: "caught", preyId: null}}});
        assert.deepEqual(await engine.hunt(due()), {ok: false, code: "not_now"});
        fake.answer = () => ({body: {ok: true, act: {id: ACT, step: 1, at: 1, t: 1, result: "eaten", preyId: null}}});
        assert.deepEqual(await engine.hunt(due()), {ok: false, code: "not_now"}, "a result the wire does not know");
        fake.answer = () => ({raw: "<html>"});
        assert.deepEqual(await engine.hunt(due()), {ok: false, code: "not_now"});
        fake.answer = () => ({delayMs: 400, body: {ok: true, until: 1, hunter: null, court: false, moves: []}});
        const t0 = Date.now();
        assert.deepEqual(await engine.sessionCheck({requestId: "00000000-0000-4000-8000-000000000102", userId: USER, animalId: ANIMAL, island: "wild", minutes: 10}), {ok: false, code: "not_now"});
        assert.ok(Date.now() - t0 < 380, `the session check gave up at its own timeout (${Date.now() - t0} ms)`);
        fake.answer = () => ({delayMs: 180, body: {ok: true, act: {id: ACT, step: 1, at: 1, t: 1, result: "missed", preyId: null}}});
        assert.equal((await engine.hunt(due())).ok, true, "an act waits longer than a session check");
        fake.answer = () => ({delayMs: 600, body: {}});
        assert.deepEqual(await engine.hunt(due()), {ok: false, code: "not_now"});
        // A put engine-live began just before the deadline: its answer comes after notAfter, within the grace, and counts.
        fake.answer = () => ({delayMs: 450, body: {ok: true, act: {id: ACT, step: 2, at: 2, t: 2, result: "caught", preyId: null}}});
        assert.equal((await engine.hunt({...hunt, notAfter: Date.now() + 300})).ok, true, "waited to notAfter plus the grace");
        assert.deepEqual(engine.counters, {ok: 2, refused: 1, status: 1, timeout: 2, transport: 0, badAnswer: 3, resent: 0});
    } finally {
        await fake.close();
    }
    const dead = new HttpEngine({url, keyBase64: KEY, log: (l) => lines.push(l)});
    assert.deepEqual(await dead.hunt(hunt), {ok: false, code: "not_now"}, "nothing listening");
    assert.equal(dead.counters.transport, 1);
    assert.ok(lines.length >= 8);
    for (const line of lines) {
        assert.ok(!line.includes(USER) && !line.includes(ANIMAL) && !line.includes(SESSION) && !line.includes(KEY), `no ids or key in: ${line}`);
    }
});

test("engine-client: a session check must answer the animal's facts (decision 548): without them, or with a wrong one, it is not_now (fail closed)", async () => {
    const fake = new FakeEngineLive(KEY);
    const url = await fake.listen();
    const engine = new HttpEngine({url, keyBase64: KEY, log: () => undefined});
    const check = () => engine.sessionCheck({requestId: "00000000-0000-4000-8000-000000000103", userId: USER, animalId: ANIMAL, island: "wild", minutes: 10});
    const base = {ok: true, until: 1, hunter: null, court: false, moves: []};
    try {
        fake.answer = () => ({body: base});
        assert.deepEqual(await check(), {ok: false, code: "not_now"}, "today's engine-live (no facts): no start");
        for (const bad of [{...FACTS, zone: "moon"}, {...FACTS, slug: "Red Fox"}, {...FACTS, area: "garden"}, {...FACTS, enclosure: "a b"}, {...FACTS, move: 7}, {move: "walk", slug: "red-fox", zone: "grassland"}, {...FACTS, kind: "not-a-uuid"}]) {
            fake.answer = () => ({body: {...base, ...bad}});
            assert.deepEqual(await check(), {ok: false, code: "not_now"}, JSON.stringify(bad));
        }
        fake.answer = () => ({body: {...base, ...FACTS, area: "zoo", enclosure: "big_cat-1", kind: PREY}});
        assert.deepEqual(await check(), {...base, ...FACTS, area: "zoo", enclosure: "big_cat-1", kind: PREY});
        assert.equal(engine.counters.badAnswer, 8);
    } finally {
        await fake.close();
    }
});

test("engine-client: engine-live's own session-check answer (app 82e3b9fab, ARK-GUIDE 2026-12-20) is read: the facts reach the room", async () => {
    // A verbatim engine-live wire body (scripts/ark/engine-runner/live.ts, with live-decider.ts checkFacts): until, the animal's
    // facts, hunter, pvp, court, moves, senses. Before it, engine-live answered no facts and every start was "not its shape".
    const KIND = "11111111-2222-4333-8444-555555555555";
    const answers: Record<string, unknown> = {
        wild: {ok: true, until: 1086.8, move: "walk", slug: "red-fox", zone: "woodland", area: null, enclosure: null, kind: KIND, hunter: {preyKinds: [PREY], dueFrom: 1085.2, townKind: null, searchM: 9.5}, pvp: false, court: false, moves: [], senses: {wind: true, trails: true, calls: true}},
        town: {ok: true, until: 1086.8, move: "walk", slug: "domestic-cat", zone: "farm_garden", area: "house", enclosure: "cage-1", hunter: null, pvp: false, court: false, moves: [], senses: {wind: true, trails: false, calls: false}},
        zoo: {ok: true, until: 1086.8, move: "fly", slug: "scarlet-macaw", zone: "rainforest", area: "zoo", enclosure: "aviaries-2", kind: KIND, hunter: null, pvp: false, court: false, moves: [], senses: {wind: false, trails: false, calls: false}}
    };
    const fake = new FakeEngineLive(KEY);
    const url = await fake.listen();
    const engine = new HttpEngine({url, keyBase64: KEY, log: () => undefined});
    try {
        for (const [island, answer] of Object.entries(answers)) {
            fake.answer = () => ({body: answer});
            const check = await engine.sessionCheck({requestId: "00000000-0000-4000-8000-000000000104", userId: USER, animalId: ANIMAL, island: island === "wild" ? "wild" : "town", minutes: 10});
            assert.equal(check.ok, true, island);
            const a = answer as Record<string, unknown>;
            assert.ok(check.ok && check.slug === a.slug && check.move === a.move && check.zone === a.zone && check.area === a.area && check.enclosure === a.enclosure, island);
        }
        assert.equal(engine.counters.badAnswer, 0, "none of them is 'not its shape'");
    } finally {
        await fake.close();
    }
});

test("engine-client: a lost call is sent again with the SAME requestId (freshly signed) before notAfter (decision 548); never after a timeout or a deadline", async () => {
    const fake = new FakeEngineLive(KEY);
    const url = await fake.listen();
    const lines: string[] = [];
    const engine = new HttpEngine({url, keyBase64: KEY, log: (l) => lines.push(l)});
    let drop = 1;
    try {
        // The first send reaches engine-live (it may well have put the act), but its answer is lost: the socket dies.
        fake.answer = () => (drop-- > 0 ? {destroy: true} : {body: {ok: true, act: {id: ACT, step: 1, at: 1, t: 1, result: "caught", preyId: PREY}}});
        const t0 = Date.now();
        assert.deepEqual(await engine.hunt({...hunt, notAfter: Date.now() + 5_000}), {ok: true, act: {id: ACT, step: 1, at: 1, t: 1, result: "caught", preyId: PREY}});
        assert.ok(Date.now() - t0 >= RESEND_AFTER_MS, "after a short wait");
        assert.equal(fake.seen.length, 2, "sent twice");
        assert.equal(fake.seen[0].body.requestId, fake.seen[1].body.requestId, "the same request id (M2's put answers `dup`)");
        assert.deepEqual(fake.seen[0].body, fake.seen[1].body, "the same body");
        assert.notEqual(fake.seen[0].headers["x-ark-nonce"], fake.seen[1].headers["x-ark-nonce"], "a fresh nonce (a replay is refused)");
        assert.equal(fake.rejected, 0);
        assert.equal(engine.counters.resent, 1);
        // Always lost: at most MAX_RESENDS more, then not_now.
        fake.seen.length = 0;
        fake.answer = () => ({destroy: true});
        assert.deepEqual(await engine.hunt({...hunt, notAfter: Date.now() + 10_000}), {ok: false, code: "not_now"});
        assert.equal(fake.seen.length, 1 + MAX_RESENDS);
        // Never at or after the deadline: engine-live would start no put, so a resend could only be answered not_now.
        fake.seen.length = 0;
        assert.deepEqual(await engine.hunt({...hunt, notAfter: Date.now() + 100}), {ok: false, code: "not_now"});
        assert.equal(fake.seen.length, 1, "no time to send again before notAfter");
        // A timeout is not a lost call: never sent again.
        fake.seen.length = 0;
        const slow = new HttpEngine({url, keyBase64: KEY, actGraceMs: 200, log: () => undefined});
        fake.answer = () => ({delayMs: 600, body: {}});
        assert.deepEqual(await slow.hunt({...hunt, notAfter: Date.now()}), {ok: false, code: "not_now"});
        assert.equal(fake.seen.length, 1);
        assert.equal(slow.counters.resent, 0);
        // A status is an answer: never sent again either.
        fake.seen.length = 0;
        fake.answer = () => ({status: 503});
        assert.deepEqual(await engine.hunt({...hunt, notAfter: Date.now() + 5_000}), {ok: false, code: "not_now"});
        assert.equal(fake.seen.length, 1);
    } finally {
        await fake.close();
    }
    for (const line of lines) assert.ok(!line.includes(USER) && !line.includes(ANIMAL) && !line.includes(KEY), line);
});

test("engine-client: a bad key or URL is refused at construction (the server will not start with it)", () => {
    assert.throws(() => new HttpEngine({url: "http://10.0.0.7:8790", keyBase64: Buffer.alloc(16).toString("base64")}), /32 bytes/);
    assert.throws(() => new HttpEngine({url: "http://10.0.0.7:8790/v1", keyBase64: KEY}), /scheme:\/\/host:port/);
});
