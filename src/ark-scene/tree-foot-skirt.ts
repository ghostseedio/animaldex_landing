/**
 * LOOK (2026-12-06, coordinator 70's realism queue, from SURFACES bccdbd5ca): a big tree's drawn foot down to the ground
 * on a slope. The buttressed models (the emergents, the kapoks, the mangroves' prop roots: `trunk-flares.json`) reach
 * 2 to 4.4 m from their root but only ~9 cm below it, so on steep ground the downhill fins hung up to ~0.9 m over the
 * ground (their solid already reached it, `collide/colliders.ts`).
 *
 * Per placed tree, the ground under its foot as a plane (least squares over its root, its outline and half way out to
 * it), lowered by how far the real ground dips under that plane anywhere sampled, in the model's own frame: the node
 * build's tree material (`gpu/webgpu/ports/vegetation/asset-tree.ts`) takes the foot's lowest band of vertices down to
 * it where the ground is lower than they are (a skirt: above the band nothing moves, so the foot's outline at every
 * height the solid measures is as it was; uphill nothing moves either, the foot already in the ground). Pure: the
 * ground is passed in.
 */
import {flareOutline, type TrunkFlare} from "@/ark-control/trunk-flare";

/** The foot's lowest band (m, world): the vertices below this height over the root may be taken down. */
export const SKIRT_BAND = 0.12;
/** How far below the fitted ground the skirt reaches (m): its edge never shows a sliver of light under the wood. */
const SKIRT_TUCK = 0.05;

/**
 * The skirt for one placed tree as the four floats the shader reads, in its model's frame (its units, y up from its
 * origin): (slope along the model's x, slope along its z, the ground's height at the origin, the band's top), so the
 * ground under a model point (x, z) is z.x·x + z.y·z + z.z. Null where the ground under the foot is nowhere below its
 * band (flat ground: nothing to draw).
 * `matrix` is the instance's (column-major, a turn about y and a uniform scale `f.k`, its move the root).
 */
export function footSkirt(f: TrunkFlare, matrix: ArrayLike<number>, ground: (x: number, z: number) => number): [number, number, number, number] | null {
    const outline = flareOutline(f);
    if (!outline.length) return null;
    // The samples (dx, dz, height over the root), every third sector's reach and half way to it, and the root.
    const at: Array<[number, number, number]> = [[0, 0, ground(f.x, f.z) - f.y]];
    outline.forEach((p, s) => {
        const dx = p.x - f.x;
        const dz = p.z - f.z;
        if (s % 3 || Math.hypot(dx, dz) < 0.05) return;
        at.push([dx, dz, ground(p.x, p.z) - f.y], [dx / 2, dz / 2, ground(f.x + dx / 2, f.z + dz / 2) - f.y]);
    });
    // Least squares: h = a + gx·dx + gz·dz.
    let n = 0, sx = 0, sz = 0, sh = 0, sxx = 0, szz = 0, sxz = 0, sxh = 0, szh = 0;
    for (const [x, z, h] of at) {
        n++; sx += x; sz += z; sh += h; sxx += x * x; szz += z * z; sxz += x * z; sxh += x * h; szh += z * h;
    }
    const mx = sx / n, mz = sz / n, mh = sh / n;
    const cxx = sxx / n - mx * mx, czz = szz / n - mz * mz, cxz = sxz / n - mx * mz, cxh = sxh / n - mx * mh, czh = szh / n - mz * mh;
    const det = cxx * czz - cxz * cxz;
    const gx = det > 1e-9 ? (cxh * czz - czh * cxz) / det : 0;
    const gz = det > 1e-9 ? (czh * cxx - cxh * cxz) / det : 0;
    let a = mh - gx * mx - gz * mz;
    // Lowered by the deepest dip of the ground under the plane, and tucked in.
    let lowest = Infinity;
    for (const [x, z, h] of at) {
        a = Math.min(a, h - gx * x - gz * z);
        lowest = Math.min(lowest, h);
    }
    a -= SKIRT_TUCK;
    if (lowest > SKIRT_BAND) return null;
    // Into the model's frame: its x and z axes' world offsets (columns 0 and 2, each the scale long) and its units.
    const k = f.k;
    return [(gx * matrix[0] + gz * matrix[2]) / k, (gx * matrix[8] + gz * matrix[10]) / k, a / k, SKIRT_BAND / k];
}
