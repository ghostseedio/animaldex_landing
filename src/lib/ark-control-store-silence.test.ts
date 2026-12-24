/**
 * ark-control's database connections when the database goes silent (2026-12-24: it restarted behind the pooler, the four
 * old connections stayed open and answered nothing, and every call timed out for 28 minutes). With the real `postgres`
 * client against a pretend pooler on a real port: it logs everyone in, answers every statement with one column `r`, and
 * can fall silent on the connections it has.
 */
import assert from "node:assert/strict";
import {createServer, type AddressInfo, type Socket} from "node:net";
import test from "node:test";
import {pgQuery, PgStore, STALE_CALLS, STALE_MS, STORE_GIVE_UP_MS, storeSilence} from "../../ark-control/store-pg";
import {Room} from "@/ark-control/room";
import {signTicket} from "@/ark-control/ticket";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, TEST_KEY} from "@/lib/ark-control-fixtures";

const USER = "00000000-0000-4000-8000-0000000000aa";
const ANIMAL = "00000000-0000-4000-8000-0000000000f0";
const NONCE = "00000000-0000-4000-8000-0000000000ee";
const JSONB = 3802;
const TEXT = 25;
/** What stands in for `CALL_TIMEOUT_MS` here. */
const WAIT = 120;

const i16 = (n: number) => Buffer.from([(n >> 8) & 255, n & 255]);
const i32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeInt32BE(n);
    return b;
};
const text = (s: string) => Buffer.from(`${s}\0`);
/** One message of the Postgres protocol. */
const message = (type: string, ...parts: Buffer[]) => {
    const body = Buffer.concat(parts);
    return Buffer.concat([Buffer.from(type), i32(body.length + 4), body]);
};
const COLUMNS = message("T", i16(1), text("r"), i32(0), i16(0), i32(JSONB), i16(-1), i32(-1), i16(0));
const READY = message("Z", Buffer.from("I"));
const DONE = message("C", text("SELECT 1"));
const row = (value: unknown) => {
    const json = Buffer.from(JSON.stringify(value));
    return message("D", i16(1), i32(json.length), json);
};
const refusal = (severity: string, code: string, words: string) => message("E", Buffer.from("S"), text(severity), Buffer.from("V"), text(severity), Buffer.from("C"), text(code), Buffer.from("M"), text(words), Buffer.from([0]));

type Answer = unknown | {refuse: string};

