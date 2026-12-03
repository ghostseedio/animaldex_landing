import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {Atlas, LazyTerrain, meshHeight, type CellSource} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {seededRandom} from "@/lib/ark-control-parity";
import {drawnGroundHeight, drawnGroundMesh} from "@/ark-scene/grounding/drawn-ground";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {WILD_HALF, WILD_SEGMENTS} from "@/ark-scene/islands/wild/frame";

/**
 * The ground a body stands on is the ground as drawn (lane SURFACES, coordinator 70, 2026-12-03: the drawn-vs-collider
 * gap of every surface kind ranked by p95 times how often animals touch it; the wild ground came first, p95 6.3 cm over
 * 99 % of the steps). On world v3 the wild island's walkers' terrain (the server's atlas, practice's lazy view) stands
 * them on the drawn mesh's own triangles (`terrain.ts` GroundMesh), not on the cells' bilinear ground between their 1 m
 * middles, which cut under the 1.1 m triangles' creases and bridged over their folds (up to 23 cm on a steep slope).
 */

let island: CellSource;
let region: CellSource;

before(async () => {
    island = await openIsland("wild", {code: "test"});
    region = {...island, half: 48, version: `${island.version}|region48`};
});

test("the wild v3 walkers' ground is the drawn mesh: its square, its cells and its vertices", () => {
    const mesh = island.ground;
    assert.ok(mesh, "the v3 wild source carries the drawn ground");
    assert.equal(mesh.half, WILD_HALF);
    assert.equal(mesh.segments, WILD_SEGMENTS);
    // (Its vertices are the drawn mesh's: `wildGroundArrays` samples each at its float32 x and z.)
    const segment = (WILD_HALF * 2) / WILD_SEGMENTS;
    for (const [c, r] of [[408, 408], [100, 650], [700, 120], [333, 517]]) {
        const want = Math.fround(sampleWildGround(Math.fround(c * segment - WILD_HALF), Math.fround(r * segment - WILD_HALF)).height);
        assert.equal(mesh.vertex(c, r), want, `vertex ${c},${r}`);
    }
    // (And between them the drawn triangles, as the grounding reads them.)
    const random = seededRandom(11);
    for (let k = 0; k < 2000; k++) {
        const x = (random() * 2 - 1) * 400;
        const z = (random() * 2 - 1) * 400;
        assert.equal(meshHeight(mesh, x, z), drawnGroundHeight(x, z, 1), `at ${x},${z}`);
    }
    assert.equal(meshHeight(mesh, WILD_HALF + 1, 0), null, "off the mesh: none");
});

test("the atlas stores the drawn ground; read back and lazily worked out, the ground is the drawn triangles", () => {
    const baked = Atlas.bake(region);
    const bytes = baked.toBytes();
    const head = Atlas.headerOf(bytes);
    assert.deepEqual(head.ground, {half: WILD_HALF, segments: WILD_SEGMENTS});
    const back = Atlas.fromBytes(bytes);
    const lazy = new LazyTerrain(region, 64);
    const bare = Atlas.bake({...region, ground: undefined});
    assert.equal(bare.toBytes().length + (WILD_SEGMENTS + 1) ** 2 * 4 + JSON.stringify({ground: head.ground}).length - 1, bytes.length, "the vertices after the cells, the header's one field more");
    const random = seededRandom(5);
    let before = 0;
    for (let k = 0; k < 3000; k++) {
        const x = (random() * 2 - 1) * 47;
        const z = (random() * 2 - 1) * 47;
        const drawn = drawnGroundHeight(x, z, 1);
        assert.equal(baked.height(x, z), drawn, `baked at ${x},${z}`);
        assert.equal(back.height(x, z), drawn, `stored at ${x},${z}`);
        assert.equal(lazy.height(x, z), drawn, `lazy at ${x},${z}`);
        before = Math.max(before, Math.abs(bare.height(x, z) - drawn));
    }
    // (The cells' bilinear ground, as before: off the drawn triangles here by centimetres.)
    assert.ok(before > 0.03, `the bilinear ground's worst gap here: ${before}`);
});
