/**
 * The act channel and the area of interest in the room (lane PC-LIVE-SERVER): PvP contact on the room's own poses
 * (old row 80) and its threat notice, a farm raid's pen attestation, Court consent with a controlled partner, the
 * engine request bucket, and outcomes, voids, narration, presence and `joined`/`left` reaching only the area of interest.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ACT_BURST, ACT_REFILL_MS, BEHAVIOUR_MOST, CONSENT_MS, homeRadius, OFFER_WALK_AWAY_M, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {abilitiesOf, type Abilities} from "@/ark-control/species";
import {decodeBinary, encodePose, parseClientText, type StartPose} from "@/ark-control/protocol";
import {behavioursOf, contestDisplayOf, courtDisplayOf} from "@/ark-control/behaviours";
import {CONTEST_LOSS} from "@/ark-control/meters";
import {MOUTH_SHARE, strikeReach} from "@/ark-control/contact";
import type {IslandId} from "@/ark-control/islands";
import type {AnimalFacts} from "@/ark-control/rules";
import {ACT_ID, FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";

const USER_C = "00000000-0000-4000-8000-00000000000c";
const FOX = "00000000-0000-4000-8000-0000000000f0";
const VIXEN = "00000000-0000-4000-8000-0000000000f2";
const RABBIT = "00000000-0000-4000-8000-0000000000e1";
const FAR_RABBIT = "00000000-0000-4000-8000-0000000000e2";

const HOME = {x: -10, z: -30};
const homeOf = (_facts: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});
const EPOCH_BASE = new FakeClock().ms - 5000;

class FarmTerrain extends GridTerrain {
    penOf(key: string): number | null {
        return key === "smallholding-0" ? 100 : super.penOf(key);
    }
}

/** The rabbits' kind (their species_profile_id, which M1's start answers): the fox has a link to it (`preyKinds`). */
const RABBIT_KIND = "00000000-0000-4000-8000-00000000ab01";

/** The test room, with PvP on (`pvp`: the acts here are what a room with the switch on does) unless `extra` says not. */
function world(extra: Partial<RoomOptions> = {}, island: IslandId = "wild") {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine(store);
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [RABBIT_KIND], dueFrom: 99, townKind: null}, court: true, moves: ["food_cache", "display"]};
    const add = (id: string, slug: string, owners: string[], kind: string | null = null) => store.addAnimal({id, slug, zone: "grassland", area: null, island, enclosure: null, owners, species_profile_id: kind});
    add(FOX, "red-fox", [USER_A]);
    add(VIXEN, "red-fox", [USER_B]);
    add(RABBIT, "european-rabbit", [USER_B], RABBIT_KIND);
    add(FAR_RABBIT, "european-rabbit", [USER_C], RABBIT_KIND);
    const room = new Room({island, terrain: new FarmTerrain(island), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: EPOCH_BASE, homeOf, pvp: true, ...extra});
    return {clock, store, engine, room};
}

function join(room: Room, tier = "high", view?: {x: number; z: number; r?: number}) {
    const link = new FakeLink();
    const id = room.connect(link);
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: room.island, tier, client: "web"}));
    if (view) room.message(id, JSON.stringify({t: "view", ...view}));
    return {id, link};
}

async function control(room: Room, store: MemoryStore, user: string, animal: string, start: StartPose, tier = "high") {
    const {id, link} = join(room, tier);
    const minted = await store.mint(user, animal, room.island, TEST_KEY);
    assert.ok(minted.ok, JSON.stringify(minted));
    // (The core's helper: it waits in real time for the room's answer, as Web Crypto finishes off the event loop.)
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", start);
    assert.ok(link.last("control-ok"), JSON.stringify(link.texts.slice(-2)));
    return {id, link, idx: link.last("control-ok")!.idx as number, sessionId: link.last("control-ok")!.sessionId as string};
}

const act = (room: Room, id: number, body: Record<string, unknown>) => room.message(id, JSON.stringify({t: "act", ...body}));

/** Tick for `ms` of the fake clock, letting the store's answers land between ticks as real time would (its heartbeats). */
async function tickFor(room: Room, clock: FakeClock, ms: number) {
    for (let t = 0; t < ms; t += 100) {
        clock.advance(100);
        room.tick();
        await settle(1);
    }
}

function snapshotIdx(link: FakeLink): number[][] {
    return link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d): d is Extract<ReturnType<typeof decodeBinary>, {type: "snapshot"}> => d?.type === "snapshot").map((d) => d.snapshot.entities.map((e) => e.idx));
}

/** A pose for a controlled animal, a little after the last (the clock moves on 100 ms). */
function poser(room: Room, clock: FakeClock, id: number) {
    let seq = 0;
    return (p: {x: number; z: number; y?: number; yaw?: number}) => {
        clock.advance(100);
        room.message(id, encodePose({seq: ++seq, t: clock.ms - EPOCH_BASE, x: p.x, y: p.y ?? 0.5, z: p.z, yaw: p.yaw ?? 0, pitch: 0, roll: 0, mode: "ground", clip: "walk", speed: 0.5, flags: 0}, 0.01));
    };
}

const FOX_D = abilitiesOf("red-fox").D;
const RABBIT_D = abilitiesOf("european-rabbit").D;
/** Where a rabbit is in the fox's reach: just ahead of its mouth (the fox at HOME, facing +z). */
const IN_REACH: StartPose = {x: HOME.x, y: 0.5, z: HOME.z + MOUTH_SHARE * FOX_D + strikeReach(FOX_D, RABBIT_D) * 0.6, yaw: Math.PI, mode: "ground"};
const FOX_START: StartPose = {x: HOME.x, y: 0.5, z: HOME.z, yaw: 0, mode: "ground"};