async function pretendPooler(answer: (sql: string) => Answer = () => 1) {
    const sockets = new Set<Socket>();
    const silent = new Set<Socket>();
    const seen: string[] = [];
    const state = {logins: 0, cancels: 0, ignoresNew: false};
    const server = createServer((socket) => {
        sockets.add(socket);
        socket.on("close", () => sockets.delete(socket));
        socket.on("error", () => undefined);
        if (state.ignoresNew) silent.add(socket);
        let waiting = Buffer.alloc(0);
        let loggedIn = false;
        let sql = "";
        socket.on("data", (data) => {
            waiting = Buffer.concat([waiting, data]);
            for (;;) {
                if (!loggedIn) {
                    if (waiting.length < 8 || waiting.length < waiting.readInt32BE(0)) return;
                    const code = waiting.readInt32BE(4);
                    waiting = waiting.subarray(waiting.readInt32BE(0));
                    if (code === 80877102) {
                        state.cancels++;
                        socket.end();
                        return;
                    }
                    if (silent.has(socket)) continue;
                    loggedIn = true;
                    state.logins++;
                    socket.write(Buffer.concat([message("R", i32(0)), message("K", i32(7), i32(9)), READY]));
                    continue;
                }
                if (waiting.length < 5 || waiting.length < 1 + waiting.readInt32BE(1)) return;
                const type = String.fromCharCode(waiting[0]);
                const body = waiting.subarray(5, 1 + waiting.readInt32BE(1));
                waiting = waiting.subarray(1 + waiting.readInt32BE(1));
                if (silent.has(socket)) continue;
                const reply = () => {
                    seen.push(sql);
                    const a = answer(sql) as {refuse?: string};
                    return a && typeof a === "object" && typeof a.refuse === "string" ? refusal("ERROR", "P0001", a.refuse) : Buffer.concat([row(a), DONE]);
                };
                if (type === "Q") {
                    sql = body.subarray(0, body.indexOf(0)).toString();
                    socket.write(Buffer.concat([COLUMNS, reply(), READY]));
                } else if (type === "P") {
                    const from = body.indexOf(0) + 1;
                    sql = body.subarray(from, body.indexOf(0, from)).toString();
                    socket.write(message("1"));
                } else if (type === "D") {
                    const types = Array.from(sql.matchAll(/\$\d+(?:::(\w+))?/g), (m) => i32(m[1] === "jsonb" ? JSONB : TEXT));
                    socket.write(Buffer.concat([message("t", i16(types.length), ...types), COLUMNS]));
                } else if (type === "B") socket.write(message("2"));
                else if (type === "E") socket.write(reply());
                else if (type === "S") socket.write(READY);
                else if (type === "X") socket.end();
            }
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return {
        url: `postgres://ark_live:nobody@127.0.0.1:${(server.address() as AddressInfo).port}/postgres`,
        state,
        seen,
        /** From now on it answers nothing on the connections it has. New ones work. */
        fallSilent: () => sockets.forEach((s) => silent.add(s)),
        speakAgain: () => {
            state.ignoresNew = false;
        },
        open: () => sockets.size,
        /** No new connection is accepted any more; the open ones stay. */
        refuseNew: () => void server.close(),
        stop: () => {
            server.close();
            sockets.forEach((s) => s.destroy());
        }
    };
}

const PING = "select 1 as r";

test("store silence: connections that answer nothing any more are dropped after three calls, and the next call gets its answer", async (t) => {
    const pooler = await pretendPooler();
    t.after(pooler.stop);
    const log: string[] = [];
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 2, callTimeoutMs: WAIT, log: (l) => log.push(l)});
    t.after(close);
    // Both connections in use, as in the live server.
    await Promise.all([query(PING, []), query(PING, []), query(PING, [])]);
    assert.equal(pooler.state.logins, 2);

    pooler.fallSilent();
    for (let i = 0; i < STALE_CALLS; i++) {
        assert.deepEqual(log, [], `nothing dropped after ${i} call(s)`);
        await assert.rejects(query(PING, []), /timed out/);
    }
    assert.equal(log.length, 1);
    assert.match(log[0], /no answer to 3 call\(s\) in a row, .* dropping every connection and opening new ones/);

    assert.deepEqual(Array.from(await query(PING, [])), [{r: 1}]);
    assert.ok(pooler.state.cancels > 0, "each call given up is cancelled");
    assert.deepEqual(Array.from(await query("select f($1::text, $2::jsonb) as r", ["a", "b"])), [{r: 1}], "calls with parameters too");
    assert.equal(pooler.state.logins, 3, "one new connection was enough");
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(pooler.open(), 1, "the silent connections are closed");
    assert.equal(log.length, 1);
});

test("store silence: calls waiting on the dropped connections fail at once, and their failures do not count against the new ones", async (t) => {
    const pooler = await pretendPooler();
    t.after(pooler.stop);
    const log: string[] = [];
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 1, callTimeoutMs: WAIT, log: (l) => log.push(l)});
    t.after(close);
    await query(PING, []);
    pooler.fallSilent();
    const first = [0, 1, 2].map(() => query(PING, []).then(() => "answered", (e: Error) => e.message));
    await new Promise((resolve) => setTimeout(resolve, WAIT / 2));
    const from = Date.now();
    const later = [0, 1, 2, 3].map(() => query(PING, []).then(() => "answered", (e: Error) => e.message));
    assert.deepEqual(await Promise.all(first), Array(3).fill("store call timed out"));
    const said = await Promise.all(later);
    assert.ok(said.every((m) => m !== "answered"), said.join(", "));
    assert.ok(Date.now() - from < WAIT, `they did not wait their whole time out (${Date.now() - from} ms)`);
    assert.equal(log.length, 1, "dropped once");
    assert.deepEqual(Array.from(await query(PING, [])), [{r: 1}]);
});

test("store silence: after 30 s with nothing answered, one call without an answer is enough", async (t) => {
    const pooler = await pretendPooler();
    t.after(pooler.stop);
    const clock = new FakeClock();
    const log: string[] = [];
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 1, callTimeoutMs: WAIT, now: clock.now, log: (l) => log.push(l)});
    t.after(close);
    await query(PING, []);
    pooler.fallSilent();
    clock.advance(STALE_MS - 1);
    await assert.rejects(query(PING, []), /timed out/);
    assert.equal(log.length, 0);
    clock.advance(1);
    await assert.rejects(query(PING, []), /timed out/);
    assert.match(log[0], /no answer to 2 call\(s\) in a row, the last answer 30 s ago/);
    assert.deepEqual(Array.from(await query(PING, [])), [{r: 1}]);
});

test("store silence: the database's own refusal is an answer: nothing is dropped", async (t) => {
    const pooler = await pretendPooler(() => ({refuse: "ark_live_only"}));
    t.after(pooler.stop);
    const log: string[] = [];
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 1, callTimeoutMs: WAIT, log: (l) => log.push(l)});
    t.after(close);
    for (let i = 0; i < STALE_CALLS + 3; i++) await assert.rejects(query(PING, []), /ark_live_only/);
    assert.deepEqual([log.length, pooler.state.logins], [0, 1]);
});

test("store silence: a pooler that answers nobody, not even a login: calls fail in time, and work again when it speaks", async (t) => {
    const pooler = await pretendPooler();
    t.after(pooler.stop);
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 2, callTimeoutMs: WAIT});
    t.after(close);
    await query(PING, []);
    pooler.state.ignoresNew = true;
    pooler.fallSilent();
    for (let i = 0; i < 2 * STALE_CALLS; i++) await assert.rejects(query(PING, []), /timed out/);
    pooler.speakAgain();
    let answered = 0;
    for (let i = 0; i < STALE_CALLS + 1 && !answered; i++) await query(PING, []).then(() => answered++, () => undefined);
    assert.equal(answered, 1);
});

