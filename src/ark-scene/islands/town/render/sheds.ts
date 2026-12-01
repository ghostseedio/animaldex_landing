/**
 * ZOO-GRAPHICS (milestone 7; the owner, 2026-12-01: "texture / graphics on everything from ... sheds / barns / huts,
 * doors"): the timber outbuildings' parts made as they are built, for the zoo's keeper sheds and shelters and the
 * farms' barns and stables. Every part is a few boxes in the town's merged solids, its material a building surface kind
 * (`buildings.ts` SURFACE, `surface-detail.ts`): boarded walls (timber: vertical boards, their grain, shadow lines and a
 * dirty foot), a cast concrete plinth, sawn ledges, braces and trims (their grain along each), painted frames, galvanised
 * strap hinges and latches (steel), corrugated sheet roofs with a ridge cap and barge boards.
 *
 * A wall face's frame (`faceFrame`): local x along the wall, y up from the ground, z out of the face, as `buildings.ts`
 * sides(). Nothing here changes a footprint: doors, trims and hinges stand a few centimetres proud of the walls.
 */

import {at, Geo, SAWN_SURFACE, tone, type Frame} from "@/ark-scene/islands/town/render/kit";
import {SURFACE} from "@/ark-scene/islands/town/render/buildings";
import {strut} from "@/ark-scene/islands/town/render/zoo-barriers";

type RGB = [number, number, number];

const HINGE = tone("#2c2c2a");
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** The frame of one face of a w × d box at `f`: 0 front (+z), 1 right (+x), 2 back, 3 left; x along it, z out of it. */
export function faceFrame(f: Frame, w: number, d: number, face: 0 | 1 | 2 | 3): {frame: Frame; length: number} {
    const offsets: Array<[number, number, number, number]> = [
        [0, d / 2, 0, w],
        [w / 2, 0, -Math.PI / 2, d],
        [0, -d / 2, Math.PI, w],
        [-w / 2, 0, Math.PI / 2, d]
    ];
    const [lx, lz, turn, length] = offsets[face];
    const p = at(f, lx, 0, lz);
    return {frame: {x: p[0], y: f.y, z: p[2], rot: f.rot + turn}, length};
}

/**
 * A ledged-and-braced boarded door (a pair of leaves when `leaves` is 2) in a painted frame on a wall face: its middle at
 * `lx` along the face, its foot at `y`, `w` × `h` the opening. Each leaf: vertical boards, three ledges across, a brace
 * rising from the hinge side's foot (as a door is braced, so it does not drop), two strap hinges, a latch on the
 * meeting side. A stable door is split across at 1.1 m, the line between its halves dark.
 */
