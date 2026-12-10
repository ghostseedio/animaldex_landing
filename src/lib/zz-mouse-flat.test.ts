import test from "node:test";
import {CELL, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {bodyShape} from "@/ark-scene/collide/bodies";
const flat: Terrain = {height: () => 0, cell: (): TerrainCell => ({height: 0, slope: 0, depth: 0, water: 0, flags: CELL.WALK, climbTop: 0, zone: "grassland", area: null, pen: null, surface: 0, floor: 0, canopy: 0}) as unknown as TerrainCell} as unknown as Terrain;
test("mouse flat", () => {
    const a = abilitiesOf("house-mouse");
    const L = abilitiesOf("african-bush-elephant").D, sh = bodyShape("african-bush-elephant", L);
    console.log("mouse walk", a.walk, "height", a.height, "radius", a.radius);
    let through = 0; const gaps: number[] = [];
    for (let k = 0; k < 48; k++) {
        const yaw = k * 0.7;
        const body: Solid = {kind: "post", id: "animal:ele", y0: 0, y1: sh.height, gap: 0, shape: "segment", ax: -Math.sin(yaw) * sh.half, az: -Math.cos(yaw) * sh.half, bx: Math.sin(yaw) * sh.half, bz: Math.cos(yaw) * sh.half, r: sh.radius};
        const th = (k % 8) / 8 * Math.PI * 2;
        const ctx = {a, facts: {id: "00000000-0000-4000-8000-00000000f001", slug: "house-mouse", zone: "grassland" as const, area: null, enclosure: null}, terrain: flat, sig: null, bodies: () => [body]};
        let s = startMover({x: Math.sin(th) * 4, y: 0, z: Math.cos(th) * 4, yaw: th + Math.PI, mode: "ground"} as never, ctx);
        let minD = Infinity;
        for (let i = 0; i < 60 * 60; i++) { const d = Math.hypot(s.x, s.z); if (d < 0.05) break; s = stepMover(s, {...NO_INPUT, dirX: -s.x / d, dirZ: -s.z / d, amount: 1}, 1 / 60, ctx); minD = Math.min(minD, solidDistance(body, s.x, s.z) - a.radius); }
        if (minD < -0.05) through++; else gaps.push(solidDistance(body, s.x, s.z) - a.radius);
    }
    gaps.sort((x, y) => x - y);
    console.log(`flat: 48 runs, through ${through}, gap median ${(gaps[gaps.length >> 1] * 100).toFixed(1)} cm p95 ${(gaps[Math.floor(gaps.length * 0.95)] * 100).toFixed(1)} cm`);
});
