/**
 * PERF 12-18 (perf audit 12-17, B1 and B2): the two biggest freezes after the first frame, taken off the main thread or
 * cut into pieces, with the same results.
 *
 * - B1: the broods' nests placed in the places worker the mount keeps (`prebuild.ts` keepReadWorker) and handed to
 *   `placeAnimals` for that very list (`primePlacesFor`, several lists at once now); the brood layer asks again for the
 *   very same nests once their places are in (`LiveBroods` with a host `place` that answers null). And `attachOf`'s
 *   spacing (`spacedApart`), the same points kept as the loop it replaced.
 * - B2: the town's animals join in batches sized to a time budget (`runtime/town-join.ts`); the last is the whole read.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {placeAnimals, placesPrimedFor, primePlacesFor} from "@/ark-scene/placement";
import {spacedApart} from "@/ark-scene/map/points";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {LiveBroods, type BroodPlace, type BroodSink, type LiveBroodsHost} from "@/ark-scene/live-broods";
import {decodeArkBroods} from "@/lib/ark-broods";
import {rawBrood, rawBroodsRead} from "@/ark-scene/fixtures/broods";
import {firstTownJoin, nextTownJoin, TOWN_JOIN_BUDGET_MS, TOWN_JOIN_LEAST, TOWN_JOIN_MOST} from "@/ark-scene/runtime/town-join";
import {LiveDeaths, type DeathRecord, type DeathSpot} from "@/ark-scene/live-deaths";
import type {ActPose} from "@/ark-scene/acts";
import type {ArkAnimal} from "@/ark-scene/types";
import fixture from "@/ark-scene/fixtures/snapshot-v2.json";

// MARK: B1, attachOf's spacing

/** The loop `spacedApart` replaced, word for word (`map/points.ts` attachOf before PERF 12-18). */
function spacedBefore<P extends {y: number}>(candidates: readonly P[], gap: number, listed: (point: P) => {x: number; z: number}): P[] {
    const fitting: P[] = [];
    const near = new Map<string, Array<{x: number; y: number; z: number}>>();
    const cell = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
    for (const point of candidates) {
        const at = listed(point);
        const [cx, cz] = [Math.floor(at.x / 2), Math.floor(at.z / 2)];
        let clear = true;
        for (let dx = -1; dx <= 1 && clear; dx++) for (let dz = -1; dz <= 1 && clear; dz++) clear = (near.get(`${cx + dx},${cz + dz}`) ?? []).every((other) => Math.hypot(other.x - at.x, other.y - point.y, other.z - at.z) >= gap);
        if (!clear) continue;
        fitting.push(point);
        const key = cell(at.x, at.z);
        near.set(key, [...(near.get(key) ?? []), {x: at.x, y: point.y, z: at.z}]);
    }
    return fitting;
}

/** A seeded stream in [0, 1). */
function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
        return s / 2 ** 32;
    };
}

test("B1: attachOf's spacing keeps exactly the points the loop it replaced kept, in the same order", () => {
    type P = {id: number; x: number; y: number; z: number; lx: number; lz: number};
    for (const seed of [1, 2, 3, 4, 5, 6]) {
        const random = seeded(seed);
        const points: P[] = [];
        // Dense clusters (a rock's faces, a tree's leaves), spread points, both sides of zero, square edges and odd values.
        for (let c = 0; c < 40; c++) {
            const cx = (random() - 0.5) * 600;
            const cz = (random() - 0.5) * 600;
            const n = 1 + Math.floor(random() * 60);
            for (let i = 0; i < n; i++) {
                const x = cx + (random() - 0.5) * 6;
                const z = cz + (random() - 0.5) * 6;
                // (`listed` moves some, as a terrain fix's tombstones do: where the list takes it, not where it is.)
                const moved = random() < 0.1;
                points.push({id: points.length, x, y: random() * 4, z, lx: moved ? x + 1.3 : x, lz: moved ? z - 0.7 : z});
            }
        }
        points.push({id: -1, x: 2, y: 0, z: 2, lx: 2, lz: 2}, {id: -2, x: -0, y: 0, z: -0, lx: -0, lz: -0}, {id: -3, x: 1.999999, y: 0, z: 0, lx: 1.999999, lz: 0}, {id: -4, x: NaN, y: 0, z: 1, lx: NaN, lz: 1}, {id: -5, x: 1, y: NaN, z: 1, lx: 1, lz: 1}, {id: -6, x: 3e7, y: 0, z: -3e7, lx: 3e7, lz: -3e7});
        const at = (p: P) => ({x: p.lx, z: p.lz});
        for (const gap of [0.03, 0.2, 0.6, 1.2, 1.99, 2.5, 4.5]) {
            const before = spacedBefore(points, gap, at).map((p) => p.id);
            const now = spacedApart(points, gap, at).map((p) => p.id);
            assert.deepEqual(now, before, `seed ${seed}, gap ${gap}`);
        }
    }
});

