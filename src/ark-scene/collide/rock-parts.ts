/**
 * A placed rock's colliders as drawn (lane CONTACT, 2026-12-01): its shape's solid columns (`footprint.ts`) set in the
 * world as the renderer sets the shape (turned, leaned and sized: the placement of `rock-assets.ts` RockPlacement or
 * `rock-layout.ts` RockPiece), and the part of it standing out of its ground covered with a few circles, each from
 * under the ground to the top of what it covers. The asset rocks' columns are read from their GLBs ahead
 * (`rock-footprints.json`, `scripts/ark-rock-footprints.mts`); a rock made in code (`gen-boulder-1`, the mountain's
 * crags and boulders) is read from its own mesh at first use.
 *
 * Its ids are the rock's own and a part number (`rock:decor12:3`): what attaches to the rock (a lizard on its face) is
 * on any of them (`colliders.ts` ofHost).
 */

import footprints from "@/ark-scene/collide/rock-footprints.json";
import {columnsOf, coverCircles, placedField, unpackColumns, type RockColumns} from "@/ark-scene/collide/footprint";
import type {CircleCollider} from "@/ark-scene/collide/colliders";
import {cachedRock, orient, ROCK_DETAIL, type RockStyle} from "@/ark-scene/rock-shapes";
import {generatedShape} from "@/ark-scene/rock-assets";
import {heightAt} from "@/ark-scene/world";

type Packed = Parameters<typeof unpackColumns>[0] & {file: string; sha: string};
const ASSET = footprints as unknown as Record<string, Packed>;
const known = new Map<string, RockColumns>();

/** Where a rock shape is drawn: its shape (an asset's id, `gen-boulder-1`, or a made style and variant), place, turn, lean, size. */
export type PlacedShape = {shape: string | {style: RockStyle; variant: number}; x: number; y: number; z: number; yaw: number; scale: number; up?: [number, number, number]};

/** A made rock's columns, read from the mesh it is drawn with (its finest detail), once. */
function madeColumns(style: RockStyle, variant: number): RockColumns {
    const key = `${style}:${variant}`;
    let cols = known.get(key);
    if (!cols) {
        const mesh = cachedRock(style, variant, ROCK_DETAIL[style][0]);
        cols = columnsOf(mesh.positions, mesh.index);
        known.set(key, cols);
    }
    return cols;
}

/** A rock shape's columns (an asset's from its GLB, one made in code from its mesh), or null for one not known. */
export function columnsFor(shape: PlacedShape["shape"]): RockColumns | null {
    if (typeof shape !== "string") return madeColumns(shape.style, shape.variant);
    const asset = ASSET[shape];
    if (asset) {
        let cols = known.get(shape);
        if (!cols) {
            cols = unpackColumns(asset);
            known.set(shape, cols);
        }
        return cols;
    }
    const gen = generatedShape(shape);
    return gen ? madeColumns(gen.style, gen.variant) : null;
}

/** The placed rock's colliders (empty: its shape is not known, or nothing of it stands out of the ground; the caller keeps its box). */
export function rockParts(placed: PlacedShape, id: string): CircleCollider[] {
    const cols = columnsFor(placed.shape);
    if (!cols) return [];
    const field = placedField(cols, {x: placed.x, y: placed.y, z: placed.z, scale: placed.scale, turn: orient(placed.up ?? [0, 1, 0], placed.yaw)}, heightAt);
    let low = Infinity;
    for (let k = 0; k < field.ground.length; k++) low = Math.min(low, field.ground[k]);
    return coverCircles(field).map(([cx, cz, r, top], k) => ({shape: "circle", kind: "rock", id: `${id}:${k}`, cx, cz, r, reach: r, y0: low - 0.3, y1: top, gap: 0}));
}
