/**
 * The zoo's habitats (p2, lane ZOO; the owner, 2026-11-16: "the gorilla enclosure looks unbelievably basic - check the
 * other enclosures too"): every hall and paddock is dressed (rockwork, climbing frames, pools, planting), nothing that
 * stands on the ground is put on a resident's spot (where each animal is placed; an indoor one is held there), every
 * item is inside its enclosure, and no triangle is degenerate (a zero normal shades NaN: the post-processing then
 * spread black over half the picture while this was built).
 */
import assert from "node:assert/strict";
import test from "node:test";
import type {BufferGeometry, Mesh} from "three";
import {launchEnclosures, zooEnclosures, zooLayout, zooSpotsOf} from "@/ark-scene/islands/town/areas";
import {buildZooHouses} from "@/ark-scene/islands/town/render/zoo-houses";
import {dressPaddock, POND_BED, POND_SPOKES} from "@/ark-scene/islands/town/render/zoo-habitat";
import {Geo} from "@/ark-scene/islands/town/render/kit";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {toLocal} from "@/ark-scene/islands/town/geom";
import {buildZooScenery} from "@/ark-scene/islands/town/render/scenery";

const enclosures = zooEnclosures();

test("every zoo house but the aquarium is dressed, clear of its residents' spots and inside its walls", () => {
    const houses = buildZooHouses(enclosures);
    try {
        const halls = enclosures.filter((e) => !e.shared && e.indoor && e.type !== "aquarium");
        assert.equal(houses.habitats.length, halls.length);
        for (const plot of houses.habitats) {
            const kinds = new Set(plot.footprints.map((f) => f.what));
            assert.ok(plot.footprints.length >= 12, `${plot.box.x},${plot.box.z}: ${plot.footprints.length} things`);
            for (const want of ["rockwork", "plant"]) assert.ok(kinds.has(want), `a hall has ${want}`);
            for (const f of plot.footprints) {
                for (const s of plot.spots) assert.ok(Math.hypot(s.x - f.x, s.z - f.z) >= f.r + plot.clearance - 1e-9, `${f.what} clear of a spot`);
                assert.ok(Math.abs(f.x) <= plot.box.w / 2 + 1e-9 && Math.abs(f.z) <= plot.box.d / 2 + 1e-9, `${f.what} inside the hall`);
            }
        }
        // The great apes' hall has its climbing frame, tree and pool.
        const apes = houses.habitats.find((p) => p.footprints.some((f) => f.what === "post"));
        assert.ok(apes, "the primate house has a climbing frame");
        assert.ok(apes.footprints.filter((f) => f.what === "post").length >= 3);
        // (Its spots are the placement's: the same list `zooSpots` places the residents on.)
        const primate = enclosures.find((e) => e.type === "primate_house" && !e.shared)!;
        assert.equal(apes.spots.length, zooSpotsOf(primate).length);
    } finally {
        houses.dispose();
    }
});

test("every paddock is dressed for its habitat, clear of its residents' spots, its pool and its keepers' shed", () => {
    const paddocks = enclosures.filter((e) => !e.shared && !e.indoor && e.type !== "aviaries" && e.type !== "penguin_seal_pools");
    assert.ok(paddocks.length >= 8);
    for (const e of paddocks) {
        const solid = new Geo();
        const water = new Geo();
        const plot = dressPaddock(e, zooSpotsOf(e), solid, water, townHeight);
        assert.ok(plot, e.id);
        const items = plot.footprints.filter((f) => f.what !== "own_pool" && f.what !== "keeper");
        assert.ok(items.length >= 4, `${e.id}: ${items.length} things`);
        const fixed = plot.footprints.filter((f) => f.what === "own_pool" || f.what === "keeper");
        for (const f of items) {
            for (const s of plot.spots) assert.ok(Math.hypot(s.x - f.x, s.z - f.z) >= f.r + plot.clearance - 1e-9, `${e.id}: ${f.what} clear of a spot`);
            for (const k of fixed) assert.ok(Math.hypot(k.x - f.x, k.z - f.z) >= k.r + f.r, `${e.id}: ${f.what} clear of the ${k.what}`);
            assert.ok(Math.abs(f.x) + f.r <= e.slot.at.w / 2 && Math.abs(f.z) + f.r <= e.slot.at.d / 2, `${e.id}: ${f.what} inside the fence`);
        }
        assert.equal(degenerate(solid.toGeometry()), 0, `${e.id} solid`);
        if (water.triangles) assert.equal(degenerate(water.toGeometry()), 0, `${e.id} water`);
    }
});

function degenerate(given: BufferGeometry): number {
    // (A mesh never drawn has no normals, the seat pass's plinth proxy, `zoo-houses.ts`: its triangles' own normals then,
    // a degenerate triangle's none.)
    let geometry = given;
    if (!geometry.getAttribute("normal")) {
        geometry = given.index ? given.toNonIndexed() : given.clone();
        geometry.computeVertexNormals();
    }
    const n = geometry.getAttribute("normal");
    const p = geometry.getAttribute("position");
    let bad = 0;
    for (let i = 0; i < n.count; i++) {
        const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        if (!Number.isFinite(l) || l < 0.5 || !Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))) bad++;
    }
    return bad;
}

test("no degenerate or non-finite triangle in the zoo houses' meshes", () => {
    const houses = buildZooHouses(enclosures);
    try {
        houses.group.traverse((o) => {
            const mesh = o as Mesh;
            if (mesh.isMesh) assert.equal(degenerate(mesh.geometry), 0, mesh.name);
        });
    } finally {
        houses.dispose();
    }
});