// MARK: B1, the nests' places from the worker

/** A nest's stand-in as `LiveBroods.memberAnimal` makes it (rank 0), from an animal of the fixture (its home slot). */
function nestOf(animal: ArkAnimal, k: number): ArkAnimal {
    return {...animal, id: `nest:b100d000-0000-4000-8000-${k.toString(16).padStart(12, "0")}`, origin: "born", generation: 1, mine: false, brought_by: {label: "", named: false}, born_ark_day: 400} as ArkAnimal;
}

test("B1: nests placed in the worker and primed for that very list are the places the page works out, several lists at once", () => {
    const snapshot = decodeArkSnapshot(fixture)!;
    const nests = snapshot.animals.slice(0, 36).map(nestOf);
    const a = nests.slice(0, 12);
    const b = nests.slice(12, 24);
    const c = nests.slice(24);
    // The page's own places (the reference), each list on its own.
    const reference = [a, b, c].map((list) => Array.from(placeAnimals(list.map((n) => ({...n}))).entries()));
    // The worker's answers, across the thread boundary (a structured clone), primed together before any is taken.
    for (const list of [a, b, c]) primePlacesFor(list, new Map(structuredClone(Array.from(placeAnimals(structuredClone(list)).entries()))));
    assert.ok(placesPrimedFor(a) && placesPrimedFor(b) && placesPrimedFor(c), "each list's answer waits for it");
    assert.equal(placesPrimedFor([...a].reverse()), false, "another order is another list");
    // Taken in another order than primed: each its own, once.
    assert.deepEqual(Array.from(placeAnimals(c).entries()), reference[2]);
    assert.deepEqual(Array.from(placeAnimals(a).entries()), reference[0]);
    assert.deepEqual(Array.from(placeAnimals(b).entries()), reference[1]);
    assert.equal(placesPrimedFor(a) || placesPrimedFor(b) || placesPrimedFor(c), false, "each answer is taken once");
    // (A few at most wait: the oldest goes first.)
    const lists = Array.from({length: 6}, (_, i) => nests.slice(i, i + 3));
    for (const list of lists) primePlacesFor(list, new Map());
    assert.deepEqual(lists.map((list) => placesPrimedFor(list)), [false, false, true, true, true, true]);
    for (const list of lists.slice(2)) placeAnimals(list);
    assert.equal(lists.some((list) => placesPrimedFor(list)), false);
});

test("after B1: one stand-in's home (a carcass, a meal's prey, a death) from the worker, primed for [it], is the page's own", () => {
    const snapshot = decodeArkSnapshot(fixture)!;
    // (A stand-in is the record's animal by itself: `placeAll([animal], true)`, as `standInHome` asks it.)
    for (const animal of snapshot.animals.slice(40, 52)) {
        const one = [{...animal}];
        const reference = Array.from(placeAnimals(one.map((a) => ({...a}))).entries());
        primePlacesFor(one, new Map(structuredClone(Array.from(placeAnimals(structuredClone(one)).entries()))));
        assert.ok(placesPrimedFor(one));
        assert.deepEqual(Array.from(placeAnimals(one).entries()), reference, animal.model_slug);
        assert.equal(placesPrimedFor(one), false);
    }
});

test("after B1: a death whose home is being worked out aside (spotOf undefined) is asked again each step, then lies where it died", () => {
    const SPOT: DeathSpot = {x: 12, z: -4, base: 0.3, yaw: 1.1};
    const T = 1_700_000_000;
    const who = {id: "a", species_profile_id: "s", name: "Roadside Hawk", model_slug: "roadside-hawk", zone: "woodland", arrived_at: null, origin: "arrived", generation: 0, slot: 3, slot_rank: 0, activity: "diurnal", sociality: null, status: null} as unknown as DeathRecord["animal"];
    const run = (comingFor: number) => {
        let asked = 0;
        const acts = new Map<string, ActPose | null>();
        const deaths = new LiveDeaths<string>({
            spotOf: () => (++asked <= comingFor ? undefined : SPOT),
            ghost: (d) => d.key,
            drop: () => undefined,
            setAct: (g, pose) => acts.set(g, pose)
        });
        deaths.add([{key: "death:1", animal: who, t0: T}]);
        const shown: Array<ActPose | null> = [];
        for (const t of [T + 20, T + 21, T + 22, T + 40]) {
            acts.clear();
            deaths.step(t);
            shown.push(acts.get("death:1") ?? null);
        }
        return {asked, shown, spot: deaths.spot("death:1")};
    };
    const now = run(0);
    const later = run(2);
    assert.equal(now.asked, 1, "a place known at once is asked once, as before");
    assert.equal(later.asked, 3, "asked again while its home was coming, then no more");
    assert.deepEqual(later.shown.slice(0, 2), [null, null], "no body before its place is known");
    assert.deepEqual(later.shown.slice(2), now.shown.slice(2), "then the same body, posed the same");
    assert.deepEqual(later.spot, SPOT);
});

