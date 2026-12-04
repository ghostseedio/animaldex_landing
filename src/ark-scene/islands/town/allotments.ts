/**
 * The allotments' raised beds, pure in the plan: drawn by `render/scenery.ts` (allotmentBeds) and solid to the animals by
 * `solids.ts` (the owner, 2026-12-01: a cat walked through a cabbage bed).
 */
import {centroid, corners, local, rng, sub, type Box} from "@/ark-scene/islands/town/geom";
import {townTileHeight} from "@/ark-scene/islands/town/drawn-ground";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {hashText} from "@/ark-scene/islands/town/geom";
import type {TownPlan} from "@/ark-scene/islands/town/plan";

const H = (x: number, z: number) => townHeight(x, z);

/** An allotment bed: its box (the area's frame), what grows in it. */
export type AllotmentBed = {box: Box; crop: "cabbage" | "beans" | "potatoes" | "salad" | "onions" | "dug"; base: number; top: number};

const BED_CROPS: AllotmentBed["crop"][] = ["cabbage", "beans", "potatoes", "salad", "onions", "dug", "potatoes", "cabbage"];

/**
 * The allotments' beds (p2, town2): columns of raised beds 1.2 m wide on 0.7 m grass paths, each column cut into beds
 * of 2.5-3.5 m, clear of the sheds' strip at the back. Each bed is a box from 10 cm under the drawn ground's lowest point
 * under it to 18 cm over its highest (`townTileHeight`), so the ground can never show through its soil.
 */
export function allotmentBedsOf(area: Box, seed: number): AllotmentBed[] {
    const r = rng(seed ^ 0x51ed);
    const out: AllotmentBed[] = [];
    const pitch = 1.9;
    const columns = Math.floor((area.w - 1.2) / pitch);
    const x0 = -((columns - 1) * pitch) / 2;
    const z0 = -area.d / 2 + 3.0;
    const z1 = area.d / 2 - 0.9;
    for (let i = 0; i < columns; i++) {
        let lz = z0;
        while (z1 - lz > 1.6) {
            const len = Math.min(2.5 + r() * 1.0, z1 - lz);
            const b = sub(area, x0 + i * pitch, lz + len / 2, 1.2, len);
            let lo = Infinity;
            let hi = -Infinity;
            for (const q of [...corners(b), {x: b.x, z: b.z}, local(b, 0, -len / 4), local(b, 0, len / 4)]) {
                const t = townTileHeight(q.x, q.z);
                lo = Math.min(lo, t, H(q.x, q.z));
                hi = Math.max(hi, t, H(q.x, q.z));
            }
            out.push({box: b, crop: BED_CROPS[Math.floor(r() * BED_CROPS.length)], base: lo - 0.1, top: hi + 0.18});
            lz += len + 0.6;
        }
    }
    return out;
}


/** Every allotment area's beds (the plan's `allotments` greens, framed as `render/scenery.ts` fields frames them). */
export function townAllotmentBeds(plan: TownPlan): AllotmentBed[] {
    const out: AllotmentBed[] = [];
    for (const g of plan.greens) {
        if (g.kind !== "allotments") continue;
        const c4 = g.poly;
        const w = Math.hypot(c4[1].x - c4[0].x, c4[1].z - c4[0].z);
        const d = Math.hypot(c4[3].x - c4[0].x, c4[3].z - c4[0].z);
        const centre = centroid(c4);
        const rot = Math.atan2(c4[1].z - c4[0].z, c4[1].x - c4[0].x);
        out.push(...allotmentBedsOf({x: centre.x, z: centre.z, w, d, rot}, hashText(g.id)));
    }
    return out;
}

/**
 * An allotment area's three sheds along its back (`render/scenery.ts` fields: each a box 2.0 m by 1.6 m, 1.9 m to its
 * eaves and its gable 0.5 m over them, a water butt beside it), turned a little each; and the area's frame.
 */
export function allotmentShedsOf(g: {id: string; poly: readonly {x: number; z: number}[]}): {area: Box; sheds: Array<{x: number; z: number; rot: number}>} {
    const c4 = g.poly;
    const w = Math.hypot(c4[1].x - c4[0].x, c4[1].z - c4[0].z);
    const d = Math.hypot(c4[3].x - c4[0].x, c4[3].z - c4[0].z);
    const centre = centroid(c4 as {x: number; z: number}[]);
    const rot = Math.atan2(c4[1].z - c4[0].z, c4[1].x - c4[0].x);
    const area: Box = {x: centre.x, z: centre.z, w, d, rot};
    const r = rng(hashText(g.id));
    const sheds: Array<{x: number; z: number; rot: number}> = [];
    for (let k = 0; k < 3; k++) {
        const p = local(area, -w / 2 + 2 + k * (w / 3), -d / 2 + 1.4);
        sheds.push({x: p.x, z: p.z, rot: rot + (r() - 0.5) * 0.2});
    }
    return {area, sheds};
}
