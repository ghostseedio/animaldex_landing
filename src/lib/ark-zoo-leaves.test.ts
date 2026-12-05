/**
 * LOOK (coordinator 70 for the owner, 12-05: "crude low-poly foreground plants: big flat-shaded dark polygon leaves near
 * the camera"): the zoo's broad-leaved plants draw real leaves (`zoo-leaves.ts`) in a leaf layer of their own, with
 * foliage normals that face up on both sides, a sway weight from the foot, and a two-triangle far card each; the grass
 * tufts' blades carry foliage normals; the leaf material keeps the back face's normal and lets the sun through.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {Geo} from "@/ark-scene/islands/town/render/kit";
import {broadLeaves, EDGE, type LeafKind} from "@/ark-scene/islands/town/render/zoo-leaves";
import {fern, Plot, tuft} from "@/ark-scene/islands/town/render/zoo-habitat";

const GREEN: [number, number, number] = [0.25, 0.48, 0.2];

function plot(): Plot {
    return new Plot({x: 0, z: 0, w: 20, d: 20, rot: 0}, () => 0, [], 1);
}

/** Every triangle's corners: finite, never degenerate; the normals' least up component. */
function check(geo: Geo, label: string): {minUp: number} {
    let minUp = Infinity;
    for (let t = 0; t < geo.triangles; t++) {
        const p = geo.pos.slice(t * 9, t * 9 + 9) as number[];
        for (const v of p) assert.ok(Number.isFinite(v), `${label}: a finite corner`);
        const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
        const vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
        const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
        assert.ok(area > 1e-7, `${label}: triangle ${t} has an area (${area})`);
        for (let k = 0; k < 3; k++) {
            const n = geo.nor.slice(t * 9 + k * 3, t * 9 + k * 3 + 3) as number[];
            assert.ok(Math.abs(Math.hypot(n[0], n[1], n[2]) - 1) < 1e-6, `${label}: a unit normal`);
            minUp = Math.min(minUp, n[1]);
        }
    }
    return {minUp};
}

test("each leaf kind: a real blade in full, a two-triangle card far, foliage normals facing up, the sway from the foot", () => {
    const counts: Record<LeafKind, number> = {paddle: 22, frond: 16, strap: 8};
    for (const kind of Object.keys(counts) as LeafKind[]) {
        const sink = {near: new Geo(), far: new Geo()};
        const drawn = broadLeaves(sink, [0, 0, 0], 1.6, GREEN, 7, 9, kind);
        // (A torn paddle keeps its triangles: its tears open between them.)
        assert.equal(drawn, counts[kind] * 9, `${kind}: triangles a leaf`);
        assert.equal(sink.far.triangles, 2 * 9, `${kind}: a far card a leaf`);
        for (const [geo, label] of [[sink.near, `${kind} near`], [sink.far, `${kind} far`]] as const) {
            const {minUp} = check(geo, label);
            // (Never a normal facing the ground: a leaf seen from below is lit as the plant is.)
            assert.ok(minUp > 0.3, `${label}: normals up (least ${minUp.toFixed(2)})`);
            assert.equal(geo.extra.length, geo.triangles * 3, `${label}: a sway weight a corner`);
            // (Each weight the distance along the leaf, plus EDGE at its margin: some of each.)
            const along = (geo.extra as number[]).map((v) => (v >= EDGE - 0.25 ? v - EDGE : v));
            assert.ok(Math.min(...along) >= 0 && Math.max(...along) <= 3, `${label}: sway weights from 0 at the foot`);
            assert.ok(geo.extra.some((v) => v >= EDGE - 0.25) && geo.extra.some((v) => v < EDGE - 0.25), `${label}: midrib and margin corners`);
        }
        // The leaves arch out: their tips well away from the crown.
        let reach = 0;
        for (let i = 0; i < sink.near.pos.length; i += 3) reach = Math.max(reach, Math.hypot(sink.near.pos[i], sink.near.pos[i + 2]));
        assert.ok(reach > 0.8, `${kind}: reaches ${reach.toFixed(2)} m`);
    }
});