// MARK: PvP (old row 80)

test("PvP: in contact at the press, the prey's player is warned; held 0.3 s, the strike goes to engine-live as `pose` evidence", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_B, RABBIT, IN_REACH);
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 9, at: 12.5, t: 12.4, result: "caught", preyId: RABBIT}});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}});
    assert.deepEqual(rabbit.link.acts("threat"), [{t: "act", act: "threat", hunterIdx: fox.idx}], "the lock-on warns the prey's player");
    assert.equal(JSON.stringify(rabbit.link.acts("threat")).includes(USER_A), false, "the threat names nobody");
    // While held, the hunter can't act again.
    act(room, fox.id, {act: "move", seq: 2, move: "display"});
    assert.deepEqual(fox.link.acts("refusal"), [{t: "act", act: "refusal", seq: 2, code: "not_now"}]);
    await tickFor(room, clock, 200);
    assert.equal(engine.of("hunt").length, 0, "not before the hold");
    await tickFor(room, clock, 200);
    await settle(5);
    const [hunt] = engine.of("hunt");
    assert.ok(hunt, "held 0.3 s: asked");
    assert.equal(hunt.evidence, "pose");
    assert.deepEqual(hunt.target, {kind: "animal", id: RABBIT});
    assert.deepEqual(hunt.contact, {x: HOME.x, z: HOME.z, y: 0.5, at: clock.ms - 400}, "the hunter's pose at the press");
    assert.deepEqual(fox.link.acts("outcome")[0], {t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "caught", hunterIdx: fox.idx, preyIdx: rabbit.idx, preyId: RABBIT, at: 12.5, seq: 1});
    assert.equal(rabbit.link.acts("outcome")[0].seq, undefined, "the prey's player sees it without the hunter's seq");
    await settle(5);
    assert.equal(rabbit.link.last("released")?.reason, "caught");
});

test("PvP: off until ark-control has the player_pvp switch: a strike at a controlled animal is not_now, with no hold, no threat and no engine call", async () => {
    const {clock, store, engine, room} = world({pvp: false});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_B, RABBIT, IN_REACH);
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}});
    assert.deepEqual(fox.link.acts("refusal"), [{t: "act", act: "refusal", seq: 1, code: "not_now"}]);
    assert.equal(rabbit.link.acts("threat").length, 0, "no threat");
    act(room, fox.id, {act: "move", seq: 2, move: "display"});
    await settle(5);
    assert.equal(fox.link.acts("outcome").length, 1, "no hold: the next act goes straight on");
    await tickFor(room, clock, 500);
    assert.equal(engine.of("hunt").length, 0, "nothing reached engine-live");
});

test("PvP: only a hunter with a link to the prey's kind locks on (the session check's preyKinds); any other is not_here, with no threat", async () => {
    const {store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    // The vixen (a fox, the hunter's own kind) is not prey to it.
    const vixen = await control(room, store, USER_B, VIXEN, IN_REACH);
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: VIXEN}});
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_here"});
    assert.equal(vixen.link.acts("threat").length, 0);
    // A hunter with no live-prey link at all (`hunter: null`): never.
    engine.check = {ok: true, until: 100.5, hunter: null, court: true, moves: []};
    const fox2 = world();
    fox2.engine.check = engine.check;
    const owl = await control(fox2.room, fox2.store, USER_A, FOX, FOX_START);
    const prey = await control(fox2.room, fox2.store, USER_B, RABBIT, IN_REACH);
    act(fox2.room, owl.id, {act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}});
    assert.deepEqual(owl.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_here"});
    assert.equal(prey.link.acts("threat").length, 0);
    assert.equal(engine.of("hunt").length + fox2.engine.of("hunt").length, 0);
});

test("PvP: the press takes the engine request token, so threats are bounded as requests are (3 at once, then one per 5 s)", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_B, RABBIT, IN_REACH);
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 9, at: 12.5, t: 12.4, result: "missed", preyId: RABBIT}});
    for (let seq = 1; seq <= ACT_BURST; seq++) {
        act(room, fox.id, {act: "strike", seq, target: {kind: "animal", id: RABBIT}});
        await tickFor(room, clock, 400);
        await settle(5);
    }
    assert.equal(rabbit.link.acts("threat").length, ACT_BURST);
    assert.equal(engine.of("hunt").length, ACT_BURST, "each hold went to engine-live once, on the press's token");
    act(room, fox.id, {act: "strike", seq: ACT_BURST + 1, target: {kind: "animal", id: RABBIT}});
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: ACT_BURST + 1, code: "not_now"});
    assert.equal(rabbit.link.acts("threat").length, ACT_BURST, "no fourth threat");
    clock.advance(ACT_REFILL_MS);
    act(room, fox.id, {act: "strike", seq: ACT_BURST + 2, target: {kind: "animal", id: RABBIT}});
    assert.equal(rabbit.link.acts("threat").length, ACT_BURST + 1, "a token back after 5 s");
});

test("PvP: out of reach at the press is not_here, with no threat", async () => {
    const {store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_B, RABBIT, {...IN_REACH, z: IN_REACH.z + 1});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}});
    await settle(3);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_here"});
    assert.equal(rabbit.link.acts("threat").length, 0);
    assert.equal(engine.of("hunt").length, 0);
});

