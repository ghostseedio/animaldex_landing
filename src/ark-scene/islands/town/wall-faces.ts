/**
 * Places on the town's drawn house walls for the wall climbers (lane CLIMB, the owner 2026-12-01: "common wall geckos
 * should often be on walls not the ground").
 *
 * The town's wall places were one per house by its lamp-lit door and one under each eave: a gecko whose home was a
 * garden had none it went to (0% of its day on a wall), and the few there were left every one of a house's geckos on
 * the same two or three spots. Here, every building's four walls carry a sparse grid of places on the face as drawn:
 * along each wall every `FACE_STEP` m, from `FACE_LOW` over the floor to `FACE_TOP_GAP` under the eaves, each one a
 * horizontal ray at the building's own solid triangles (`render/buildings.ts`, the geometry the town draws), kept only
 * where the wall there is one flat face facing out (no window's reveal, sill or frame under the body, no porch or bay in
 * front of it), and set `WALL_SKIN` out of it with the face's own normal: belly to the wall, no gap, never inside.
 *
 * Kept clear of the doors (a gecko is not drawn on a door a person walks through) and of anything else built against
 * the wall (a neighbour's wall, a garden room): the point a hand's width out of the face must be open ground.
 *
 * They are climbers' places only (their ids end in `WALL_FACE`, `wall-climb.ts` wallPlaceSuits): a bird never perches on
 * a sheer wall. Pure in the plan.
 */

import type {Building} from "@/ark-scene/islands/town/plan";
import {local, toLocal} from "@/ark-scene/islands/town/geom";
import {townBuildingFloor, townHeight} from "@/ark-scene/islands/town/ground";
import {buildBuilding, newBuildingChunk} from "@/ark-scene/islands/town/render/buildings";
import {Geo} from "@/ark-scene/islands/town/render/kit";

/** Between two places along a wall (m). */
export const FACE_STEP = 2.4;
/** Between two rows of places up a wall (m). */
export const FACE_RISE = 1.2;
/** The lowest row over the building's floor (m): not at the wall's foot, where the ground's plants and paving are. */
export const FACE_LOW = 0.6;
/** The highest row this far under the eaves (m): on the wall, under the roof's overhang, not in it. */
export const FACE_TOP_GAP = 0.45;
/** The highest row at most this far over the floor (m): a storey or two up, where a lamp's moths and a gecko's day are. */
export const FACE_HIGH = 6;
/** From a wall's corners (m). */
export const FACE_CORNER = 0.5;
/** How far out of its face a place is (m): `wall-climb.ts` WALL_SKIN (the boards' skin), kept here to avoid an import cycle. */
export const FACE_SKIN = 0.012;
/** How far round a place the face must be flat (m): a small lizard's half length and more. */
export const FACE_FLAT = 0.1;
/** Round a place, nothing else drawn on the face (a window's pane or frame, a sill, a pipe) within this (m): a body's room. */
export const FACE_ROOM = 0.2;
/** The drawn face may stand this far in or out of the planned wall (m): a plinth, a render's thickness. */
const FACE_SLACK = 0.35;

/** The buildings whose walls are walls (not a zoo's glass house, a pig ark's curved tin, a field shelter's open front, a tower of girders). */
export const FACE_KINDS: ReadonlySet<Building["kind"]> = new Set<Building["kind"]>([
    "house",
    "terrace",
    "flats",
    "shop",
    "pub",
    "church",
    "hall",
    "mill",
    "harbour_office",
    "fish_shed",
    "lighthouse",
    "farmhouse",
    "barn",
    "stable",
    "shed",
    "lock_house",
    "keepers_yard",
    "milking_parlour",
    "safari_lodge",
    "safari_toilets",
    "safari_kiosk",
    "safari_depot"
]);

export type WallFace = {x: number; y: number; z: number; nx: number; nz: number; side: number; k: number};

/** A ray's hit on one triangle (Möller–Trumbore), its distance along the unit direction, or Infinity. */
function rayTriangle(pos: ArrayLike<number>, i: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
    const e1x = pos[i + 3] - ax, e1y = pos[i + 4] - ay, e1z = pos[i + 5] - az;
    const e2x = pos[i + 6] - ax, e2y = pos[i + 7] - ay, e2z = pos[i + 8] - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) return Infinity;
    const inv = 1 / det;
    const tx = ox - ax, ty = oy - ay, tz = oz - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < -1e-7 || u > 1 + 1e-7) return Infinity;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < -1e-7 || u + v > 1 + 1e-7) return Infinity;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 0 ? t : Infinity;
}

/** The nearest hit of a ray on any of these triangles (start indices into `pos`), with which; Infinity when none. */
function nearest(pos: ArrayLike<number>, tris: readonly number[], ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): {t: number; tri: number} {
    let t = Infinity;
    let tri = -1;
    for (const i of tris) {
        const h = rayTriangle(pos, i, ox, oy, oz, dx, dy, dz);
        if (h < t) {
            t = h;
            tri = i;
        }
    }
    return {t, tri};
}

