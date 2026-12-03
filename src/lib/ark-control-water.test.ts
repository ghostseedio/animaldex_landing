/**
 * Lane SURFACES, water (coordinator 70 for the owner, 2026-12-03): the water at a point as drawn (`terrain.ts`
 * waterAtPoint: its surface blended from the wet cells round it, its depth over the ground there), swimmers in it as the
 * scene draws them (`species.ts` floatSink and wadeDepth, `rules.ts` swimBand), and out of it in a leap where the bank is
 * too steep to walk (`movement.ts` hopOut, `jump.ts` exitJumpOf), every pose through the server's own check.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {CELL, CELL_SIZE, WATER_KIND, standingCell, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import {fishWater, surfaceY, swimBand, SWIM_FLOOR_CLEAR, SWIM_SURFACE_CLEAR} from "@/ark-control/rules";
import {exitJumpOf, EXIT_LEAPS} from "@/ark-control/jump";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {floatLine} from "@/ark-scene/sea-depth";
import {wadeDepth} from "@/ark-scene/grounding/contact";

const HALF = 50;
/** A shore along x = 0: water (its bed `bed`, its surface `surface` m, stored as `stored`) to the west, land `bank` m high to the east. */
function shore(opts: {bed?: number; surface?: number; stored?: number; bank?: number; slope?: number} = {}): Terrain {
    const bed = opts.bed ?? -1;
    const surface = opts.surface ?? 0;
    const bank = opts.bank ?? 0.6;
    const middle = (i: number) => -HALF + (i + 0.5) * CELL_SIZE;
    const heightOf = (x: number) => (x < 0 ? bed + (opts.slope ?? 0) * x : bank);
    const cellOf = (i: number): TerrainCell => {
        const h = heightOf(middle(i));
        const depth = Math.max(surface - h, 0);
        return {height: h, slope: 0, depth, water: depth > 0 ? WATER_KIND.FRESH : WATER_KIND.NONE, flags: depth > 0 ? CELL.WATER : CELL.WALK, climbTop: 0, zone: "polar", area: null, pen: null, surface: depth > 0 ? opts.stored ?? surface : h, floor: h, canopy: -Infinity} as unknown as TerrainCell;
    };
    const index = (x: number) => Math.floor((x + HALF) / CELL_SIZE);
    const height = (x: number) => {
        const f = (x + HALF) / CELL_SIZE - 0.5;
        const i = Math.floor(f);
        const k = f - i;
        return cellOf(i).height * (1 - k) + cellOf(i + 1).height * k;
    };
    return {island: "wild", half: HALF, solids: new SolidIndex([]), trees: null, height: (x: number) => height(x), cell: (x: number) => cellOf(index(x))} as unknown as Terrain;
}

test("the water at a point: the drawn level over the ground there, dry where the bank stands over it", () => {
    const t = shore({surface: 0.2, bed: -0.8});
    // In open water: its own level, its depth to the bed there.
    const open = standingCell(t, -5.3, 0, "swim").cell!;
    assert.ok(Math.abs(surfaceY(open) - 0.2) < 1e-6 && Math.abs(open.depth - 1) < 0.011, `${surfaceY(open)} ${open.depth}`);
    // Between the last wet middle (-0.5) and the bank's (0.5) the ground rises 1.4 m: wet up to where it passes 0.2 m.
    const edge = -0.5 + (0.2 - -0.8) / 1.4;
    assert.ok(standingCell(t, edge - 0.05, 0, "ground").cell!.depth > 0, "wet just short of the drawn edge");
    assert.equal(standingCell(t, edge + 0.05, 0, "ground").cell!.depth, 0, "dry just past it");
    // A wet cell whose stored level is the sea's 0 under its own water reads its own (its ground and depth).
    const low = shore({surface: 5, bed: 4, stored: 0});
    assert.ok(Math.abs(surfaceY(standingCell(low, -5.3, 0, "swim").cell!) - 5) < 1e-6);
});