test("PvP: contact broken during the 0.3 s hold is not_here (fleeing beats it), and nothing reaches engine-live", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_B, RABBIT, IN_REACH);
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}});
    assert.equal(rabbit.link.acts("threat").length, 1);
    // The fox backs off 0.1 m every 100 ms: after 0.2 m its mouth is out of reach.
    const foxPose = poser(room, clock, fox.id);
    foxPose({x: HOME.x, z: HOME.z - 0.1});
    foxPose({x: HOME.x, z: HOME.z - 0.2});
    assert.equal(fox.link.binaries.map((b) => decodeBinary(b, 0.01)).filter((d) => d?.type === "correction").length, 0, "both poses accepted");
    room.tick();
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_here"});
    await tickFor(room, clock, 500);
    await settle(3);
    assert.equal(engine.of("hunt").length, 0, "nothing reached engine-live");
});

test("PvP: a prey released during the hold ends the hold not_here", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_B, RABBIT, IN_REACH);
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "animal", id: RABBIT}});
    room.message(rabbit.id, JSON.stringify({t: "release"}));
    await settle(3);
    await tickFor(room, clock, 100);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_here"});
    assert.equal(engine.of("hunt").length, 0);
});

// MARK: Farm raids

test("farm raid: on the town island, inside that farm's pen, the strike goes as `pen` evidence; elsewhere not_here", async () => {
    const {store, engine, room} = world({}, "town");
    const fox = await control(room, store, USER_A, FOX, {x: 17, y: 0.5, z: -45, yaw: 0, mode: "ground"});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "farm", container: "smallholding-9", speciesProfileId: RABBIT}});
    act(room, fox.id, {act: "strike", seq: 2, target: {kind: "farm", container: "smallholding-0", speciesProfileId: RABBIT}});
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal")[0], {t: "act", act: "refusal", seq: 1, code: "not_here"}, "a farm the terrain doesn't know");
    const [hunt] = engine.of("hunt");
    assert.equal(hunt.evidence, "pen");
    assert.deepEqual(hunt.target, {kind: "farm", container: "smallholding-0", speciesProfileId: RABBIT});
    const wild = world();
    const wildFox = await control(wild.room, wild.store, USER_A, FOX, {x: 17, y: 0.5, z: -45, yaw: 0, mode: "ground"});
    act(wild.room, wildFox.id, {act: "strike", seq: 1, target: {kind: "farm", container: "smallholding-0", speciesProfileId: RABBIT}});
    await settle(3);
    assert.deepEqual(wildFox.link.acts("refusal")[0], {t: "act", act: "refusal", seq: 1, code: "not_here"}, "no farm raids on the wild island");
    const outside = world({}, "town");
    const outFox = await control(outside.room, outside.store, USER_A, FOX, FOX_START);
    act(outside.room, outFox.id, {act: "strike", seq: 1, target: {kind: "farm", container: "smallholding-0", speciesProfileId: RABBIT}});
    await settle(3);
    assert.deepEqual(outFox.link.acts("refusal")[0], {t: "act", act: "refusal", seq: 1, code: "not_here"}, "outside the pen");
    assert.equal(wild.engine.of("hunt").length + outside.engine.of("hunt").length, 0);
});

// MARK: Court

test("Court: a controlled partner's player is sent the offer after engine-live's check; accepted, the bond is recorded with the consent", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const vixen = await control(room, store, USER_B, VIXEN, {...FOX_START, x: HOME.x + 1});
    engine.bonded = (r) => (r.mode === "check" ? {ok: true, offer: {partnerId: r.partnerId, decidesAt: 492}} : {ok: true, act: {id: ACT_ID, kind: "bond", decidesAt: 492}});
    act(room, fox.id, {act: "court", seq: 1, partnerId: VIXEN});
    await settle(5);
    assert.equal(engine.of("bond")[0].mode, "check");
    const offer = vixen.link.acts("court")[0];
    assert.ok(offer, "the offer reached the partner's player");
    assert.equal(offer.fromIdx, fox.idx);
    assert.equal(offer.expiresIn, CONSENT_MS / 1000);
    // Waiting for the answer, the courter can't act.
    act(room, fox.id, {act: "move", seq: 2, move: "display"});
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 2, code: "not_now"});
    // Only the partner's socket may answer.
    act(room, fox.id, {act: "consent", offerId: offer.offerId, accept: true});
    await settle(3);
    assert.equal(engine.of("bond").length, 1);
    clock.advance(4000);
    act(room, vixen.id, {act: "consent", offerId: offer.offerId, accept: true});
    await settle(5);
    const record = engine.of("bond")[1];
    assert.equal(record.mode, "record");
    assert.equal(record.partnerId, VIXEN);
    assert.equal(record.sessionId, fox.sessionId);
    assert.deepEqual(record.consent, {partnerSessionId: vixen.sessionId, acceptedAt: clock.ms});
    const outcome = {t: "act", act: "outcome", actId: ACT_ID, kind: "bond", result: "bond", hunterIdx: fox.idx, preyIdx: vixen.idx, preyId: VIXEN, at: 492, decidesAt: 492};
    assert.deepEqual(fox.link.acts("outcome").pop(), {...outcome, seq: 1});
    assert.deepEqual(vixen.link.acts("outcome").pop(), outcome);
    // A second answer to the same offer does nothing.
    act(room, vixen.id, {act: "consent", offerId: offer.offerId, accept: true});
    await settle(3);
    assert.equal(engine.of("bond").length, 2);
});