/**
 * A building as drawn: its solid (walls, roof) and what is drawn on it (its windows' glass and panes, the trim, sills,
 * pipes and signs: `detail`), positions only. Asked once per building, then dropped.
 */
export function buildingDrawn(b: Building): {solid: number[]; cover: number[]} {
    const chunk = newBuildingChunk(null, new Geo());
    buildBuilding(chunk, b);
    return {solid: chunk.solid.pos, cover: [...chunk.glass.pos, ...chunk.panes.pos, ...chunk.detail.pos]};
}

/**
 * The places on one building's drawn walls (town frame, heights absolute), from its drawn solid's positions and what is
 * drawn on the face (`buildingDrawn`: a place never under a window or a sill). `open(x, z)`: whether the ground a hand's
 * width out of the face there is clear (no other solid, no door).
 */
export function buildingWallFaces(b: Building, pos: ArrayLike<number>, open: (x: number, z: number, y: number) => boolean = () => true, cover: ArrayLike<number> = []): WallFace[] {
    if (!FACE_KINDS.has(b.kind)) return [];
    const floor = townBuildingFloor(b.at);
    const top = floor + Math.min(b.eaves - FACE_TOP_GAP, FACE_HIGH);
    const all: number[] = [];
    for (let i = 0; i + 8 < pos.length; i += 9) all.push(i);
    const covers: number[] = [];
    for (let i = 0; i + 8 < cover.length; i += 9) covers.push(i);
    const out: WallFace[] = [];
    // The four walls: front (+z), back (−z), right (+x), left (−x), in the building's own frame.
    const sides = [
        {lx: 0, lz: 1, half: b.at.d / 2, length: b.at.w},
        {lx: 0, lz: -1, half: b.at.d / 2, length: b.at.w},
        {lx: 1, lz: 0, half: b.at.w / 2, length: b.at.d},
        {lx: -1, lz: 0, half: b.at.w / 2, length: b.at.d}
    ];
    const centre = local(b.at, 0, 0);
    sides.forEach((side, s) => {
        // The outward normal in the town's frame.
        const tip = local(b.at, side.lx, side.lz);
        const nx = tip.x - centre.x;
        const nz = tip.z - centre.z;
        // The triangles of this wall's face: flat, facing out, near the planned wall.
        const face: number[] = [];
        for (const i of all) {
            const e1x = pos[i + 3] - pos[i], e1y = pos[i + 4] - pos[i + 1], e1z = pos[i + 5] - pos[i + 2];
            const e2x = pos[i + 6] - pos[i], e2y = pos[i + 7] - pos[i + 1], e2z = pos[i + 8] - pos[i + 2];
            let cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
            const l = Math.hypot(cx, cy, cz);
            if (l < 1e-9) continue;
            cx /= l;
            cy /= l;
            cz /= l;
            // (Either winding: the face's normal along the wall's out either way.)
            if (Math.abs(cx * nx + cz * nz) < 0.985 || Math.abs(cy) > 0.05) continue;
            const off = (pos[i] - centre.x) * nx + (pos[i + 2] - centre.z) * nz;
            if (Math.abs(off - side.half) > FACE_SLACK) continue;
            face.push(i);
        }
        if (!face.length) return;
        // (What is drawn on this face, out of it to a metre: its windows, frames and sills, each as its extent on the face
        // (along the wall, up it): a place's room must meet none.)
        const ax0 = -nz;
        const az0 = nx;
        const rects: number[] = [];
        for (const i of covers) {
            let out = -Infinity;
            let inn = Infinity;
            let a0 = Infinity, a1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (let v = 0; v < 9; v += 3) {
                const dx = cover[i + v] - centre.x;
                const dz = cover[i + v + 2] - centre.z;
                const off = dx * nx + dz * nz;
                out = Math.max(out, off);
                inn = Math.min(inn, off);
                const a = dx * ax0 + dz * az0;
                a0 = Math.min(a0, a);
                a1 = Math.max(a1, a);
                y0 = Math.min(y0, cover[i + v + 1]);
                y1 = Math.max(y1, cover[i + v + 1]);
            }
            if (out < side.half - FACE_SLACK || inn > side.half + 1.05) continue;
            rects.push(a0, a1, y0, y1);
        }
        // (What a ray from a metre out can meet: the triangles between the wall's face and there, this side of the building.)
        const near: number[] = [];
        for (const i of all) {
            for (let v = 0; v < 9; v += 3) {
                const off = (pos[i + v] - centre.x) * nx + (pos[i + v + 2] - centre.z) * nz;
                if (off > side.half - FACE_SLACK && off < side.half + 1.05) {
                    near.push(i);
                    break;
                }
            }
        }
        const onFace = new Set(face);
        const count = Math.floor((side.length - 2 * FACE_CORNER) / FACE_STEP) + 1;
        if (count < 1) return;
        const first = -((count - 1) * FACE_STEP) / 2;
        // The lattice's cells each drawn thing on the face covers (a place's room round each cell), marked once.
        const rows: number[] = [];
        for (let y = floor + FACE_LOW; y <= top + 1e-6; y += FACE_RISE) rows.push(y);
        const cols: number[] = [];
        for (let a = 0; a < count; a++) {
            const p = local(b.at, side.lx !== 0 ? side.lx * side.half : first + a * FACE_STEP, side.lz !== 0 ? side.lz * side.half : first + a * FACE_STEP);
            cols.push((p.x - centre.x) * ax0 + (p.z - centre.z) * az0);
        }
        const covered = new Uint8Array(rows.length * cols.length);
        for (let r = 0; r < rects.length; r += 4) {
            for (let a = 0; a < cols.length; a++) {
                if (rects[r] >= cols[a] + FACE_ROOM || rects[r + 1] <= cols[a] - FACE_ROOM) continue;
                for (let j = 0; j < rows.length; j++) if (rects[r + 2] < rows[j] + FACE_ROOM && rects[r + 3] > rows[j] - FACE_ROOM) covered[j * cols.length + a] = 1;
            }
        }
        let k = 0;
        for (let a = 0; a < count; a++) {
            const along = first + a * FACE_STEP;
            for (let j = 0; j < rows.length; j++) {
                const y = rows[j];
                if (covered[j * cols.length + a]) continue;
                // The ray: from a metre out of the planned wall, straight in.
                const lxAt = side.lx !== 0 ? side.lx * (side.half + 1) : along;
                const lzAt = side.lz !== 0 ? side.lz * (side.half + 1) : along;
                const from = local(b.at, lxAt, lzAt);
                const main = nearest(pos, near, from.x, y, from.z, -nx, 0, -nz);
                if (!Number.isFinite(main.t) || !onFace.has(main.tri)) continue;
                // Flat round it: the same face (within a few millimetres) a body's half length either way and up and down.
                const ax = -nz;
                const az = nx;
                let flat = true;
                for (const [da, dy] of [[FACE_FLAT, 0], [-FACE_FLAT, 0], [0, FACE_FLAT], [0, -FACE_FLAT]] as const) {
                    const hit = nearest(pos, near, from.x + ax * da, y + dy, from.z + az * da, -nx, 0, -nz);
                    if (!onFace.has(hit.tri) || Math.abs(hit.t - main.t) > 0.004) {
                        flat = false;
                        break;
                    }
                }
                if (!flat) continue;
                const hx = from.x - nx * main.t;
                const hz = from.z - nz * main.t;
                const x = hx + nx * FACE_SKIN;
                const z = hz + nz * FACE_SKIN;
                // Over the ground there (a wall on a slope), and open ground a hand's width out of it.
                if (y < townHeight(x, z) + FACE_LOW * 0.6) continue;
                if (!open(hx + nx * 0.3, hz + nz * 0.3, y)) continue;
                out.push({x, y, z, nx, nz, side: s, k: k++});
            }
        }
    });
    return out;
}

