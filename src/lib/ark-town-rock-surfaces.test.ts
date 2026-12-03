import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {Matrix4, Quaternion, Vector3} from "three";
import {LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {RockSurfaces} from "@/ark-control/rock-surfaces";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townBuildData} from "@/ark-scene/islands/town/render/index";
import {ROCK_STRIDE} from "@/ark-scene/islands/town/render/rock-instances";

/**
 * The town zoo's rocks are solid as drawn (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "town rocks: same").
 * The zoo's boulders, crags and slabs and the zoo houses' rockwork are drawn as instances of the kit's rock shapes; the
 * walkers had each as a box or a circle inside it, a wall only. Over 11,444 points on the 834 drawn rocks' tops a body
 * stood on the drawn top at 0.4 % (98.5 % sunk into the rock, p50 1.14 m, p95 1.97 m under its top), and of a lizard's
 * steps across them 16.0 % were inside a drawn rock (a fox's 12.4 %). Now the walkers' terrain (`islands.ts` townRocks:
 * `islands/town/drawn-rocks.ts`, the renderer's own records) stands it on the drawn triangles and walks it round them, on
 * the server, live and in practice alike; the rock solids they stand for are left out.
 */

const OPEN = launchEnclosures();
let source: CellSource;
let server: LazyTerrain;
let rocks: RockSurfaces;

before(async () => {
    source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    server = new LazyTerrain(source, 1 << 21);
    rocks = source.rocks!;
});

/** Points on a rock's drawn top (over the ground there), across its footprint. */
function topPoints(p: {m: readonly number[]}, k = 3): Array<{x: number; z: number; y: number}> {
    const out: Array<{x: number; z: number; y: number}> = [];
    const sx = Math.hypot(p.m[0], p.m[1], p.m[2]);
    const sz = Math.hypot(p.m[8], p.m[9], p.m[10]);
    for (let i = -k; i <= k; i++)
        for (let j = -k; j <= k; j++) {
            const x = p.m[12] + (i / (k + 0.5)) * sx + 0.0371;
            const z = p.m[14] + (j / (k + 0.5)) * sz + 0.0613;
            const y = rocks.top(x, z)?.y;
            if (y !== undefined && y > server.height(x, z) + 0.03) out.push({x, z, y});
        }
    return out;
}

test("every rock the zoo draws is the walkers', placed as the renderer places it", () => {
    const records: number[] = [];
    townBuildData(OPEN).zoo.chunks.forEach((c) => c.solid.rocks?.forEach((v) => records.push(v)));
    const n = records.length / ROCK_STRIDE;
    assert.ok(n > 300 && rocks.places.length > n + 400, `zoo rocks ${n}, the walkers' ${rocks.places.length} (with the houses')`);
    // (`RockInstances`: its position, its turn about +y by minus the record's, its scale.)
    // (Each one among the walkers', to the micrometre: the open set's order may differ, the rocks may not.)
    const m = new Matrix4();
    const key = (e: ArrayLike<number>) => Array.from(e, (v) => Math.round(v * 1e6)).join(",");
    const walkers = new Set(rocks.places.map((p) => key(p.m)));
    for (let i = 0; i < n; i++) {
        const o = i * ROCK_STRIDE;
        m.compose(new Vector3(records[o], records[o + 1], records[o + 2]), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -records[o + 6]), new Vector3(records[o + 3], records[o + 4], records[o + 5]));
        assert.ok(walkers.has(key(m.elements)), `the zoo's rock ${i} at ${records[o].toFixed(2)},${records[o + 2].toFixed(2)} is not the walkers'`);
    }
    // (The rock solids the drawn rocks stand for are left out: none is left with a drawn rock over its middle.)
    for (const s of source.solids ?? []) {
        if (s.kind !== "rock" || s.id.includes(":rim") || s.shape === "segment") continue;
        assert.equal(rocks.top(s.x, s.z), null, `${s.id} under a drawn rock`);
    }
});