test("Court: declined, unanswered for 30 s, or the pair walking apart, the courter is told not_now; a refused check sends no offer", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const vixen = await control(room, store, USER_B, VIXEN, {...FOX_START, x: HOME.x + 1});
    engine.bonded = (r) => (r.mode === "check" ? {ok: true, offer: {partnerId: r.partnerId, decidesAt: 492}} : {ok: true, act: {id: ACT_ID, kind: "bond", decidesAt: 492}});
    act(room, fox.id, {act: "court", seq: 1, partnerId: VIXEN});
    await settle(5);
    act(room, vixen.id, {act: "consent", offerId: vixen.link.acts("court")[0].offerId, accept: false});
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_now"}, "declined");
    clock.advance(ACT_REFILL_MS);
    act(room, fox.id, {act: "court", seq: 2, partnerId: VIXEN});
    await settle(5);
    const late = vixen.link.acts("court")[1];
    await tickFor(room, clock, CONSENT_MS + 200);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 2, code: "not_now"}, "unanswered");
    act(room, vixen.id, {act: "consent", offerId: late.offerId, accept: true});
    await settle(3);
    assert.equal(engine.of("bond").filter((b) => b.mode === "record").length, 0, "an answer after the offer lapsed does nothing");
    act(room, fox.id, {act: "court", seq: 3, partnerId: VIXEN});
    await settle(5);
    assert.equal(vixen.link.acts("court").length, 3);
    // The vixen walks away (east, 0.12 m every 100 ms) until the pair is 10 m further apart than at the offer.
    const walk = poser(room, clock, vixen.id);
    let x = HOME.x + 1;
    const before = fox.link.acts("refusal").length;
    for (let i = 0; i < 120 && fox.link.acts("refusal").length === before; i++) {
        x += 0.12;
        walk({x, z: HOME.z});
        room.tick();
    }
    assert.ok(x - HOME.x - 1 > OFFER_WALK_AWAY_M - 0.2 && x - HOME.x - 1 < OFFER_WALK_AWAY_M + 0.5, `withdrawn after ${(x - HOME.x - 1).toFixed(2)} m`);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 3, code: "not_now"}, "walked away");
    // engine-live refusing the check: its code, and no offer.
    engine.bonded = () => ({ok: false, code: "not_here"});
    clock.advance(ACT_REFILL_MS * 3);
    act(room, fox.id, {act: "court", seq: 4, partnerId: VIXEN});
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 4, code: "not_here"});
    assert.equal(vixen.link.acts("court").length, 3);
});

// MARK: The engine request bucket

test("acts: at most 3 engine requests at once per session, then one more every 5 s (not_now, nothing sent)", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    for (let seq = 1; seq <= ACT_BURST + 1; seq++) {
        act(room, fox.id, {act: "move", seq, move: "display"});
        await settle(3);
    }
    assert.equal(engine.of("move").length, ACT_BURST);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: ACT_BURST + 1, code: "not_now"});
    clock.advance(ACT_REFILL_MS);
    act(room, fox.id, {act: "move", seq: 10, move: "display"});
    await settle(3);
    assert.equal(engine.of("move").length, ACT_BURST + 1);
});

// MARK: The area of interest

test("area: a watcher hears of a controlled animal only inside its view: joined, poses, outcomes, narration and presence; left when it goes", async () => {
    const {clock, store, engine, room} = world();
    store.presence.set(USER_A, {label: "@fern", named: true});
    const near = join(room, "high", {x: HOME.x, z: HOME.z, r: 50});
    const far = join(room, "high", {x: 40, z: 40, r: 30});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    assert.equal(near.link.last("joined")?.idx, fox.idx);
    assert.equal(near.link.last("joined")?.label, "@fern");
    assert.equal(far.link.all("joined").length, 0, "no label outside the area (decision 531)");
    await tickFor(room, clock, 300);
    assert.ok(snapshotIdx(near.link).every((list) => list.includes(fox.idx)) && snapshotIdx(near.link).length >= 3);
    assert.equal(snapshotIdx(far.link).length, 0, "no poses outside the area");
    act(room, fox.id, {act: "move", seq: 1, move: "food_cache"});
    act(room, fox.id, {act: "narrate", seq: 2, recipe: "groom"});
    await settle(5);
    assert.equal(near.link.acts("outcome").length, 1);
    assert.equal(near.link.acts("narrate").length, 1);
    assert.equal(far.link.acts("outcome").length + far.link.acts("narrate").length, 0);
    store.presence.set(USER_A, {label: "Voyager", named: false});
    await tickFor(room, clock, 10_100);
    await settle(5);
    assert.equal(near.link.last("presence")?.label, "Voyager");
    assert.equal(far.link.all("presence").length, 0);
    // The far watcher looks over: joined, then poses. It looks away again: left.
    room.message(far.id, JSON.stringify({t: "view", x: HOME.x + 5, z: HOME.z, r: 30}));
    await tickFor(room, clock, 100);
    assert.equal(far.link.last("joined")?.idx, fox.idx);
    assert.ok(snapshotIdx(far.link).pop()!.includes(fox.idx));
    room.message(far.id, JSON.stringify({t: "view", x: 40, z: 40, r: 30}));
    await tickFor(room, clock, 100);
    assert.equal(far.link.last("left")?.idx, fox.idx);
    // A void reaches the act's area only.
    room.relayVoid(ACT_ID, "hunter_fed");
    assert.equal(near.link.acts("void").length, 1);
    assert.equal(far.link.acts("void").length, 0);
    // An act this room never saw: placed by the event's own animal ids, else nobody.
    room.relayVoid("00000000-0000-4000-8000-0000000000ad", "late", {hunter: FOX});
    assert.equal(near.link.acts("void").length, 2);
    room.relayVoid("00000000-0000-4000-8000-0000000000ae", "late");
    assert.equal(near.link.acts("void").length + far.link.acts("void").length, 2);
    assert.equal(engine.of("move").length, 1);
});

// MARK: Behaviour acts (decision 550: the steered kind's own, from its data)