/**
 * Whether something is drawn on a wall's face over a place on it (a window's pane or frame, a lintel, a sill, a pipe), within
 * a body's room round it: the place's own (older) wall places, the lamp-lit walls and the faces under the eaves, are
 * checked with it (a gecko there was drawn inside a window's lintel).
 */
export function faceCovered(cover: ArrayLike<number>, x: number, y: number, z: number, nx: number, nz: number, room = FACE_ROOM): boolean {
    const ax = -nz;
    const az = nx;
    const at = x * ax + z * az;
    for (let i = 0; i + 8 < cover.length; i += 9) {
        let out = -Infinity;
        let inn = Infinity;
        let a0 = Infinity, a1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let v = 0; v < 9; v += 3) {
            const off = (cover[i + v] - x) * nx + (cover[i + v + 2] - z) * nz;
            out = Math.max(out, off);
            inn = Math.min(inn, off);
            const a = cover[i + v] * ax + cover[i + v + 2] * az;
            a0 = Math.min(a0, a);
            a1 = Math.max(a1, a);
            y0 = Math.min(y0, cover[i + v + 1]);
            y1 = Math.max(y1, cover[i + v + 1]);
        }
        if (out < -FACE_SLACK || inn > 1.05) continue;
        if (a0 < at + room && a1 > at - room && y0 < y + room && y1 > y - room) return true;
    }
    return false;
}

/** A face place's wall in the building's own frame (tests): its local point and which wall. */
export function faceLocal(b: Building, f: WallFace): {x: number; z: number} {
    return toLocal(b.at, f.x, f.z);
}