test("fern: its leaves in the geo's leaf layer, never in the solid (no seat on a leaf); a stem stays in the solid", () => {
    const solid = new Geo();
    solid.leaves = {near: new Geo(), far: new Geo()};
    fern(solid, plot(), 1, 1, 1.5, GREEN, 11, 9);
    assert.equal(solid.triangles, 0, "nothing in the solid");
    assert.ok(solid.leaves.near.triangles >= 9 * 8, `${solid.leaves.near.triangles} leaf triangles`);
    fern(solid, plot(), 2, 2, 1.5, GREEN, 12, 9, 1.0);
    assert.ok(solid.triangles > 0, "the stem in the solid");
    // Without a leaf layer (the colliders' pass): drawn in the geo itself, as before.
    const bare = new Geo();
    fern(bare, plot(), 1, 1, 1.0, GREEN, 13, 9);
    assert.ok(bare.triangles > 0);
});

test("grass tufts: each blade's corners face up on both its faces (a flat face normal blackened the back)", () => {
    const geo = new Geo();
    geo.sheets = [];
    tuft(geo, plot(), 0, 0, 0.8, GREEN, 5, 9);
    assert.equal(geo.triangles, 18);
    const {minUp} = check(geo, "tuft");
    assert.ok(minUp > 0.7, `least up ${minUp.toFixed(2)}`);
    assert.deepEqual(geo.sheets, [0, 18], "still open sheets to the seat pass");
});

test("the leaf material: the back face's normal kept, the sun through the leaf, the sway by the corner's weight", async () => {
    const {leafMaterial} = await import("@/ark-scene/islands/town/render/nature");
    const {ShaderLib} = await import("three");
    for (const indoor of [false, true]) {
        const material = leafMaterial(indoor);
        const shader = {uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader};
        material.onBeforeCompile(shader as never, null as never);
        assert.match(shader.vertexShader, /attribute float aTag;/);
        assert.match(shader.vertexShader, /float lfEdge = step\(7\.75, aTag\);/);
        assert.match(shader.fragmentShader, /varying vec2 vLeaf;[\s\S]*float lfVein = /);
        assert.match(shader.vertexShader, /transformed\.xz \+= lfDir \* lfSway \* lfK \* lfAmp;/);
        assert.match(shader.fragmentShader, /#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal \*= faceDirection;/);
        assert.match(shader.fragmentShader, /directionalLights\[0\]\.color \* \(0\.03 \+ 0\.35 \* pow\(lfBack, 4\.0\)\)/);
        assert.notEqual(material.customProgramCacheKey(), leafMaterial(!indoor).customProgramCacheKey());
    }
});

test("the leaves' levels of detail: a 24 m cell each, full leaves near, the cards past the tier's distance plus the cell's half diagonal", async () => {
    const {leafLods, leafMaterial} = await import("@/ark-scene/islands/town/render/nature");
    const sink = {near: new Geo(), far: new Geo()};
    // Two plants 40 m apart: two cells.
    broadLeaves(sink, [2, 0, 2], 1.4, GREEN, 3, 9, "paddle");
    broadLeaves(sink, [42, 0, 2], 1.4, GREEN, 4, 9, "frond");
    const lods = leafLods(sink.near, sink.far, leafMaterial(false), 22, "test:leaves");
    assert.equal(lods.length, 2);
    for (const lod of lods) {
        assert.equal(lod.levels.length, 2);
        assert.equal(lod.levels[0].distance, 0);
        assert.ok(Math.abs(lod.levels[1].distance - (22 + 24 * 0.71)) < 1e-9, `${lod.levels[1].distance}`);
        assert.ok(Number.isFinite(lod.userData.leafPad));
    }
    const tris = (k: number) => lods.reduce((n, lod) => n + (lod.levels[k].object as unknown as {geometry: {getAttribute: (n: string) => {count: number}}}).geometry.getAttribute("position").count / 3, 0);
    assert.equal(tris(0), sink.near.triangles);
    assert.equal(tris(1), sink.far.triangles);
});
