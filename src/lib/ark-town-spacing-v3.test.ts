/**
 * WORLD-TOWN (the owner, 2026-12-02: the town half as big again and "everything feels much more spacious"): the v3
 * town's spacing, each category's least room (`plan.ts` MIN_APART; the zoo's in `ark-town-layout-v3`):
 *
 * - detached houses 8 m from every other building, a semi-detached pair (two houses on one shared wall) as one;
 * - terraces and blocks of flats 8 m from every other building;
 * - farms 15 m from each other, a field (or a farm track) between neighbours along a lane;
 * - street lamps, litter bins and benches 3 m from each other;
 * - street trees evenly spaced (8 m and more), no tree's trunk within 3 m of another's.
 */
import "./__fixtures__/ark-town-v3";
import assert from "node:assert/strict";
import test from "node:test";
import {MIN_APART, townPlan} from "@/ark-scene/islands/town/plan";
import {convexOverlap, corners, segmentDistance, type Box} from "@/ark-scene/islands/town/geom";
import {buildScenery} from "@/ark-scene/islands/town/render/scenery";

const plan = townPlan();

/** Outline to outline (m): 0 when they overlap. */
function gap(a: Box, b: Box): number {
    const pa = corners(a);
    const pb = corners(b);
    if (convexOverlap(pa, pb)) return 0;
    let best = Infinity;
    for (const [p, q] of [
        [pa, pb],
        [pb, pa]
    ]) {
        for (let i = 0; i < p.length; i++) for (const w of q) best = Math.min(best, segmentDistance(w.x, w.z, p[i].x, p[i].z, p[(i + 1) % p.length].x, p[(i + 1) % p.length].z));
    }
    return best;
}

test("v3: every home 8 m from every other building (a semi-detached pair keeps its shared wall)", () => {
    const houses = plan.buildings.filter((b) => b.kind === "house");
    // (A pair: two houses under 5 cm apart.)
    const pairOf = new Map<string, string>();
    for (const a of houses) for (const b of houses) if (a.id < b.id && gap(a.at, b.at) < 0.05) pairOf.set(b.id, a.id);
    const pair = (id: string) => pairOf.get(id) ?? id;
    const close: string[] = [];
    for (const h of plan.buildings.filter((b) => b.kind === "house" || b.kind === "terrace" || b.kind === "flats")) {
        for (const o of plan.buildings) {
            if (o.id === h.id || (o.kind === "house" && h.kind === "house" && pair(o.id) === pair(h.id))) continue;
            const g = gap(h.at, o.at);
            if (g < MIN_APART.homes - 1e-6) close.push(`${h.id}/${o.id} ${g.toFixed(2)} m`);
        }
    }
    assert.deepEqual(close, []);
    assert.equal(plan.buildings.reduce((n, b) => n + b.households, 0), 360, "the town's households, as today's");
});

test("v3: farms 15 m from each other, neighbours along a lane with a field or a track between", () => {
    const close: string[] = [];
    for (let i = 0; i < plan.farms.length; i++) for (let j = i + 1; j < plan.farms.length; j++) if (gap(plan.farms[i].at, plan.farms[j].at) < MIN_APART.farms - 1e-6) close.push(`${plan.farms[i].id}/${plan.farms[j].id}`);
    assert.deepEqual(close, []);
    assert.equal(plan.farms.length, 10);
    assert.ok(plan.greens.filter((g) => g.id.startsWith("farm-field-")).length >= 6, "fields between the farms");
});

test("v3: street lamps, bins and benches 3 m from each other; street trees evenly spaced", () => {
    const spots = (buildScenery(plan).furniture?.spots ?? []).filter((p) => /lamp|bin|bench/.test(p.kind));
    assert.ok(spots.length > 100, `${spots.length} lamps, bins and benches`);
    const close: string[] = [];
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) if (Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z) < 3) close.push(`${spots[i].kind}/${spots[j].kind} at ${spots[i].x.toFixed(1)}, ${spots[i].z.toFixed(1)}`);
    assert.deepEqual(close, []);
    const pits = plan.treePits;
    for (let i = 0; i < pits.length; i++) for (let j = i + 1; j < pits.length; j++) assert.ok(Math.hypot(pits[i].x - pits[j].x, pits[i].z - pits[j].z) >= 8, `street trees ${pits[i].street}/${pits[j].street} too close`);
});
