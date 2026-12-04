/**
 * PC-FEEL item 2 (owner, 2026-12-04: "hunting costs stamina and what not"; the same rule as ARK-FOOD's engine strike gate,
 * coordinator 70): every strike, hit or miss, costs a leap's burst on the meters' own terms; below the exhausted line it
 * can't strike till it has rested. One rule (meters.ts) for the page and ark-control.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {canStrike, DRAIN_PER_S, freshMeters, payStrike, regenPerS, signals, stepMeters, STRIKE_MIN_STAMINA, type Meters} from "@/ark-control/meters";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import type {Abilities} from "@/ark-control/species";
import type {AnimalFacts} from "@/ark-control/rules";
import type {StartPose} from "@/ark-control/protocol";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";

test("hunt stamina: a strike costs a leap's burst (×(1+2(1−S)), twice in a distressing place); spent at the exhausted line", () => {
    const full = freshMeters();
    assert.equal(STRIKE_MIN_STAMINA, 0.35);
    assert.equal(signals({...full, stamina: STRIKE_MIN_STAMINA - 1e-6}, 0).exhausted, true, "the same line that stops running");
    assert.ok(Math.abs(full.stamina - payStrike(full, 1).stamina - DRAIN_PER_S.leap) < 1e-9);
    assert.ok(Math.abs(full.stamina - payStrike(full, 0).stamina - 3 * DRAIN_PER_S.leap) < 1e-9, "a poor place triples it");
    assert.ok(Math.abs(full.stamina - payStrike({...full, exposure: 0.7}, 1).stamina - 2 * DRAIN_PER_S.leap) < 1e-9);
    // From full at home: 11 strikes, then it must rest.
    let m: Meters = full;
    let strikes = 0;
    while (canStrike(m, 0)) {
        m = payStrike(m, 1);
        strikes++;
    }
    assert.equal(strikes, 11);
    assert.equal(canStrike({...full, lyingUntil: 5}, 4), false, "lying spent: no strike");
    // Resting brings it back: at S = 1, from 0.34 to the line in about a second and a half.
    let rest = {...m};
    let seconds = 0;
    while (!canStrike(rest, 0)) {
        rest = stepMeters(rest, {kind: "idle", s: 1, dt: 0.1, nowS: 0});
        seconds += 0.1;
    }
    assert.ok(seconds > 0 && seconds < (STRIKE_MIN_STAMINA - m.stamina) / regenPerS(0.3) + 0.2, `${seconds}`);
});

const FOX = "00000000-0000-4000-8000-0000000000f0";
const HOME = {x: -10, z: -30};
const START: StartPose = {x: HOME.x, y: 0.5, z: HOME.z, yaw: 0, mode: "ground"};

test("hunt stamina: ark-control pays each strike at the press and refuses a spent hunter cooling_down, nothing sent to engine-live", async () => {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine(store);
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [], dueFrom: 99, townKind: null}, court: true, moves: []};
    store.addAnimal({id: FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A], species_profile_id: null});
    const homeOf = (_f: AnimalFacts, a: Abilities) => ({...HOME, r: homeRadius(a)});
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: clock.ms - 5000, homeOf, pvp: true});
    const link = new FakeLink();
    const id = room.connect(link);
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web"}));
    const minted = await store.mint(USER_A, FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", START);
    const session = Array.from((room as unknown as {sessions: Map<string, {meters: Meters}>}).sessions.values())[0];
    engine.hunted = () => ({ok: true, act: {id: "00000000-0000-4000-8000-00000000ac01", step: 1, at: 1, t: 1, result: "missed", preyId: null}});
    const before = session.meters.stamina;
    room.message(id, JSON.stringify({t: "act", act: "strike", seq: 1, target: {kind: "contact"}}));
    await settle(5);
    assert.equal(engine.of("hunt").length, 1, "a rested hunter strikes");
    assert.ok(before - session.meters.stamina >= DRAIN_PER_S.leap - 1e-9, "paid, missed or not");
    session.meters = {...session.meters, stamina: STRIKE_MIN_STAMINA - 0.01};
    room.message(id, JSON.stringify({t: "act", act: "strike", seq: 2, target: {kind: "contact"}}));
    await settle(5);
    assert.deepEqual(link.acts("refusal").at(-1), {t: "act", act: "refusal", seq: 2, code: "cooling_down"});
    assert.equal(engine.of("hunt").length, 1, "spent: nothing asked");
});

test("hunt stamina: the page greys Hunt with why (spent, or nothing in reach) and practice refuses a spent hunt, from the same rule", () => {
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    const live = read("ark-scene/control/index.ts");
    assert.match(live, /STRIKE_MIN_STAMINA/);
    assert.match(live, /HUD_WORDS\.greyed\.spent/);
    assert.match(live, /HUD_WORDS\.greyed\.noPrey/);
    const practice = read("ark-practice/room.ts");
    assert.match(practice, /canStrike\(this\.meters/);
    assert.match(practice, /payStrike\(this\.meters/);
});