test("swimmers ride as the scene draws them: a float line, a wader's legs, a fish's back under, a diver over the bed", () => {
    const duck = abilitiesOf("mallard");
    assert.ok(Math.abs(duck.floatSink - floatLine("dabbler") * duck.height) < 1e-9);
    const heron = abilitiesOf("grey-heron");
    assert.ok(Math.abs(heron.wadeDepth - wadeDepth(heron.height, "wader")) < 1e-9 && Math.abs(heron.wadeDepth - 0.5 * heron.height) < 1e-9);
    const fox = abilitiesOf("red-fox");
    assert.ok(Math.abs(fox.wadeDepth - 0.28 * fox.height) < 1e-9, "anything else to its belly");
    const salmon = abilitiesOf("atlantic-salmon");
    const band = swimBand(salmon, 0, 2, -2);
    assert.ok(Math.abs(band.top + salmon.height - -SWIM_SURFACE_CLEAR) < 1e-9, "its back 8 cm under");
    assert.ok(Math.abs(band.floor - (-2 + SWIM_FLOOR_CLEAR)) < 1e-9, "5 cm over the bed");
    const shallow = swimBand(salmon, 0, fishWater(salmon), -fishWater(salmon));
    assert.ok(shallow.top >= shallow.floor && Math.abs(shallow.top + salmon.height) < 1e-9, "just fits: its back at the surface");
});

function paddleInto(slug: string, t: Terrain): {pose: ReturnType<ControlMover["pose"]>; corrections: number; leapt: boolean} {
    const world = ControlWorld.of({wild: {terrain: t}});
    let clock = 0;
    const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000e1", slug, zone: "polar", area: null}, {x: -4, z: 0.3, yaw: Math.PI / 2}, {selfCheck: true, now: () => clock});
    assert.equal(m.pose().mode, "paddle");
    let pose = m.pose();
    let leapt = false;
    for (let i = 0; i < 60 * 8 && pose.mode !== "ground"; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60);
        leapt ||= pose.clip === "leap";
    }
    for (let i = 0; i < 60; i++) {
        clock += 1000 / 60;
        pose = m.step(NO_INPUT, 1 / 60);
        leapt ||= pose.clip === "leap";
    }
    return {pose, corrections: (m as unknown as {corrections: number}).corrections, leapt};
}

test("live: an Adélie penguin leaps out onto a 0.6 m ice edge; an emperor (45 cm) can't; the server checks every pose", () => {
    assert.equal(exitJumpOf(abilitiesOf("adelie-penguin"))?.height, EXIT_LEAPS["adelie-penguin"].height);
    assert.equal(exitJumpOf(abilitiesOf("gentoo-penguin"))?.height, EXIT_LEAPS["emperor-penguin"].height, "unmeasured: the least measured");
    assert.equal(exitJumpOf(abilitiesOf("atlantic-salmon")), null);
    const t = shore({bank: 0.6});
    const adelie = paddleInto("adelie-penguin", t);
    assert.ok(adelie.leapt, "in a leap");
    assert.equal(adelie.pose.mode, "ground");
    assert.ok(adelie.pose.x >= 0.45 && Math.abs(adelie.pose.y - t.height(adelie.pose.x, adelie.pose.z)) < 0.01, `on the bank's top (${adelie.pose.x.toFixed(2)}, ${adelie.pose.y.toFixed(2)})`);
    assert.equal(adelie.corrections, 0);
    const emperor = paddleInto("emperor-penguin", t);
    assert.notEqual(emperor.pose.mode, "ground", "stays in the water");
    assert.equal(emperor.corrections, 0);
    // A rockhopper (1.5 m, `EXIT_LEAPS`): out onto it too.
    const hopper = paddleInto("southern-rockhopper-penguin", t);
    assert.ok(hopper.leapt && hopper.pose.mode === "ground" && hopper.pose.x >= 0.45, `${hopper.pose.mode} at ${hopper.pose.x.toFixed(2)}`);
    assert.equal(hopper.corrections, 0);
});