test("no degenerate or non-finite triangle in the zoo's outdoor scenery", () => {
    const zoo = buildZooScenery(zooLayout(launchEnclosures()));
    let checked = 0;
    zoo.chunks.forEach((c) => {
        for (const geo of [c.solid, c.net]) {
            if (!geo.triangles) continue;
            assert.equal(degenerate(geo.toGeometry()), 0);
            checked++;
        }
    });
    assert.ok(checked > 0);
});

test("a waterhole shows its own bed under its water: no ground patch is drawn over it (lane SURFACES)", () => {
    // (Coordinator 70, 2026-12-03: "cut the enclosure ground patches out of the ponds so the drawn water shows its real bed
    // and depth": a patch lies 12 cm up, so one over a pond stood in for its bed, 2 to 12 cm deeper.)
    const yAt = (pos: number[], t: number, x: number, z: number): number | null => {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(t, t + 9);
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-12) return null;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        return u < -1e-9 || v < -1e-9 || 1 - u - v < -1e-9 ? null : u * ay + v * by + (1 - u - v) * cy;
    };
    let ponds = 0;
    for (const e of enclosures) {
        if (e.shared || e.indoor) continue;
        const solid = new Geo(), water = new Geo(), cover = new Geo(), decal = new Geo();
        const plot = dressPaddock(e, zooSpotsOf(e), solid, water, townHeight, cover, decal);
        for (const w of plot?.waters ?? []) {
            ponds++;
            for (let i = 0; i < POND_SPOKES; i++) {
                for (const f of [0.3, 0.8]) {
                    const a = (i / POND_SPOKES) * Math.PI * 2;
                    const [x, floor, z] = plot!.p(w.lx + Math.cos(a) * w.edges[i] * f, w.lz + Math.sin(a) * w.edges[i] * f, 0);
                    let level = -Infinity;
                    for (let t = 0; t < water.pos.length; t += 9) level = Math.max(level, yAt(water.pos, t, x, z) ?? -Infinity);
                    assert.ok(level > floor, `${e.id}: water over spoke ${i}`);
                    // (The bed's lift there, `POND_BED`, the rings' straight line between.)
                    const k = POND_BED.findIndex((r) => r[0] >= f);
                    const [f0, l0] = POND_BED[k - 1], [f1, l1] = POND_BED[k];
                    const bed = floor + l0 + ((f - f0) / (f1 - f0)) * (l1 - l0);
                    for (const g of [solid, decal, cover]) {
                        for (let t = 0; t < g.pos.length; t += 9) {
                            const y = yAt(g.pos, t, x, z);
                            // (A grass blade standing in the water or a half-sunk stone at its edge is not ground: only faces lying flat count.)
                            if (y === null || y >= level - 0.002 || Math.abs(g.nor[t + 1]) < 0.97) continue;
                            assert.ok(y <= bed + 0.01, `${e.id}: ground ${((y - floor) * 100).toFixed(1)} cm up over the bed (${((bed - floor) * 100).toFixed(1)} cm) under the water at spoke ${i}, ${f} of the way out`);
                        }
                    }
                }
            }
        }
    }
    assert.ok(ponds >= 4, `${ponds} waterholes`);
});

test("no grass tuft stands in a waterhole's water (lane SURFACES)", () => {
    // (Coordinator 70, 2026-12-03: "take the grass tufts out of drawn water ... dry-land grass blades in water are not"
    // fine. Reeds at the margins are, where they are drawn: none is rooted in the water in this layout.)
    let ponds = 0;
    for (const e of enclosures) {
        if (e.shared || e.indoor) continue;
        const solid = new Geo(), water = new Geo(), cover = new Geo(), decal = new Geo();
        const plot = dressPaddock(e, zooSpotsOf(e), solid, water, townHeight, cover, decal);
        if (!plot?.waters.length) continue;
        ponds++;
        const inWater = (x: number, z: number) => {
            const q = toLocal(plot.box, x, z);
            return plot.waters.some((w) => {
                const dx = q.x - w.lx, dz = q.z - w.lz;
                const f = ((((Math.atan2(dz, dx) / (Math.PI * 2)) % 1) + 1) % 1) * POND_SPOKES;
                const i = Math.floor(f) % POND_SPOKES;
                return Math.hypot(dx, dz) < w.edges[i] + (w.edges[(i + 1) % POND_SPOKES] - w.edges[i]) * (f - Math.floor(f));
            });
        };
        for (let t = 0; t < solid.pos.length; t += 9) {
            if (Math.abs(solid.nor[t + 1]) > 0.5) continue;
            const ys = [solid.pos[t + 1], solid.pos[t + 4], solid.pos[t + 7]];
            const k = ys.indexOf(Math.min(...ys));
            const x = solid.pos[t + k * 3], z = solid.pos[t + k * 3 + 2];
            // (A blade: upright, its foot on the floor, at least 15 cm tall.)
            if (ys[k] - townHeight(x, z) > 0.03 || Math.max(...ys) - ys[k] < 0.15) continue;
            assert.ok(!inWater(x, z), `${e.id}: a blade rooted in the water at ${x.toFixed(2)}, ${z.toFixed(2)}`);
        }
    }
    assert.ok(ponds >= 4, `${ponds} waterholes`);
});

