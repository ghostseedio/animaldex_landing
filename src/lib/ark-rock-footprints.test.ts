/**
 * Rock colliders fitted from the drawn rocks (lane CONTACT, `src/ark-scene/collide/footprint.ts`, `rock-parts.ts`):
 * the asset rocks' columns are their GLBs' (`rock-footprints.json` in step with the files); a placed rock's colliders
 * cover what is drawn of it out of its ground and little else (its box was mostly air); every placed decor rock and
 * mountain piece is drawn as its circles; what is attached to a rock is on every part of it.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import path from "node:path";
import footprints from "@/ark-scene/collide/rock-footprints.json";
import {columnsOf} from "@/ark-scene/collide/footprint";
import {columnsFor, rockParts} from "@/ark-scene/collide/rock-parts";
import {buildColliders, colliderDistance, ofHost, type Collider} from "@/ark-scene/collide/colliders";
import {drawnRocks, type DrawnRock} from "@/ark-scene/map/rocks";
import {generatedShape, ROCK_ASSET_IDS, rockAssetInfo} from "@/ark-scene/rock-assets";
import {cachedRock, orient, ROCK_DETAIL} from "@/ark-scene/rock-shapes";
import {heightAt} from "@/ark-scene/world";

const ASSETS = path.join(process.cwd(), "public/ark/assets/v1");
const prints = footprints as unknown as Record<string, {file: string; sha: string}>;

test("the asset rocks' footprints are their GLBs' (run scripts/ark-rock-footprints.mts when a rock asset changes)", () => {
    for (const id of ROCK_ASSET_IDS) {
        const file = rockAssetInfo(id).lods.find((l) => l.level === "lod0")?.file;
        if (!file) continue;
        const own = prints[id];
        assert.ok(own, `${id}: no footprint`);
        assert.equal(own.file, file, `${id}: footprint of another file`);
        assert.equal(own.sha, createHash("sha256").update(readFileSync(path.join(ASSETS, file))).digest("hex").slice(0, 16), `${id}: ${file} changed since its footprint was fitted`);
    }
});

/**
 * A placed made rock against its own triangles set in the world: of the cells where its drawn surface stands out of the
 * ground, the share its colliders cover, and the share of its colliders' area over none of it.
 */
function fit(rock: DrawnRock, id: string): {covered: number; over: number; cells: number} {
    const p = rock.placed!;
    const shape = typeof p.shape === "string" ? generatedShape(p.shape)! : p.shape;
    const mesh = cachedRock(shape.style, shape.variant, ROCK_DETAIL[shape.style][0]);
    const turn = orient(p.up ?? [0, 1, 0], p.yaw);
    const world = new Float32Array(mesh.positions.length);
    for (let i = 0; i < mesh.positions.length; i += 3) {
        const [dx, dy, dz] = turn(mesh.positions[i] * p.scale, mesh.positions[i + 1] * p.scale, mesh.positions[i + 2] * p.scale);
        world[i] = p.x + dx;
        world[i + 1] = p.y + dy;
        world[i + 2] = p.z + dz;
    }
    // (A finer grid than the colliders' own, in the world.)
    const drawn = columnsOf(world, mesh.index, 80);
    const span = (drawn.y1 - drawn.y0) / 254;
    const parts = rockParts(p, id);
    let up = 0, covered = 0, inParts = 0, overNone = 0;
    for (let j = 0; j < drawn.n; j++) for (let i = 0; i < drawn.n; i++) {
        const k = j * drawn.n + i;
        const x = drawn.x0 + (i + 0.5) * drawn.cell;
        const z = drawn.z0 + (j + 0.5) * drawn.cell;
        const has = drawn.cols[2 * k] <= drawn.cols[2 * k + 1];
        const out = has && drawn.y0 + drawn.cols[2 * k + 1] * span > heightAt(x, z) + 0.08;
        const inside = parts.some((c) => Math.hypot(x - c.cx, z - c.cz) <= c.r);
        if (out) up++;
        if (out && inside) covered++;
        if (inside) inParts++;
        if (inside && !has) overNone++;
    }
    return {covered: up ? covered / up : 1, over: overNone / Math.max(inParts, 1), cells: up};
}

