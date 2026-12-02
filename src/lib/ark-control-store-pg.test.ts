import assert from "node:assert/strict";
import test from "node:test";
import postgres from "postgres";
import {Json, PgStore, pgArgs, readHeartbeat, readStart, type Param, type Query} from "../../ark-control/store-pg";
import {Room} from "@/ark-control/room";
import {abilitiesOf} from "@/ark-control/species";
import {signTicket} from "@/ark-control/ticket";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY} from "@/lib/ark-control-fixtures";

const USER = "00000000-0000-4000-8000-0000000000aa";
const ANIMAL = "00000000-0000-4000-8000-0000000000f0";
const NONCE = "00000000-0000-4000-8000-0000000000ee";

/** A fake pooler: the statements and parameters store-pg sends, and the rows M1's functions would answer. */
function fakeSql(answer: (text: string, params: Param[]) => unknown) {
    const calls: Array<{text: string; params: Param[]}> = [];
    const query: Query = async (text, params) => {
        calls.push({text, params});
        const r = answer(text, params);
        if (r instanceof Error) throw r;
        return [{r}];
    };
    return {query, calls};
}

const STARTED = {
    ok: true,
    animal: {id: ANIMAL, slug: "red-fox", species_profile_id: "sp-1", kind_species_profile_id: null, zone: "grassland", area: null, island: "wild", enclosure: null, slot: 4, slot_rank: 1, sex: "f", container: null, coat: "russet", label: "@fern", named: true},
    quota: {session_limit_s: 600, day_used_s: 120, day_limit_s: 1800}
};

test("store-pg: M1's start, heartbeat and end, with their parameters in order and typed for the pooler", async () => {
    const {query, calls} = fakeSql((text) => (text.includes("start") ? STARTED : text.includes("heartbeat") ? {ok: true, on: true, extended: 1, gone: [], live: []} : {ok: true}));
    const store = new PgStore(query);
    const started = await store.start({nonce: NONCE, sessionId: "00000000-0000-4000-8000-0000000000c5", userId: USER, animalId: ANIMAL, island: "wild", client: "web", appVersion: "3.4.0", move: null});
    assert.equal(calls[0].text, "select public.ark_live_start_v1($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text, $7::text, $8::text) as r");
    assert.deepEqual(calls[0].params, [NONCE, "00000000-0000-4000-8000-0000000000c5", USER, ANIMAL, "wild", "web", "3.4.0", null]);
    assert.ok(started.ok);
    assert.equal(started.ok && started.animal.label, "@fern", "presence comes with the start (decision 531)");
    assert.equal(started.ok && started.animal.named, true);
    assert.deepEqual(started.ok && started.quota, {session_limit_s: 600, day_used_s: 120, day_limit_s: 1800});
    await store.heartbeat([{session: "00000000-0000-4000-8000-0000000000c5", x: 1, z: 2, y: 0.5, mode: "ground", yaw: 0.5}]);
    assert.equal(calls[1].text, "select public.ark_live_heartbeat_v1($1::jsonb) as r");
    assert.ok(calls[1].params[0] instanceof Json, "jsonb goes as a value, never a pre-encoded string (it would arrive as a jsonb string)");
    assert.deepEqual((calls[1].params[0] as Json).value, [{session: "00000000-0000-4000-8000-0000000000c5", x: 1, z: 2, y: 0.5, mode: "ground", yaw: 0.5}]);
    await store.end("00000000-0000-4000-8000-0000000000c5", "player", {distance_m: 10, max_speed: 3, rejections: 0});
    assert.equal(calls[2].text, "select public.ark_live_end_v1($1::uuid, $2::text, $3::jsonb) as r");
    assert.deepEqual(calls[2].params.slice(0, 2), ["00000000-0000-4000-8000-0000000000c5", "player"]);
    assert.deepEqual((calls[2].params[2] as Json).value, {distance_m: 10, max_speed: 3, rejections: 0});
    assert.deepEqual(store.counters, {starts: 1, heartbeats: 1, ends: 1, behaviours: 0, failures: 0});
});

test("store-pg: the parameters as the postgres client gets them: a Json is the client's own jsonb parameter (sql.json), a plain string stays text", () => {
    // The real client's builder, with no database: postgres() connects only on a first query, and none is made.
    const sql = postgres("postgres://ark_live.nobody:none@127.0.0.1:9/none", {max: 1, prepare: false, fetch_types: false});
    const beats = [{session: "00000000-0000-4000-8000-0000000000c5", x: 1, z: 2, y: 0.5, mode: "ground", yaw: 0.5}];
    const args = pgArgs([new Json(beats), "player", '{"looks":"like json"}', 3, null, true], (value) => sql.json(value as never));
    const json = args[0] as {type?: unknown; value?: unknown};
    assert.equal(json.type, 3802, "jsonb's oid: the client serializes it once, from the value");
    assert.deepEqual(json.value, beats, "the value itself, never a pre-encoded string");
    assert.deepEqual(args.slice(1), ["player", '{"looks":"like json"}', 3, null, true], "everything else as it is: a string stays text");
    assert.deepEqual(pgArgs([new Json({a: 1}), "b"], (value) => ({wrapped: value})), [{wrapped: {a: 1}}, "b"]);
});

