/**
 * Lane SURFACES (coordinator 70 after PC-FEEL's afa325bb4, 12-05): "at high tide, beach cells the scene shows flooded are
 * still dry ground to the mover, so walkers wade up to 0.35 m under the drawn sea. Make the shore follow the tide (the
 * wet line moves with seaLevelAt), page + server, with one source."
 *
 * The scene's sea is one plane at the tide's level (`seaLevelAt`, ±0.35 m at springs) over all the drawn ground under it
 * that no fresh water holds (`animal-look.ts` groundUnder; the town's `islands/scene.ts` groundUnder). The movers, live,
 * in practice and on the server, read the water at a point with `terrain.ts` waterAtPoint, now at the tide's level too:
 * the wet line is where the drawn ground meets the tide.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {afterEach, before} from "node:test";
import {islandSource, openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell, surfaceOf, type Terrain} from "@/ark-control/terrain";
import {setSeaLevelSource} from "@/ark-control/sea-level";
import {NO_INPUT} from "@/ark-control/movement";
import {practiceWildSource} from "@/ark-practice/terrain";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {sampleGround} from "@/ark-scene/world";
import {worldSampler} from "@/ark-scene/world-sampler";
import {freshFrom, freshLevelFrom} from "@/ark-scene/water-level";
import {drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townDrawnHeight, townWaterSurface} from "@/ark-scene/islands/town/drawn-ground";

afterEach(() => setSeaLevelSource(null));

type Drawn = (x: number, z: number, sea: number) => {h: number; w: number | null};
/** The wild island's water as the scene draws it (`animal-look.ts` groundUnder). */
const wildDrawn: Drawn = (x, z, sea) => {
    const sample = sampleGround(x, z);
    const fresh = freshFrom(sample, x, z) >= 0.5 ? freshLevelFrom(sample) : null;
    const h = drawnGroundHeight(x, z);
    const level = fresh ?? sea;
    return {h, w: level > h ? level : null};
};
/** The town's (`islands/scene.ts` groundUnder, its own origin): its fresh water's own level, else the sea over the drawn ground. */
const townDrawn: Drawn = (x, z, sea) => {
    const h = townDrawnHeight(x, z);
    const fresh = townWaterSurface(x, z);
    const water = fresh !== null ? fresh : h < sea ? sea : null;
    return {h, w: water !== null && water > h ? water : null};
};

let wild: {live: Terrain; practice: Terrain};
let town: Terrain;
before(async () => {
    const island = await openIsland("wild", {code: "test"});
    wild = {live: new LazyTerrain(island, 1 << 21), practice: new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16)};
    const OPEN = launchEnclosures();
    town = new LazyTerrain(await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"}), 1 << 21);
});

let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
/** Points on the shore: drawn ground within 0.6 m of the sea's mean. */
function shorePoints(terrain: Terrain, n: number): [number, number][] {
    seed = 7;
    const out: [number, number][] = [];
    for (let i = 0; out.length < n && i < n * 400; i++) {
        const x = (rnd() * 2 - 1) * terrain.half;
        const z = (rnd() * 2 - 1) * terrain.half;
        const h = terrain.height(x, z);
        if (h > -0.6 && h < 0.6) out.push([x, z]);
    }
    return out;
}

const TIDES = [0.35, -0.35, 0];

for (const [name, get, drawn] of [
    ["the wild island live", () => wild.live, wildDrawn],
    ["the wild island in practice", () => wild.practice, wildDrawn],
    ["the town", () => town, townDrawn]
] as const) {
    test(`${name}: wet where the scene draws water at every tide, that deep, and dry where it draws none`, () => {
        const terrain = get();
        const points = shorePoints(terrain, 8000);
        for (const tide of TIDES) {
            setSeaLevelSource(() => tide);
            let wrong = 0;
            let both = 0;
            let worst = 0;
            const bad: string[] = [];
            for (const [x, z] of points) {
                const s = drawn(x, z, tide);
                const sceneWet = s.w !== null && s.w - s.h > 0.01;
                const sceneDry = s.w === null || s.w - s.h < 0.001;
                const {cell} = standingCell(terrain, x, z, "ground");
                const wet = !!cell && cell.depth > 0;
                if ((sceneWet && !wet) || (sceneDry && wet)) {
                    wrong++;
                    if (bad.length < 4) bad.push(`${x.toFixed(1)},${z.toFixed(1)}: drawn ${s.w === null ? "dry" : (s.w - s.h).toFixed(2) + " m"}, mover ${wet ? cell!.depth + " m" : "dry"}`);
                } else if (sceneWet && wet) {
                    both++;
                    worst = Math.max(worst, Math.abs(surfaceOf(cell!) - s.w!), Math.abs(cell!.depth - (s.w! - s.h)));
                }
            }
            assert.ok(both > 500, `${name} at ${tide} m: ${both} wet points`);
            assert.equal(wrong, 0, `${name} at ${tide} m: ${wrong} of ${points.length} shore points the other side of the wet line: ${bad.join("; ")}`);
            assert.ok(worst < 0.02, `${name} at ${tide} m: surface or depth ${worst.toFixed(3)} m off the drawn water`);
        }
    });
}

