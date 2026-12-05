/**
 * D8 STAGE 2 (app DECISIONS 647; coordinator 70): a free-living predator's live threat on a steered animal. The chase
 * (`npc-chase.ts`, the room's and the page's), the wire (protocol's `npc` act, engine-live's `/v1/threat` and
 * `/v1/npc-strike`), the room's ask once an Ark step, its chase to contact and the strike, and the HUD's words in the
 * Ark's 45 languages.
 */
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {HttpEngine} from "../../ark-control/engine-client";
import {homeRadius, NPC_THREAT_EVERY_MS, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {parseServerText, type StartPose} from "@/ark-control/protocol";
import {npcChaseOf, startNpcChase, stepNpcChase, type NpcThreat} from "@/ark-control/npc-chase";
import {abilitiesOf, SPRINT_BURST_S, type Abilities} from "@/ark-control/species";
import {strikeReach} from "@/ark-control/contact";
import type {AnimalFacts} from "@/ark-control/rules";
import type {IslandId} from "@/ark-control/islands";
import {HUD_WORDS} from "@/ark-scene/control/hud";
import {ANIMAL_PREY, FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_B} from "@/lib/ark-control-fixtures";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HUNTER = ID(77);

const threatAt = (from: {x: number; z: number}, over: Partial<NpcThreat> = {}): NpcThreat => ({hunterId: HUNTER, slug: "red-fox", style: "stalk", step: 4800, from, lead: 30, giveUp: 20, reach: {x: from.x, z: from.z, r: 400}, ...over});

test("the chase: at its sprint while its burst lasts, then its run, straight at the prey; contact at strike reach", () => {
    const fox = abilitiesOf("red-fox");
    const rabbit = abilitiesOf("european-rabbit");
    assert.ok(fox.sprint > fox.run && fox.run > 0, `${fox.sprint} ${fox.run}`);
    const c = startNpcChase(threatAt({x: 0, z: -200}, {giveUp: 120}), fox, {x: 0, z: 0});
    assert.ok(Math.abs(c.yaw) < 1e-9, "faces the prey (+z)");
    const prey = {x: 0, z: 0, mode: "ground" as const, D: rabbit.D};
    let t = 0;
    const speeds: number[] = [];
    for (; t < 120; t += 0.1) {
        const r = stepNpcChase(c, prey, 0.1);
        speeds.push(c.speed);
        if (r.kind === "contact") break;
        assert.equal(r.kind, "chasing");
    }
    assert.ok(Math.abs(speeds[0] - fox.sprint) < 1e-6, "its sprint first");
    assert.ok(Math.abs(speeds[Math.round(SPRINT_BURST_S / 0.1) + 2] - fox.run) < 1e-6, "its run once its burst is spent");
    assert.ok(Math.hypot(c.x, c.z) <= strikeReach(fox.D, rabbit.D) + 1e-9);
    // (The chase's numbers for the engine's escape odds: its start's gap, its speed, the prey's, its stamina.)
    assert.deepEqual(npcChaseOf(c, {speed: 4.256, stamina: 1.4}), {startLead: 30, hunterSpeed: Math.round(fox.run * 100) / 100, preySpeed: 4.26, preyStamina: 1});
});

test("the chase: it holds below what it can't follow (a tree, the air, the water); it gives up; out of its range is away", () => {
    const fox = abilitiesOf("red-fox");
    for (const mode of ["climb", "air", "swim"] as const) {
        const c = startNpcChase(threatAt({x: 0, z: -1}), fox, {x: 0, z: 0});
        assert.equal(stepNpcChase(c, {x: 0, z: 0, mode, D: 0.3}, 0.1).kind, "chasing", mode);
        assert.equal(c.speed, 0, `${mode}: it waits`);
        assert.deepEqual([c.x, c.z], [0, -1]);
    }
    const tired = startNpcChase(threatAt({x: 0, z: -300}, {giveUp: 1}), fox, {x: 0, z: 0});
    let end = "";
    for (let i = 0; i < 20 && !end; i++) {
        const r = stepNpcChase(tired, {x: 0, z: 0, mode: "ground", D: 0.3}, 0.1);
        if (r.kind !== "chasing") end = r.kind;
    }
    assert.equal(end, "gave_up");
    const far = startNpcChase(threatAt({x: 0, z: -10}, {reach: {x: 0, z: -10, r: 5}}), fox, {x: 0, z: 0});
    assert.equal(stepNpcChase(far, {x: 0, z: 0, mode: "ground", D: 0.3}, 0.1).kind, "away");
});

test("protocol: the npc act, its threat and its end, strict", () => {
    const threat = {t: "act", act: "npc", phase: "threat", hunterId: HUNTER, slug: "red-fox", style: "stalk", from: {x: 1, z: 2}, lead: 30, giveUp: 20, reach: {x: 1, z: 2, r: 400}};
    assert.deepEqual(parseServerText(JSON.stringify(threat)), threat);
    for (const bad of [{hunterId: "x"}, {slug: "Red Fox"}, {giveUp: 0}, {lead: -1}, {reach: {x: 1, z: 2, r: 0}}, {from: {x: 1}}, {phase: "start"}]) {
        assert.equal(parseServerText(JSON.stringify({...threat, ...bad})), null, JSON.stringify(bad));
    }
    const end = {t: "act", act: "npc", phase: "end", hunterId: HUNTER, end: "caught", actId: ID(9), at: 50.01};
    assert.deepEqual(parseServerText(JSON.stringify(end)), end);
    assert.deepEqual(parseServerText(JSON.stringify({t: "act", act: "npc", phase: "end", hunterId: HUNTER, end: "gave_up"})), {t: "act", act: "npc", phase: "end", hunterId: HUNTER, end: "gave_up"});
    assert.equal(parseServerText(JSON.stringify({...end, end: "eaten"})), null);
    assert.equal(parseServerText(JSON.stringify({...end, actId: "x"})), null);
});

test("engine-live client: the check's npcThreats; /v1/threat (one or none) and /v1/npc-strike, read strictly", async () => {
    const answers: Record<string, unknown> = {
        "/v1/session-check": {ok: true, until: 10, hunter: null, court: false, moves: [], move: "hop", slug: "european-rabbit", zone: "grassland", area: null, enclosure: null, npcThreats: true},
        "/v1/threat": {ok: true, threat: {hunterId: HUNTER, slug: "red-fox", style: "stalk", step: 4800, from: {x: 1, z: 2}, lead: 30, giveUp: 20, reach: {x: 1, z: 2, r: 400}}},
        "/v1/npc-strike": {ok: true, act: {id: ID(9), step: 4800, at: 50, t: 50.01, result: "caught", preyId: ID(102), hunterId: HUNTER}}
    };
    const seen: Array<{path: string; body: Record<string, unknown>}> = [];
    const fetcher = (async (url: string, init: RequestInit) => {
        const p = new URL(url).pathname;
        seen.push({path: p, body: JSON.parse(String(init.body)) as Record<string, unknown>});
        return new Response(JSON.stringify(answers[p]), {status: 200});
    }) as unknown as typeof fetch;
    const engine = new HttpEngine({url: "http://10.0.0.7:8790", keyBase64: Buffer.alloc(32, 7).toString("base64"), fetch: fetcher});
    const env = {requestId: ID(100), userId: ID(101), animalId: ID(102), island: "wild" as const};
    const check = await engine.sessionCheck({...env, minutes: 20});
    assert.ok(check.ok && check.npcThreats === true);
    const s = {...env, sessionId: ID(104), notAfter: Date.now() + 5000};
    const met = await engine.threat({...s, requestId: ID(103), seq: 1, pose: {x: 3, z: 4}});
    assert.ok(met.ok && met.threat?.hunterId === HUNTER && met.threat.giveUp === 20, JSON.stringify(met));
    assert.deepEqual(seen[1].body.pose, {x: 3, z: 4});
    answers["/v1/threat"] = {ok: true, threat: null};
    const none = await engine.threat({...s, requestId: ID(105), seq: 2, pose: {x: 3, z: 4}});
    assert.deepEqual(none, {ok: true, threat: null});
    const chase = {startLead: 30, hunterSpeed: 9, preySpeed: 6, preyStamina: 0.5};
    const struck = await engine.npcStrike({...s, requestId: ID(106), seq: 3, pose: {x: 3, z: 4}, hunterId: HUNTER, threatStep: 4800, chase});
    assert.ok(struck.ok && struck.act.hunterId === HUNTER && struck.act.result === "caught");
    assert.deepEqual([seen[3].path, seen[3].body.threatStep, seen[3].body.chase], ["/v1/npc-strike", 4800, chase]);
    answers["/v1/npc-strike"] = {ok: true, act: {id: ID(9), step: 1, at: 1, t: 1, result: "caught", preyId: null}};
    assert.equal((await engine.npcStrike({...s, requestId: ID(107), seq: 4, pose: {x: 3, z: 4}, hunterId: HUNTER, threatStep: 4800, chase})).ok, false, "no hunterId: not its shape");
    answers["/v1/threat"] = {ok: true, threat: {hunterId: HUNTER, slug: "red-fox", style: "stalk", step: 1, from: {x: 1, z: 2}, lead: 30, giveUp: 0, reach: {x: 1, z: 2, r: 4}}};
    assert.equal((await engine.threat({...s, requestId: ID(108), seq: 5, pose: {x: 3, z: 4}})).ok, false, "a chase with no time is not its shape");
});

// The room (the harness as `ark-control-room.test.ts`'s).
const HOMES: Record<string, {x: number; z: number}> = {grassland: {x: -10, z: -30}};
const homeOf = (facts: AnimalFacts, a: Abilities) => ({...(HOMES[facts.zone] ?? HOMES.grassland), r: homeRadius(a)});
const EPOCH_BASE = new FakeClock().ms - 5000;
const RABBIT_START: StartPose = {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"};

async function steered(island: IslandId = "wild", npcThreats = true, extra: Partial<RoomOptions> = {}) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine(store);
    store.addAnimal({id: ANIMAL_PREY, slug: "european-rabbit", zone: "grassland", area: null, island, enclosure: null, owners: [USER_B]});
    engine.check = {ok: true, until: 100.5, hunter: null, court: false, moves: [], ...(npcThreats ? {npcThreats: true as const} : {})};
    const room = new Room({island, terrain: new GridTerrain(island), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, ...extra});
    const link = new FakeLink();
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: room.island, tier: "high", client: "web", appVersion: "3.4.0"}));
    const minted = await store.mint(USER_B, ANIMAL_PREY, room.island, TEST_KEY);
    assert.ok(minted.ok, JSON.stringify(minted));
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", RABBIT_START);
    assert.ok(link.last("control-ok"), "steering");
    return {clock, store, engine, room, link};
}

