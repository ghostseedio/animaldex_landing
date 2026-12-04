import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import path from "node:path";
import meshes from "@/ark-scene/collide/rock-meshes.json";
import {Atlas, LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {RockSurfaces, tiltOnto} from "@/ark-control/rock-surfaces";
import {abilitiesOf} from "@/ark-control/species";
import {pathVerdict, rockStepOnto, type AnimalFacts} from "@/ark-control/rules";
import {FACE_STEP, NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {isDrawnPart} from "@/ark-control/rock-surfaces";
import {newMotion, validatePose} from "@/ark-control/validate";
import {practiceWildSource} from "@/ark-practice/terrain";
import {DRAWN_LANDFORMS, landformMeshKey} from "@/ark-scene/islands/wild/art/landform-meshes";
import {drawnButtressPlaces, drawnColumnPlaces, drawnLandformPlaces, drawnLogPlaces, drawnRockPlaces, drawnRockSurfaces} from "@/ark-scene/collide/rock-surfaces";
import {floorAssetInfo, floorPlacements, FLOOR_LOG_IDS} from "@/ark-scene/floor-assets";
import {buildColliders} from "@/ark-scene/collide/colliders";
import {drawnRocks} from "@/ark-scene/map/rocks";
import {worldDecor} from "@/ark-scene/decor";
import {generatedShape, rockAssetFor, rockAssetInfo, rockAttachPoints, ROCK_ASSET_IDS, steepSink} from "@/ark-scene/rock-assets";
import {drawnRockIds} from "@/ark-scene/collide/colliders";
import {worldSampler} from "@/ark-scene/world-sampler";

/**
 * A body stands on a rock where the rock is drawn (lane SURFACES, the owner 2026-12-03: "rocks need better collision. A
 * small lizard trying to walk around one doesn't work; again it appears sitting in mid air. It should be able to stick to
 * all its sides and roundedness"). The wild island's rocks were their colliders' circles, each with one flat top (the
 * highest of what it covered) and reaching past the drawn rock: a lizard walking across a boulder stood more than 2 cm off
 * the drawn rock at 31 % of its steps (p95 136 cm, 7.5 m at worst), on the circles' tops past the rock's rim and over its
 * rounded flanks. Now the walkers' terrain (`ark-control/rock-surfaces.ts`, the page's and the server's alike) stands it
 * on the rock's own triangles, set where the renderer draws them, its body normal to them, and a climber goes up any of
 * its faces: up one too steep to step (`movement.ts` faceStep) a pace at a time, held beside it at its height
 * (`terrain.ts` rockFaceAt), where before it went up the face in one step (26 cm in a frame on an upright face, 74 cm
 * through an overhang onto its top). Only what rises from under its feet is stood on (`rock-surfaces.ts` reach): under
 * an overhang it stays under it.
 */

/** Drawn rock within 4 cm of a point, solid at a height (a face a climber is held on). */
function besideRock(rocks: RockSurfaces, x: number, z: number, y: number): boolean {
    for (let r = 0.01; r <= 0.04; r += 0.01) {
        for (let k = 0; k < 16; k++) {
            let held = false;
            rocks.spans(x + Math.sin((k * Math.PI) / 8) * r, z + Math.cos((k * Math.PI) / 8) * r, (_id, lo, hi) => (held ||= lo <= y + 0.02 && hi >= y - 0.005));
            if (held) return true;
        }
    }
    return false;
}

let island: CellSource;
let server: LazyTerrain;
const lizard = abilitiesOf("common-wall-lizard");
const facts: AnimalFacts = {id: "a", slug: "common-wall-lizard", zone: "grassland", area: null, enclosure: null};

before(async () => {
    island = await openIsland("wild", {code: "test"});
    server = new LazyTerrain(island, 1 << 21);
});

test("the asset rocks' and fallen logs' drawn triangles are their GLBs' (run scripts/ark-rock-meshes.mts when a rock asset changes)", () => {
    const stored = meshes as unknown as Record<string, {file: string; sha: string}>;
    for (const id of [...ROCK_ASSET_IDS, ...FLOOR_LOG_IDS]) {
        const file = (ROCK_ASSET_IDS.includes(id) ? rockAssetInfo(id) : floorAssetInfo(id)).lods.find((l) => l.level === "lod0")?.file;
        if (!file || file.startsWith("gen:")) continue;
        assert.ok(stored[id], `${id}: no drawn triangles`);
        assert.equal(stored[id].file, file, `${id}: triangles of another file`);
        assert.equal(stored[id].sha, createHash("sha256").update(readFileSync(path.join(process.cwd(), "public/ark/assets/v1", file))).digest("hex").slice(0, 16), `${id}: ${file} changed since its triangles were read`);
    }
    // (WORLD-ART's landforms drawn from their files.)
    for (const asset of DRAWN_LANDFORMS) {
        const key = landformMeshKey(asset);
        const file = `rocks/${asset}.lod0.glb`;
        assert.ok(stored[key], `${key}: no drawn triangles`);
        assert.equal(stored[key].file, file, `${key}: triangles of another file`);
        assert.equal(stored[key].sha, createHash("sha256").update(readFileSync(path.join(process.cwd(), "public/ark/assets/v1", file))).digest("hex").slice(0, 16), `${key}: ${file} changed since its triangles were read`);
    }
});

test("every solid drawn rock is placed as drawn: its colliders' id, and its asset's attach points on its surface", () => {
    const places = drawnRockPlaces().filter((p) => p.id.startsWith("rock"));
    const ids = new Set(drawnRockIds());
    assert.ok(places.length > 950 && places.length <= drawnRocks().length, `places: ${places.length} of ${drawnRocks().length}`);
    for (const p of places) assert.ok(ids.has(p.id), `${p.id}: not a collider's rock`);
    // (The asset lane's attach points were measured on the drawn lod0 surface: the rocks not set down into a slope.)
    const rocks = drawnRockSurfaces();
    const off: number[] = [];
    let k = 0;
    const rockIds = drawnRockIds();
    for (const item of worldDecor()) {
        if (item.kind !== "rock") continue;
        const id = rockIds[k++];
        const placed = rockAssetFor(item);
        if (!placed || generatedShape(placed.id) || steepSink(placed.x, placed.z, placed.scale, rockAssetInfo(placed.id).bounds.max[1]) > 0.01) continue;
        for (const a of rockAttachPoints(placed)) {
            if (a.normal.y < 0.5) continue;
            const hit = rocks.top(a.position.x, a.position.z, a.position.y + 0.2, -Infinity, id);
            assert.ok(hit, `${id}: nothing drawn under its attach point`);
            off.push(Math.abs(hit.y - a.position.y));
        }
    }
    off.sort((a, b) => a - b);
    assert.ok(off.length > 1000, `attach points: ${off.length}`);
    assert.ok(off[Math.floor(off.length * 0.95)] < 0.03, `attach points off the drawn surface, p95 ${off[Math.floor(off.length * 0.95)]}`);
});

test("a lizard walked across the rocks stands on the drawn rock at every step, never in mid air, never in the rock", () => {
    const rocks = server.rocks!;
    assert.ok(rocks, "the v3 wild terrain has the drawn rocks");
    let steps = 0;
    let onRock = 0;
    const bad: string[] = [];
    for (const p of rocks.places.filter((_, i) => i % 23 === 0)) {
        const cx = p.m[12];
        const cz = p.m[14];
        for (const h of [0.0371, 1.6079]) {
            const dx = Math.sin(h);
            const dz = Math.cos(h);
            const L = 4;
            let x = cx - dx * L;
            let z = cz - dz * L;
            let y = standingCell(server, x, z, "ground", Math.max(server.height(x, z), rocks.top(x, z)?.y ?? -Infinity)).ground;
            for (let s = 0.02; s <= 2 * L; s += 0.02) {
                const nx = cx - dx * L + dx * s;
                const nz = cz - dz * L + dz * s;
                const st = standingCell(server, nx, nz, "ground", rockStepOnto(lizard, server, nx, nz, y) ?? y);
                if (pathVerdict(lizard, facts, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                x = nx;
                z = nz;
                y = st.ground;
                // (On a solid's flat top that is no drawn rock: WORLD-ART's landforms, the logs.)
                if (st.cell?.onRock && !st.cell.rockNormal) continue;
                steps++;
                const under = rocks.top(x, z, y + 0.05);
                const g = server.height(x, z);
                const drawn = under && under.y > g ? under.y : g;
                if (under && under.y > g + 0.01) onRock++;
                if (Math.abs(y - drawn) > 0.01) bad.push(`${p.id} at ${x.toFixed(2)},${z.toFixed(2)}: ${(100 * (y - drawn)).toFixed(1)} cm off`);
                rocks.spans(x, z, (id, lo, hi) => {
                    if (y < hi - 0.02 && y + lizard.height > lo + 0.02) bad.push(`${id} at ${x.toFixed(2)},${z.toFixed(2)}: in the rock`);
                });
            }
        }
    }
    assert.ok(steps > 10_000 && onRock > 2000, `steps ${steps}, on a rock ${onRock}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps off the drawn rock`);
});

test("steered over a boulder, a wall lizard climbs its side and its top on the drawn triangles, normal to them, never corrected", () => {
    const rocks = server.rocks!;
    // (A boulder a metre or so tall, standing clear on dry, gentle ground: nothing else drawn or solid on the way.)
    const clear = (p: (typeof rocks.places)[number]) => {
        const cx = p.m[12];
        const cz = p.m[14];
        if (rocks.peak(p.id) - server.height(cx, cz) < 0.8) return false;
        for (let x = cx - 3; x <= cx + 3; x += 0.1) {
            const c = server.cell(x, cz);
            if (!c || c.depth > 0 || Math.abs(server.height(x + 0.1, cz) - server.height(x, cz)) > 0.05) return false;
            let other = false;
            // (Its face on this line rising from the ground: no overhang, which a body on its feet only goes under.)
            rocks.spans(x, cz, (id, lo) => (other ||= id !== p.id || lo > server.height(x, cz) + 0.02));
            for (const s of server.solids!.near(x, cz, 0.3)) if (!s.id.startsWith(`${p.id}:`)) other = true;
            if (other) return false;
        }
        return true;
    };
    const target = rocks.places.find((p) => p.shape === "asset:boulder-a" && clear(p)) ?? rocks.places.find(clear);
    assert.ok(target, "a boulder");
    const cx = target.m[12];
    const cz = target.m[14];
    const sx = cx - 3;
    const ctx = {a: lizard, facts, terrain: server, sig: null, smooth: true};
    let s = startMover({x: sx, y: server.height(sx, cz), z: cz, yaw: Math.PI / 2, mode: "ground"}, ctx);
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: "ground", clip: "idle", speed: 0}, 1_000_000);
    const rejected: string[] = [];
    let high = -Infinity;
    let tilted = 0;
    const off: string[] = [];
    let rise = 0;
    let y0 = s.y;
    let faces = 0;
    for (let i = 1; i <= 60 * 60 && s.x < cx + 3; i++) {
        s = stepMover(s, {...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, run: true}, 1 / 60, ctx);
        const under = rocks.top(s.x, s.z, s.y + 0.05);
        const g = server.height(s.x, s.z);
        const drawn = under && under.y > g ? under.y : g;
        // (Over what it stands on, held on a face: drawn rock beside it, within 4 cm, at its feet' height.)
        const face = s.y > drawn + 0.005;
        if (face) faces++;
        if (face ? !besideRock(rocks, s.x, s.z, s.y) : Math.abs(s.y - drawn) > 0.005) off.push(`${s.x.toFixed(2)}: ${(100 * (s.y - drawn)).toFixed(1)} cm`);
        if (!face && under && under.y > g + 0.01) {
            high = Math.max(high, s.y);
            const want = tiltOnto(under.nx, under.ny, under.nz, s.yaw);
            assert.ok(Math.abs(s.pitch - want.pitch) < 1e-9 && Math.abs(s.roll - want.roll) < 1e-9, `at ${s.x.toFixed(2)}: its body normal to the rock`);
            if (Math.abs(s.pitch) > 0.5) tilted++;
        }
        rise = Math.max(rise, Math.abs(s.y - y0));
        y0 = s.y;
        if (i % 6) continue;
        const now = 1_000_000 + Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
        if (v.kind === "reject") rejected.push(`${v.reason} at ${s.x.toFixed(2)}`);
    }
    assert.ok(s.x >= cx + 3, `over it and down the far side (stopped at ${s.x.toFixed(2)}, the boulder at ${cx.toFixed(2)})`);
    // (Its top along the way it went: the highest drawn on that line.)
    let crest = -Infinity;
    for (let x = cx - 3; x <= cx + 3; x += 0.01) crest = Math.max(crest, rocks.top(x, cz)?.y ?? -Infinity);
    assert.ok(high > crest - 0.02, `up to its top (${high.toFixed(3)} of ${crest.toFixed(3)})`);
    assert.ok(tilted > 10, `on its steep sides, its body turned onto them (${tilted} frames)`);
    assert.deepEqual(off.slice(0, 5), [], `${off.length} frames off the drawn rock`);
    assert.deepEqual(rejected, [], "never corrected");
    // (Up its face a wire-grid step (2 cm across) at a time: on a face near upright, a rise of a few centimetres.)
    assert.ok(rise <= FACE_STEP + 0.01, `never a jump up or down its face: ${rise.toFixed(3)} m in a frame (${faces} frames held on a face)`);
});

test("a wall lizard walking in under a boulder's overhang stays under it: never up through the rock onto its top", () => {
    const rocks = server.rocks!;
    // (A boulder leaning out over the ground on this line: a stretch of it starting a hand or more over the ground.)
    const leaning = (p: (typeof rocks.places)[number]) => {
        const cx = p.m[12];
        const cz = p.m[14];
        if (rocks.peak(p.id) - server.height(cx, cz) < 0.8) return false;
        let over = false;
        for (let x = cx - 3; x <= cx; x += 0.05) {
            const c = server.cell(x, cz);
            if (!c || c.depth > 0) return false;
            let other = false;
            rocks.spans(x, cz, (id, lo) => {
                other ||= id !== p.id;
                over ||= id === p.id && lo > server.height(x, cz) + 0.3;
            });
            for (const s of server.solids!.near(x, cz, 0.3)) if (!s.id.startsWith(`${p.id}:`)) other = true;
            if (other) return false;
        }
        return over;
    };
    const target = rocks.places.find(leaning);
    assert.ok(target, "a leaning boulder");
    const cx = target.m[12];
    const cz = target.m[14];
    const sx = cx - 3;
    const ctx = {a: lizard, facts, terrain: server, sig: null, smooth: true};
    let s = startMover({x: sx, y: server.height(sx, cz), z: cz, yaw: Math.PI / 2, mode: "ground"}, ctx);
    let rise = 0;
    let where = "";
    const inside: string[] = [];
    for (let i = 1; i <= 60 * 20; i++) {
        const y0 = s.y;
        s = stepMover(s, {...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, run: true}, 1 / 60, ctx);
        // (On a rock or held on its face; the ground's own steepness here is the ground's.)
        if (s.y > server.height(s.x, s.z) + 0.005 && Math.abs(s.y - y0) > rise) {
            rise = Math.abs(s.y - y0);
            where = `${target.id} at ${s.x.toFixed(2)},${s.z.toFixed(2)} from ${y0.toFixed(3)} to ${s.y.toFixed(3)}`;
        }
        rocks.spans(s.x, s.z, (id, lo, hi) => {
            if (s.y > lo + 0.01 && s.y < hi - 0.01) inside.push(`${id} at ${s.x.toFixed(2)}: ${s.y.toFixed(3)} in ${lo.toFixed(2)}..${hi.toFixed(2)}`);
        });
    }
    assert.ok(rise <= FACE_STEP + 0.01, `never popped up through it: ${rise.toFixed(3)} m in a frame (${where})`);
    assert.deepEqual(inside.slice(0, 5), [], "never inside the rock");
});

test("the atlas stores the drawn rocks to the bit; practice's wild terrain stands a body where the server does", () => {
    const region = {...island, half: 48, version: `${island.version}|region48`};
    const back = Atlas.fromBytes(Atlas.bake(region).toBytes());
    assert.ok(back.rocks, "stored");
    const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    const live = island.rocks as RockSurfaces;
    let checked = 0;
    for (const p of live.places) {
        const cx = p.m[12];
        const cz = p.m[14];
        for (let k = 0; k < 12; k++) {
            const x = cx + Math.cos(k * 2.4) * 0.13 * k;
            const z = cz + Math.sin(k * 2.4) * 0.13 * k;
            const a = live.top(x, z);
            const there = standingCell(practice, x, z, "ground", 1000);
            const here = standingCell(server, x, z, "ground", 1000);
            assert.equal(there.ground, here.ground, `practice at ${x},${z}`);
            if (Math.abs(x) < 47 && Math.abs(z) < 47) assert.deepEqual(back.rocks!.top(x, z), a, `stored at ${x},${z}`);
            checked++;
        }
    }
    assert.ok(checked > 10_000, `points: ${checked}`);
});

test("a bearded dragon walked over the fallen logs climbs onto the drawn bark or stops at it, never through a log, never in mid air", () => {
    // (The owner 2026-12-03, steering a bearded dragon: "just walked through a fallen log". Before: three circles along each
    // log with gaps between, standing it on their flat tops; 5.7 % of its steps across a log were inside it, 21.5 % in mid air.)
    const rocks = server.rocks!;
    const logs = drawnLogPlaces();
    assert.equal(logs.length, floorPlacements().filter((p) => p.id.startsWith("log-")).length, "every fallen log drawn");
    // (Every log's circles are its drawn log's parts: walked round and stood on as drawn, never as circles.)
    const circles = buildColliders(null).filter((c) => c.kind === "log" && c.id.startsWith("log:"));
    assert.ok(circles.length >= logs.length * 3 - 3 && circles.every((c) => isDrawnPart(rocks, c)), "the logs' circles are their drawn logs'");
    const dragon = abilitiesOf("central-bearded-dragon");
    const df: AnimalFacts = {...facts, slug: "central-bearded-dragon"};
    let steps = 0;
    let onLog = 0;
    const bad: string[] = [];
    for (const p of logs.filter((_, i) => i % 11 === 0)) {
        const cx = p.m[12];
        const cz = p.m[14];
        // (Across it: square to its length, its local x.)
        const along = Math.atan2(p.m[0], p.m[2]);
        for (const h of [along + Math.PI / 2, along + Math.PI / 2 + 0.4]) {
            const dx = Math.sin(h);
            const dz = Math.cos(h);
            const L = 2.5;
            let x = cx - dx * L;
            let z = cz - dz * L;
            let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
            for (let s = 0.02; s <= 2 * L; s += 0.02) {
                const nx = cx - dx * L + dx * s;
                const nz = cz - dz * L + dz * s;
                const st = standingCell(server, nx, nz, "ground", rockStepOnto(dragon, server, nx, nz, y) ?? y);
                if (pathVerdict(dragon, df, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                x = nx;
                z = nz;
                y = st.ground;
                if (st.cell?.onRock && !st.cell.rockNormal) continue;
                steps++;
                const under = rocks.top(x, z, y + 0.05);
                const g = server.height(x, z);
                const drawn = under && under.y > g ? under.y : g;
                if (under?.id.startsWith("log:") && under.y > g + 0.01) onLog++;
                if (Math.abs(y - drawn) > 0.01) bad.push(`${p.id} at ${x.toFixed(2)},${z.toFixed(2)}: ${(100 * (y - drawn)).toFixed(1)} cm off`);
                rocks.spans(x, z, (id, lo, hi) => {
                    if (y < hi - 0.02 && y + dragon.height > lo + 0.02) bad.push(`${id} at ${x.toFixed(2)},${z.toFixed(2)}: in it`);
                });
            }
        }
    }
    assert.ok(steps > 5000 && onLog > 300, `steps ${steps}, on a log ${onLog}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps off the drawn bark or in a log`);
});

test("a macaque walked in toward a buttressed jungle tree goes onto a fin or stops at it, never through it", () => {
    // (The owner 2026-12-03, a macaque in the rainforest walking "straight through the thick buttress fins": before, the
    // fins had no collision at all; 15.8 % of its walks in toward a buttressed trunk went into a fin, up to 2.3 m deep.)
    const rocks = server.rocks!;
    const fins = drawnButtressPlaces();
    assert.ok(fins.length > 300 && fins.every((p) => rocks.has(p.id)), `buttressed feet: ${fins.length}`);
    const macaque = abilitiesOf("long-tailed-macaque");
    const mf: AnimalFacts = {...facts, slug: "long-tailed-macaque", zone: "rainforest" as AnimalFacts["zone"]};
    let steps = 0;
    let onFin = 0;
    const bad: string[] = [];
    for (const p of fins.filter((_, i) => i % 13 === 0)) {
        const cx = p.m[12];
        const cz = p.m[14];
        const r = Math.hypot(p.m[0], p.m[1], p.m[2]);
        for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2 + 0.11;
            const dx = Math.cos(ang);
            const dz = Math.sin(ang);
            const L = 6 * r + 1;
            let x = cx + dx * L;
            let z = cz + dz * L;
            let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
            for (let s = 0.02; s < L; s += 0.02) {
                const nx = cx + dx * (L - s);
                const nz = cz + dz * (L - s);
                const st = standingCell(server, nx, nz, "ground", rockStepOnto(macaque, server, nx, nz, y) ?? y);
                if (!st.cell || pathVerdict(macaque, mf, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                x = nx;
                z = nz;
                y = st.ground;
                if (st.cell.onRock && !st.cell.rockNormal) continue;
                steps++;
                const under = rocks.top(x, z, y + 0.05);
                const g = server.height(x, z);
                const drawn = under && under.y > g ? under.y : g;
                if (under?.id.startsWith("buttress:") && under.y > g + 0.01) onFin++;
                if (Math.abs(y - drawn) > 0.01) bad.push(`${p.id} at ${x.toFixed(2)},${z.toFixed(2)}: ${(100 * (y - drawn)).toFixed(1)} cm off`);
                rocks.spans(x, z, (id, lo, hi) => {
                    if (id.startsWith("buttress:") && y < hi - 0.02 && y + macaque.height > lo + 0.02) bad.push(`${id} at ${x.toFixed(2)},${z.toFixed(2)}: in a fin`);
                });
            }
        }
    }
    assert.ok(steps > 20_000 && onFin > 500, `steps ${steps}, on a fin ${onFin}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps in a fin or off the drawn surface`);
});

test("an ibis walked in toward the buttes, hoodoos and sea stacks and the blocks fallen round them goes up their skirts or stops at them, never into them; a landing on a top is on the drawn top", () => {
    // (The owner 2026-12-03, an ibis half inside a butte's foot: the columns were circles a little inside their widest
    // with one flat top; 17 % of an ibis's walks in toward one went into it, and a landing over a hoodoo's caprock came
    // down 13 m off it.)
    const rocks = server.rocks!;
    const columns = drawnColumnPlaces();
    assert.ok(columns.length >= 30 && columns.every((p) => rocks.has(p.id)), `columns: ${columns.length}`);
    const ibis = abilitiesOf("black-headed-ibis");
    const bf: AnimalFacts = {...facts, slug: "black-headed-ibis", zone: "desert" as AnimalFacts["zone"]};
    let steps = 0;
    let onRock = 0;
    let landings = 0;
    const bad: string[] = [];
    const inside = (x: number, z: number, y: number, height: number) => {
        let hit: string | null = null;
        rocks.spans(x, z, (id, lo, hi) => {
            if (id.startsWith("landform:") && y < hi - 0.02 && y + height > lo + 0.02) hit = id;
        }, server.height(x, z));
        return hit;
    };
    for (const p of columns) {
        const cx = p.m[12];
        const cz = p.m[14];
        const talus = p.shape.startsWith("talus:");
        const r = Math.hypot(p.m[0], p.m[1], p.m[2]) * (p.shape.includes("butte") ? 19 : p.shape.includes("stack") ? 6 : 2.6) * 1.35;
        // (Down onto its top from over it: a column's middle; a fallen block's, inside its narrower side.)
        const over = talus ? 0.3 * Math.min(Math.hypot(p.m[0], p.m[1], p.m[2]), Math.hypot(p.m[8], p.m[9], p.m[10])) : 0.1 * r;
        for (let k = 0; k < 6; k++) {
            const x = cx + Math.cos(k) * over;
            const z = cz + Math.sin(k) * over;
            const top = rocks.top(x, z);
            // (A top under the ground, a column's buried skirt or a block's sunk corner, is not landed on.)
            if (!top || top.y < server.height(x, z) + 0.05) continue;
            landings++;
            const at = standingCell(server, x, z, "ground", top.y + 0.3).ground;
            if (Math.abs(at - top.y) > 0.01) bad.push(`${p.id}: a landing at ${at.toFixed(2)} over its top at ${top.y.toFixed(2)}`);
        }
        for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + 0.11;
            const dx = Math.cos(ang);
            const dz = Math.sin(ang);
            const L = 1.5 * r + 2;
            let x = cx + dx * L;
            let z = cz + dz * L;
            let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
            // (Its start in a neighbour: a hoodoo stands in its butte's skirt.)
            if (inside(x, z, y, 0.05)) continue;
            for (let s = 0.04; s < L; s += 0.04) {
                const nx = cx + dx * (L - s);
                const nz = cz + dz * (L - s);
                const st = standingCell(server, nx, nz, "ground", rockStepOnto(ibis, server, nx, nz, y) ?? y);
                if (!st.cell || pathVerdict(ibis, bf, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                x = nx;
                z = nz;
                y = st.ground;
                steps++;
                if (rocks.top(x, z, y + 0.05)?.id.startsWith("landform:") && y > server.height(x, z) + 0.05) onRock++;
                const id = inside(x, z, y, ibis.height);
                if (id) bad.push(`${id} at ${x.toFixed(2)},${z.toFixed(2)}: in the rock`);
            }
        }
    }
    assert.ok(steps > 10_000 && onRock > 500 && landings > 150, `steps ${steps}, on a column ${onRock}, landings ${landings}`);
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} steps in a column or landings off its top`);
});

test("a buzzard asked to land over a butte's, a hoodoo's or a sea stack's top lands on it, steered and live, and the server takes every pose", () => {
    // (The owner 2026-12-04: a steered Common Buzzard over a mesa "can't land", "It can't go there". The wild island's
    // cells judge their rocks exactly, so a cell's flight floor there is the ground's, 44 m under a butte's top: the
    // landing waited for that floor and came down into the column's solid. Before: 0 of 18 butte spots landed.)
    const rocks = server.rocks!;
    const buzzard = abilitiesOf("common-buzzard");
    const bf: AnimalFacts = {...facts, slug: "common-buzzard", zone: "desert" as AnimalFacts["zone"]};
    const columns = drawnColumnPlaces().filter((p) => !p.shape.startsWith("talus:"));
    let tried = 0;
    const bad: string[] = [];
    for (const smooth of [true, false]) {
        for (const p of columns) {
            // (From 1.5 m over its top, short of its middle and heading through it: a glide carries a buzzard on a few
            // metres while it comes down, off a hoodoo's cap from over its middle.)
            const x = p.m[12];
            const z = p.m[14] - 1.5;
            const top = rocks.top(x, z);
            if (!top || top.y < server.height(x, z) + 1) continue;
            tried++;
            const ctx = {a: buzzard, facts: bf, terrain: server, sig: null, smooth};
            let s = startMover({x, y: top.y + 1.5, z, yaw: 0, mode: "air"}, ctx);
            const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: "air", clip: "glide", speed: 0}, 1_000_000);
            const rejected: string[] = [];
            for (let i = 1; i <= 60 * 6 && s.mode === "air"; i++) {
                s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, ctx);
                if (i % 6 && s.mode === "air") continue;
                const now = 1_000_000 + Math.round((i / 60) * 1000);
                const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
                if (v.kind === "reject") rejected.push(v.reason);
            }
            const label = `${p.id} ${smooth ? "steered" : "live"}`;
            const under = rocks.top(s.x, s.z, s.y + 0.05);
            if (s.mode !== "ground") bad.push(`${label}: still ${s.mode} at ${s.y.toFixed(2)}, its top ${top.y.toFixed(2)} (${s.blocked})`);
            else if (!under || Math.abs(s.y - under.y) > 0.01) bad.push(`${label}: landed at ${s.y.toFixed(2)}, the drawn top there ${under?.y.toFixed(2)}`);
            if (rejected.length) bad.push(`${label}: the server refused ${rejected.slice(0, 3).join(", ")}`);
        }
    }
    assert.ok(tried >= 60, `landings tried: ${tried}`);
    assert.deepEqual(bad.slice(0, 6), [], `${bad.length} of ${tried} landings`);
});

test("a fox walked in toward the outcrops, boulders, lava rocks, crags, jungle logs and roots and driftwood stands on them as drawn, never in mid air, never in them; a landing is on the drawn top", () => {
    // (The owner 2026-12-03, an animal "in mid air" off a big open-land boulder: WORLD-ART's landforms were circles with
    // one flat top at their full height; a fox walking in toward them stood in mid air at 10 % of its steps, up to 2.6 m,
    // went into the rock on 18 % of its walks, and a landing over a crag came down up to 22 m off it.)
    const rocks = server.rocks!;
    const pieces = drawnLandformPlaces();
    assert.ok(pieces.length >= 35 && pieces.every((p) => rocks.has(p.id)), `landforms: ${pieces.length}`);
    const fox = abilitiesOf("red-fox");
    const ff: AnimalFacts = {...facts, slug: "red-fox"};
    let steps = 0;
    let onRock = 0;
    let landings = 0;
    const bad: string[] = [];
    for (const p of pieces) {
        const cx = p.m[12];
        const cz = p.m[14];
        // (Its size: the longest of its matrix's axes times the made piece's few metres.)
        const r = Math.max(Math.hypot(p.m[0], p.m[1], p.m[2]), Math.hypot(p.m[8], p.m[9], p.m[10])) * 3;
        for (let k = 0; k < 4; k++) {
            const x = cx + Math.cos(k * 2.4) * 0.1 * r;
            const z = cz + Math.sin(k * 2.4) * 0.1 * r;
            const top = rocks.top(x, z);
            if (!top || top.y < server.height(x, z) + 0.05) continue;
            landings++;
            const at = standingCell(server, x, z, "ground", top.y + 0.3).ground;
            if (Math.abs(at - top.y) > 0.5) bad.push(`${p.id}: a landing at ${at.toFixed(2)} over its top at ${top.y.toFixed(2)}`);
        }
        for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + 0.11;
            const dx = Math.cos(ang);
            const dz = Math.sin(ang);
            const L = 1.6 * r + 1;
            let x = cx + dx * L;
            let z = cz + dz * L;
            let y = standingCell(server, x, z, "ground", server.height(x, z)).ground;
            for (let s = 0.04; s < L; s += 0.04) {
                const nx = cx + dx * (L - s);
                const nz = cz + dz * (L - s);
                const st = standingCell(server, nx, nz, "ground", rockStepOnto(fox, server, nx, nz, y) ?? y);
                if (!st.cell || pathVerdict(fox, ff, server, {x, y, z, mode: "ground"}, {x: nx, y: st.ground, z: nz, mode: "ground"})) break;
                x = nx;
                z = nz;
                y = st.ground;
                steps++;
                const g = server.height(x, z);
                const under = rocks.reach(x, z, y + 0.03, y + 0.03, g + 0.005, g)?.y ?? g;
                if (under > g + 0.05) onRock++;
                if (y - Math.max(under, g) > 0.05 && !(st.cell.onRock && !st.cell.rockNormal)) bad.push(`at ${x.toFixed(2)},${z.toFixed(2)}: ${(100 * (y - Math.max(under, g))).toFixed(0)} cm in mid air`);
                rocks.spans(x, z, (id, lo, hi) => {
                    if (id.startsWith("landform:") && y < hi - 0.05 && y + fox.height > lo + 0.05) bad.push(`${id} at ${x.toFixed(2)},${z.toFixed(2)}: in the rock`);
                }, g);
            }
        }
    }
    assert.ok(steps > 5_000 && onRock > 500 && landings > 100, `steps ${steps}, on a landform ${onRock}, landings ${landings}`);
    assert.ok(bad.length <= steps * 0.003, `${bad.length} of ${steps} steps in a landform, in mid air or landings off its top: ${bad.slice(0, 5).join("; ")}`);
});