test("behaviour: the fox's own behaviours (behavioursOf) are relayed to the area like narration and put through M2's behaviour put with the RELEASE; nothing answers the press", async () => {
    const own = behavioursOf("red-fox").map((b) => b.id);
    assert.ok(own.includes("pounce") && own.includes("cache_food") && own.includes("groom_self"), `the fox's data: ${own.join(",")}`);
    const {clock, store, engine, room} = world({release: () => "26c8ccb6bba6"});
    const near = join(room, "high", {x: HOME.x, z: HOME.z, r: 30});
    const far = join(room, "high", {x: 40, z: 40, r: 10});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    await tickFor(room, clock, 100);
    act(room, fox.id, {act: "behaviour", seq: 1, behaviour: "pounce"});
    await settle(5);
    assert.deepEqual(near.link.acts("behaviour"), [{t: "act", act: "behaviour", idx: fox.idx, behaviour: "pounce"}]);
    assert.equal(far.link.acts("behaviour").length, 0, "the area only");
    assert.equal(fox.link.acts("behaviour").length + fox.link.acts("refusal").length, 0, "the actor plays it itself; no answer");
    assert.deepEqual(store.behaviours.map((b) => [b.kind, b.animalId, b.island, b.release]), [["pounce", FOX, "wild", "26c8ccb6bba6"]], "the actor and island from the lock");
    assert.equal(engine.calls.filter((c) => c.endpoint !== "session-check").length, 0, "no engine-live round trip");
    // The relay shares narration's one per 3 s; the put keeps M2's one of each id a minute.
    act(room, fox.id, {act: "behaviour", seq: 2, behaviour: "cache_food"});
    act(room, fox.id, {act: "narrate", seq: 3, recipe: "groom"});
    clock.advance(3000);
    act(room, fox.id, {act: "behaviour", seq: 4, behaviour: "pounce"});
    await settle(5);
    assert.deepEqual(near.link.acts("behaviour").map((m) => m.behaviour), ["pounce", "pounce"], "cache_food and the groom fell in pounce's 3 s");
    assert.equal(near.link.acts("narrate").length, 0);
    assert.deepEqual(store.behaviours.map((b) => b.kind), ["pounce", "cache_food"], "the second pounce inside its minute is not put");
    // (A minute on, its lock kept by the heartbeats: M2's put asks for a live lock.)
    await tickFor(room, clock, 60_000);
    act(room, fox.id, {act: "behaviour", seq: 5, behaviour: "pounce"});
    await settle(5);
    assert.deepEqual(store.behaviours.map((b) => b.kind), ["pounce", "cache_food", "pounce"]);
    assert.equal(fox.link.acts("refusal").length, 0);
    // A behaviour is never in flight: it goes on while an engine request is out.
    engine.hang = true;
    act(room, fox.id, {act: "move", seq: 6, move: "display"});
    clock.advance(3000);
    act(room, fox.id, {act: "behaviour", seq: 7, behaviour: "groom_self"});
    await settle(5);
    assert.equal(near.link.acts("behaviour").pop()?.behaviour, "groom_self");
    assert.equal(store.behaviours.pop()?.kind, "groom_self");
});

test("behaviour: Play (docs/ark/play.md) is one of a fox's own (canids play grown too): relayed to the area like the others, so watchers bring its playmate", async () => {
    assert.ok(behavioursOf("red-fox").some((b) => b.id === "play" && b.source === "play"));
    const {clock, store, room} = world({release: () => "26c8ccb6bba6"});
    const near = join(room, "high", {x: HOME.x, z: HOME.z, r: 30});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    await tickFor(room, clock, 100);
    act(room, fox.id, {act: "behaviour", seq: 1, behaviour: "play"});
    await settle(5);
    assert.deepEqual(near.link.acts("behaviour"), [{t: "act", act: "behaviour", idx: fox.idx, behaviour: "play"}]);
    assert.equal(fox.link.acts("refusal").length, 0);
});

test("behaviour: an id the steered kind does not have (538's old share, another kind's, a made-up one) is refused not_now, never relayed nor put", async () => {
    assert.ok(!behavioursOf("red-fox").some((b) => b.id === "dig_burrow"), "the rabbit's, not the fox's");
    const {clock, store, room} = world({release: () => "26c8ccb6bba6"});
    const near = join(room, "high", {x: HOME.x, z: HOME.z, r: 30});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    await tickFor(room, clock, 100);
    for (const [seq, behaviour] of [[1, "share"], [2, "dig_burrow"], [3, "defence.thump"], [4, "fly_to_the_moon"]] as const) {
        clock.advance(3100);
        act(room, fox.id, {act: "behaviour", seq, behaviour});
    }
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal").map((r) => [r.seq, r.code]), [[1, "not_now"], [2, "not_now"], [3, "not_now"], [4, "not_now"]]);
    assert.equal(near.link.acts("behaviour").length, 0);
    assert.equal(store.behaviours.length, 0);
    // The wire takes only M2's shape; anything else is not a message at all.
    assert.equal(parseClientText(JSON.stringify({t: "act", act: "behaviour", seq: 9, behaviour: "Pounce!"})), null);
    assert.equal(parseClientText(JSON.stringify({t: "act", act: "behaviour", seq: 9, behaviour: "x".repeat(65)})), null);
    assert.deepEqual(parseClientText(JSON.stringify({t: "act", act: "behaviour", seq: 9, behaviour: "defence.rear_threat"})), {t: "act", act: "behaviour", seq: 9, behaviour: "defence.rear_threat"});
});