async function tickFor(room: Room, clock: FakeClock, ms: number) {
    for (let t = 0; t < ms; t += 100) {
        clock.advance(100);
        room.tick();
        await settle(1);
    }
}

test("room: once an Ark step it asks; a predator met chases on the room's poses, strikes at contact at the threat's pose and step; caught ends control", async () => {
    const {clock, engine, room, link} = await steered();
    assert.equal(Math.round(NPC_THREAT_EVERY_MS / 10) * 10, 34_520);
    await tickFor(room, clock, NPC_THREAT_EVERY_MS - 500);
    assert.equal(engine.of("threat").length, 0, "not before a step");
    engine.threatened = () => ({ok: true, threat: {hunterId: HUNTER, slug: "red-fox", style: "stalk", step: 4800, from: {x: -10, z: -50}, lead: 20, giveUp: 20, reach: {x: -10, z: -50, r: 400}}});
    engine.npcStruck = (r) => ({ok: true, act: {id: ID(9), step: 4800, at: 50, t: 50.01, result: "caught", preyId: r.animalId, hunterId: r.hunterId}});
    await tickFor(room, clock, 1_000);
    const asked = engine.of("threat");
    assert.equal(asked.length, 1);
    assert.deepEqual(asked[0].pose, {x: -10, z: -30});
    const threat = link.acts("npc").find((m) => m.phase === "threat");
    assert.ok(threat && threat.hunterId === HUNTER && threat.slug === "red-fox", JSON.stringify(link.acts("npc")));
    // (20 m at a fox's pace: a few seconds to contact; the strike carries the threat's pose and step, and the chase.)
    await tickFor(room, clock, 6_000);
    const struck = engine.of("npc-strike");
    assert.equal(struck.length, 1);
    assert.deepEqual([struck[0].hunterId, struck[0].threatStep, struck[0].pose], [HUNTER, 4800, {x: -10, z: -30}]);
    const chase = struck[0].chase as {startLead: number; hunterSpeed: number; preyStamina: number};
    assert.equal(chase.startLead, 20);
    assert.ok(chase.hunterSpeed > 0 && chase.preyStamina > 0);
    const end = link.acts("npc").find((m) => m.phase === "end");
    assert.deepEqual(end && [end.end, end.actId], ["caught", ID(9)]);
    assert.equal(link.last("released")?.reason, "caught");
    assert.equal(room.counters.npcStrikes, 1);
});

