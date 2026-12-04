/**
 * An elliptic water's sheet in rings, each corner carrying its depth (LOOK, coordinator 70, 12-05: the owner's pool with
 * jagged, stair-stepped edges). A safari waterhole's bank drops through its water's level within about a metre, under a
 * ground cell, so where a flat, even sheet met it the shore ran along the ground's grid. With the depth in each corner
 * (`fresh-depth.ts`, the vertex colour's green) the town's fresh water clears over the shallows to its bed, and the bank's
 * cut lies where the water is already clear.
 */

import type {Geo, V3} from "@/ark-scene/islands/town/render/kit";
import {FRESH_DEPTH_SCALE} from "@/ark-scene/islands/town/fresh-depth";

/** The rings (in the water's own measure, 1 at its edge) the sheet is cut in: its middle, the deep, the shelf, past the edge. */
export const FRESH_SHEET_RINGS = [0, 0.6, 0.85, 1.02] as const;

/** The depth a corner carries (m), as the vertex colour (`FRESH_DEPTH_SCALE` m to 1). */
export function freshDepthColour(depth: number): [number, number, number] {
    return [0, Math.min(Math.max(depth, 0.05), FRESH_DEPTH_SCALE) / FRESH_DEPTH_SCALE, 0];
}

/**
 * The sheet of an ellipse's water (centre, radii, turn) at `level` over the ground `ground(x, z)`, `n` spokes; its middle
 * drawn at least `middle` m deep (a waterhole's drawn bed is shallower than it reads).
 */
export function freshSheet(geo: Geo, e: {x: number; z: number; rx: number; rz: number; rot: number}, level: number, ground: (x: number, z: number) => number, n: number, middle = 1.5) {
    const c = Math.cos(e.rot);
    const s = Math.sin(e.rot);
    const point = (ring: number, i: number): {at: V3; colour: [number, number, number]} => {
        const a = (i / n) * Math.PI * 2;
        const ex = Math.cos(a) * e.rx * FRESH_SHEET_RINGS[ring];
        const ez = Math.sin(a) * e.rz * FRESH_SHEET_RINGS[ring];
        const x = e.x + ex * c - ez * s;
        const z = e.z + ex * s + ez * c;
        const depth = level - ground(x, z);
        return {at: [x, level, z], colour: freshDepthColour(ring === 0 ? Math.max(depth, middle) : depth)};
    };
    const tri = (a: ReturnType<typeof point>, b: ReturnType<typeof point>, d: ReturnType<typeof point>) => {
        geo.tri(a.at, b.at, d.at, [0, 0, 0]);
        // (A placement-only replay, `townStreetPosts`, hands in a stand-in with no colours.)
        if (!Array.isArray(geo.col)) return;
        const at = geo.col.length - 9;
        geo.col[at + 1] = a.colour[1];
        geo.col[at + 4] = b.colour[1];
        geo.col[at + 7] = d.colour[1];
    };
    const centre = point(0, 0);
    for (let i = 0; i < n; i++) {
        tri(centre, point(1, i + 1), point(1, i));
        for (let ring = 1; ring < FRESH_SHEET_RINGS.length - 1; ring++) {
            const p0 = point(ring, i);
            const p1 = point(ring, i + 1);
            const q0 = point(ring + 1, i);
            const q1 = point(ring + 1, i + 1);
            tri(p0, p1, q1);
            tri(p0, q1, q0);
        }
    }
}