test("behaviour: nothing recorded is not_now: no RELEASE yet, no behaviour put (M2 not applied), M2 refusing it (that press only), or a put that fails (then a minute of not_now without asking)", async () => {
    const noRelease = world();
    const a = await control(noRelease.room, noRelease.store, USER_A, FOX, FOX_START);
    act(noRelease.room, a.id, {act: "behaviour", seq: 1, behaviour: "pounce"});
    assert.deepEqual(a.link.acts("refusal"), [{t: "act", act: "refusal", seq: 1, code: "not_now"}]);
    assert.equal(noRelease.store.behaviours.length, 0);
    const noPut = world({release: () => "26c8ccb6bba6"});
    (noPut.store as {behaviour?: unknown}).behaviour = undefined;
    const b = await control(noPut.room, noPut.store, USER_A, FOX, FOX_START);
    act(noPut.room, b.id, {act: "behaviour", seq: 1, behaviour: "groom_self"});
    assert.deepEqual(b.link.acts("refusal"), [{t: "act", act: "refusal", seq: 1, code: "not_now"}]);
    // M2 answers not_now (its lock gone, the switch off): that press is refused, the next one asks again.
    const refusing = world({release: () => "26c8ccb6bba6"});
    let asked = 0;
    refusing.store.behaviour = async () => {
        asked++;
        return asked === 1 ? {ok: false, reason: "not_now"} : {ok: false, reason: "cooling_down"};
    };
    const r = await control(refusing.room, refusing.store, USER_A, FOX, FOX_START);
    act(refusing.room, r.id, {act: "behaviour", seq: 1, behaviour: "pounce"});
    await settle(5);
    act(refusing.room, r.id, {act: "behaviour", seq: 2, behaviour: "cache_food"});
    await settle(5);
    assert.equal(asked, 2, "a refusal is not a failure: no minute down");
    assert.deepEqual(r.link.acts("refusal").map((x) => [x.seq, x.code]), [[1, "not_now"]], "cooling_down is silent");
    const lines: string[] = [];
    const failing = world({release: () => "26c8ccb6bba6", log: (line) => lines.push(line)});
    let puts = 0;
    failing.store.behaviour = async () => {
        puts++;
        throw new Error("ark_live_behaviour_v1: function public.ark_live_behaviour_v1(uuid, text, text) does not exist");
    };
    const c = await control(failing.room, failing.store, USER_A, FOX, FOX_START);
    act(failing.room, c.id, {act: "behaviour", seq: 1, behaviour: "pounce"});
    await settle(5);
    assert.deepEqual(c.link.acts("refusal").map((x) => [x.seq, x.code]), [[1, "not_now"]]);
    act(failing.room, c.id, {act: "behaviour", seq: 2, behaviour: "cache_food"});
    await settle(5);
    assert.deepEqual(c.link.acts("refusal").map((x) => [x.seq, x.code]), [[1, "not_now"], [2, "not_now"]]);
    assert.equal(puts, 1, "not asked again inside the minute");
    assert.ok(lines.some((line) => line.startsWith("behaviour put")));
    failing.clock.advance(61_000);
    act(failing.room, c.id, {act: "behaviour", seq: 3, behaviour: "cache_food"});
    await settle(5);
    assert.equal(puts, 2, "asked again after it");
});

test("behaviour: a burst of 25 presses puts each of the kind's ids once a minute (M2's bound of BEHAVIOUR_MOST in all is never reached by a real kind)", async () => {
    assert.equal(BEHAVIOUR_MOST, 20);
    const {clock, store, room} = world({release: () => "26c8ccb6bba6"});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    let puts = 0;
    store.behaviour = async () => {
        puts++;
        return {ok: true};
    };
    const ids = behavioursOf("red-fox").map((b) => b.id);
    const many = Array.from({length: 25}, (_, i) => ids[i % ids.length]);
    let seq = 0;
    for (const id of many) {
        act(room, fox.id, {act: "behaviour", seq: ++seq, behaviour: id});
        clock.advance(500);
    }
    await settle(5);
    assert.equal(puts, ids.length, "one of each id a minute");
    assert.ok(puts <= BEHAVIOUR_MOST);
});

test("area: an outcome reaches a watcher near the prey but far from the hunter; a release tells only those who knew it", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rabbit = await control(room, store, USER_C, FAR_RABBIT, {x: HOME.x + 35, y: 0.5, z: HOME.z, yaw: 0, mode: "ground"});
    const byRabbit = join(room, "high", {x: HOME.x + 35, z: HOME.z, r: 10});
    const elsewhere = join(room, "high", {x: 40, z: 40, r: 10});
    await tickFor(room, clock, 100);
    assert.deepEqual(snapshotIdx(byRabbit.link).pop(), [rabbit.idx]);
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 1, at: 2, t: 2, result: "wounded", preyId: FAR_RABBIT}});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(5);
    assert.equal(byRabbit.link.acts("outcome").length, 1, "the prey is in its area");
    assert.equal(elsewhere.link.acts("outcome").length, 0);
    // (Both were told of the fox at their hello, before their views came, and told it left once their views came.)
    const leftBefore = byRabbit.link.all("left").length + elsewhere.link.all("left").length;
    room.message(fox.id, JSON.stringify({t: "release"}));
    await settle(5);
    assert.equal(byRabbit.link.all("left").length + elsewhere.link.all("left").length, leftBefore, "no second left: they no longer knew it");
    assert.ok(rabbit.link.all("left").some((l) => l.idx === fox.idx), "the rabbit's player (200 m round its own animal, 35 m off) knew the fox, and is told");
});