test("room: a predator that gives up ends the chase with nothing put; the next ask waits a step; spared is lying_up", async () => {
    const {clock, engine, room, link} = await steered();
    engine.threatened = () => ({ok: true, threat: {hunterId: HUNTER, slug: "red-fox", style: "ambush", step: 4800, from: {x: -10, z: -330}, lead: 3, giveUp: 2, reach: {x: -10, z: -330, r: 400}}});
    await tickFor(room, clock, NPC_THREAT_EVERY_MS + 3_000);
    assert.equal(engine.of("npc-strike").length, 0);
    assert.equal(link.acts("npc").find((m) => m.phase === "end")?.end, "gave_up");
    await tickFor(room, clock, NPC_THREAT_EVERY_MS - 4_000);
    assert.equal(engine.of("threat").length, 1, "one ask a step");
    engine.threatened = () => ({ok: true, threat: {hunterId: HUNTER, slug: "red-fox", style: "stalk", step: 4801, from: {x: -10, z: -32}, lead: 2, giveUp: 20, reach: {x: -10, z: -32, r: 400}}});
    engine.npcStruck = (r) => ({ok: true, act: {id: ID(9), step: 4801, at: 50, t: 50.01, result: "spared", preyId: r.animalId, hunterId: r.hunterId}});
    await tickFor(room, clock, 3_000);
    assert.equal(engine.of("threat").length, 2);
    assert.equal(link.last("released")?.reason, "lying_up");
});