test("town: the zoo's pools as drawn at the point, live and practice; the penguins' basin; the atlas keeps them", async () => {
    const {islandSource} = await import("@/ark-control/islands");
    const {LazyTerrain, Atlas} = await import("@/ark-control/terrain");
    const {PoolIndex} = await import("@/ark-control/pools");
    const {CentredTerrain} = await import("@/ark-practice/terrain");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {raisedPoolLevel} = await import("@/ark-scene/islands/town/raised-pool");
    const {isPenguinPool, penguinPool, penguinFloorAt} = await import("@/ark-scene/islands/town/penguin-pool");
    const {local, toLocal} = await import("@/ark-scene/islands/town/geom");
    const open = ["penguin_seal_pools-1", "small_mammals-1"];
    const centre = {x: 601.2, z: -249};
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open});
    const live = new LazyTerrain(source, 1 << 16);
    const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
    const page = await islandSource("town", sampler, {open});
    const practice = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, {penAt: page.penAt, pens: page.pens, pools: page.pools ?? null});
    const enclosures = zooLayout(open, townPlan()).enclosures;
    const penguins = penguinPool(enclosures.find(isPenguinPool)!);
    const otters = enclosures.find((e) => e.id === "small_mammals-1")!;
    // (Points of the basin, its shallows by the beach and its deep end; and the otters' raised pool, by its rim.)
    const {x0, x1, z0, z1} = penguins.pool;
    for (const [fx, fz] of [[0.5, 0.5], [0.97, 0.5], [0.03, 0.1], [0.3, 0.98]]) {
        const lx = x0 + (x1 - x0) * fx;
        const lz = z0 + (z1 - z0) * fz;
        const p = local(penguins.box, lx, lz);
        for (const [t, o] of [[live, {x: 0, z: 0}], [practice, centre]] as const) {
            const cell = standingCell(t as Terrain, p.x + o.x, p.z + o.z, "swim").cell!;
            assert.ok(Math.abs(cell.surface! - penguins.level) < 0.005, `the penguins' water at its drawn level (${cell.surface} vs ${penguins.level})`);
            assert.ok(Math.abs(cell.height - penguinFloorAt(penguins, lx, lz)) < 0.03, `on its drawn bed at (${fx}, ${fz}): ${cell.height} vs ${penguinFloorAt(penguins, lx, lz)}`);
        }
    }
    const q = otters.pool!.map((c) => toLocal(otters.slot.at, c.x, c.z));
    const ox1 = Math.max(...q.map((c) => c.x));
    const oz = (Math.min(...q.map((c) => c.z)) + Math.max(...q.map((c) => c.z))) / 2;
    const level = raisedPoolLevel(otters)!;
    for (const [d, wet] of [[-0.05, true], [0.05, false]] as const) {
        const p = local(otters.slot.at, ox1 + d, oz);
        for (const [t, o] of [[live, {x: 0, z: 0}], [practice, centre]] as const) {
            const cell = standingCell(t as Terrain, p.x + o.x, p.z + o.z, "swim").cell!;
            assert.equal(cell.depth > 0, wet, `${wet ? "in" : "out of"} the otters' pool 5 cm from its edge`);
            if (wet) assert.ok(Math.abs(cell.surface! - level) < 0.005);
        }
    }
    // (The atlas's header keeps them: the server reads the same pools.)
    const atlas = new Atlas("town", 2, "t");
    atlas.pools = new PoolIndex(source.pools!.stored());
    assert.deepEqual(Atlas.fromBytes(atlas.toBytes()).pools?.stored(), JSON.parse(JSON.stringify(source.pools!.stored())));
});