test("area: a hunter released while its strike is out: the act it reports reaches the sockets that knew it, not the island", async () => {
    const {clock, store, engine, room} = world();
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const near = join(room, "high", {x: FOX_START.x, z: FOX_START.z, r: 10});
    const elsewhere = join(room, "high", {x: 40, z: 40, r: 10});
    await tickFor(room, clock, 100);
    assert.deepEqual(snapshotIdx(near.link).pop(), [fox.idx]);
    engine.hang = true;
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 1, at: 2, t: 2, result: "missed", preyId: null}});
    act(room, fox.id, {act: "strike", seq: 1, target: {kind: "contact"}});
    await settle(3);
    room.message(fox.id, JSON.stringify({t: "release"}));
    await settle(5);
    assert.ok(near.link.all("left").some((l) => l.idx === fox.idx), "the near watcher is told it left");
    engine.hang = false;
    engine.flush();
    await settle(10);
    const outcome = {t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", result: "missed", hunterIdx: fox.idx, at: 2};
    assert.deepEqual(near.link.acts("outcome"), [outcome], "engine-live put it, so the sockets that knew the fox see it");
    assert.deepEqual(fox.link.acts("outcome"), [outcome], "the fox's old socket too, without seq");
    assert.equal(elsewhere.link.acts("outcome").length, 0, "a socket looking elsewhere never knew it");
    // Its idx is free again once the answer is in.
    const next = await control(room, store, USER_B, VIXEN, FOX_START);
    assert.equal(next.idx, fox.idx);
});

test("area: the byte meter's blind sockets see only their own animal; a capped watcher rate applies to watchers only", async () => {
    const {clock, store, room} = world({watcherHz: 5});
    const watcher = join(room, "high");
    assert.equal(watcher.link.last("welcome")?.rate, 5, "a watcher is told its capped rate");
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    await tickFor(room, clock, 1000);
    const watched = snapshotIdx(watcher.link).length;
    const own = snapshotIdx(fox.link).length;
    assert.ok(watched >= 4 && watched <= 6, `watcher at 5 Hz: ${watched}`);
    assert.ok(own >= 9 && own <= 11, `controller at its tier's 10 Hz: ${own}`);
    room.setWatching(watcher.id, false);
    assert.equal(watcher.link.last("left")?.idx, fox.idx);
    const before = snapshotIdx(watcher.link).length;
    await tickFor(room, clock, 500);
    assert.equal(snapshotIdx(watcher.link).length, before, "nothing to a blind watcher");
    assert.equal(room.controls(watcher.id), false);
    assert.equal(room.controls(fox.id), true);
    room.setWatching(fox.id, false);
    await tickFor(room, clock, 200);
    assert.deepEqual(snapshotIdx(fox.link).pop(), [fox.idx], "a blind controller still gets its own animal");
});

// MARK: Court's display (PC-FEEL, the owner 12-04: "COURT SHOWS THE COURTSHIP")

test("court display: its kind's courtship recipe (live-courts.ts), his part, at most 16 s; a kind with none, its call (no invented display)", () => {
    const peafowl = courtDisplayOf("indian-peafowl");
    assert.equal(peafowl.id, "strut_display");
    assert.ok(peafowl.steps.every((s) => s.clips.includes("display")), "a peacock's strut is his display");
    const deer = courtDisplayOf("red-deer");
    assert.equal(deer.id, "court_display");
    assert.deepEqual(deer.steps.map((s) => s.clips[0]), ["display", "dance", "call"], "a stag displays to her and roars");
    for (const d of [peafowl, deer]) {
        assert.ok(d.seconds > 0 && d.seconds <= 16, `${d.id} ${d.seconds} s`);
        assert.ok(d.steps.every((s) => !("role" in s) || !s.role || s.role === "a"), "his steps, never hers");
    }
    const fox = courtDisplayOf("red-fox");
    assert.deepEqual([fox.id, fox.seconds, fox.steps.map((s) => s.clips)], ["court_call", 2, [fox.clips]]);
    assert.ok(!behavioursOf("red-fox").some((b) => b.id === fox.id), "not one of its behaviour buttons: Court is its button");
});

test("court display: relayed to the area as it plays (narration's 3 s), never put and never refused; another kind's display still is", async () => {
    const {clock, store, room} = world({release: () => "26c8ccb6bba6"});
    const near = join(room, "high", {x: HOME.x, z: HOME.z, r: 30});
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    await tickFor(room, clock, 100);
    act(room, fox.id, {act: "behaviour", seq: 1, behaviour: "court_call"});
    act(room, fox.id, {act: "behaviour", seq: 2, behaviour: "court_call"});
    await settle(5);
    assert.deepEqual(near.link.acts("behaviour"), [{t: "act", act: "behaviour", idx: fox.idx, behaviour: "court_call"}], "once in its 3 s");
    assert.equal(fox.link.acts("behaviour").length + fox.link.acts("refusal").length, 0);
    assert.equal(store.behaviours.length, 0, "shown only: the courtship is the court act's");
    clock.advance(3100);
    act(room, fox.id, {act: "behaviour", seq: 3, behaviour: "strut_display"});
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal").map((r) => [r.seq, r.code]), [[3, "not_now"]], "a peacock's strut is not a fox's");
});

// MARK: Challenge (ARK-FOOD, app DECISIONS 614)