test("store-pg: M2's behaviour put, typed for the pooler; its answer read, a wrong shape or a missing function (M2 not applied) throws", async () => {
    // M2 answers its refusals as `code` (20270110110000 section 8); an older `reason` is read too.
    const {query, calls} = fakeSql(() => ({ok: false, code: "cooling_down"}));
    const store = new PgStore(query);
    assert.deepEqual(await store.behaviour("00000000-0000-4000-8000-0000000000c5", "pounce", "26c8ccb6bba6"), {ok: false, reason: "cooling_down"});
    assert.deepEqual(await new PgStore(fakeSql(() => ({ok: false, reason: "not_now"})).query).behaviour("00000000-0000-4000-8000-0000000000c5", "pounce", "r"), {ok: false, reason: "not_now"});
    assert.equal(calls[0].text, "select public.ark_live_behaviour_v1($1::uuid, $2::text, $3::text) as r");
    assert.deepEqual(calls[0].params, ["00000000-0000-4000-8000-0000000000c5", "pounce", "26c8ccb6bba6"]);
    assert.deepEqual(await new PgStore(fakeSql(() => ({ok: true, id: "x"})).query).behaviour("00000000-0000-4000-8000-0000000000c5", "defence.rear_threat", "r"), {ok: true});
    await assert.rejects(new PgStore(fakeSql(() => "yes").query).behaviour("00000000-0000-4000-8000-0000000000c5", "pounce", "r"), /not its shape/);
    await assert.rejects(new PgStore(fakeSql(() => new Error("function public.ark_live_behaviour_v1(uuid, text, text) does not exist")).query).behaviour("00000000-0000-4000-8000-0000000000c5", "pounce", "r"), /does not exist/);
});

test("store-pg: a start's refusals pass through; an unknown reason is 'off' (decision 541); a wrong shape or a failed call throws (the room refuses `store`)", async () => {
    assert.deepEqual(readStart({ok: false, reason: "daily_limit"}), {ok: false, reason: "daily_limit"});
    assert.deepEqual(readStart({ok: false, reason: "moved"}), {ok: false, reason: "moved"});
    const lines: string[] = [];
    assert.deepEqual(readStart({ok: false, reason: "a_new_one"}, (l) => lines.push(l)), {ok: false, reason: "off"});
    assert.deepEqual(readStart({ok: false, reason: "canary"}), {ok: false, reason: "off"}, "no 'canary' reaches the wire");
    assert.equal(lines.length, 1);
    assert.throws(() => readStart(null));
    assert.throws(() => readStart({ok: true, animal: {...STARTED.animal, island: "mars"}, quota: STARTED.quota}));
    assert.throws(() => readStart({ok: true, animal: {...STARTED.animal, label: undefined}, quota: STARTED.quota}), "a start without its presence label is not M1's");
    assert.throws(() => readStart({ok: true, animal: STARTED.animal, quota: {}}));
    const {query} = fakeSql(() => new Error("connection refused"));
    const store = new PgStore(query);
    await assert.rejects(store.start({nonce: NONCE, sessionId: NONCE, userId: USER, animalId: ANIMAL, island: "wild", client: null, appVersion: null, move: null}), /ark_live_start_v1: connection refused/);
    assert.equal(store.counters.failures, 1);
    assert.equal(await store.ping(), false);
});

test("store-pg: a heartbeat's gone and live lists, with labels; malformed rows are skipped, a malformed answer throws", () => {
    const r = readHeartbeat({ok: true, on: true, extended: 2, gone: [{session: "s1", animal: "a1", reason: "died"}, {session: 5}], live: [{session: "s2", label: "Voyager 4", named: false}, {session: "s3", label: 7, named: true}]});
    assert.deepEqual(r, {ok: true, on: true, extended: 2, gone: [{session: "s1", animal: "a1", reason: "died"}], live: [{session: "s2", label: "Voyager 4", named: false}]});
    assert.throws(() => readHeartbeat({ok: false, reason: "not_ark_live"}));
    assert.throws(() => readHeartbeat({ok: true, on: true}));
});