/** Beaches on the wild island: from dry land 0.5–0.7 m up to water at least 0.45 m deep at the sea's mean, 6–16 m out. */
function beaches(terrain: Terrain, n: number) {
    seed = 11;
    const out: {x: number; z: number; tx: number; tz: number}[] = [];
    for (let i = 0; out.length < n && i < 400000; i++) {
        const x = (rnd() * 2 - 1) * terrain.half;
        const z = (rnd() * 2 - 1) * terrain.half;
        const h = drawnGroundHeight(x, z);
        if (h < 0.5 || h > 0.7 || out.some((b) => Math.hypot(b.x - x, b.z - z) < 60)) continue;
        if (standingCell(terrain, x, z, "ground").cell?.depth !== 0) continue;
        for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2;
            const tx = x + Math.cos(ang) * 12;
            const tz = z + Math.sin(ang) * 12;
            if (drawnGroundHeight(tx, tz) > -0.45 || wildDrawn(tx, tz, 0).w !== 0) continue;
            // (Down all the way: no dune or rock between.)
            let down = true;
            for (let s = 1, prev = h; s <= 12 && down; s++) {
                const g = drawnGroundHeight(x + Math.cos(ang) * s, z + Math.sin(ang) * s);
                down = g <= prev + 0.05 && wildDrawn(x + Math.cos(ang) * s, z + Math.sin(ang) * s, 0.4).w !== null === g < 0.4;
                prev = g;
            }
            if (down) {
                out.push({x, z, tx, tz});
                break;
            }
        }
    }
    return out;
}

test("a deer steered down a beach into the sea walks to the drawn water at every tide, wades in it, and the server agrees", () => {
    const terrain = wild.live;
    const list = beaches(terrain, 6);
    assert.ok(list.length >= 4, `${list.length} beaches`);
    const slug = "white-tailed-deer";
    for (const tide of TIDES) {
        setSeaLevelSource(() => tide);
        for (const b of list) {
            let clock = 0;
            const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000d1", slug, zone: "seashore", area: null}, {x: b.x, y: drawnGroundHeight(b.x, b.z), z: b.z, yaw: 0, mode: "ground"}, {selfCheck: true, now: () => clock});
            const len = Math.hypot(b.tx - b.x, b.tz - b.z);
            let pose = m.pose();
            let wadeAt: number | null = null;
            for (let i = 0; i < 60 * 12; i++) {
                clock += 1000 / 60;
                pose = m.step({...NO_INPUT, dirX: (b.tx - b.x) / len, dirZ: (b.tz - b.z) / len, amount: 0.5}, 1 / 60);
                const depth = tide - drawnGroundHeight(pose.x, pose.z);
                // (On its feet in water up to 5 cm: `rules.ts` waterModeFor.)
                if (pose.mode === "ground") assert.ok(depth < 0.07, `at ${tide} m, ${b.x.toFixed(1)},${b.z.toFixed(1)}: on its feet in ${depth.toFixed(2)} m of drawn sea`);
                else if (wadeAt === null) wadeAt = depth;
                if (pose.mode === "wade") assert.ok(depth > -0.01, `at ${tide} m: wading on drawn dry sand (${depth.toFixed(2)} m)`);
            }
            assert.ok(wadeAt !== null && wadeAt < 0.07, `at ${tide} m, ${b.x.toFixed(1)},${b.z.toFixed(1)}: into the water at ${wadeAt?.toFixed(2)} m of drawn sea (ends ${pose.mode})`);
            assert.equal(m.corrections, 0, `at ${tide} m: the server's check`);
        }
    }
});