export function boardedDoor(geo: Geo, face: Frame, lx: number, y: number, w: number, h: number, colour: RGB, options: {leaves?: 1 | 2; trim?: RGB; brace?: RGB; stable?: boolean; z?: number} = {}) {
    const leaves = options.leaves ?? 1;
    const trim = options.trim ?? shade(colour, 0.8);
    const brace = options.brace ?? shade(colour, 1.08);
    const z0 = options.z ?? 0;
    // The frame: two jambs and a head, painted, standing 5 cm proud.
    geo.as(SURFACE.paint, () => {
        for (const side of [-1, 1]) geo.box(face, lx + side * (w / 2 + 0.05), y, z0 + 0.03, 0.1, h + 0.05, 0.07, trim);
        geo.box(face, lx, y + h, z0 + 0.03, w + 0.2, 0.1, 0.07, trim);
    });
    const lw = w / leaves;
    for (let k = 0; k < leaves; k++) {
        const mid = lx - w / 2 + lw * (k + 0.5);
        // The hinge on the leaf's outer side, the latch on its meeting side (a single door: hinged on its left).
        const hinge = leaves === 2 ? (k === 0 ? -1 : 1) : -1;
        geo.as(SURFACE.timber, () => {
            if (options.stable) {
                geo.box(face, mid, y + 0.02, z0 + 0.02, lw - 0.02, 1.08, 0.04, colour);
                geo.box(face, mid, y + 1.12, z0 + 0.02, lw - 0.02, h - 1.14, 0.04, shade(colour, 1.03));
            } else geo.box(face, mid, y + 0.02, z0 + 0.02, lw - 0.02, h - 0.04, 0.04, colour);
        });
        if (options.stable) geo.box(face, mid, y + 1.095, z0 + 0.015, lw - 0.02, 0.03, 0.03, tone("#1c1814"));
        // Ledges across (their grain along them) and the brace between each pair, rising away from the hinge side.
        const ledges = options.stable ? [0.18, 0.9, 1.3, h - 0.2] : [0.18, h / 2, h - 0.2];
        geo.as(SAWN_SURFACE, () => {
            for (const ly of ledges) geo.box(face, mid, y + ly - 0.06, z0 + 0.055, lw - 0.12, 0.12, 0.03, brace);
            for (let i = 0; i + 1 < ledges.length; i++) {
                if (options.stable && i === 1) continue;
                const a = at(face, mid + hinge * (lw / 2 - 0.12), y + ledges[i] + 0.06, z0 + 0.055);
                const b = at(face, mid - hinge * (lw / 2 - 0.12), y + ledges[i + 1] - 0.06, z0 + 0.055);
                strut(geo, a, b, 0.09, brace);
            }
        });
        // Strap hinges along the top and bottom ledges from the hinge side, and a latch.
        geo.as(SURFACE.steel, () => {
            for (const ly of [ledges[0], ledges[ledges.length - 1]]) {
                geo.box(face, mid + hinge * (lw / 2 - lw * 0.22), y + ly - 0.025, z0 + 0.075, lw * 0.42, 0.05, 0.012, HINGE);
                geo.box(face, mid + hinge * (lw / 2 - 0.02), y + ly - 0.04, z0 + 0.075, 0.05, 0.08, 0.02, HINGE);
            }
            geo.box(face, mid - hinge * (lw / 2 - 0.1), y + Math.min(1.05, h * 0.5), z0 + 0.075, 0.05, 0.16, 0.03, HINGE);
        });
    }
}

/**
 * A small four-light window on a wall face (its middle `lx` along it, its sill at `y`): dark glass in a painted frame with
 * a cross bar, a sawn sill below that sheds the rain.
 */
export function shedWindow(geo: Geo, face: Frame, lx: number, y: number, w: number, h: number, trim: RGB) {
    geo.box(face, lx, y, 0.01, w, h, 0.02, tone("#26302f"));
    geo.as(SURFACE.paint, () => {
        for (const side of [-1, 1]) geo.box(face, lx + side * (w / 2 + 0.03), y - 0.02, 0.03, 0.07, h + 0.06, 0.05, trim);
        geo.box(face, lx, y + h, 0.03, w + 0.13, 0.07, 0.05, trim);
        geo.box(face, lx, y + h / 2 - 0.015, 0.035, w, 0.03, 0.03, trim);
        geo.box(face, lx, y, 0.035, 0.03, h, 0.03, trim);
    });
    geo.as(SAWN_SURFACE, () => geo.box(face, lx, y - 0.06, 0.06, w + 0.2, 0.06, 0.12, shade(trim, 0.92)));
}

/** Battens over the boards' joints, every `spacing` m along a face (board-and-batten cladding), `h` tall. */
export function battens(geo: Geo, face: Frame, length: number, y: number, h: number, colour: RGB, spacing = 0.9, skip: (u: number) => boolean = () => false) {
    geo.as(SAWN_SURFACE, () => {
        for (let u = -length / 2 + spacing / 2; u < length / 2 - 0.1; u += spacing) if (!skip(u)) geo.box(face, u, y, 0.012, 0.06, h, 0.024, shade(colour, 0.92));
    });
}

/**
 * A cast concrete plinth under a w × d building, `h` above the ground and `down` into it, 4 cm proud of the walls, its top
 * a weathered slope back to the wall (as a plinth sheds the rain; and no flat ledge low over the ground, which the
 * zoo's checks would read as ground cover). Its inside is never seen: the walls stand on it.
 */
