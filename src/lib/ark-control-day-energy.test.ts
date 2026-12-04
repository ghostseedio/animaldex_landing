/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 1): the steering panel's Energy said "not known". The control server
 * now sends its energy on control-ok (`lib/ark-day-energy.ts`: its sleep and its kind's activity on the island clock, the
 * engine's awake rule) when it knows its kind's activity; the page shows it where the scene has none. Absent: not known.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {parseServerText} from "@/ark-control/protocol";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import {arkDayEnergy, isArkEnergy} from "@/lib/ark-day-energy";
import {arkEnergyBar} from "@/lib/ark-animal-status";
import {withFed} from "@/ark-scene/control/index";
import {ANIMAL_FOX, FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, TEST_KEY, USER_A} from "@/lib/ark-control-fixtures";

const EPOCH_BASE = new FakeClock().ms - 5000;
const homeOf = (_f: AnimalFacts, a: Abilities) => ({x: -10, z: -30, r: homeRadius(a)});

async function controlOk(activityOf?: (slug: string) => string | null) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.addAnimal({id: ANIMAL_FOX, slug: "red-fox", zone: "grassland" as never, area: null, island: "wild", enclosure: null, owners: [USER_A]});
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine: new FakeEngine(store), now: clock.now, epochBase: EPOCH_BASE, homeOf, ...(activityOf ? {activityOf} : {})});
    const link = new FakeLink();
    const id = room.connect(link);
    link.room = room;
    link.clientId = id;
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.4.0"}));
    const minted = await store.mint(USER_A, ANIMAL_FOX, "wild", TEST_KEY);
    assert.ok(minted.ok);
    await sendControl(room, id, link, minted.ok ? minted.ticket : "", {x: -10, y: 0.5, z: -30, yaw: 0, mode: "ground"});
    return {ok: link.last("control-ok"), clock};
}

test("its energy over its day: awake by its kind's activity on the island clock", () => {
    const fox = {id: ANIMAL_FOX};
    // Noon and midnight (UTC: the island's offset is 0).
    const noon = Date.UTC(2026, 11, 4, 12) / 1000;
    const midnight = Date.UTC(2026, 11, 4, 0) / 1000;
    const day = arkDayEnergy(fox, "diurnal", noon)!;
    const night = arkDayEnergy(fox, "nocturnal", noon)!;
    assert.ok(day && night);
    assert.equal(day.awake, true, "diurnal at noon");
    assert.equal(night.awake, false, "nocturnal at noon");
    assert.equal(arkDayEnergy(fox, "nocturnal", midnight)!.awake, true);
    for (const e of [day, night]) assert.ok(isArkEnergy(e) && e.value >= 0.3 && e.value <= 1 && e.since <= noon, JSON.stringify(e));
    assert.equal(arkDayEnergy(fox, null, noon), null, "no activity: not known");
});

test("control-ok carries it when the server knows its kind's activity; the page decodes it; else absent", async () => {
    const known = await controlOk((slug) => (slug === "red-fox" ? "nocturnal" : null));
    assert.ok(known.ok, "control-ok");
    const energy = known.ok!.energy as {value: number; awake: boolean; since: number};
    assert.ok(isArkEnergy(energy), JSON.stringify(known.ok));
    assert.deepEqual(energy, arkDayEnergy({id: ANIMAL_FOX}, "nocturnal", known.clock.ms / 1000));
    const parsed = parseServerText(JSON.stringify(known.ok));
    assert.ok(parsed && parsed.t === "control-ok");
    assert.deepEqual(parsed.energy, energy);
    // A malformed one is dropped, the rest kept.
    const bad = parseServerText(JSON.stringify({...known.ok, energy: {value: 3, awake: true, since: 1}}));
    assert.ok(bad && bad.t === "control-ok" && !("energy" in bad));
    for (const none of [await controlOk(), await controlOk(() => null)]) {
        assert.ok(none.ok);
        assert.equal("energy" in none.ok!, false, "not known: absent");
    }
});

test("the panel: the server's Energy fills in only where the scene has none; Fed as before", () => {
    const server = arkEnergyBar({value: 0.62, awake: true, since: 100})!;
    assert.equal(server.state, "awake");
    const scene = {value: 0.9, tone: "good" as const, state: "asleep" as const};
    const fed = {value: 1, tone: "good" as const, state: "fed" as const};
    assert.deepEqual(withFed(null, null, server), {fed: null, health: null, energy: server, age: null});
    assert.equal(withFed({fed: null, health: null, energy: scene, age: null}, null, server)!.energy, scene, "the scene's own wins");
    assert.deepEqual(withFed({fed: null, health: null, energy: null, age: null}, fed, null), {fed, health: null, energy: null, age: null});
    const bars = {fed: null, health: null, energy: null, age: null};
    assert.equal(withFed(bars, null, null), bars, "nothing known: unchanged");
});