test("Challenge: only where the session check says its kind contests; engine-live decides; the loser pays stamina; both players and the area hear it; its display is relayed", async () => {
    const off = world();
    const fox0 = await control(off.room, off.store, USER_A, FOX, FOX_START);
    act(off.room, fox0.id, {act: "challenge", seq: 1, rivalId: VIXEN, femaleId: RABBIT});
    await settle(3);
    assert.deepEqual(fox0.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 1, code: "not_here"}, "no contest kind: not asked");
    assert.equal(off.engine.of("challenge").length, 0);

    const {store, engine, room} = world();
    engine.check = {...engine.check, contest: "rut"} as typeof engine.check;
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    const rival = await control(room, store, USER_B, VIXEN, {...FOX_START, x: HOME.x + 1});
    assert.equal(fox.link.last("control-ok")!.contest, "rut", "control-ok says its kind contests");
    const watcher = join(room, "high", {x: HOME.x, z: HOME.z});
    // Its display goes to the area at once (shown, never recorded), like Court's.
    act(room, fox.id, {act: "behaviour", seq: 1, behaviour: contestDisplayOf("red-fox").id});
    await settle(2);
    assert.ok(watcher.link.acts("behaviour").some((m) => m.behaviour === contestDisplayOf("red-fox").id && m.idx === fox.idx), "relayed");
    assert.equal(fox.link.acts("refusal").filter((m) => m.seq === 1).length, 0, "not refused");
    // Won: the steered rival pays.
    const before = room.sessionFor(VIXEN)!.meters.stamina;
    act(room, fox.id, {act: "challenge", seq: 2, rivalId: VIXEN, femaleId: RABBIT});
    await settle(5);
    const asked = engine.of("challenge")[0];
    assert.equal(asked.rivalId, VIXEN);
    assert.equal(asked.femaleId, RABBIT);
    assert.equal(asked.sessionId, fox.sessionId);
    const outcome = {t: "act", act: "outcome", actId: ACT_ID, kind: "challenge", result: "won", hunterIdx: fox.idx, preyId: VIXEN, preyIdx: rival.idx, femaleId: RABBIT, at: 491.9};
    assert.deepEqual(fox.link.acts("outcome").pop(), {...outcome, seq: 2});
    assert.deepEqual(rival.link.acts("outcome").pop(), outcome);
    assert.deepEqual(watcher.link.acts("outcome").pop(), outcome);
    assert.ok(Math.abs(room.sessionFor(VIXEN)!.meters.stamina - Math.max(before - CONTEST_LOSS, 0)) < 1e-9, "the beaten rival is spent a quarter");
    // Lost: the actor pays.
    engine.challenged = (r) => ({ok: true, act: {id: ACT_ID, kind: "challenge", result: "lost", rivalId: r.rivalId, femaleId: r.femaleId, step: 47222, at: 492}});
    const mine = room.sessionFor(FOX)!.meters.stamina;
    act(room, fox.id, {act: "challenge", seq: 3, rivalId: VIXEN, femaleId: RABBIT});
    await settle(5);
    assert.equal(fox.link.acts("outcome").pop()!.result, "lost");
    assert.ok(room.sessionFor(FOX)!.meters.stamina < mine);
    // A refusal from engine-live is the actor's; itself as its rival: not_here, not asked.
    engine.challenged = () => ({ok: false, code: "cooling_down"});
    act(room, fox.id, {act: "challenge", seq: 4, rivalId: VIXEN, femaleId: RABBIT});
    await settle(5);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 4, code: "cooling_down"});
    act(room, fox.id, {act: "challenge", seq: 5, rivalId: FOX, femaleId: RABBIT});
    await settle(3);
    assert.deepEqual(fox.link.acts("refusal").pop(), {t: "act", act: "refusal", seq: 5, code: "not_here"});
    assert.equal(engine.of("challenge").length, 3);
});

// MARK: BITE (app DECISIONS 639)

test("BITE: a female's bite goes to engine-live with the room's evidence (disc, or pose for a steered host in contact); the outcome reaches the host's player; a male is refused before engine-live", async () => {
    const {store, engine, room} = world();
    engine.check = {ok: true, until: 100.5, hunter: null, court: false, moves: [], bite: "female", hosts: [RABBIT_KIND]};
    const fox = await control(room, store, USER_A, FOX, FOX_START);
    assert.equal(fox.link.last("control-ok")!.bite, "female");
    assert.deepEqual(fox.link.last("control-ok")!.hosts, [RABBIT_KIND]);
    act(room, fox.id, {act: "bite", seq: 1, hostId: FAR_RABBIT});
    await settle(5);
    const [first] = engine.of("bite");
    assert.equal(first.evidence, "disc");
    assert.equal(first.hostId, FAR_RABBIT);
    assert.ok(first.contact && typeof (first.contact as {x: number}).x === "number");
    const out1 = fox.link.acts("outcome").at(-1)!;
    assert.deepEqual([out1.kind, out1.result, out1.preyId, out1.seq], ["bite", "bit", FAR_RABBIT, 1]);
    const rabbit = await control(room, store, USER_B, RABBIT, IN_REACH);
    act(room, fox.id, {act: "bite", seq: 2, hostId: RABBIT});
    await settle(5);
    assert.equal(engine.of("bite")[1].evidence, "pose", "a steered host in contact");
    const seen = rabbit.link.acts("outcome").at(-1)!;
    assert.deepEqual([seen.kind, seen.result, seen.preyIdx, seen.seq], ["bite", "bit", rabbit.idx, undefined], "the host's player sees it (no seq: not theirs)");

    const males = world();
    males.engine.check = {ok: true, until: 100.5, hunter: null, court: false, moves: [], bite: "male"};
    const male = await control(males.room, males.store, USER_A, FOX, FOX_START);
    assert.equal(male.link.last("control-ok")!.hosts, undefined);
    act(males.room, male.id, {act: "bite", seq: 1, hostId: FAR_RABBIT});
    await settle(5);
    assert.deepEqual(male.link.acts("refusal"), [{t: "act", act: "refusal", seq: 1, code: "not_here"}]);
    assert.equal(males.engine.of("bite").length, 0);
});