test("store silence: a silent connection while new ones are refused fails its calls and nothing else (no error escapes)", async (t) => {
    const pooler = await pretendPooler();
    t.after(pooler.stop);
    const escaped: unknown[] = [];
    const note = (e: unknown) => void escaped.push(e);
    process.on("unhandledRejection", note);
    t.after(() => process.off("unhandledRejection", note));
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 1, callTimeoutMs: WAIT});
    t.after(close);
    await query(PING, []);
    pooler.fallSilent();
    pooler.refuseNew();
    for (let i = 0; i < STALE_CALLS + 1; i++) await assert.rejects(query(PING, []));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(escaped.map(String), []);
});

test("store silence: a live session stays through it: its next heartbeat goes over the new connections", async (t) => {
    const beats: number[] = [];
    let sessionId = "";
    const clock = new FakeClock();
    const pooler = await pretendPooler((sql) => {
        if (sql.includes("ark_live_start_v1")) {
            return {
                ok: true,
                animal: {id: ANIMAL, slug: "red-fox", species_profile_id: "sp-1", kind_species_profile_id: null, zone: "grassland", area: null, island: "wild", enclosure: null, slot: 4, slot_rank: 1, sex: "f", container: null, coat: "russet", label: "@fern", named: true},
                quota: {session_limit_s: 600, day_used_s: 120, day_limit_s: 1800}
            };
        }
        if (sql.includes("ark_live_heartbeat_v1")) {
            beats.push(clock.ms);
            return {ok: true, on: true, extended: 1, gone: [], live: [{session: sessionId, label: "@fern", named: true}]};
        }
        return {ok: true};
    });
    t.after(pooler.stop);
    const log: string[] = [];
    const {query, close} = pgQuery({url: pooler.url, tls: false, max: 4, callTimeoutMs: WAIT, now: clock.now, log: (l) => log.push(l)});
    t.after(close);
    const store = new PgStore(query);
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine: new FakeEngine(), now: clock.now, epochBase: clock.ms - 5000, homeOf: () => ({x: -10, z: -30, r: 40})});
    const player = new FakeLink();
    const id = room.connect(player);
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high"}));
    const ticket = await signTicket({user: USER, animal: ANIMAL, island: "wild", nonce: NONCE, exp: Math.floor(clock.ms / 1000) + 120}, TEST_KEY);
    await sendControl(room, id, player, ticket, {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.ok(player.last("control-ok"), JSON.stringify(player.texts));
    sessionId = room.sessionFor(ANIMAL)!.id;
    // Ten of the room's seconds are one call's time out, as in the live server.
    const pass = async (seconds: number) => {
        for (let i = 0; i < seconds; i++) {
            for (let tick = 0; tick < 10; tick++) {
                clock.advance(100);
                room.tick();
            }
            await new Promise((resolve) => setTimeout(resolve, WAIT / 10));
        }
    };
    await pass(12);
    const before = beats.length;
    assert.ok(before >= 1, "its heartbeats are answered");

    // Every connection it may have is open, and all of them fall silent.
    await Promise.all([0, 1, 2, 3].map(() => query(PING, [])));
    assert.equal(pooler.open(), 4);
    pooler.fallSilent();
    // Beside its heartbeats, the rooms ask for orders the whole time (one call at a time each).
    let asking = true;
    t.after(() => void (asking = false));
    const rooms = [0, 1].map(async () => {
        while (asking) {
            await query(PING, []).catch(() => undefined);
            await new Promise((resolve) => setTimeout(resolve, WAIT / 10));
        }
    });
    const silentFrom = clock.ms;
    while (beats.length === before && clock.ms - silentFrom < 60_000) await pass(1);
    assert.equal(log.length, 1, "the silent connections were dropped once");
    assert.ok(room.sessionFor(ANIMAL), `its heartbeat came through again after ${(clock.ms - silentFrom) / 1000} s, in time for its lock`);
    await pass(35);
    asking = false;
    await Promise.all(rooms);
    assert.ok(room.sessionFor(ANIMAL), "still live, long past the 30 s its lock lasts without a heartbeat");
    assert.equal(room.sessionCount(), 1);
    assert.ok(!pooler.seen.some((sql) => sql.includes("ark_live_end_v1")), "nothing ended it");
    assert.equal(player.closed, null);
});

test("store silence: the process gives up only after three minutes without one answered probe", () => {
    const tooLong = storeSilence();
    const at = 1_800_000_000_000;
    assert.equal(tooLong(true, at), false);
    assert.equal(tooLong(false, at + 30_000), false);
    assert.equal(tooLong(false, at + 30_000 + STORE_GIVE_UP_MS - 1), false);
    assert.equal(tooLong(true, at + 30_000 + STORE_GIVE_UP_MS), false, "one answer starts it again");
    assert.equal(tooLong(false, at + 60_000 + STORE_GIVE_UP_MS), false);
    assert.equal(tooLong(false, at + 60_000 + 2 * STORE_GIVE_UP_MS), true);
});
