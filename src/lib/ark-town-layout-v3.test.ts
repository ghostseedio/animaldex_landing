/**
 * WORLD-TOWN (docs/ark/world-layout/PLAN.md §3.2, stage 4; the owner's +50 % and spacing, 2026-12-02): the town's new
 * layout, behind the world switch. The 17 × 17 square; the zoo's grid at 12 m (every plot 12 m from the next, fence to
 * fence; the homes sharing one plot 4 m apart within it, a block of flights or pens; the spares on their own ground), each type's plots the plan's size, the ids today's (the bake-off's aviary plots, the
 * ZOO-FIX homes'); the aquarium's hall of its own, 8 m clear, with the plan's tanks; no drawn crown over a roof and no
 * garden tree within 1.5 m of its fences.
 */
import "./__fixtures__/ark-town-v3";
import assert from "node:assert/strict";
import test from "node:test";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {TOWN_CHUNKS, TOWN_HALF, townPlan, townPlanMisses} from "@/ark-scene/islands/town/plan";
import {boxDistance, corners, inBox, polyEdgeDistance, polylineDistance, type Box} from "@/ark-scene/islands/town/geom";
import {ZOO_ANNEXES, annexBox} from "@/ark-scene/islands/town/zoo-homes";
import {aquariumHall, HALL_HEIGHT, HALL_SLOTS} from "@/ark-scene/islands/town/aquarium-hall";
import {townTrees} from "@/ark-scene/islands/town/trees";
import {launchEnclosures, zooLayout} from "@/ark-scene/islands/town/areas";

/** Today's slot ids (v2), in order: the new layout keeps every one. */
const V2_SLOTS = ["savanna_paddocks-1", "savanna_paddocks-2", "savanna_paddocks-3", "big_cats-1", "big_cats-2", "bears_wolves-1", "bears_wolves-2", "bears_wolves-3", "aquarium-1", "aquarium-2", "reptile_house-1", "reptile_house-2", "reptile_house-3", "insect_house-1", "nocturnal_house-1", "nocturnal_house-2", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "hoofstock_paddocks-3", "small_mammals-1", "primate_house-1", "primate_house-2", "primate_house-3", "primate_house-4", "penguin_seal_pools-1", "small_mammals-2", "aviaries-1", "aviaries-2", "aviaries-3", "aviaries-4", "aviaries-5", "childrens_farm-1", "childrens_farm-2", "small_mammals-3", "aviaries-6", "safari_plains-1", "safari_desert-1", "safari_forest-1", "safari_wetland-1", "safari_river-1", "safari_tigers-1", "safari_hyenas-1", "safari_lions-1", "zoo_dome-1"];

/** The plan's sizes (m, along the path × back from it), at least. */
const SIZES: Record<string, [number, number]> = {
    bears_wolves: [32, 32],
    big_cats: [28, 32],
    hoofstock_paddocks: [36, 30],
    savanna_paddocks: [36, 47],
    primate_house: [22, 28],
    reptile_house: [16, 24],
    small_mammals: [16, 16],
    childrens_farm: [30, 18],
    aviaries: [16, 22]
};

/** Fence to fence (m): −1 when the two overlap. */
function gap(a: Box, b: Box): number {
    const pa = corners(a);
    const pb = corners(b);
    if (pa.some((p) => inBox(b, p.x, p.z)) || pb.some((p) => inBox(a, p.x, p.z))) return -1;
    return Math.min(...pa.map((p) => polyEdgeDistance(pb, p.x, p.z)), ...pb.map((p) => polyEdgeDistance(pa, p.x, p.z)));
}

/** Every enclosure's ground in the zoo's grid: the slots (each home on its plot in its plot's place), the spares. */
function grounds(): Array<{id: string; at: Box; hall: boolean; plot: string}> {
    const plan = townPlan();
    const zoo = plan.zoo.slots.filter((s) => !s.safari && !s.annex);
    const out: Array<{id: string; at: Box; hall: boolean; plot: string}> = [];
    for (const s of zoo) {
        const homes = ZOO_ANNEXES.filter((a) => a.plot === s.id);
        if (homes.length) for (const h of homes) out.push({id: h.id, at: annexBox(h, s.at), hall: false, plot: s.id});
        else out.push({id: s.id, at: s.at, hall: HALL_SLOTS.includes(s.id), plot: s.id});
    }
    for (const s of plan.zoo.spares) out.push({id: s.id, at: s.at, hall: false, plot: s.id});
    return out;
}

test("the new layout: the 17 × 17 square, nothing the plan could not place", () => {
    assert.ok(TOWN_V3);
    assert.equal(TOWN_CHUNKS, 17);
    assert.ok(Math.abs(TOWN_HALF - 448.8) < 1e-9);
    assert.deepEqual(townPlanMisses(), []);
});

