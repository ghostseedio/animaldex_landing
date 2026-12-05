/**
 * LOOK (2026-12-06, coordinator 70's realism queue): a fallen leaf as a leaf, for the litter on the node (WebGPU) build.
 * The litter's leaves were diamonds of flat facets (`vegetation.ts` fallenLeaf, `near-detail.ts` flatLeaf): up close a
 * brown or orange chip that reads as a box. Here a real outline (an oak's lobes, a beech's toothed oval), thin, folded a
 * little along the midrib and curled up at the tip and stalk as a dry leaf lies, on a short stalk, with smooth normals
 * shared across the fold (soft shading, lit the same from either side under DoubleSide) and the dry edges a little darker
 * than the midrib.
 *
 * One strip per half: the midrib's points and the edge's, `ROWS` rows from the stalk to the tip, indexed so the normals
 * are shared. The legacy (WebGL) build keeps its old leaves: it is frozen.
 */
import {BufferAttribute, BufferGeometry} from "three";

export type LitterLeafShape = "oak" | "beech";

/** Rows from the stalk's end of the blade to its tip: four to each of the oak's lobes, the beech's teeth every other. */
const ROWS: Record<LitterLeafShape, number> = {oak: 16, beech: 12};

/** The half-width at `t` (0 at the stalk, 1 at the tip) as a share of the half-width at its widest, for each shape. */
function halfWidth(shape: LitterLeafShape, t: number, row: number, side: number): number {
    if (shape === "oak") {
        // Widest beyond the middle; four broad, rounded lobes a side, the narrow sinuses between cut half way in.
        const envelope = Math.pow(Math.sin(Math.PI * Math.pow(t, 1.12)), 0.75);
        const lobe = 0.5 + 0.5 * Math.pow(Math.abs(Math.sin(Math.PI * 4 * t + 0.08 * side)), 0.55);
        return envelope * lobe;
    }
    // A beech: an oval widest below the middle, a pointed tip, the edge finely toothed.
    const envelope = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.62);
    return envelope * (row % 2 === 0 ? 1 : 0.9);
}

/**
 * A leaf lying flat along z (stalk toward -z), centred on the origin, the midrib's lowest point at y = 0. `length` is
 * the blade's, `width` its widest (both in m). Attributes: position, normal and `arkLitterShade` (1 on the midrib, less
 * toward the dry edges and tip: the caller's grey).
 */
export function litterLeaf(shape: LitterLeafShape, length: number, width: number): BufferGeometry {
    const positions: number[] = [];
    const shades: number[] = [];
    const index: number[] = [];
    const half = width / 2;
    const rows = ROWS[shape];
    // A dry leaf: the halves folded up along the midrib, the blade arched (tip and base up), a little twisted.
    const fold = shape === "oak" ? 0.22 : 0.3;
    const arch = shape === "oak" ? 0.1 : 0.08;
    const twist = 0.12;
    const at = (t: number, s: number, w: number): [number, number, number] => {
        const x = s * w;
        const z = (t - 0.5) * length;
        const y = arch * length * (2 * t - 1) ** 2 + fold * Math.abs(x) + twist * x * (t - 0.5);
        return [x, y, z];
    };
    // The midrib's points (ROWS + 1), then each side's edge points (ROWS + 1 each).
    for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        positions.push(...at(t, 0, 0));
        shades.push(1.04 - 0.1 * t);
    }
    for (const side of [-1, 1]) {
        for (let i = 0; i <= rows; i++) {
            const t = i / rows;
            const w = half * halfWidth(shape, t, i, side);
            positions.push(...at(t, side, w));
            // The dry edges and the tip darker, the lobes' tips a little more.
            shades.push(0.8 - 0.08 * t - 0.05 * halfWidth(shape, t, i, side) * (shape === "oak" ? 1 : 0));
        }
    }
    const rib = (i: number) => i;
    const edge = (side: number, i: number) => (side < 0 ? rows + 1 : 2 * (rows + 1)) + i;
    for (let i = 0; i < rows; i++) {
        // Both halves wound the same way up (normals +y).
        index.push(rib(i), edge(-1, i), edge(-1, i + 1), rib(i), edge(-1, i + 1), rib(i + 1));
        index.push(rib(i), edge(1, i + 1), edge(1, i), rib(i), rib(i + 1), edge(1, i + 1));
    }
    // The stalk: a thin sliver from the blade's base, curling up a little.
    const base = positions.length / 3;
    const stalk = 0.14 * length;
    const thick = 0.0012;
    const z0 = -0.5 * length;
    const y0 = arch * length;
    positions.push(-thick, y0, z0 + 0.004, thick, y0, z0 + 0.004, -thick * 0.6, y0 + 0.004, z0 - stalk, thick * 0.6, y0 + 0.004, z0 - stalk);
    shades.push(0.85, 0.85, 0.7, 0.7);
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("arkLitterShade", new BufferAttribute(new Float32Array(shades), 1));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // (The edge's ends sit on the midrib, their only triangles flat: those normals up.)
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < normal.count; i++) if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < 0.5) normal.setXYZ(i, 0, 1, 0);
    return geometry;
}