// MARK: B1, the brood layer waits for nests placed aside

const T0 = Date.UTC(2026, 10, 20, 10) / 1000;
const DAY = 470;
const PARENTS = [["0000feed-0000-4000-8000-000000000000", "0000feed-0000-4000-8000-000000000001"], ["0000feed-0000-4000-8000-000000000002", "0000feed-0000-4000-8000-000000000003"], ["0000feed-0000-4000-8000-000000000004", "0000feed-0000-4000-8000-000000000005"]];
const broodIds = ["b100d000-0000-4000-8000-00000000000a", "b100d000-0000-4000-8000-00000000000b", "b100d000-0000-4000-8000-00000000000c"];
const SLUGS = ["mallard", "grey-heron", "common-frog"];

function broodsWorld(answer: "sync" | "aside", plans: Record<string, string>) {
    type E = {id: string};
    /** Each ask of the host's `place`: the ids asked, and whether it answered. */
    const asks: Array<{ids: string[]; answered: boolean}> = [];
    let ready = false;
    const placeOf = (id: string): BroodPlace => ({x: 10 + id.length + id.charCodeAt(id.length - 1) % 7, z: 20, y: 0.5, top: 0.5, yaw: 0, water: false});
    const host: LiveBroodsHost<E> = {
        find: () => null,
        out: () => false,
        plan: (slug) => plans[slug] ?? null,
        place: (animals) => {
            const answered = answer === "sync" || ready;
            asks.push({ids: animals.map((a) => a.id), answered});
            return answered ? new Map(animals.map((a) => [a.id, placeOf(a.id)])) : null;
        },
        adultLength: () => 0.5,
        body: () => ({x: 0, z: 0, base: 0, yaw: 0, length: 0.5}),
        scheduleAt: () => ({x: 0, z: 0, y: 0, yaw: 0}),
        ground: () => 0,
        waterTop: () => 0,
        walk: () => 1,
        flies: () => false,
        setAct: () => undefined,
        busy: () => false,
        addMeals: () => undefined,
        catchAt: () => null,
        dropMeal: () => undefined,
        relayout: () => undefined
    };
    const layer = new LiveBroods<E>(host);
    /** What a frame drew: each nest's and egg's spot. */
    let drawn: string[] = [];
    const at = (kind: string, x: number, y: number, z: number) => void drawn.push(`${kind} ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
    const sink: BroodSink = {nest: (_look, x, y, z) => at("nest", x, y, z), egg: (_look, x, y, z) => at("egg", x, y, z), speck: () => undefined, nestling: () => undefined};
    const step = (epoch: number) => {
        drawn = [];
        layer.step(epoch, sink, null, Infinity);
        return drawn.slice().sort();
    };
    const read = (epoch: number) => decodeArkBroods(JSON.parse(JSON.stringify(rawBroodsRead(epoch, DAY, broodIds.map((id, i) => rawBrood({id, name: SLUGS[i], model_slug: SLUGS[i], parents: PARENTS[i], stage: "egg", count: 5, start: 5, zone: "wetland", care: "nest", hold: null, laid_ark_day: DAY - 10, stage_ark_day: DAY - 10, nest: {slot: 10 + i, slot_rank: 0}}))))));
    return {layer, asks, step, read, answerIn: () => void (ready = true)};
}

test("B1: nests whose places are worked out aside wait unplaced, then are asked again as the very same list and drawn where the scene would draw them", () => {
    // (The frog's model not in yet: its brood waits, as before, and is not in the first list.)
    const plans: Record<string, string> = {mallard: "bird", "grey-heron": "bird"};
    const first = [`nest:${broodIds[0]}`, `nest:${broodIds[1]}`];
    const sync = broodsWorld("sync", plans);
    sync.layer.set(sync.read(T0), T0);
    const aside = broodsWorld("aside", plans);
    aside.layer.set(aside.read(T0), T0);
    assert.deepEqual(aside.asks, [{ids: first, answered: false}], "asked once, the same list as the scene's own");
    assert.deepEqual(aside.step(T0 + 0.5), [], "nothing of them is drawn before their places are in");
    aside.step(T0 + 0.6);
    aside.step(T0 + 1.5);
    assert.ok(aside.asks.length <= 2 && aside.asks.every((ask) => !ask.answered && ask.ids.join() === first.join()), "asked again at most at the layer's next try, the same list");
    // The frog's model comes in meanwhile: its nest waits for the next try; the list asked stays the one being worked out.
    plans["common-frog"] = "frog";
    aside.answerIn();
    const before = aside.asks.length;
    aside.layer.placeSoon();
    aside.step(T0 + 1.6);
    assert.deepEqual(aside.asks.slice(before), [{ids: first, answered: true}], "told the places are in: the same nests in the same order at the next frame");
    // The frog's at the layer's next try (two seconds on), alone, as a nest whose model came in late always was.
    aside.step(T0 + 3.7);
    assert.deepEqual(aside.asks[aside.asks.length - 1], {ids: [`nest:${broodIds[2]}`], answered: true});
    sync.step(T0 + 3.7);
    assert.deepEqual(sync.asks.map((ask) => ask.ids), [first, [`nest:${broodIds[2]}`]], "the scene answering at once asks the same lists");
    // Drawn where the scene answering at once draws them.
    const drawnAside = aside.step(T0 + 30);
    assert.ok(drawnAside.length > 0, "the nests are drawn");
    assert.deepEqual(drawnAside, sync.step(T0 + 30));
});

test("B1: without being told, the waiting nests are asked again at the layer's next try; a read meanwhile asks the waiting list as it was", () => {
    const plans: Record<string, string> = {mallard: "bird", "grey-heron": "bird", "common-frog": "frog"};
    const all = broodIds.map((id) => `nest:${id}`);
    const aside = broodsWorld("aside", plans);
    aside.layer.set(aside.read(T0), T0);
    aside.step(T0 + 1);
    // A new read before the answer: the same three nests, asked again as they were.
    aside.layer.set(aside.read(T0 + 1.5), T0 + 1.5);
    assert.ok(aside.asks.every((ask) => !ask.answered && ask.ids.join() === all.join()));
    aside.answerIn();
    aside.step(T0 + 4);
    assert.deepEqual(aside.asks[aside.asks.length - 1], {ids: all, answered: true});
    const sync = broodsWorld("sync", plans);
    sync.layer.set(sync.read(T0), T0);
    const drawn = aside.step(T0 + 30);
    assert.ok(drawn.length > 0);
    assert.deepEqual(drawn, sync.step(T0 + 30));
});

// MARK: B2, the town's join

test("B2: the town's batches: 450 while joining is cheap, fewer when the town's world is in, within the bounds; the last is everyone", () => {
    assert.equal(firstTownJoin(false), TOWN_JOIN_MOST);
    assert.equal(firstTownJoin(true), TOWN_JOIN_LEAST);
    // At the budget's pace or faster: the most; slower: as many as the budget holds at that pace, never fewer than the least.
    assert.equal(nextTownJoin(450, 90), TOWN_JOIN_MOST);
    assert.equal(nextTownJoin(450, TOWN_JOIN_BUDGET_MS), TOWN_JOIN_MOST);
    assert.equal(nextTownJoin(450, TOWN_JOIN_BUDGET_MS * 2), 225);
    assert.equal(nextTownJoin(120, 800), TOWN_JOIN_LEAST);
    assert.equal(nextTownJoin(120, 100), 180);
    // The town's world came in since the last batch: its pace says nothing; the least.
    assert.equal(nextTownJoin(450, 60, true), TOWN_JOIN_LEAST);
    // Nonsense timings: the most, as before.
    for (const ms of [0, -1, NaN, Infinity]) assert.equal(nextTownJoin(200, ms), TOWN_JOIN_MOST);
    // A join of 1,360 animals at ~3 ms a joiner (the audit's 0.83 s for 450): batches within the least and the most, ascending
    // to everyone; the slowest batch near the budget's reach rather than 0.8 s.
    const total = 1360;
    const counts: number[] = [];
    let joined = 0;
    let batch = 0;
    let ms = 0;
    let slowest = 0;
    while (joined < total) {
        batch = batch ? nextTownJoin(batch, ms) : firstTownJoin(true);
        assert.ok(batch >= TOWN_JOIN_LEAST && batch <= TOWN_JOIN_MOST);
        joined = Math.min(joined + batch, total);
        counts.push(joined);
        ms = 40 + 3 * batch;
        slowest = Math.max(slowest, ms);
    }
    assert.equal(counts[counts.length - 1], total);
    assert.ok(counts.every((n, i) => i === 0 || n > counts[i - 1]));
    assert.ok(slowest <= 40 + 3 * TOWN_JOIN_LEAST, `slowest batch ${slowest} ms`);
});