test("the new layout: today's enclosure ids, the spares besides", () => {
    const plan = townPlan();
    assert.deepEqual([...plan.zoo.slots.map((s) => s.id)].sort(), [...V2_SLOTS].sort());
    assert.deepEqual(plan.zoo.spares.map((s) => s.id), ["spare-1", "spare-2", "spare-3", "spare-4"]);
    for (const n of [1, 2, 3, 4, 5, 6]) assert.ok(plan.zoo.slots.some((s) => s.id === `aviaries-${n}` && s.type === "aviaries"), `aviaries-${n} (the bake-off's plots)`);
});

test("the new layout: every two plots at least 12 m apart, fence to fence (the hall's two plots one building; homes sharing a plot 4 m)", () => {
    const all = grounds();
    const close: string[] = [];
    for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) {
            if (all[i].hall && all[j].hall) continue;
            const g = gap(all[i].at, all[j].at);
            const least = all[i].plot === all[j].plot ? 4 : 12;
            if (g < least - 1e-6) close.push(`${all[i].id}/${all[j].id} ${g.toFixed(2)} m`);
        }
    assert.deepEqual(close, []);
});

test("the new layout: each type's plots the plan's size", () => {
    for (const s of townPlan().zoo.slots.filter((x) => !x.safari && !x.annex)) {
        const want = SIZES[s.type];
        if (!want) continue;
        assert.ok(s.at.w >= want[0] - 1e-6 && s.at.d >= want[1] - 1e-6, `${s.id} ${s.at.w} × ${s.at.d} (the plan's ${want[0]} × ${want[1]})`);
    }
});

test("the new layout: the aquarium's hall of its own, 12 m clear, its tanks the plan's", () => {
    const plan = townPlan();
    const hall = aquariumHall(plan);
    assert.ok(hall, "the hall stands on its two plots");
    const {box} = hall.frame;
    assert.ok(box.w >= 55 && box.d >= 35, `${box.w.toFixed(1)} × ${box.d.toFixed(1)} m`);
    assert.equal(HALL_HEIGHT, 14);
    for (const g of grounds()) if (!g.hall) assert.ok(gap(box, g.at) >= 12, `${g.id} ${gap(box, g.at).toFixed(2)} m from the hall`);
    for (const b of plan.buildings) assert.ok(gap(box, b.at) >= 12, `${b.id} ${gap(box, b.at).toFixed(2)} m from the hall`);
    const tank = (name: string) => hall.tanks.find((t) => t.tank.id === `aquarium-hall:${name}`);
    const ocean = tank("ocean")!;
    assert.ok(ocean.glass.w >= 30 - 1e-6 && ocean.glass.d >= 20 - 1e-6 && ocean.tank.top - hall.frame.floor >= 8, "the ocean 30 × 20 m, 8 m deep");
    assert.ok(tank("tunnel")!.glass.d >= 30, "the river tunnel 30 m");
    assert.ok(tank("reef_wall")!.glass.w >= 24 - 1e-6, "the reef wall 24 m");
    assert.ok(tank("jelly")?.radius, "the jelly cylinder");
    for (const name of ["fresh", "reef", "cold", "touch"]) assert.ok(tank(name), `the small tank ${name}`);
    // (Every tank inside the hall's walls.)
    for (const t of hall.tanks) for (const c of corners(t.glass)) assert.ok(inBox(hall.frame.inner, c.x, c.z, 1e-6), `${t.tank.id} inside the hall`);
});

test("the new layout: the zoo draws, launch and open", () => {
    const plan = townPlan();
    const launch = zooLayout(launchEnclosures(), plan);
    assert.ok(launch.enclosures.length > 0);
    const all = zooLayout([...plan.zoo.slots.map((s) => s.id), ...ZOO_ANNEXES.map((a) => a.id)], plan);
    // (Every enclosure on its own ground: none shares a plot.)
    assert.equal(all.enclosures.filter((e) => e.shared).length, 0);
});

test("the new layout: no drawn crown over a roof; garden trees 1.5 m off their fences, none on a fence line", () => {
    const plan = townPlan();
    const trees = townTrees(plan).filter((t) => !t.low);
    assert.ok(trees.length > 250, `${trees.length} trees`);
    const lines = plan.hedges.filter((h) => h.kind !== "net");
    const bad: string[] = [];
    for (const t of trees) {
        const reach = Math.max(t.crown / 0.85, 2);
        for (const b of plan.buildings) if (boxDistance(b.at, t.x, t.z) < reach - 1e-6) bad.push(`${t.id} ${boxDistance(b.at, t.x, t.z).toFixed(2)} m from ${b.id} (crown ${reach.toFixed(2)})`);
        const garden = plan.parcels.some((p) => inBox(p.at, t.x, t.z));
        for (const h of lines) {
            const d = polylineDistance(h.line, t.x, t.z);
            if (garden && d < 1.5) bad.push(`${t.id} ${d.toFixed(2)} m from ${h.id}`);
            if (!garden && d < t.trunk && h.kind !== "hedge" && h.kind !== "drystone") bad.push(`${t.id} on ${h.id}`);
        }
    }
    assert.deepEqual(bad, []);
});
