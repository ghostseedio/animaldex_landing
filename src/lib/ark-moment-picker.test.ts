import assert from "node:assert/strict";
import test from "node:test";
import type {ArkAnimal, ArkSnapshot} from "@/ark-scene/types";
import {arkMomentLight, pickArkMoments, scoreArkMoments, type ArkMomentCandidate} from "@/lib/ark-clips/moment-picker";

/**
 * GROWTH item 1: the day's best Ark moments for short videos. Only filmable rows (the replay's kinds, nothing ahead of
 * now), ranked hunt > birth > courtship, big > speck, golden hour > night; the mix never repeats a species.
 */

const SPECIES = {zebra: "5bec1e50-0000-4000-8000-000000000001", lion: "5bec1e50-0000-4000-8000-000000000002", flea: "5bec1e50-0000-4000-8000-000000000003"};
const id = (n: number) => `0000feed-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

function aboard(n: number, name: string, slug: string, species: string): ArkAnimal {
    return {id: id(n), species_profile_id: species, name, scientific_name: null, model_slug: slug, zone: "grassland", arrived_at: "2026-11-01T00:00:00Z", brought_by: {label: "@someone", named: true}, mine: false, origin: "arrived", generation: 0, slot: n, slot_rank: 0, island: "wild", area: null};
}
function rowAnimal(n: number, name: string, slug: string, species: string, over: Record<string, unknown> = {}) {
    return {id: id(n), species_profile_id: species, name, model_slug: slug, zone: "grassland", island: "wild", area: null, enclosure: null, slot: n, slot_rank: 0, origin: "arrived", generation: 0, activity: "diurnal", sociality: null, arrived_at: "2026-11-01T00:00:00Z", status: "present", thrive: "ordinary", placeholder: false, ...over};
}
const zebra = (n: number, over: Record<string, unknown> = {}) => rowAnimal(n, "Plains Zebra", "plains-zebra", SPECIES.zebra, over);
const lion = (n: number, over: Record<string, unknown> = {}) => rowAnimal(n, "African Lion", "african-lion", SPECIES.lion, over);
const flea = (n: number, over: Record<string, unknown> = {}) => rowAnimal(n, "Common Water Flea", "common-water-flea", SPECIES.flea, {zone: "river_lake", ...over});
const row = (serial: number, kind: string, at: string, more: Record<string, unknown> = {}) => ({id: serial, kind, at, ark_day: 100, animal: null, other: null, parents: [], bringers: [{label: "@someone", named: true}], from_egg: false, clutch: null, phrase: null, source: null, thrive: null, species: "Plains Zebra", species_profile_id: SPECIES.zebra, ...more});

const snapshot: ArkSnapshot = {
    voyage: {slug: "first", name: "Ark", started_at: null},
    counts: {animals: 4, species: 3, founders: 1},
    zones: [],
    animals: [aboard(1, "Plains Zebra", "plains-zebra", SPECIES.zebra), aboard(2, "Plains Zebra", "plains-zebra", SPECIES.zebra), aboard(8, "African Lion", "african-lion", SPECIES.lion), aboard(40, "Common Water Flea", "common-water-flea", SPECIES.flea)],
    as_of: "2026-11-18T20:00:00Z",
    ark_day: 240
};
const NOW = Date.parse("2026-11-18T20:00:00Z");
const SINCE = NOW - 86_400_000;
const encounter = {t: Date.parse("2026-11-18T17:30:00Z") / 1000 - 30, step: 4, island: "wild", predator: {x: 10, z: 20}, prey: {x: 14, z: 26, r: 3}, d: 7.2};
const log = {
    events: [
        row(1, "arrival", "2026-11-01T00:00:00Z", {animal: zebra(3)}),
        // Golden hour (17:30 UTC = the island's 17:30): a lion's hunt with its chase.
        row(10, "meal", "2026-11-18T17:30:00Z", {animal: lion(8), other: zebra(4, {status: "eaten"}), phrase: "zebras", species: "African Lion", species_profile_id: SPECIES.lion, encounter}),
        // Noon: a zebra pair.
        row(11, "mated", "2026-11-18T12:00:00Z", {animal: zebra(1), other: zebra(2), parents: [id(1), id(2)]}),
        // Night: a lion pair (worth less at night).
        row(12, "mated", "2026-11-18T02:00:00Z", {animal: lion(8), other: lion(9), parents: [id(8), id(9)], species: "African Lion", species_profile_id: SPECIES.lion}),
        // A speck's courtship at golden hour still loses to the zebras at noon.
        row(13, "mated", "2026-11-18T17:00:00Z", {animal: flea(40), other: flea(41), parents: [id(40), id(41)], species: "Common Water Flea", species_profile_id: SPECIES.flea}),
        // Not filmable: a signature, a hungry row.
        row(14, "signature", "2026-11-18T17:10:00Z", {animal: lion(8), sig: {move: "display"}}),
        row(15, "hungry", "2026-11-18T17:11:00Z", {animal: zebra(1)}),
        // Too old for the day.
        row(16, "meal", "2026-11-16T17:30:00Z", {animal: lion(8), other: zebra(5, {status: "eaten"}), species: "African Lion", species_profile_id: SPECIES.lion}),
        // Ahead of now: never.
        row(17, "meal", "2026-11-18T21:00:00Z", {animal: lion(8), other: zebra(6, {status: "eaten"}), species: "African Lion", species_profile_id: SPECIES.lion})
    ]
};

test("the island's light from the hour (UTC)", () => {
    assert.equal(arkMomentLight(Date.parse("2026-11-18T17:30:00Z")), "golden");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T06:30:00Z")), "golden");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T12:00:00Z")), "day");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T18:30:00Z")), "dusk");
    assert.equal(arkMomentLight(Date.parse("2026-11-18T02:00:00Z")), "night");
});

test("only the day's filmable rows, the hunt first, a speck last", () => {
    const scored = scoreArkMoments(log, snapshot, {sinceMs: SINCE, now: NOW});
    assert.deepEqual(scored.map((c) => c.eventId), ["10", "11", "12", "13"]);
    const hunt = scored[0];
    assert.equal(hunt.type, "hunt");
    assert.equal(hunt.light, "golden");
    assert.equal(hunt.chase, true);
    assert.equal(hunt.other, "Plains Zebra");
    assert.ok(scored[3].why.some((line) => line.startsWith("size") && line.includes("-")), "a speck loses points for its size");
});

test("the mix: no species twice, at most two of a type, nothing under the floor", () => {
    const c = (eventId: string, type: ArkMomentCandidate["type"], species: string, score: number, other: string | null = null): ArkMomentCandidate => ({eventId, type, at: "2026-11-18T12:00:00Z", species, other, lengthM: 1, light: "day", aboard: 3, chase: false, score, why: []});
    const picks = pickArkMoments([
        c("1", "hunt", "Grey Heron", 90, "Guppy"),
        c("2", "hunt", "Grey Heron", 89, "Perch"),
        c("3", "hunt", "Pelican", 88, "Guppy"),
        c("4", "hunt", "Red Fox", 87, "Rabbit"),
        c("5", "hunt", "Hawk", 86, "Squirrel"),
        c("6", "birth", "Otter", 60),
        c("7", "courtship", "Otter", 55),
        c("8", "courtship", "Wolf", 20)
    ], 6);
    assert.deepEqual(picks.map((p) => p.eventId), ["1", "4", "6"]);
});

test("the words never read a bringer", () => {
    const scored = scoreArkMoments(log, snapshot, {sinceMs: SINCE, now: NOW});
    assert.ok(!JSON.stringify(scored).includes("@someone"));
});
