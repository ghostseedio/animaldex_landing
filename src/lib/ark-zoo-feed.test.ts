/**
 * ZOO FEEDING TIME (owner via coordinator 70, 2026-12-05: "the zoo keeper just continuously walks into the fence and no
 * visual food is thrown into the enclosure, so I can't see the animals eat"): the keeper at the hatch outside the fence,
 * at a walking pace; each resident's food by its diet, thrown in and landing inside, out of the shed and the pool; the
 * throws on the keeper's heave; eaten down to nothing in the feeding (`islands/town/zoo-feed.ts`).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {carersAt} from "@/ark-scene/humans/carers";
import {carerPosts} from "@/ark-scene/islands/town/carer-posts";
import {zooLayout} from "@/ark-scene/islands/town/areas";
import {corners, inPoly} from "@/ark-scene/islands/town/geom";
import type {TownPlace} from "@/ark-scene/islands/town/placement";
import {solidDistance, townSolids} from "@/ark-scene/islands/town/solids";
import {FEED_HOURS} from "@/ark-scene/islands/town/zoo-life";
import {feedItems, feedNow, feedStation, itemFlight, itemLeft, keeperOf, keeperSpot, keeperTimeline, lastFeedingEnd, MAX_ITEMS, regularGapHours, residentFood, THROW_RELEASE, THROW_SECONDS, visitOffsets, ZOO_FED_DUE, ZOO_HUNGRY_AFTER, zooFed, zooFedLevel, type FeedResident} from "@/ark-scene/islands/town/zoo-feed";
import {ZOO_TYPES, ZOO_ENCLOSURE_TYPES} from "@/ark-scene/islands/town/zoo-types";

const OPEN = ["aviaries-1", "big_cats-1", "small_mammals-1", "savanna_paddocks-1", "primate_house-1", "penguin_seal_pools-1", "bears_wolves-1", "reptile_house-1", "nocturnal_house-1"];
const flat = () => 0;

test("each resident's food by its diet: meat, fish, hay, browse, fruit, seed, insects", () => {
    const want: Array<[string, Parameters<typeof residentFood>[1], string]> = [
        ["african-lion", "big_cats", "meat"],
        ["plains-zebra", "savanna_paddocks", "hay"],
        ["giraffe", "savanna_paddocks", "browse"],
        ["chimpanzee", "primate_house", "fruit"],
        ["emperor-penguin", "penguin_seal_pools", "fish"],
        ["harbor-seal", "penguin_seal_pools", "fish"],
        ["nile-crocodile", "reptile_house", "fish"],
        ["scarlet-macaw", "aviaries", "seed"],
        ["meerkat", "small_mammals", "insects"],
        ["brown-bear", "bears_wolves", "meat"]
    ];
    for (const [slug, type, food] of want) assert.equal(residentFood(slug, type), food, slug);
});

test("the keeper stands outside the fence at the hatch, facing in; the food's middle inside it, out of the keepers' shed (the old station was in it)", () => {
    const {enclosures} = zooLayout(OPEN);
    const solids = townSolids(OPEN);
    let shedHid = 0;
    for (const e of enclosures) {
        if (e.shared) continue;
        const spot = keeperSpot(e);
        assert.ok(!inPoly(corners(e.slot.at), spot.stand.x, spot.stand.z), `${e.id}: the keeper outside the fence`);
        const station = feedStation(e);
        assert.ok(inPoly(e.mask, station.x, station.z), `${e.id}: the food inside`);
        // Facing it.
        const to = Math.atan2(station.x - spot.stand.x, station.z - spot.stand.z);
        assert.ok(Math.abs(Math.atan2(Math.sin(to - spot.yaw), Math.cos(to - spot.yaw))) < 1e-6, `${e.id}: facing in`);
        for (const o of solids.filter((x) => x.id === `zoo:${e.id}:shed` || x.id === `zoo:${e.id}:hatch`)) {
            assert.ok(solidDistance(o, station.x, station.z) > 0.3, `${e.id}: the food clear of its ${o.id}`);
            if (o.id.endsWith(":shed") && solidDistance(o, e.feeding.x, e.feeding.z) <= 0) shedHid++;
        }
    }
    assert.ok(shedHid > 0, "the old station lay inside a keepers' shed (the owner's no visible food)");
});

test("the pieces: one a resident (eight at most), inside the fence and out of the pool, in order: thrown, landed, eaten", () => {
    const {enclosures} = zooLayout(OPEN);
    for (const e of enclosures) {
        if (e.shared) continue;
        const residents: FeedResident[] = Array.from({length: 11}, (_, i) => ({id: `r${i}`, slug: e.type === "big_cats" ? "african-lion" : e.type === "penguin_seal_pools" ? "emperor-penguin" : "plains-zebra", length: 1.5}));
        const items = feedItems(e, residents, FEED_HOURS * 3600, e.id);
        assert.equal(items.length, MAX_ITEMS, e.id);
        assert.deepEqual(items.flatMap((i) => i.eaters).sort(), residents.map((r) => r.id).sort(), `${e.id}: every resident has a piece`);
        for (const item of items) {
            assert.ok(inPoly(e.mask, item.x, item.z), `${e.id} piece ${item.k} inside`);
            if (e.pool) assert.ok(!inPoly(e.pool, item.x, item.z), `${e.id} piece ${item.k} out of the pool`);
            assert.ok(item.throwAt < item.landAt && item.landAt < item.eatFrom && item.eatFrom < item.eatTo && item.eatTo <= FEED_HOURS * 3600, `${e.id} piece ${item.k} times`);
            assert.equal(itemLeft(item, item.eatFrom - 1), 1);
            assert.ok(itemLeft(item, (item.eatFrom + item.eatTo) / 2) > 0.4 && itemLeft(item, (item.eatFrom + item.eatTo) / 2) < 0.6);
            assert.equal(itemLeft(item, item.eatTo), 0);
            // Its flight: from the keeper's hands, over the fence, down onto the floor.
            const start = itemFlight(item, item.throwAt, 1.7, 0)!;
            assert.ok(Math.abs(start.y - 1.7) < 1e-9);
            const top = itemFlight(item, (item.throwAt + item.landAt) / 2, 1.7, 0)!;
            assert.ok(top.y > 2, `${e.id}: over the fence`);
            assert.equal(itemFlight(item, item.landAt, 1.7, 0), null);
        }
        // (The same plan for every viewer.)
        assert.deepEqual(feedItems(e, residents.slice().reverse(), FEED_HOURS * 3600, e.id), items);
    }
});

test("the keeper's feeding visit: walking in at a walk (seconds, not minutes), heaving each piece in as it is thrown, then back out and gone", () => {
    const {enclosures} = zooLayout(["big_cats-1"]);
    const e = enclosures[0];
    const kept = [0, 1, 2].map((i) => ({id: `lion${i}`, x: e.slot.at.x, z: e.slot.at.z, place: {area: "zoo", where: "enclosure", place: e.id, enclosure: e, range: 5, still: false} as TownPlace}));
    const [post] = carerPosts(kept, new Map());
    const [start, span, throws] = post.visits[0];
    assert.equal(throws, 3);
    assert.equal(span, FEED_HOURS);
    const t = keeperTimeline(3);
    assert.ok(t.walkTo < 5, `in in ${t.walkTo.toFixed(1)} s`);
    const at = (s: number, seconds = 50_000 + s) => carersAt([post], start + s / 3600, {x: 0, z: 0}, flat, [], seconds)[0];
    assert.equal(at(t.walkTo - 0.5)?.pose, "carry");
    const items = feedItems(e, kept.map((k) => ({id: k.id, slug: "african-lion", length: 2})), span * 3600, "k");
    for (const item of items) {
        const c = at(item.throwAt);
        assert.equal(c.pose, "chop", "heaving it in");
        // The people rig plays the chop at the shared clock plus the phase: each piece leaves at the heave's release.
        const u = ((((c.phase + 50_000 + item.throwAt) / THROW_SECONDS) % 1) + 1) % 1;
        assert.ok(Math.abs(u - THROW_RELEASE) < 1e-6, `piece ${item.k} let go at ${u.toFixed(3)} of the heave`);
        assert.ok(Math.hypot(c.x - post.x, c.z - post.z) < 1e-9, "at the hatch");
    }
    assert.equal(at(t.throwTo + 5)?.pose, "plant", "watching them eat");
    assert.equal(at(t.outTo + 1), undefined, "gone");
});

test("a section's keeper goes round its enclosures in turn, and the food comes with them", () => {
    const offsets = visitOffsets(["aviaries-3", "aviaries-1", "aviaries-2", "big_cats-1"]);
    assert.equal(keeperOf("aviaries-1"), keeperOf("aviaries-3"));
    assert.deepEqual(["aviaries-1", "aviaries-2", "aviaries-3"].map((id) => offsets.get(id)!.offset), [0, FEED_HOURS / 3, (2 * FEED_HOURS) / 3]);
    assert.deepEqual(offsets.get("big_cats-1"), {offset: 0, span: FEED_HOURS});
    const {enclosures} = zooLayout(["aviaries-1", "aviaries-2"]);
    const e = enclosures.find((x) => x.id === "aviaries-2")!;
    const birds = [{id: "b1", slug: "scarlet-macaw", length: 0.9}];
    const cache = new Map();
    const fed = {start: 8.5, end: 8.5 + FEED_HOURS};
    assert.equal(feedNow(e, fed, 8.5 + FEED_HOURS / 4, 3, offsets.get("aviaries-2")!.offset, birds, cache), null, "before its keeper comes");
    const now = feedNow(e, fed, 8.5 + FEED_HOURS / 2, 3, offsets.get("aviaries-2")!.offset, birds, cache)!;
    assert.equal(now.items[0].food, "seed");
    assert.ok(now.s > 0);
});

test("zoo_feeding_times: the table and the meal's numbers are the engine's (`ark-ecology/zoo-feeding.ts`, pinned the same there)", () => {
    assert.deepEqual(
        Object.fromEntries(ZOO_ENCLOSURE_TYPES.map((t) => [t, [ZOO_TYPES[t].feeding.join(","), ZOO_TYPES[t].weekly ? "weekly" : ""]])),
        {
            aviaries: ["8.5,12,15.5", ""],
            aquarium: ["13", ""],
            reptile_house: ["12", "weekly"],
            savanna_paddocks: ["9,15", ""],
            childrens_farm: ["10,16", ""],
            small_mammals: ["9.5,12.5,15.5", ""],
            primate_house: ["10,14", ""],
            hoofstock_paddocks: ["9.5,15", ""],
            nocturnal_house: ["15", ""],
            bears_wolves: ["16", ""],
            insect_house: ["12", ""],
            penguin_seal_pools: ["11,15", ""],
            big_cats: ["16", ""]
        }
    );
    assert.equal(FEED_HOURS, 0.5);
    assert.equal(ZOO_FED_DUE, 0.45);
    assert.equal(ZOO_HUNGRY_AFTER, 1.25);
    assert.equal(regularGapHours("aviaries", "day"), 17);
    assert.equal(regularGapHours("reptile_house", "day"), 168);
});

test("a resident's Fed: rises only as its piece is eaten, full at the feeding's end, falling to ZOO_FED_DUE at the next; a lion's fast day lower", () => {
    // Monday 2026-12-07, island hours since 1970.
    const monday = Date.UTC(2026, 11, 7) / 3_600_000;
    // Tuesday 16:10, its piece not touched yet: where Monday's 16:30 left it, 23 h 40 m on.
    const before = zooFed("big_cats", "day", monday + 24 + 16 + 10 / 60, {s: 600, eatFrom: 700, eatTo: 1300, left: 1})!;
    assert.ok(Math.abs(before.value - Math.round(zooFedLevel(23 + 40 / 60, 24) * 100) / 100) < 1e-9);
    assert.equal(before.eating, false);
    const half = zooFed("big_cats", "day", monday + 24 + 16.2, {s: 1000, eatFrom: 700, eatTo: 1300, left: 0.5})!;
    assert.ok(half.value > before.value && half.value < 1 && half.eating);
    assert.equal(zooFed("big_cats", "day", monday + 24 + 16.4, {s: 1400, eatFrom: 700, eatTo: 1300, left: 0})!.value, 1);
    assert.equal(lastFeedingEnd("big_cats", "day", monday + 24 + 17), monday + 24 + 16.5);
    // Monday 16:00 after Sunday's fast: 47.5 h since Saturday's meal: below the hunger line.
    const fasted = zooFed("big_cats", "day", monday + 16, null)!;
    assert.ok(fasted.value < 1 - ZOO_HUNGRY_AFTER * (1 - ZOO_FED_DUE), `${fasted.value}`);
});

test("a resident has a piece only at its own rhythm's feeding times (the engine's meals): a night resident none at the day round", () => {
    const {enclosures} = zooLayout(["nocturnal_house-1"]);
    const e = enclosures[0];
    const day = {id: "d", slug: "meerkat", length: 0.5, times: [15]};
    const night = {id: "n", slug: "meerkat", length: 0.5, times: [18.5]};
    const at15 = feedNow(e, {start: 15, end: 15.5}, 15.1, 3, 0, [day, night], new Map())!;
    assert.deepEqual(at15.items.flatMap((i) => i.eaters), ["d"]);
    const at185 = feedNow(e, {start: 18.5, end: 19}, 18.6, 3, 0, [day, night], new Map())!;
    assert.deepEqual(at185.items.flatMap((i) => i.eaters), ["n"]);
    assert.equal(feedNow(e, {start: 15, end: 15.5}, 15.1, 3, 0, [night], new Map()), null);
});
