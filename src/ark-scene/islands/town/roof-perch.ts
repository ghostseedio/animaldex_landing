/**
 * A town bird's perch on a building is on the building's drawn roof, never in it (the owner, 2026-11-16: "i saw a bird
 * inside a house or roof").
 *
 * The roofs' and eaves' perches (`areas.ts` urbanSpots) took their heights from the plan's numbers: the ridge at the
 * building's `top`, an eave 0.2 m out from the wall at `eaves - 0.2`. The drawn roofs are thicker and overhang: an eave
 * perch stood inside the overhang's slab (every one of 144 houses' eave perches checked), and a ridge perch a few cm
 * into the ridge (48 of 72 houses'), so a pigeon or a gull resting there was drawn inside the roof.
 *
 * Each such perch is now lifted onto the highest drawn surface over its point within reach (`ROOF_REACH` above it, never below),
 * found by a vertical line through the building's own solid triangles (`render/buildings.ts`, the same geometry the
 * town draws). Pure in the plan.
 */

import {townLandmarkTriangles} from "@/ark-scene/islands/town/landmark-meshes";
import {townPlan, type Building} from "@/ark-scene/islands/town/plan";
import {buildBuilding, newBuildingChunk} from "@/ark-scene/islands/town/render/buildings";
import {RoofIndex, roofMesh, type RoofOutline} from "@/ark-control/roofs";

/** How far above a planned perch a drawn surface is looked for (m): the roof's thickness and ridge, not a tower over it. */
export const ROOF_REACH = 0.6;
/**
 * How far below a planned perch a surface may be (m): none. A perch is only ever lifted: the town's colliders stand to
 * the plan's heights (a flat roof's top), and a perch set down under one is in the building for the walk and the flight.
 */
export const ROOF_DROP = 0;
/** Its feet this far over the surface (m). */
const ON = 0.01;

/** The heights of the solid's surfaces crossed by the vertical line at (x, z): flat triangles, positions in threes. */
export function surfacesAt(pos: ArrayLike<number>, x: number, z: number, out: number[] = []): number[] {
    out.length = 0;
    for (let i = 0; i + 8 < pos.length; i += 9) {
        const ax = pos[i], az = pos[i + 2];
        const bx = pos[i + 3], bz = pos[i + 5];
        const cx = pos[i + 6], cz = pos[i + 8];
        if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue;
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-9) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const w = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        out.push(u * pos[i + 1] + v * pos[i + 4] + w * pos[i + 7]);
    }
    return out;
}

/**
 * A perch's height on the drawn surface: the highest surface over its point from `ROOF_DROP` below to `ROOF_REACH`
 * above it, or the planned height when there is none (a ledge over open ground).
 */
export function perchOnSurface(pos: ArrayLike<number>, x: number, y: number, z: number): number {
    const heights = surfacesAt(pos, x, z);
    let best = Number.NEGATIVE_INFINITY;
    for (const h of heights) if (h >= y - ROOF_DROP && h <= y + ROOF_REACH && h > best) best = h;
    if (!Number.isFinite(best)) return y;
    best = Math.max(best, y - ON);
    // (A step up just over the surface found, a ridge cap or a coping on the slab: onto it too, a small bird's height at a time.)
    for (let lifted = true; lifted; ) {
        lifted = false;
        for (const h of heights) {
            if (h > best + 1e-4 && h < best + BIRD_ROOM) {
                best = h;
                lifted = true;
            }
        }
    }
    return best + ON;
}

/** The room a small bird needs over its perch (m): no drawn surface closer over it. */
export const BIRD_ROOM = 0.25;

/** The building's drawn solid (its walls and roof), positions only (not kept: asked once per building, then dropped). */
export function buildingSolid(b: Building): number[] {
    const chunk = newBuildingChunk(null);
    buildBuilding(chunk, b);
    return chunk.solid.pos;
}

/**
 * The town's roofs as drawn (lane SURFACES, `ark-control/roofs.ts`): every building of the plan, its grid rasterised from
 * the triangles the town draws it with (`buildingSolid`: walls, roofs, ridges, chimneys and their pots), each the first
 * time something asks near it. In the town's own frame. The steering mover's (`ark-control/islands.ts`) and the acts'
 * flight floor (`air-clear.ts`, SEE-IT v6: a kestrel's wing went through a chimney stack the plan's roof tops leave out).
 */
export function townDrawnRoofs(): RoofIndex {
    const plan = townPlan();
    const buildings = new Map(plan.buildings.map((b) => [b.id, b]));
    const outlines = Array.from(buildings.values()).map((b) => ({id: b.id, x: b.at.x, z: b.at.z, w: b.at.w, d: b.at.d, rot: b.at.rot}));
    // (A v3 landmark drawn from its file, the lighthouse: its own triangles, `landmark-meshes.ts`.)
    let landmarks: Map<string, number[]> | null = null;
    return new RoofIndex(outlines, (o) => {
        const b = buildings.get(o.id);
        if (!b) return null;
        landmarks ??= townLandmarkTriangles(plan);
        const drawn = landmarks.get(b.id);
        return roofMesh(o, drawn ? [...buildingSolid(b), ...drawn] : buildingSolid(b));
    });
}

/**
 * Each building's highest drawn point (its ridge, a chimney pot, a tower's top) and how far a point is from its
 * footprint, for the buildings within `reach` (m) of it: what a flight eased over the roofs climbs toward
 * (`air-clear.ts` easedFloorAt, SEE-IT v6: the search on the wing stepped up at a chimney). In the roofs' frame.
 */
export function roofPeaks(roofs: RoofIndex): (x: number, z: number, reach: number) => Array<{distance: number; top: number}> {
    const CELL = 16;
    const cells = new Map<number, RoofOutline[]>();
    const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
    for (const o of roofs.outlines) {
        const r = Math.hypot(o.w, o.d) / 2 + 1;
        for (let i = Math.floor((o.x - r) / CELL); i <= Math.floor((o.x + r) / CELL); i++) {
            for (let j = Math.floor((o.z - r) / CELL); j <= Math.floor((o.z + r) / CELL); j++) {
                const list = cells.get(key(i, j));
                if (list) list.push(o);
                else cells.set(key(i, j), [o]);
            }
        }
    }
    const peaks = new Map<string, number | null>();
    const peak = (id: string) => {
        if (peaks.has(id)) return peaks.get(id)!;
        const g = roofs.grid(id);
        let top = -Infinity;
        // (Its drawn triangles' highest vertex: `roofs.ts` RoofMesh.)
        if (g) for (let k = 1; k < g.tris.length; k += 3) if (g.tris[k] > top) top = g.tris[k];
        const out = Number.isFinite(top) ? top : null;
        peaks.set(id, out);
        return out;
    };
    return (x, z, reach) => {
        const out: Array<{distance: number; top: number}> = [];
        const seen = new Set<string>();
        for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
            for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
                for (const o of cells.get(key(i, j)) ?? []) {
                    if (seen.has(o.id)) continue;
                    seen.add(o.id);
                    const c = Math.cos(o.rot);
                    const s = Math.sin(o.rot);
                    const dx = x - o.x;
                    const dz = z - o.z;
                    const lx = dx * c + dz * s;
                    const lz = -dx * s + dz * c;
                    const distance = Math.hypot(Math.max(Math.abs(lx) - o.w / 2, 0), Math.max(Math.abs(lz) - o.d / 2, 0));
                    if (distance > reach) continue;
                    const top = peak(o.id);
                    if (top !== null) out.push({distance, top});
                }
            }
        }
        return out;
    };
}
