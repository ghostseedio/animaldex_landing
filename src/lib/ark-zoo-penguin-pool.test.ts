/**
 * ZOO-PENGUINS (2026-12-01): the penguin exhibit's own layout (`islands/town/penguin-pool.ts`): one module read by the
 * drawing, the solids/colliders and the spots, so what is drawn is what bodies meet. Its water is sunk into the plot's
 * slope (its own level, `raisedPoolLevel`), its floor shelves up a beach on its land side, its rocks stand round it and in
 * it, and its residents are both ashore (beach, burrows, nest boxes) and on the water.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import test from "node:test";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkIslandSnapshot} from "@/lib/ark-islands";
import {zooLayout} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {raisedPoolLevel} from "@/ark-scene/islands/town/raised-pool";
import {placeTownAnimals} from "@/ark-scene/islands/town/placement";
import {isPenguinPool, penguinFloorAt, penguinPool, PENGUIN_POOL_DEPTH} from "@/ark-scene/islands/town/penguin-pool";
import {toLocal} from "@/ark-scene/islands/town/geom";

const ALL = townPlan().zoo.slots.map((s) => s.id);
const pools = zooLayout(ALL).enclosures.filter((e) => !e.shared && isPenguinPool(e));

test("the penguin exhibit: a sunk pool with a floor, a beach into it, rockwork round it and enrichment on its land", () => {
    assert.ok(pools.length >= 1, "a penguin exhibit in the zoo");
    for (const e of pools) {
        const p = penguinPool(e);
        const {x0, x1, z0, z1} = p.pool;
        const W = p.box.w / 2;
        const D = p.box.d / 2;
        assert.equal(p.level, raisedPoolLevel(e), `${e.id}: one water level`);
        // The floor: under the water everywhere, at most the bed's depth, deep in the middle, shallow at the beach.
        for (let i = 0; i <= 10; i++)
            for (let j = 0; j <= 10; j++) {
                const lx = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / 10;
                const lz = z0 + 0.05 + ((z1 - z0 - 0.1) * j) / 10;
                const f = penguinFloorAt(p, lx, lz);
                assert.ok(Number.isFinite(f) && f < p.level && f >= p.level - PENGUIN_POOL_DEPTH - 0.05, `${e.id}: its floor at ${lx.toFixed(1)}, ${lz.toFixed(1)}`);
            }
        assert.ok(penguinFloorAt(p, (x0 + x1) / 2, (z0 + z1) / 2) < p.level - 1, `${e.id}: over a metre deep in its middle`);
        const shore = (p.beach.z0 + p.beach.z1) / 2;
        assert.ok(p.beach.z1 - p.beach.z0 > 2, `${e.id}: a beach of some length`);
        assert.ok(penguinFloorAt(p, x1 - 0.1, shore) > p.level - 0.2, `${e.id}: shallow at its beach`);
        assert.ok(penguinFloorAt(p, x1 + 0.3, shore) > p.level, `${e.id}: its beach out of the water just past its edge`);
        // The rockwork: many rocks of many sizes, all inside the plot; the solid ones never in open water (bar the islet).
        assert.ok(p.rocks.length >= 40, `${e.id}: ${p.rocks.length} rocks`);
        const sizes = p.rocks.map((k) => Math.max(k.sx, k.sz));
        assert.ok(Math.max(...sizes) / Math.min(...sizes) > 4, `${e.id}: rocks of many scales`);
        for (const kind of ["rim", "ledge", "cliff", "floor", "bank"]) assert.ok(p.rocks.some((k) => k.kind === kind), `${e.id}: ${kind} rocks`);
        for (const k of p.rocks) {
            assert.ok(Math.abs(k.lx) + Math.min(k.sx, k.sz) <= W + 0.05 && Math.abs(k.lz) + Math.min(k.sx, k.sz) <= D + 0.05, `${e.id}: ${k.kind} rock at ${k.lx.toFixed(1)}, ${k.lz.toFixed(1)} inside its plot`);
        }
        // Haul-out ledges: flat slabs standing just over the water.
        const ledges = p.rocks.filter((k) => k.kind === "ledge");
        assert.ok(ledges.length >= 3, `${e.id}: ${ledges.length} haul-out ledges`);
        for (const k of ledges) assert.ok(k.y + k.sy > p.level && k.y + k.sy < p.level + 0.4, `${e.id}: a ledge's top just over the water`);
        // Enrichment.
        assert.ok(p.burrows.length >= 2 && p.boxes.length >= 2 && p.nests.length >= 2, `${e.id}: burrows, nest boxes and pebble nests`);
        assert.ok(p.floes.length >= 1 && p.misters.length >= 1 && p.shade.length >= 3 && p.tussocks.length >= 3, `${e.id}: floes, misters, shade, tussock`);
        // The spots: land spots on land and clear of every rock, burrow and nest box; water spots on open water.
        assert.ok(p.land.length >= 6 && p.water.length >= 8, `${e.id}: ${p.land.length} land, ${p.water.length} water spots`);
        for (const s of p.land) {
            assert.ok(!(s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1), `${e.id}: land spot ${s.x.toFixed(1)}, ${s.z.toFixed(1)} off the water`);
            assert.ok(Math.abs(s.x) < W && Math.abs(s.z) < D, `${e.id}: land spot inside its plot`);
            for (const k of p.rocks) if (k.solid) assert.ok(Math.hypot(k.lx - s.x, k.lz - s.z) > Math.min(k.sx, k.sz) * 0.9, `${e.id}: land spot ${s.x.toFixed(1)}, ${s.z.toFixed(1)} clear of a ${k.kind} rock`);
            for (const b of [...p.burrows, ...p.boxes]) assert.ok(Math.hypot(b.lx - s.x, b.lz - s.z) > b.r * 0.9, `${e.id}: land spot clear of a burrow or box`);
        }
        for (const s of p.water) assert.ok(s.x > x0 + 0.5 && s.x < x1 - 0.5 && s.z > z0 + 0.5 && s.z < z1 - 0.5, `${e.id}: water spot ${s.x.toFixed(1)}, ${s.z.toFixed(1)} on open water`);
    }
});

test("the penguins: some ashore, clear of the exhibit's colliders, some on its water", () => {
    const raw = JSON.parse(gunzipSync(readFileSync("tests/ark-seat/snapshot.json.gz")).toString());
    const town = arkIslandSnapshot(decodeArkSnapshot(raw)!, "town");
    const placed = placeTownAnimals(town.animals);
    const set = townColliderSet(ALL, {x: 0, z: 0});
    let ashore = 0;
    let afloat = 0;
    const bad: string[] = [];
    for (const animal of town.animals) {
        const info = placed.town.get(animal.id);
        const at = placed.places.get(animal.id);
        if (!info?.enclosure || !at || !isPenguinPool(info.enclosure)) continue;
        const p = penguinPool(info.enclosure);
        const l = toLocal(p.box, at.x, at.z);
        const inWater = l.x > p.pool.x0 && l.x < p.pool.x1 && l.z > p.pool.z0 && l.z < p.pool.z1;
        if (info.where === "pool") {
            afloat++;
            if (!inWater) bad.push(`${animal.model_slug} afloat off the water`);
            continue;
        }
        ashore++;
        if (inWater) bad.push(`${animal.model_slug} ashore in the water`);
        const hit = set.deepest(at.x, at.z, 0.1);
        if (hit) bad.push(`${animal.model_slug} ashore in ${hit.collider.id} at ${l.x.toFixed(1)}, ${l.z.toFixed(1)}`);
    }
    console.log(`penguin exhibit: ${ashore} ashore, ${afloat} afloat`);
    assert.deepEqual(bad, []);
    assert.ok(afloat >= 1, "some on the water");
    if (ashore + afloat >= 4) assert.ok(ashore >= 1, "some ashore");
});