test("town: out of the zoo's pools over the rim as drawn, and up the penguins' beach, live and practice", async () => {
    // (Coordinator 70, 2026-12-03: "match the drawn rim exactly ... Exit by a hop over the rim within the kind's exit leap,
    // plus any drawn ramp or steps. Every pool kind must be able to get out".)
    const {islandSource} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {CentredTerrain, practiceTownPens} = await import("@/ark-practice/terrain");
    const {PracticeRoom} = await import("@/ark-practice/room");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {raisedPoolLevel} = await import("@/ark-scene/islands/town/raised-pool");
    const {isPenguinPool, penguinPool} = await import("@/ark-scene/islands/town/penguin-pool");
    const {inPoly, local, toLocal} = await import("@/ark-scene/islands/town/geom");
    const open = ["penguin_seal_pools-1", "small_mammals-1"];
    const centre = {x: 601.2, z: -249};
    const live = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open}), 1 << 16);
    const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
    const practice = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, await practiceTownPens(sampler, open, centre));
    const world = ControlWorld.of({town: {terrain: live}});
    const enclosures = zooLayout(open, townPlan()).enclosures;
    let n = 0;
    /** Steered straight on from a point in the water (town frame) for `secs`: where it ends, its highest out of the water, its corrections. */
    const run = (side: "live" | "practice", slug: string, enclosure: string, x: number, z: number, yaw: number, y: number, secs: number, wet: (x: number, z: number) => boolean) => {
        const dir = {dirX: Math.sin(yaw), dirZ: Math.cos(yaw)};
        let step: () => {x: number; y: number; z: number; mode: string};
        let corrections: () => number;
        if (side === "live") {
            let clock = 0;
            const m = new ControlMover(world, {id: `00000000-0000-4000-8000-0000000001${String(++n).padStart(2, "0")}`, slug, zone: live.cell(x, z)!.zone, area: "zoo", enclosure} as never, {x, z, yaw, y, mode: "paddle"} as never, {selfCheck: true, now: () => clock});
            step = () => {
                clock += 1000 / 60;
                return m.step({...NO_INPUT, ...dir, amount: 1}, 1 / 60);
            };
            corrections = () => (m as unknown as {corrections: number}).corrections;
        } else {
            let now = 0;
            const room = new PracticeRoom({animal: {id: `p-${++n}`, slug, zone: practice.cell(x + centre.x, z + centre.z)!.zone, area: "zoo", enclosure} as never, start: {x: x + centre.x, z: z + centre.z, yaw, y}, terrain: practice as never, now: 0, colliders: practice.colliders as never, waterSurface: (a: number, b: number) => sampler.waterSurface!(a, b)});
            let last = {corrections: 0};
            step = () => {
                now += 1000 / 60;
                const f = room.step({...NO_INPUT, ...dir, amount: 1}, 1 / 60, now);
                last = f;
                return {x: f.x - centre.x, y: f.y, z: f.z - centre.z, mode: f.mode};
            };
            corrections = () => last.corrections;
        }
        let p = {x, y, z, mode: "paddle"};
        let top = -Infinity;
        for (let i = 0; i < 60 * secs; i++) {
            p = step();
            if (!wet(p.x, p.z)) top = Math.max(top, p.y);
        }
        return {out: !wet(p.x, p.z) && p.mode === "ground", top, corrections: corrections()};
    };
    // The otters' raised pool: out over its rim (15 cm over the water, `islands.ts` townMasonry), not through it.
    const otters = enclosures.find((e) => e.id === "small_mammals-1")!;
    const q = otters.pool!.map((c) => toLocal(otters.slot.at, c.x, c.z));
    const mid = local(otters.slot.at, (Math.min(...q.map((c) => c.x)) + Math.max(...q.map((c) => c.x))) / 2, (Math.min(...q.map((c) => c.z)) + Math.max(...q.map((c) => c.z))) / 2);
    const level = raisedPoolLevel(otters)!;
    const inOtters = (x: number, z: number) => inPoly(otters.pool!, x, z);
    for (const side of ["live", "practice"] as const) {
        for (const slug of ["asian-small-clawed-otter", "chimpanzee"]) {
            let out = 0;
            for (const k of [0, 1, 2, 3]) {
                const r = run(side, slug, otters.id, mid.x, mid.z, otters.slot.at.rot + (k * Math.PI) / 2, level - 0.05, 8, inOtters);
                assert.equal(r.corrections, 0, `${side} ${slug}: no corrections`);
                if (!r.out) continue;
                out++;
                assert.ok(r.top >= level + 0.14, `${side} ${slug}: over the rim, not through it (${(r.top - level).toFixed(2)} m over the water)`);
            }
            assert.ok(out >= 3, `${side} ${slug}: out of the otters' pool on ${out} of 4 sides`);
        }
    }
    // The penguins' pool: up its beach (the drawn ramp), a penguin and a sea lion.
    const pen = enclosures.find(isPenguinPool)!;
    const p = penguinPool(pen);
    const {x0, x1, z0, z1} = p.pool;
    const inPenguins = (x: number, z: number) => {
        const l = toLocal(p.box, x, z);
        return l.x >= x0 && l.x <= x1 && l.z >= z0 && l.z <= z1;
    };
    const from = local(p.box, x1 - 1.5, (p.beach.z0 + p.beach.z1) / 2);
    const to = local(p.box, x1 + 1.2, (p.beach.z0 + p.beach.z1) / 2);
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    for (const side of ["live", "practice"] as const) {
        for (const slug of ["gentoo-penguin", "california-sea-lion"]) {
            const r = run(side, slug, pen.id, from.x, from.z, yaw, p.level - 0.05, 12, inPenguins);
            assert.ok(r.out, `${side} ${slug}: up the beach and out`);
            assert.equal(r.corrections, 0);
        }
    }
    // A paddling sea lion dives on vertical -1 (coordinator 70, 2026-12-03): its body's room under the surface, its
    // drawn height, not its 2 m length (the pool is 1.6 m deep).
    const deep = local(p.box, (x0 + x1) / 2, (z0 + z1) / 2);
    for (const side of ["live", "practice"] as const) {
        let step: () => {y: number; mode: string; corrections?: number};
        let corrections: () => number;
        if (side === "live") {
            let clock = 0;
            const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000001ff", slug: "california-sea-lion", zone: live.cell(deep.x, deep.z)!.zone, area: "zoo", enclosure: pen.id} as never, {x: deep.x, z: deep.z, yaw: 0, y: p.level - 0.05, mode: "paddle"} as never, {selfCheck: true, now: () => clock});
            step = () => {
                clock += 1000 / 60;
                return m.step({...NO_INPUT, vertical: -1}, 1 / 60);
            };
            corrections = () => (m as unknown as {corrections: number}).corrections;
        } else {
            let now = 0;
            let last = 0;
            const room = new PracticeRoom({animal: {id: "p-dive", slug: "california-sea-lion", zone: practice.cell(deep.x + centre.x, deep.z + centre.z)!.zone, area: "zoo", enclosure: pen.id} as never, start: {x: deep.x + centre.x, z: deep.z + centre.z, yaw: 0, y: p.level - 0.05}, terrain: practice as never, now: 0, colliders: practice.colliders as never, waterSurface: (a: number, b: number) => sampler.waterSurface!(a, b)});
            step = () => {
                now += 1000 / 60;
                const f = room.step({...NO_INPUT, vertical: -1}, 1 / 60, now);
                last = f.corrections;
                return f;
            };
            corrections = () => last;
        }
        let pose = step();
        for (let i = 0; i < 90; i++) pose = step();
        assert.equal(pose.mode, "swim", `${side}: the sea lion dives`);
        assert.ok(pose.y < p.level - 1, `${side}: under the surface (${(p.level - pose.y).toFixed(2)} m)`);
        assert.equal(corrections(), 0);
    }
});

