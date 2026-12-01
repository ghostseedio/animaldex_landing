/**
 * WORLD-LAYOUT stage 3 → PRACTICE-PEN (docs/ark/world-layout/PLAN.md §3.3: "a collision shape authored with it: a trunk
 * capsule and buttress boxes for trees (handed to PRACTICE-PEN, who owns trunk collision)").
 *
 * This lane owns the trees' look; PRACTICE-PEN owns how a walker meets a trunk. What is handed over is data:
 *
 * - `TRUNK_SHAPES`: per asset, in its own metres (trunk base at the origin, before the placement's scale and turn), the
 *   trunk's radius above the roots and how high it runs bare, and its buttress fins: each a box from `from` to `to` m
 *   out along `angle` (radians, atan2(z, x) in asset space, as tree-footprints.json's sectors), `width` across and
 *   `height` tall at the trunk (a plank root falls to the ground at its far end). Measured from the raw lod0 mesh by
 *   scripts/ark-assets/trunk_shape.py (the kapoks; every other library trunk is the manifest's `trunk_radius`, no fins).
 * - `placedTrunkShapes(items)`: those shapes in the world for placed trees (the decor's, the fill's, the jungle's items:
 *   `asset`, x, y, z, scale, rotation), a capsule per trunk and an oriented box per fin, with the item's host name as
 *   colliders.ts names them (`decor<i>`, `fill<i>`, `jungle<j>`).
 *
 * Pure: no scene state; the same on every device.
 */

import kapokA from "@/ark-scene/trunk-shapes/kapok-a.json";
import kapokB from "@/ark-scene/trunk-shapes/kapok-b.json";
import manifest from "@/ark-scene/assets-manifest.json";

export type TrunkFin = {angle: number; from: number; to: number; width: number; height: number};
export type TrunkShape = {trunk_radius: number; trunk_height: number; fins: TrunkFin[]};

/** The measured shapes (the trees with plank buttresses: v3's kapoks). */
export const TRUNK_SHAPES: Readonly<Record<string, TrunkShape>> = {"kapok-a": kapokA as TrunkShape, "kapok-b": kapokB as TrunkShape};

type AssetInfo = {height: number; trunk_radius: number};
const ASSETS = (manifest as unknown as {assets: Record<string, AssetInfo>}).assets;

/** An asset's trunk shape: the authored one, else the manifest's trunk (no fins), else null. */
export function trunkShapeOf(asset: string): TrunkShape | null {
    const authored = TRUNK_SHAPES[asset];
    if (authored) return authored;
    const info = ASSETS[asset];
    if (!info || !(info.trunk_radius > 0)) return null;
    return {trunk_radius: info.trunk_radius, trunk_height: 0.55 * info.height, fins: []};
}

/** A fin in the world: an upright box, its middle, its turn about y (radians, from +x toward +z), half its sizes. */
export type PlacedFin = {cx: number; cz: number; yaw: number; halfLength: number; halfWidth: number; y0: number; y1: number};
/** A trunk in the world: a vertical capsule from y0 to y1 of radius r at (x, z), and its fins. */
export type PlacedTrunk = {host: string; asset: string; x: number; z: number; y0: number; y1: number; r: number; fins: PlacedFin[]};

type Placed = {asset?: string; x: number; y: number; z: number; scale: number; rotation: number};

/** The trunk shapes of placed trees (items without an `asset` are skipped: their trunks are colliders.ts's own). */
export function placedTrunkShapes(items: ReadonlyArray<{host: string; item: Placed}>): PlacedTrunk[] {
    const out: PlacedTrunk[] = [];
    for (const {host, item} of items) {
        if (!item.asset) continue;
        const shape = trunkShapeOf(item.asset);
        if (!shape) continue;
        const s = item.scale;
        const c = Math.cos(item.rotation);
        const n = Math.sin(item.rotation);
        // The placement's turn, as tree-assets.ts and tree-climb.ts turn an asset's points.
        const turn = (x: number, z: number) => ({x: x * c + z * n, z: -x * n + z * c});
        const fins: PlacedFin[] = shape.fins.map((fin) => {
            const mid = (fin.from + fin.to) / 2;
            const local = {x: Math.cos(fin.angle) * mid, z: Math.sin(fin.angle) * mid};
            const at = turn(local.x, local.z);
            const dir = turn(Math.cos(fin.angle), Math.sin(fin.angle));
            return {cx: item.x + at.x * s, cz: item.z + at.z * s, yaw: Math.atan2(dir.z, dir.x), halfLength: ((fin.to - fin.from) / 2) * s, halfWidth: (fin.width / 2) * s, y0: item.y - 0.2, y1: item.y + fin.height * s};
        });
        out.push({host, asset: item.asset, x: item.x, z: item.z, y0: item.y - 0.2, y1: item.y + shape.trunk_height * s, r: shape.trunk_radius * s, fins});
    }
    return out;
}
