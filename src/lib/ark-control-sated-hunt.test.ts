/**
 * PC-FEEL item 3 (owner, 2026-12-04: "if their animal has no hunger it won't eat but it can still hunt"): engine-live
 * answers a sated hunter's kill `caught` with `ate: false` (ARK-FOOD); ark-control relays it, the page says it leaves the
 * carcass. Hunt stays usable when not hungry, saying so, and a greyed Hunt always shows why; live Hunt has a target.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {parseServerText} from "@/ark-control/protocol";
import {LiveDriver} from "@/ark-scene/control/index";
import {HUD_WORDS} from "@/ark-scene/control/hud";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import type {Abilities} from "@/ark-control/species";
import type {AnimalFacts} from "@/ark-control/rules";
import {ACT_ID, FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";

const base = {t: "act", act: "outcome", actId: ACT_ID, kind: "hunt", hunterIdx: 1, at: 3};

test("sated hunt: the outcome carries ate:false on a catch only; the actor's line says it leaves the carcass, a plain catch as before", () => {
    const sated = parseServerText(JSON.stringify({...base, result: "caught", ate: false}));
    assert.ok(sated && sated.t === "act" && sated.act === "outcome" && sated.ate === false);
    assert.equal(parseServerText(JSON.stringify({...base, result: "missed", ate: false})), null, "only a catch is eaten or not");
    assert.equal(parseServerText(JSON.stringify({...base, result: "caught", ate: true})), null, "absent means it ate");
    const ate = parseServerText(JSON.stringify({...base, result: "caught"}));
    assert.ok(ate && ate.t === "act" && ate.act === "outcome" && ate.ate === undefined);
    assert.equal(LiveDriver.outcomeText(sated as never), HUD_WORDS.caughtSated);
    assert.equal(LiveDriver.outcomeText(ate as never), HUD_WORDS.hunt.caught);
});

test("sated hunt: ark-control relays engine-live's ate:false to the hunter; a catch it ate has none", async () => {
    const FOX = "00000000-0000-4000-8000-0000000000f0";
    const PREY = "00000000-0000-4000-8000-0000000000e1";
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    const engine = new FakeEngine(store);
    engine.check = {ok: true, until: 100.5, hunter: {preyKinds: [], dueFrom: 99, townKind: null}, court: true, moves: []};
    store.addAnimal({id: FOX, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [USER_A], species_profile_id: null});
    const homeOf = (_f: AnimalFacts, a: Abilities) => ({x: -10, z: -30, r: homeRadius(a)});
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: clock.ms - 5000, homeOf, pvp: true});
    const link = new FakeLink();
    const id = room.connect(link);
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web"}));
    const minted = await store.mint(USER_A, FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    engine.hunted = () => ({ok: true, act: {id: ACT_ID, step: 1, at: 1, t: 1, result: "caught", preyId: PREY, ate: false}});
    room.message(id, JSON.stringify({t: "act", act: "strike", seq: 1, target: {kind: "animal", id: PREY}}));
    await settle(5);
    assert.equal(link.acts("outcome").at(-1)?.ate, false);
    engine.hunted = () => ({ok: true, act: {id: "00000000-0000-4000-8000-00000000ac02", step: 2, at: 2, t: 2, result: "caught", preyId: PREY}});
    for (let t = 0; t < 6000; t += 100) {
        clock.advance(100);
        room.tick();
    }
    room.message(id, JSON.stringify({t: "act", act: "strike", seq: 2, target: {kind: "animal", id: PREY}}));
    await settle(5);
    assert.equal(link.acts("outcome").at(-1)?.seq, 2);
    assert.equal("ate" in link.acts("outcome").at(-1)!, false);
});

test("sated hunt: Hunt says why whenever it is greyed, says 'not hungry' when sated, and live Hunt has the scene's target", () => {
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    const live = read("ark-scene/control/index.ts");
    assert.match(live, /HUD_WORDS\.sated/);
    assert.match(live, /METER_FLAG\.HUNGRY/);
    // The button shows its reason in it, not only in a tooltip (touch has none).
    assert.match(read("ark-scene/control/hud.ts"), /arkButtonWhy/);
    // Live Hunt's target: before, `{}` (Hunt could never strike live).
    assert.match(read("ark-scene/control/scene-live.ts"), /strike: \(\) => scene\.liveStrike\?\.\(id\)/);
    assert.match(read("ark-scene/index.ts"), /liveStrike: \(id: string\) =>/);
    // The server sets HUNGRY: its Ark day is wired.
    assert.match(readFileSync(new URL("../../ark-control/server.mts", import.meta.url), "utf8"), /arkDay: \(ms\) => arkDayAt\(ms, voyageStart\)/);
});