test("room: none asked without the check's npcThreats, nor on the town island", async () => {
    const on = await steered();
    await tickFor(on.room, on.clock, NPC_THREAT_EVERY_MS * 2 + 500);
    assert.equal(on.engine.of("threat").length, 2, "on: one a step, none met");
    assert.equal(on.link.acts("npc").length, 0);
    const off = await steered("wild", false);
    await tickFor(off.room, off.clock, NPC_THREAT_EVERY_MS + 500);
    assert.equal(off.engine.of("threat").length, 0);
    const town = await steered("town");
    await tickFor(town.room, town.clock, NPC_THREAT_EVERY_MS + 500);
    assert.equal(town.engine.of("threat").length, 0);
});

test("the words: English in the HUD; every one of the 45 bundles has the escape lines", () => {
    assert.deepEqual(HUD_WORDS.npc, {escaped: "You got away", wounded: "Hurt, but you got away"});
    const root = path.join(__dirname, "../data/locales");
    const bundles = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).map((f) => path.join(root, "ark", f))];
    assert.equal(bundles.length, 45);
    for (const file of bundles) {
        const st = (JSON.parse(readFileSync(file, "utf8")) as {ark: {steer: {npc: Record<string, string>; prompts: Record<string, string>}}}).ark.steer;
        assert.deepEqual(Object.keys(st.npc).sort(), ["escaped", "wounded"], file);
        for (const v of Object.values(st.npc)) assert.ok(v.trim().length > 1, file);
        if (!file.endsWith("en.json")) assert.notEqual(st.npc.escaped, HUD_WORDS.npc.escaped, `${file}: translated`);
        assert.ok(st.prompts.threat.includes("{name}"), file);
    }
});