test("town: the waders' pool is water as drawn, walked into from its bank, live and practice", async () => {
    // (Coordinator 70, 2026-12-03: "the wetland waterholes and the waders' aviary water become real water".)
    const {islandSource} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {CentredTerrain, practiceTownPens} = await import("@/ark-practice/terrain");
    const {PracticeRoom} = await import("@/ark-practice/room");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {townWaterholes} = await import("@/ark-scene/islands/town/solids");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {POND_WATER} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const open = ["zoo_waders-1"];
    const centre = {x: 601.2, z: -249};
    const live = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open}), 1 << 16);
    const sampler = townWorldSampler(open, centre, townColliderSet(open, centre));
    const practice = new CentredTerrain("town", sampler.half ?? 300, sampler, centre, await practiceTownPens(sampler, open, centre));
    const [hole] = townWaterholes(open);
    assert.ok(hole, "the waders' pool");
    // Its middle: water 15 cm over the floor, on its bed; past its bank, dry ground.
    for (const [t, o] of [[live, {x: 0, z: 0}], [practice, centre]] as const) {
        const mid = standingCell(t as Terrain, hole.x + o.x, hole.z + o.z, "wade").cell!;
        assert.ok(mid.depth > 0.1 && Math.abs(surfaceY(mid) - (townHeight(hole.x, hole.z) + POND_WATER)) < 0.005, `water at its middle (${mid.depth} m, ${surfaceY(mid)})`);
        const r = Math.max(...hole.edges);
        const off = standingCell(t as Terrain, hole.x + r + 2 + o.x, hole.z + o.z, "ground").cell!;
        assert.equal(off.depth, 0, "dry past its bank");
    }
    // A heron walks in from the aviary's side, past the bank, wading at the middle; every pose through the server's check.
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const aviary = zooLayout(open, townPlan()).enclosures.find((e) => e.id === "zoo_waders-1")!.slot.at;
    const away = Math.hypot(aviary.x - hole.x, aviary.z - hole.z);
    const ux = (aviary.x - hole.x) / away;
    const uz = (aviary.z - hole.z) / away;
    const out = Math.min(Math.max(...hole.edges) + 1.5, away);
    const sx = hole.x + ux * out;
    const sz = hole.z + uz * out;
    const yaw = Math.atan2(-ux, -uz);
    const world = ControlWorld.of({town: {terrain: live}});
    let clock = 0;
    const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000003a1", slug: "grey-heron", zone: live.cell(sx, sz)!.zone, area: "zoo", enclosure: "zoo_waders-1"} as never, {x: sx, z: sz, yaw} as never, {selfCheck: true, now: () => clock});
    let now = 0;
    let last = 0;
    const room = new PracticeRoom({log: (line: string) => process.env.HLOG && console.log(line), animal: {id: "p-heron", slug: "grey-heron", zone: practice.cell(sx + centre.x, sz + centre.z)!.zone, area: "zoo", enclosure: "zoo_waders-1"} as never, start: {x: sx + centre.x, z: sz + centre.z, yaw}, terrain: practice as never, now: 0, colliders: practice.colliders as never, waterSurface: (a: number, b: number) => sampler.waterSurface!(a, b)});
    let wadedLive = false;
    let wadedPractice = false;
    for (let i = 0; i < 60 * 8; i++) {
        clock += 1000 / 60;
        now += 1000 / 60;
        const p = m.step({...NO_INPUT, dirX: -ux, dirZ: -uz, amount: 0.5}, 1 / 60);
        const f = room.step({...NO_INPUT, dirX: -ux, dirZ: -uz, amount: 0.5}, 1 / 60, now);
        last = f.corrections;
        wadedLive ||= p.mode === "wade";
        wadedPractice ||= f.mode === "wade";
    }
    assert.ok(wadedLive && wadedPractice, `wades in (live ${wadedLive}, practice ${wadedPractice})`);
    assert.equal((m as unknown as {corrections: number}).corrections, 0);
    assert.equal(last, 0);
});