test("a body on a zoo rock stands on its drawn top, on the server and in practice alike", async () => {
    const back = RockSurfaces.fromStored(rocks.stored());
    const centre = {x: 686.4, z: -284.3};
    const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
    const practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, OPEN, centre));
    let points = 0;
    const off: string[] = [];
    for (const p of rocks.places.filter((_, k) => k % 3 === 0)) {
        for (const q of topPoints(p)) {
            const cell = server.cell(q.x, q.z);
            if (!cell || cell.depth > 0) continue;
            points++;
            assert.deepEqual(back.top(q.x, q.z), rocks.top(q.x, q.z), `stored at ${q.x},${q.z}`);
            const here = standingCell(server, q.x, q.z, "ground", q.y + 0.3);
            // (A shelter's roof or a pool's rim over a rock drawn under it: stood on, as drawn.)
            const onOther = (server.solids?.near(q.x, q.z, 0.01) ?? []).some((s) => s.kind !== "rock" && Math.abs(s.y1 - here.ground) < 0.03);
            if (!onOther && Math.abs(here.ground - q.y) > 0.02) off.push(`${p.id} at ${q.x.toFixed(2)},${q.z.toFixed(2)}: ${(here.ground - q.y).toFixed(2)} m`);
            const there = standingCell(practice, q.x + centre.x, q.z + centre.z, "ground", q.y + 0.3);
            assert.ok(Math.abs(there.ground - here.ground) < 1e-6 || onOther, `practice at ${q.x},${q.z}: ${there.ground} vs ${here.ground}`);
        }
    }
    assert.ok(points > 3000, `points: ${points}`);
    assert.ok(off.length <= points * 0.003, `${off.length} of ${points} off the drawn top: ${off.slice(0, 5).join("; ")}`);
});

test("a lizard and a fox walked across the zoo's rocks stop at them or go onto them, never into them", () => {
    const bad: string[] = [];
    let steps = 0;
    for (const slug of ["common-wall-lizard", "red-fox"]) {
        const a = abilitiesOf(slug);
        const facts: AnimalFacts = {id: "p", slug, zone: "grassland", area: null, enclosure: null};
        for (const p of rocks.places.filter((_, k) => k % 3 === 0)) {
            const cx = p.m[12];
            const cz = p.m[14];
            const R = Math.max(Math.hypot(p.m[0], p.m[2]), Math.hypot(p.m[8], p.m[10])) + 0.5;
            for (const h of [0.0371, 1.6079]) {
                const dx = Math.sin(h);
                const dz = Math.cos(h);
                let x = cx - dx * R;
                let z = cz - dz * R;
                const st0 = standingCell(server, x, z, "ground", server.height(x, z));
                if (!st0.cell || st0.cell.depth > 0) continue;
                let y = st0.ground;
                // (A line that starts inside a neighbour, a rockwork's next boulder: not a walk.)
                let startIn = false;
                rocks.spans(x, z, (_id, lo, hi) => (startIn ||= y < hi - 0.02 && y + a.height > lo + 0.02), server.height(x, z));
                if (startIn) continue;
                for (let s = 0.02; s <= 2 * R; s += 0.02) {
                    const nx = cx - dx * R + dx * s;
                    const nz = cz - dz * R + dz * s;
                    const st = standingCell(server, nx, nz, "ground", rockStepOnto(a, server, nx, nz, y) ?? y);
                    if (!st.cell || pathVerdict(a, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                    x = nx;
                    z = nz;
                    y = st.ground;
                    steps++;
                    rocks.spans(x, z, (id, lo, hi) => {
                        if (y < hi - 0.02 && y + a.height > lo + 0.02) bad.push(`${slug} in ${id} at ${x.toFixed(2)},${z.toFixed(2)}`);
                    }, server.height(x, z));
                }
            }
        }
    }
    assert.ok(steps > 8000, `steps ${steps}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps in a drawn rock`);
});