test("a placed rock's colliders cover what is drawn of it out of the ground, and little else (every made rock, as placed)", () => {
    const made = drawnRocks().filter((r) => r.placed && (typeof r.placed.shape !== "string" || generatedShape(r.placed.shape)));
    assert.ok(made.length > 100, `${made.length} made rocks`);
    let up = 0, covered = 0, worst = 1;
    let over = 0;
    made.forEach((rock, n) => {
        const f = fit(rock, `rock:${n}`);
        up += f.cells;
        covered += f.covered * f.cells;
        over += f.over;
        if (f.cells > 40) worst = Math.min(worst, f.covered);
    });
    assert.ok(covered / up >= 0.95, `covers ${((covered / up) * 100).toFixed(1)}% of what stands out of the ground`);
    assert.ok(over / made.length <= 0.22, `${((over / made.length) * 100).toFixed(1)}% of their circles over no rock`);
    assert.ok(worst >= 0.8, `the worst rock covered ${(worst * 100).toFixed(1)}%`);
});

test("every placed rock is drawn as its circles, each inside its old box's reach, together well under the boxes' area", () => {
    const rocks = drawnRocks();
    const placed = rocks.filter((r) => r.placed);
    assert.ok(placed.length > rocks.length * 0.95, `${placed.length} of ${rocks.length} rocks with their shapes`);
    let boxArea = 0;
    let partArea = 0;
    let all = 0;
    let proud = 0;
    placed.forEach((rock, n) => {
        assert.ok(columnsFor(rock.placed!.shape), `rock ${n}: shape not known`);
        const parts = rockParts(rock.placed!, `rock:${n}`);
        assert.ok(parts.length <= 8, `rock ${n}: ${parts.length} parts`);
        for (const p of parts) {
            assert.ok(Math.hypot(p.cx - rock.x, p.cz - rock.z) <= rock.reach + 0.05, `rock ${n}: a part outside its reach`);
            // (Its top is the drawn rock's own: the box's was an ellipsoid's, lower than a leaning rock's real top at times.)
            assert.ok(p.y1 > p.y0 + 0.1, `rock ${n}: a part with no height`);
            all++;
            if (p.y1 > heightAt(p.cx, p.cz)) proud++;
        }
        boxArea += (rock.hx1 - rock.hx0) * (rock.hz1 - rock.hz0);
        partArea += parts.reduce((a, p) => a + Math.PI * p.r * p.r, 0);
    });
    // (A sliver at a cliff rock's rim may have its middle's ground over the rock's edge it covers.)
    assert.ok(proud >= all * 0.99, `${proud} of ${all} parts stand over the ground at their middles`);
    // (The circles overlap one another: their summed area is more than their union's. Still well under the boxes'.)
    assert.ok(partArea < boxArea * 0.85, `parts ${partArea.toFixed(0)} m² against boxes ${boxArea.toFixed(0)} m²`);
});

test("the colliders: each rock as its parts, named by its host; what is attached to it is on every part", () => {
    const list = buildColliders(null);
    const rocks = list.filter((c) => c.kind === "rock");
    const parts = rocks.filter((c) => /^rock:[^:]+:\d+$/.test(c.id));
    assert.ok(parts.length > rocks.length * 0.95, `${parts.length} of ${rocks.length} rock colliders fitted`);
    // (Every drawn rock: its first part, or its box for a shape not known.)
    assert.equal(rocks.filter((c) => c.id.endsWith(":0") || /^rock:[^:]+$/.test(c.id)).length, drawnRocks().length, "every drawn rock");
    const decor = parts.find((c) => c.id.startsWith("rock:decor"))!;
    const host = decor.id.split(":")[1];
    const own: Collider[] = rocks.filter((c) => c.id.startsWith(`rock:${host}:`));
    for (const c of own) assert.ok(ofHost(c, host));
    assert.equal(ofHost(decor, `${host}0`), false, "another rock's");
    assert.equal(ofHost(decor, null), false);
    assert.ok(colliderDistance(decor, decor.cx, decor.cz) < 0);
});