export function shedPlinth(geo: Geo, f: Frame, w: number, d: number, h: number, down = 0.3) {
    const colour = tone("#a29d92");
    geo.as(SURFACE.plinth, () => {
        for (const face of [0, 1, 2, 3] as const) {
            const {frame, length} = faceFrame(f, w, d, face);
            const half = length / 2 + 0.04;
            const p = (u: number, y: number, z: number) => at(frame, u, y, z);
            geo.quad(p(-half, -down, 0.04), p(half, -down, 0.04), p(half, h - 0.03, 0.04), p(-half, h - 0.03, 0.04), colour);
            geo.quad(p(-half, h - 0.03, 0.04), p(half, h - 0.03, 0.04), p(half - 0.04, h + 0.01, 0), p(-half + 0.04, h + 0.01, 0), shade(colour, 1.06));
        }
    });
}

/**
 * A gable roof of corrugated sheet over a w × d building (ridge along local x, `rise` up from `y`), its gable ends the
 * walls' boards: barge boards up each verge, a fascia along each eave, a ridge cap.
 */
export function sheetRoof(geo: Geo, f: Frame, y: number, w: number, d: number, rise: number, overhang: number, roof: RGB, wall: RGB, trim: RGB) {
    geo.as(SURFACE.corrugated, () => geo.gable(f, 0, y, 0, w, d, rise, overhang, roof, wall, 0, 0.08, SURFACE.timber));
    const hw = w / 2 + overhang;
    const hd = d / 2 + overhang;
    const drop = overhang * (rise / (d / 2));
    geo.as(SAWN_SURFACE, () => {
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                const eave = at(f, sx * (hw + 0.02), y - drop - 0.06, sz * hd);
                const ridge = at(f, sx * (hw + 0.02), y + rise - 0.06, 0);
                strut(geo, eave, ridge, 0.1, trim);
            }
        }
        for (const sz of [-1, 1]) geo.box(f, 0, y - drop - 0.2, sz * (hd - 0.02), w + overhang * 2, 0.14, 0.04, trim);
    });
    geo.as(SURFACE.steel, () => geo.box(f, 0, y + rise - 0.02, 0, w + overhang * 2 + 0.04, 0.07, 0.3, shade(roof, 0.85)));
}

/**
 * A zoo keeper's shed (the back of every paddock: `scenery.ts`), `w` × `d`, its walls `h` to the eaves, at `f` (its floor
 * the ground): boarded walls on a plinth, corner boards, a braced door and a window on the front, a corrugated roof.
 * The same box as before (its colliders are the plot's).
 */
export function keeperShed(geo: Geo, f: Frame, w: number, d: number, h: number, wall: RGB, roof: RGB, trim: RGB, seed: number) {
    shedPlinth(geo, f, w, d, 0.2);
    geo.as(SURFACE.timber, () => geo.box(f, 0, 0.2, 0, w, h - 0.2, d, wall));
    // Corner boards.
    geo.as(SURFACE.paint, () => {
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) geo.box(f, x * (w / 2 - 0.02), 0.2, z * (d / 2 - 0.02), 0.13, h - 0.2, 0.13, trim);
    });
    sheetRoof(geo, f, h, w, d, Math.min(1.0, d * 0.33), 0.3, roof, wall, trim);
    const front = faceFrame(f, w, d, 0).frame;
    const doorAt = w > 3.5 ? -w / 2 + 1.0 : 0;
    boardedDoor(geo, front, doorAt, 0.2, 0.95, 2.0, shade(wall, 0.9), {trim, brace: shade(wall, 1.05)});
    if (w > 3.5) shedWindow(geo, front, w / 2 - 1.1, 1.1, 0.8, 0.7, trim);
    const side = faceFrame(f, w, d, (seed % 2 ? 1 : 3) as 1 | 3).frame;
    shedWindow(geo, side, 0, 1.2, 0.6, 0.55, trim);
}

