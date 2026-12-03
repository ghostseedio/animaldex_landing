import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {Atlas, LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townDrawnHeight, townTileHeight} from "@/ark-scene/islands/town/drawn-ground";
import {townSurfacesFor} from "@/ark-scene/islands/town/validate-animals";
import {TOWN_HALF} from "@/ark-scene/islands/town/plan";
import {townBuildData} from "@/ark-scene/islands/town/render/index";
import {primeTownControlWalk, primedTownControlWalk, townControlWalkTris} from "@/ark-scene/islands/town/walk-sources";

/**
 * The town's ground as drawn (lane SURFACES, coordinator 70, 2026-12-04: "the town ground: drawn roads, pavements and
 * lawns in the control's town ground, exact"). The walkers stood the town's animals on the cells' bilinear ground of the
 * analytic height: on a road 6 cm under its drawn surface, on a pavement 16 cm, and off the tile's creases on the slopes
 * (of 17,943 standing poses, 22 % more than 2 cm off the drawn ground, p95 10 cm, 17.8 at worst). Now the control's ground
 * is the town's drawn tile and every walk surface drawn on it (`islands.ts` townGround, `walk-tops.ts`), as the scene's
 * `townDrawnHeight` reads it, on the server, live and in practice alike.
 */

const OPEN = launchEnclosures();
let source: CellSource;
let server: LazyTerrain;
let seed = 11;
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

before(async () => {
    source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    server = new LazyTerrain(source, 1 << 21);
});

test("the control's town ground is the drawn ground: the tile, the roads, the pavements, the paths and the zoo's floors", () => {
    const own = townSurfacesFor([...OPEN].sort(), []);
    let points = 0;
    let raised = 0;
    for (let k = 0; k < 40_000; k++) {
        const x = (rand() * 2 - 1) * (TOWN_HALF - 1);
        const z = (rand() * 2 - 1) * (TOWN_HALF - 1);
        const drawn = townDrawnHeight(x, z, own);
        const got = server.height(x, z);
        assert.ok(Math.abs(got - drawn) < 1e-5, `at ${x.toFixed(2)},${z.toFixed(2)}: ${got} vs drawn ${drawn}`);
        if (drawn > townTileHeight(x, z) + 0.02) raised++;
        points++;
    }
    assert.ok(raised > 4000, `points on a walk surface: ${raised} of ${points}`);
});

test("a body on a pavement stands on the pavement as drawn, on the server and in practice alike; the atlas stores it to the bit", async () => {
    const own = townSurfacesFor([...OPEN].sort(), []);
    const region = {...source, half: 48, version: `${source.version}|region48`};
    const back = Atlas.fromBytes(Atlas.bake(region).toBytes());
    const centre = {x: 686.4, z: -284.3};
    const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
    const practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, OPEN, centre));
    let pavement = 0;
    for (let k = 0; k < 20_000; k++) {
        const x = (rand() * 2 - 1) * 47;
        const z = (rand() * 2 - 1) * 47;
        const drawn = townDrawnHeight(x, z, own);
        assert.equal(back.height(x, z), server.height(x, z), `stored at ${x},${z}`);
        assert.ok(Math.abs(practice.height(x + centre.x, z + centre.z) - server.height(x, z)) < 1e-9, `practice at ${x},${z}`);
        if (drawn < townTileHeight(x, z) + 0.1) continue;
        const cell = server.cell(x, z);
        if (!cell || cell.depth > 0 || cell.flags & 32) continue;
        const st = standingCell(server, x, z, "ground", drawn + 0.05);
        if (st.cell?.onRoof || st.cell?.onRock) continue;
        pavement++;
        assert.ok(Math.abs(st.ground - drawn) < 1e-5, `on the pavement at ${x.toFixed(2)},${z.toFixed(2)}: ${st.ground} vs ${drawn}`);
    }
    assert.ok(pavement > 200, `points on a pavement: ${pavement}`);
});

test("the town prebuild worker's walk triangles are the server's, so the page's control builds no scenery again", () => {
    // (`prebuild-worker.ts`: from its own build of the open set; the page primes them, `prebuild.ts`, and `townGround`
    // takes them for the same set in any order, none for another.)
    const open = [...OPEN].reverse();
    const worker = townControlWalkTris(townBuildData(open), open);
    const server = townSurfacesFor(open, []).tris;
    assert.equal(worker.length, server.length);
    assert.ok(worker.every((v, i) => v === server[i]), "the same triangles in the same order");
    primeTownControlWalk(open, worker);
    assert.equal(primedTownControlWalk([...OPEN].sort()), worker);
    assert.equal(primedTownControlWalk(OPEN.slice(1)), null);
    primeTownControlWalk([], new Float32Array(0));
});