test("store-pg: the room names its controller through the store (decision 531): the start's label, then each heartbeat's", async () => {
    const clock = new FakeClock();
    let live: Array<{session: string; label: string; named: boolean}> = [];
    let sessionId = "";
    const {query} = fakeSql((text, params) => {
        if (text.includes("start")) {
            sessionId = params[1] as string;
            return {...STARTED, animal: {...STARTED.animal, label: "Voyager 12", named: false}};
        }
        if (text.includes("heartbeat")) return {ok: true, on: true, extended: 1, gone: [], live};
        return {ok: true};
    });
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store: new PgStore(query), engine: new FakeEngine(), now: clock.now, epochBase: clock.ms - 5000, homeOf: () => ({x: -10, z: -30, r: 40})});
    const watcher = new FakeLink();
    const w = room.connect(watcher);
    room.message(w, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high"}));
    const player = new FakeLink();
    const p = room.connect(player);
    room.message(p, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high"}));
    const ticket = await signTicket({user: USER, animal: ANIMAL, island: "wild", nonce: NONCE, exp: Math.floor(clock.ms / 1000) + 120}, TEST_KEY);
    await sendControl(room, p, player, ticket, {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    assert.ok(player.last("control-ok"), JSON.stringify(player.texts));
    assert.deepEqual(watcher.all("joined").map((m) => [m.label, m.named]), [["Voyager 12", false]]);
    // The person turns "Show my name" on: the next heartbeat names them, and the watcher is told.
    live = [{session: sessionId, label: "@fern", named: true}];
    for (let i = 0; i < 110; i++) {
        clock.advance(100);
        room.tick();
    }
    await settle(10);
    assert.deepEqual(watcher.all("presence").map((m) => [m.label, m.named]), [["@fern", true]]);
    assert.ok(!JSON.stringify(watcher.texts).includes(USER), "no user id reaches a viewer");
});

/**
 * The whole chain against a THROWAWAY local Postgres with M1, built by lane PC-DB-ALLOW's own harness world
 * (supabase/scripts/player-control-local-test.sh: its fake people U(n) and animals A(n), the vault key = TEST_KEY): the
 * database mints a ticket for a signed-in person, the room redeems it through this store LOGGED IN as ark_live, and the
 * controller's presence label (decision 531) reaches a watcher from the start and again from a heartbeat after the person
 * turns "Show my name" off. Run by the lane's scratchpad script with `ARK_CONTROL_TEST_PG_URL` (ark_live) and
 * `ARK_CONTROL_TEST_PG_ADMIN_URL` (that throwaway's superuser); skipped otherwise (CI has no database). Over M2's harness
 * world (supabase/scripts/player-acts-local-test.sh's setup, then M1, M2 and the hygiene) it also checks the facing
 * (lane PC-RESTS-READ): the lock's `pose_yaw` after a beat, and the rest the session's end keeps, through
 * `voyage_player_rests_v1` too. `ARK_CONTROL_TEST_PG_EXPECT_M2=1` makes M2's absence a failure.
 */
test("store-pg: live, M1 names the controller through the store (a throwaway Postgres; optional)", {skip: !process.env.ARK_CONTROL_TEST_PG_URL || !process.env.ARK_CONTROL_TEST_PG_ADMIN_URL}, async () => {
    const {pgQuery} = await import("../../ark-control/store-pg");
    const U1 = "00000000-0000-4000-8000-000000000101";
    const A1 = "00000000-0000-4000-8000-000000000201";
    const FACING = 1.234;
    const admin = postgres(process.env.ARK_CONTROL_TEST_PG_ADMIN_URL as string, {max: 1, prepare: false, onnotice: () => undefined});
    const live = pgQuery({url: process.env.ARK_CONTROL_TEST_PG_URL as string, tls: false, max: 2});
    try {
        assert.match(String((await admin.unsafe("select current_database() as d"))[0].d), /^pcontrol_scratch(_acts)?$/, "only ever the harnesses' throwaways (M1's, or M2's which adds M1)");
        // With M2 (lane PC-RESTS-READ) the lock keeps the facing and the session's end keeps the animal's rest (decision 554).
        const m2 = String((await admin.unsafe("select (to_regclass('public.voyage_player_rests') is not null)::text as m"))[0].m) === "true";
        if (process.env.ARK_CONTROL_TEST_PG_EXPECT_M2 === "1") assert.ok(m2, "M2 was expected in this throwaway");
        const store = new PgStore(live.query);
        assert.equal(await store.ping(), true);
        // The signed-in person mints a ticket through the real RPC (as PostgREST would run it: role authenticated, the claims).
        const ticket = await admin.begin(async (tx) => {
            await tx.unsafe("set local role authenticated");
            await tx.unsafe("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: U1, role: "authenticated"})]);
            const r = (await tx.unsafe("select public.voyage_control_ticket_v1($1::uuid) as r", [A1]))[0].r as {ok: boolean; ticket?: string; reason?: string};
            return r;
        });
        assert.ok(ticket.ok && ticket.ticket, JSON.stringify(ticket));
        let skew = 0;
        const logs: string[] = [];
        // engine-live's session check answers the animal's own facts (decision 548): here, the harness animal's row.
        const row = (await admin.unsafe("select public.voyage_model_slug(species_profile_id, kind_species_profile_id) as slug, zone, area, enclosure from public.voyage_animals where id = $1::uuid", [A1]))[0] as unknown as {slug: string; zone: string; area: string | null; enclosure: string | null};
        const engine = new FakeEngine();
        engine.factsOf = () => ({move: abilitiesOf(row.slug).move, slug: row.slug, zone: row.zone as never, area: row.area as never, enclosure: row.enclosure});
        const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: () => Date.now() + skew, epochBase: Date.now() - 5000, homeOf: () => ({x: -10, z: -30, r: 40}), log: (l) => logs.push(l)});
        const watcher = new FakeLink();
        const w = room.connect(watcher);
        room.message(w, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high"}));
        const player = new FakeLink();
        const p = room.connect(player);
        room.message(p, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
        room.message(p, JSON.stringify({t: "control", ticket: ticket.ticket, start: {x: -10, y: 0.5, z: -30, yaw: FACING, mode: "ground"}}));
        for (let i = 0; i < 100 && !player.last("control-ok") && !player.last("control-denied"); i++) await new Promise((r) => setTimeout(r, 20));
        const ok = player.last("control-ok");
        assert.ok(ok, JSON.stringify(player.texts));
        assert.deepEqual(watcher.all("joined").map((m) => [m.label, m.named]), [["@user1", true]], "an adult who never chose is named (decision 508)");
        // "Show my name" off: the next heartbeat carries the card's own 'Voyager 1', and the watcher is told.
        await admin.unsafe("insert into public.voyage_founder_prefs (user_id, show_name) values ($1::uuid, false) on conflict (user_id) do update set show_name = false", [U1]);
        skew += 10_500;
        room.tick();
        for (let i = 0; i < 100 && !watcher.last("presence"); i++) await new Promise((r) => setTimeout(r, 20));
        assert.deepEqual(watcher.all("presence").map((m) => [m.label, m.named]), [["Voyager 1", false]], logs.join("; "));
        assert.ok(!JSON.stringify(watcher.texts).includes(U1), "no user id reaches a viewer");
        if (m2) {
            const lock = (await admin.unsafe("select pose_x, pose_z, pose_yaw from public.voyage_control_locks where session_id = $1::uuid", [ok.sessionId as string]))[0] as unknown as {pose_x: number; pose_z: number; pose_yaw: number | null};
            assert.ok(lock, "the lock is there while steered");
            assert.ok(lock.pose_yaw !== null && Math.abs(Number(lock.pose_yaw) - FACING) < 1e-3, `M2's heartbeat keeps the beat's facing: ${JSON.stringify(lock)}`);
        }
        // Release: the session ends through the store with its reason.
        room.message(p, JSON.stringify({t: "release"}));
        for (let i = 0; i < 100 && !player.last("released"); i++) await new Promise((r) => setTimeout(r, 20));
        await new Promise((r) => setTimeout(r, 200));
        const ended = await admin.unsafe("select row_to_json(s)::text as j from public.voyage_control_sessions s where s.id = $1::uuid", [ok.sessionId as string]);
        assert.equal(ended.length, 1);
        assert.match(String(ended[0].j), /"player"/, String(ended[0].j));
        if (m2) {
            // The closing beat went before the end, so the rest is the exact kept pose, facing included; no user, no session.
            const rest = (await admin.unsafe("select row_to_json(r)::jsonb as j from public.voyage_player_rests r where r.animal_id = $1::uuid", [A1]))[0]?.j as Record<string, unknown> | undefined;
            assert.ok(rest, "M2's trigger kept a rest when the lock went");
            assert.ok(Math.abs(Number(rest.x) + 10) < 0.05 && Math.abs(Number(rest.z) + 30) < 0.05, JSON.stringify(rest));
            assert.ok(Math.abs(Number(rest.yaw) - FACING) < 1e-3, `the rest keeps the facing: ${JSON.stringify(rest)}`);
            assert.ok(!JSON.stringify(rest).includes(U1) && !JSON.stringify(rest).includes(ok.sessionId as string), "no user, no session");
            const read = await admin.begin(async (tx) => {
                await tx.unsafe("set local role service_role");
                return (await tx.unsafe("select public.voyage_player_rests_v1('first') as r"))[0].r as Record<string, {yaw?: number}>;
            });
            assert.ok(Math.abs(Number(read[A1]?.yaw) - FACING) < 1e-3, `the engine's read gives it back: ${JSON.stringify(read)}`);
        }
        assert.equal(store.counters.failures, 0);
    } finally {
        await live.close();
        await admin.end({timeout: 5});
    }
});
