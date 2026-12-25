/**
 * A geometry accumulator for the town's low-poly meshes: flat-shaded triangles with vertex colours (and one optional
 * float per vertex, e.g. a window's household for the lit-window schedule), written straight into arrays, so a
 * chunk's hundreds of buildings become one BufferGeometry without making and merging hundreds of small ones.
 */

import {BufferAttribute, BufferGeometry, Color} from "three";
import {cachedRock, ROCK_VARIANTS} from "@/ark-scene/rock-shapes";

export type V3 = [number, number, number];

/** A local frame on the ground: origin (x, y, z), turned `rot` about y. Local +z is the frame's front. */
export type Frame = {x: number; y: number; z: number; rot: number};

export function at(frame: Frame, lx: number, ly: number, lz: number): V3 {
    const c = Math.cos(frame.rot);
    const s = Math.sin(frame.rot);
    return [frame.x + lx * c - lz * s, frame.y + ly, frame.z + lx * s + lz * c];
}

const scratch = new Color();

export function tone(hex: string | Color, factor = 1): [number, number, number] {
    const c = typeof hex === "string" ? scratch.set(hex) : scratch.copy(hex);
    return [c.r * factor, c.g * factor, c.b * factor];
}

/**
 * A building surface's kind (lane GB), carried in the vertex colour itself so it costs no attribute: the colour is
 * rounded to 8 bits a channel and the kind put in the channels' spare bits (`buildings.ts` SURFACE, decoded by its
 * building shader). 0: a plain colour, untouched.
 *
 * ZOO-GRAPHICS (2026-12-01): four families of 16 kinds (64 tags), the family in the markers green and blue carry:
 * green's fraction 0.5 (families 0, 1) or 0.25 (2, 3), blue's 0.25 (0, 2) or 0.75 (1, 3); the slot in red's fraction
 * as before. Family 0 is the buildings' kinds (1–15); family 1 sawn timber and family 3 round timber (bark) lying along a
 * level axis, the slot its bearing in sixteenths of a half turn (`woodTag`); family 2 more kinds (`SURFACE`).
 */
export function encodeColourTag(colour: [number, number, number], tag: number): [number, number, number] {
    if (!tag) return plainColour(colour);
    toneOf(colour[0], colour[1], colour[2], tag);
    return [TONE[0], TONE[1], TONE[2]];
}

/** The surface kind of a bush's leaves (`Geo.bush`): the building shader's leaf grain (`buildings.ts` SURFACE.leaf). */
export const LEAF_SURFACE = 11;

/** How near a channel's fraction (× 255) must be to a marker to count (the building shader's own number). */
export const COLOUR_TAG_TOLERANCE = 0.006;

/** The tag families' markers: green's and blue's fractions (× 255) by family. */
const FAMILY_GREEN = [0.5, 0.5, 0.25, 0.25];
const FAMILY_BLUE = [0.25, 0.75, 0.25, 0.75];

/**
 * A surface kind read back from a colour (the building shader's arithmetic): 0 unless all three agree (green's and
 * blue's fractions on one family's markers, red's on one of the 16 slots' centres), each within `COLOUR_TAG_TOLERANCE`.
 */
export function decodeColourTag(r: number, g: number, b: number, tolerance = COLOUR_TAG_TOLERANCE): number {
    const fr = r * 255 - Math.floor(r * 255);
    const fg = g * 255 - Math.floor(g * 255);
    const fb = b * 255 - Math.floor(b * 255);
    const greenHigh = Math.abs(fg - 0.5) < tolerance;
    if (!greenHigh && Math.abs(fg - 0.25) >= tolerance) return 0;
    const blueHigh = Math.abs(fb - 0.75) < tolerance;
    if (!blueHigh && Math.abs(fb - 0.25) >= tolerance) return 0;
    const slot = fr * 16 - 0.5;
    if (Math.abs(slot - Math.round(slot)) * (1 / 16) >= tolerance) return 0;
    const family = (greenHigh ? 0 : 2) + (blueHigh ? 1 : 0);
    return family * 16 + Math.round(slot);
}

/**
 * A plain colour (no surface kind) kept clear of the markers: one that would read as tagged by chance has its blue
 * moved a quarter of a step (0.1 % of a channel: unseen; it lands on 0 or 0.5, never a marker). Every colour the kit
 * writes goes through it, so lane GA's and lane GC's plain colours on the shared solid material never pick up a
 * building's surface.
 */
export function plainColour(colour: [number, number, number]): [number, number, number] {
    // (A wider net than the shader's, so a float's rounding on the way to the GPU never brings one back.)
    if (!decodeColourTag(colour[0], colour[1], colour[2], COLOUR_TAG_TOLERANCE * 2)) return colour;
    return [colour[0], colour[1], colour[2] + (colour[2] < 0.5 ? 0.25 : -0.25) / 255];
}

/**
 * Load-alloc: the colour `plainColour` or `encodeColourTag` (by `tag`) gives, in `TONE`, from its channels: the same
 * arithmetic, no array a corner (the town's build writes some two million corners; their colours' arrays were garbage).
 */
const TONE = new Float64Array(3);
const toneByte = (v: number) => Math.min(Math.max(Math.round(v * 255), 0), 254);
function toneOf(r: number, g: number, b: number, tag: number): void {
    if (tag) {
        const family = (tag >> 4) & 3;
        TONE[0] = (toneByte(r) + ((tag & 15) + 0.5) / 16) / 255;
        TONE[1] = (toneByte(g) + FAMILY_GREEN[family]) / 255;
        TONE[2] = (toneByte(b) + FAMILY_BLUE[family]) / 255;
    } else {
        TONE[0] = r;
        TONE[1] = g;
        TONE[2] = decodeColourTag(r, g, b, COLOUR_TAG_TOLERANCE * 2) ? b + (b < 0.5 ? 0.25 : -0.25) / 255 : b;
    }
}

/** Timber's kinds (ZOO-GRAPHICS): sawn (posts, rails, boards) and round with its bark (poles, logs). Grain upright. */
export const SAWN_SURFACE = 12;
export const BARK_SURFACE = 15;

/**
 * The tag for timber along an axis (dx, dy, dz): an upright member keeps `SAWN_SURFACE`/`BARK_SURFACE` (grain up); one
 * lying nearer level than upright is family 1 (sawn) or 3 (bark), its bearing in the slot (sixteenths of a half turn
 * from +x toward +z). The building shader lays the grain along that axis on every face and draws end grain where the
 * axis meets a face square on.
 */
export function woodTag(surface: number, dx: number, dy: number, dz: number): number {
    if (Math.abs(dy) >= Math.hypot(dx, dz)) return surface;
    let a = Math.atan2(dz, dx);
    if (a < 0) a += Math.PI;
    const slot = Math.round((a / Math.PI) * 16) % 16;
    return (surface === BARK_SURFACE ? 48 : 16) + slot;
}

/** Whether a surface is one of the timber kinds `woodTag` turns along a member's axis. */
export function isWoodSurface(surface: number): boolean {
    return surface === SAWN_SURFACE || surface === BARK_SURFACE;
}

export class Geo {
    readonly pos: number[] = [];
    readonly nor: number[] = [];
    readonly col: number[] = [];
    readonly extra: number[] = [];
    /** The value written to `extra` for the next triangles. */
    tag = 0;
    /** A building surface's kind for the next triangles, in their colour (`encodeColourTag`; 0: none). */
    surface = 0;
    /**
     * p3 (zoofix): where given, the boulders `rock` would draw are recorded here instead, `ROCK_STRIDE` numbers
     * each, to be drawn as instances (`rock-instances.ts`). (Declared only: a Geo without it has no such field.)
     */
    declare rocks?: number[];
    /**
     * SIG4: where given, the triangle ranges ([from, to) pairs) that are open sheets drawn in a solid, not a solid
     * (`zoo-habitat.ts`: a patch, a one-sided raised sheet of ground cover; a tuft's grass blades). The seat pass and its
     * audit leave them out: the ground under a patch is the walk surfaces' (`cover`), and a body under a patch's top or
     * through a blade is not inside anything. (Declared only, as `rocks`.)
     */
    declare sheets?: number[];
    /**
     * ARK-SLOW-3: a solid put in order of its pieces' size, biggest first (`far-pieces.ts` orderBySize): the number of
     * leading triangles in pieces at least each of FAR_PIECE_SIZES big. (Declared only, as `rocks`.)
     */
    declare farSizes?: number[];
    /**
     * LOOK (the owner's "crude low-poly foreground plants", 12-05): where given, a broad-leaved plant's leaves
     * (`zoo-leaves.ts`) are drawn here instead, at two levels of detail, in the swaying, backlit leaf material
     * (`nature.ts` leafMaterial): never in a solid, so the seat pass never stands an animal on a leaf. (Declared only.)
     */
    declare leaves?: {near: Geo; far: Geo};

    get triangles(): number {
        return this.pos.length / 9;
    }

    tri(a: V3, b: V3, c: V3, colour: [number, number, number]) {
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const uz = b[2] - a[2];
        const vx = c[0] - a[0];
        const vy = c[1] - a[1];
        const vz = c[2] - a[2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz) || 1;
        nx /= length;
        ny /= length;
        nz /= length;
        // (Load-alloc: the three corners written in turn, no array of them and none of the colour.)
        toneOf(colour[0], colour[1], colour[2], this.surface);
        const r = TONE[0];
        const g = TONE[1];
        const bl = TONE[2];
        const tag = this.tag;
        this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        this.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        this.col.push(r, g, bl, r, g, bl, r, g, bl);
        this.extra.push(tag, tag, tag);
    }

    /** Draws with a surface kind set (then puts it back). */
    as(surface: number, draw: () => void) {
        const before = this.surface;
        this.surface = surface;
        try {
            draw();
        } finally {
            this.surface = before;
        }
    }

    /** A quad a-b-c-d (counter-clockwise seen from its front). */
    quad(a: V3, b: V3, c: V3, d: V3, colour: [number, number, number]) {
        this.tri(a, b, c, colour);
        this.tri(a, c, d, colour);
    }

    /**
     * A box in a frame: middle (lx, lz) on the frame's floor plus `ly0`, size w × h × d, its own turn `turn`. The
     * sides are shaded a little by facing, so flat colours still read as solid. `bottom`: draw the underside too.
     */
    box(frame: Frame, lx: number, ly0: number, lz: number, w: number, h: number, d: number, colour: [number, number, number], turn = 0, options: {top?: [number, number, number]; bottom?: boolean; /** The top's own surface kind (a hall's floor). */ topSurface?: number} = {}) {
        const f: Frame = {x: 0, y: 0, z: 0, rot: 0};
        const p = at(frame, lx, ly0, lz);
        f.x = p[0];
        f.y = p[1];
        f.z = p[2];
        f.rot = frame.rot + turn;
        const hw = w / 2;
        const hd = d / 2;
        const c = [at(f, -hw, 0, -hd), at(f, hw, 0, -hd), at(f, hw, 0, hd), at(f, -hw, 0, hd)];
        const t = [at(f, -hw, h, -hd), at(f, hw, h, -hd), at(f, hw, h, hd), at(f, -hw, h, hd)];
        const side = (k: number) => [colour[0] * k, colour[1] * k, colour[2] * k] as [number, number, number];
        // (ZOO-GRAPHICS: timber's grain along the box's longest side, `woodTag`.)
        const wood = isWoodSurface(this.surface) ? this.surface : 0;
        if (wood) {
            const r = f.rot;
            this.surface = h >= w && h >= d ? wood : w >= d ? woodTag(wood, Math.cos(r), 0, Math.sin(r)) : woodTag(wood, -Math.sin(r), 0, Math.cos(r));
        }
        this.quad(c[3], c[2], t[2], t[3], side(1));
        this.quad(c[1], c[0], t[0], t[1], side(0.86));
        this.quad(c[2], c[1], t[1], t[2], side(0.93));
        this.quad(c[0], c[3], t[3], t[0], side(0.9));
        if (options.topSurface !== undefined) this.as(options.topSurface, () => this.quad(t[3], t[2], t[1], t[0], options.top ?? side(1.06)));
        else this.quad(t[3], t[2], t[1], t[0], options.top ?? side(1.06));
        if (options.bottom) this.quad(c[0], c[1], c[2], c[3], side(0.7));
        if (wood) this.surface = wood;
    }

    /** A gable roof over a w × d footprint at height y (ridge along local x), with overhang and pitch (m of rise). */
    gable(frame: Frame, lx: number, y: number, lz: number, w: number, d: number, rise: number, overhang: number, roofColour: [number, number, number], wallColour: [number, number, number], turn = 0, thickness = 0.14, wallSurface = -1) {
        const f = this.sub(frame, lx, y, lz, turn);
        const hw = w / 2 + overhang;
        const hd = d / 2 + overhang;
        const front = [at(f, -hw, -overhang * (rise / (d / 2)), hd), at(f, hw, -overhang * (rise / (d / 2)), hd)];
        const back = [at(f, -hw, -overhang * (rise / (d / 2)), -hd), at(f, hw, -overhang * (rise / (d / 2)), -hd)];
        const ridge = [at(f, -hw, rise, 0), at(f, hw, rise, 0)];
        const shade = (k: number) => [roofColour[0] * k, roofColour[1] * k, roofColour[2] * k] as [number, number, number];
        this.quad(front[0], front[1], ridge[1], ridge[0], shade(1));
        this.quad(back[1], back[0], ridge[0], ridge[1], shade(0.84));
        // The roof's thickness at the eaves and verges.
        const down = (p: V3): V3 => [p[0], p[1] - thickness, p[2]];
        this.quad(down(front[0]), down(front[1]), front[1], front[0], shade(0.7));
        this.quad(down(back[1]), down(back[0]), back[0], back[1], shade(0.7));
        // Underside, so the roof reads from below.
        this.quad(down(ridge[0]), down(ridge[1]), down(front[1]), down(front[0]), shade(0.55));
        this.quad(down(ridge[1]), down(ridge[0]), down(back[0]), down(back[1]), shade(0.55));
        // The gable ends (walls).
        const gw = w / 2;
        const gd = d / 2;
        const wl = [at(f, -gw, 0, gd), at(f, -gw, 0, -gd), at(f, -gw, rise * (1 - 0.0), 0)];
        const wr = [at(f, gw, 0, -gd), at(f, gw, 0, gd), at(f, gw, rise, 0)];
        // (The gable ends are walls: their own surface kind when given.)
        const roofSurface = this.surface;
        if (wallSurface >= 0) this.surface = wallSurface;
        this.tri(wl[0], wl[2], wl[1], [wallColour[0] * 0.9, wallColour[1] * 0.9, wallColour[2] * 0.9]);
        this.tri(wr[0], wr[2], wr[1], [wallColour[0] * 0.93, wallColour[1] * 0.93, wallColour[2] * 0.93]);
        this.surface = roofSurface;
    }

    /** A hipped roof over a w × d footprint (ridge along x, shortened by the hips). */
    hip(frame: Frame, lx: number, y: number, lz: number, w: number, d: number, rise: number, overhang: number, roofColour: [number, number, number], turn = 0) {
        const f = this.sub(frame, lx, y, lz, turn);
        const hw = w / 2 + overhang;
        const hd = d / 2 + overhang;
        const drop = -overhang * (rise / (d / 2));
        const ridgeHalf = Math.max(hw - hd, 0.05);
        const c = [at(f, -hw, drop, -hd), at(f, hw, drop, -hd), at(f, hw, drop, hd), at(f, -hw, drop, hd)];
        const r = [at(f, -ridgeHalf, rise, 0), at(f, ridgeHalf, rise, 0)];
        const shade = (k: number) => [roofColour[0] * k, roofColour[1] * k, roofColour[2] * k] as [number, number, number];
        this.quad(c[3], c[2], r[1], r[0], shade(1));
        this.quad(c[1], c[0], r[0], r[1], shade(0.84));
        this.tri(c[2], c[1], r[1], shade(0.92));
        this.tri(c[0], c[3], r[0], shade(0.9));
        const down = (p: V3): V3 => [p[0], p[1] - 0.12, p[2]];
        this.quad(down(c[0]), down(c[1]), down(c[2]), down(c[3]), shade(0.5));
    }

    /** A pyramid (a spire, a tower's cap) on a square of side `w` at height y. */
    pyramid(frame: Frame, lx: number, y: number, lz: number, w: number, h: number, colour: [number, number, number], sides = 4) {
        const f = this.sub(frame, lx, y, lz, 0);
        const top = at(f, 0, h, 0);
        const r = w / Math.SQRT2;
        const ring: V3[] = [];
        for (let i = 0; i < sides; i++) {
            const a = Math.PI / 4 + (i / sides) * Math.PI * 2;
            ring.push(at(f, Math.cos(a) * r, 0, Math.sin(a) * r));
        }
        for (let i = 0; i < sides; i++) this.tri(ring[(i + 1) % sides], ring[i], top, [colour[0] * (0.82 + 0.06 * (i % 3)), colour[1] * (0.82 + 0.06 * (i % 3)), colour[2] * (0.82 + 0.06 * (i % 3))]);
    }

    /** A cylinder (`sides` faces) standing at (lx, y, lz), radius r0 at the bottom and r1 at the top. */
    cylinder(frame: Frame, lx: number, y: number, lz: number, r0: number, r1: number, h: number, colour: [number, number, number], sides = 8, cap = true) {
        const f = this.sub(frame, lx, y, lz, 0);
        for (let i = 0; i < sides; i++) {
            const a0 = (i / sides) * Math.PI * 2;
            const a1 = ((i + 1) / sides) * Math.PI * 2;
            const b0 = at(f, Math.cos(a0) * r0, 0, Math.sin(a0) * r0);
            const b1 = at(f, Math.cos(a1) * r0, 0, Math.sin(a1) * r0);
            const t0 = at(f, Math.cos(a0) * r1, h, Math.sin(a0) * r1);
            const t1 = at(f, Math.cos(a1) * r1, h, Math.sin(a1) * r1);
            const k = 0.82 + 0.18 * (0.5 + 0.5 * Math.cos(a0 - 0.6));
            this.quad(b1, b0, t0, t1, [colour[0] * k, colour[1] * k, colour[2] * k]);
            if (cap && r1 > 0.001) this.tri(t1, t0, at(f, 0, h, 0), [colour[0] * 1.04, colour[1] * 1.04, colour[2] * 1.04]);
        }
    }

    /** A lumpy ball (a tree's crown, a shrub): an icosahedron-ish shell, squashed by (sx, sy, sz), jittered by `seed`. */
    blob(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, colour: [number, number, number], seed: number, detail = 1) {
        const verts = icosphere(detail);
        let s = seed >>> 0;
        const rand = () => {
            s = (s + 0x6d2b79f5) >>> 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const jitter = verts.points.map(() => 0.82 + rand() * 0.3);
        const p = verts.points.map((v, i) => [cx + v[0] * sx * jitter[i], cy + v[1] * sy * jitter[i], cz + v[2] * sz * jitter[i]] as V3);
        for (const [a, b, c] of verts.faces) {
            const up = (verts.points[a][1] + verts.points[b][1] + verts.points[c][1]) / 3;
            const k = 0.72 + 0.32 * (up * 0.5 + 0.5) + (rand() - 0.5) * 0.08;
            this.tri(p[a], p[b], p[c], [colour[0] * k, colour[1] * k, colour[2] * k]);
        }
    }

    /**
     * A natural rock (graphics pass 1, lane VEG: the owner, "the rocks in the barn areas are horrendous"; they were
     * `blob`s, 20-face icosahedra): the wild island's own fractured boulder (`rock-shapes.ts`, detail 2: 320 faces),
     * its base at `y` (set it a little into the ground), `sx` × `sy` × `sz` its half width, height and half depth,
     * turned by `turn`, shaded by the rock's own crevices and joint faces in `colour`.
     */
    rock(x: number, y: number, z: number, sx: number, sy: number, sz: number, turn: number, colour: [number, number, number], variant: number, detail = 2, crag = true) {
        // p2 (town2): shaded smooth from the rock's own normals and coloured per corner from its own weathering (lichen,
        // streaks, moss), tinted to `colour` (the owner: "big rocks and boulders shouldn't have any sharp polygons"):
        // it was drawn flat, one shade a face, so even a rounded rock showed every facet.
        if (this.rocks) {
            // p4 (townfix): the big rockwork (a metre tall and more) as bedded crags (`rock-instances.ts` CRAG).
            // (`crag` false: a big one still a rounded boulder, a granite kopje's, not bedded strata: ark-world.)
            this.rocks.push(x, y, z, sx, sy, sz, turn, colour[0], colour[1], colour[2], variant % ROCK_VARIANTS.boulder, detail + (crag && sy >= 0.9 ? 4 : 0));
            return;
        }
        const m = cachedRock("boulder", variant % ROCK_VARIANTS.boulder, detail, true);
        const [x0, , z0] = m.bounds.min;
        const [x1, y1, z1] = m.bounds.max;
        const kx = (2 * sx) / (x1 - x0);
        const ky = sy / y1;
        const kz = (2 * sz) / (z1 - z0);
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        const c = Math.cos(turn);
        const si = Math.sin(turn);
        const mean = [0, 0, 0];
        for (let i = 0; i < m.colors.length; i++) mean[i % 3] += m.colors[i];
        for (let k = 0; k < 3; k++) mean[k] = mean[k] / (m.colors.length / 3) || 1;
        // Each corner: its point, its normal (under a stretch: divided by the stretch, then turned) and its tint, written
        // straight in (load-alloc: three arrays a corner were made and dropped, some 300 faces a rock).
        const tag = this.tag;
        const surface = this.surface;
        const corner = (i: number) => {
            const lx = (m.positions[i * 3] - mx) * kx;
            const lz = (m.positions[i * 3 + 2] - mz) * kz;
            this.pos.push(x + lx * c - lz * si, y + m.positions[i * 3 + 1] * ky, z + lx * si + lz * c);
            const nx = m.normals[i * 3] / kx;
            const ny = m.normals[i * 3 + 1] / ky;
            const nz = m.normals[i * 3 + 2] / kz;
            const l = Math.hypot(nx, ny, nz) || 1;
            this.nor.push((nx * c - nz * si) / l, ny / l, (nx * si + nz * c) / l);
            toneOf(
                colour[0] * Math.min(Math.max(m.colors[i * 3] / mean[0], 0.4), 1.5),
                colour[1] * Math.min(Math.max(m.colors[i * 3 + 1] / mean[1], 0.4), 1.5),
                colour[2] * Math.min(Math.max(m.colors[i * 3 + 2] / mean[2], 0.4), 1.5),
                surface
            );
            this.col.push(TONE[0], TONE[1], TONE[2]);
            this.extra.push(tag);
        };
        for (let f = 0; f < m.index.length; f += 3) {
            corner(m.index[f]);
            corner(m.index[f + 1]);
            corner(m.index[f + 2]);
        }
    }

    /** A triangle with its own normal and colour at each corner (smooth shading), wound as `tri`. */
    triShaded(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, ca: [number, number, number], cb: [number, number, number], cc: [number, number, number]) {
        // (Load-alloc: no array of the corners, nor of each colour.)
        const tag = this.tag;
        this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        this.nor.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
        toneOf(ca[0], ca[1], ca[2], this.surface);
        this.col.push(TONE[0], TONE[1], TONE[2]);
        toneOf(cb[0], cb[1], cb[2], this.surface);
        this.col.push(TONE[0], TONE[1], TONE[2]);
        toneOf(cc[0], cc[1], cc[2], this.surface);
        this.col.push(TONE[0], TONE[1], TONE[2]);
        this.extra.push(tag, tag, tag);
    }

    /** `triShaded` with its own `extra` value at each corner (a leaf's sway weight: 0 at its foot, more toward its tip). */
    triTagged(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, ca: [number, number, number], cb: [number, number, number], cc: [number, number, number], ta: number, tb: number, tc: number) {
        const before = this.extra.length;
        this.triShaded(a, b, c, na, nb, nc, ca, cb, cc);
        const e = this.extra;
        // (A stand-in geo that draws nothing pushes nothing: `zoo-habitat.ts` SinkGeo.)
        if (e.length < before + 3) return;
        e[e.length - 3] = ta;
        e[e.length - 2] = tb;
        e[e.length - 1] = tc;
    }

    /**
     * A leafy bush (graphics pass 1, lane VEG: the owner, "bushes look really bad"; they were one 20-face green ball; ark-world,
     * decision 447, "better modeling and graphics on bushes": they were still seven 20-face lumps drawn flat, each face
     * its own shade, big green facets close up): a dark heart under seven lumps of leaves round its top and sides, each a
     * lumpy 20-face mass SHADED SMOOTH (its normals lean out from the bush's middle, so the lumps melt into one mound and
     * the light rolls over them instead of breaking on facets), every corner its own green (lighter on top and at the
     * leaf tips, darker low and inside, mottled so the leaves read), the lumps overlapping into a ragged crown. The same
     * reach (`sx`, `sy`, `sz`, about its middle); the same 160 faces (the town's scenery is 635k triangles and a phone's heap is tight).
     */
    bush(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, colour: [number, number, number], seed: number) {
        // (ark-world, the owner again, "bushes look wrong; compare against the other plants": beside the trees' leaf
        // cards and the hedges' leaf grain they were green clay. Their faces now carry the leaf surface, so the solid
        // material's building shader draws leaf clusters, dark gaps and lit tips on them, as the hedges have; the
        // lumps are rougher, so the outline is a ragged leaf mass, not a smooth ball.)
        const before = this.surface;
        this.surface = LEAF_SURFACE;
        try {
            this.leafyBush(cx, cy, cz, sx, sy, sz, colour, seed);
        } finally {
            this.surface = before;
        }
    }

    private leafyBush(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, colour: [number, number, number], seed: number) {
        let s = (seed ^ 0x5bd1e995) >>> 0;
        const rand = () => {
            s = (s + 0x6d2b79f5) >>> 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        // The dark heart: smooth too, so no light flat facet shows through the leaves.
        this.smoothLump(cx, cy - sy * 0.1, cz, sx * 0.7, sy * 0.7, sz * 0.7, [cx, cy, cz], [colour[0] * 0.55, colour[1] * 0.55, colour[2] * 0.55], 0.55, rand, 0);
        const clumps = 7;
        for (let k = 0; k < clumps; k++) {
            const a = (k / clumps) * Math.PI * 2 + rand() * 0.7;
            // Round the sides low down, over the top higher up.
            const up = k === 0 ? 0.95 : 0.1 + rand() * 0.6;
            const out = Math.sqrt(1 - up * up);
            const x = cx + Math.cos(a) * out * sx * 0.5;
            const y = cy + (up - 0.2) * sy * 0.55;
            const z = cz + Math.sin(a) * out * sz * 0.5;
            const r = 0.44 + rand() * 0.14;
            const k2 = (0.88 + 0.26 * up) * (0.94 + rand() * 0.12);
            const green: [number, number, number] = [colour[0] * k2 * (0.94 + rand() * 0.12), colour[1] * k2, colour[2] * k2 * (0.9 + rand() * 0.15)];
            this.smoothLump(x, y, z, sx * r, sy * r * 0.92, sz * r, [cx, cy - sy * 0.15, cz], green, 1, rand, 0);
        }
    }

    /**
     * A lumpy mass shaded smooth (`bush`'s lump): an icosphere of `detail` jittered in radius, its normals the lump's own
     * outward blended with the direction away from `centre` (the whole bush's middle), its corners' greens mottled and
     * lighter toward the top. `leafy` 0 is the dark heart (plain), 1 the lit leaf lumps.
     */
    smoothLump(x: number, y: number, z: number, rx: number, ry: number, rz: number, centre: V3, colour: [number, number, number], leafy: number, rand: () => number, detail: number) {
        const verts = icosphere(detail);
        const jitter = verts.points.map(() => (leafy ? 0.76 + rand() * 0.4 : 0.84 + rand() * 0.28));
        const p = verts.points.map((v, i) => [x + v[0] * rx * jitter[i], y + v[1] * ry * jitter[i], z + v[2] * rz * jitter[i]] as V3);
        const n = verts.points.map((v, i) => {
            const away = normalise([p[i][0] - centre[0], p[i][1] - centre[1], p[i][2] - centre[2]]);
            return normalise([v[0] * 0.45 + away[0] * 0.55, v[1] * 0.45 + away[1] * 0.55 + 0.12, v[2] * 0.45 + away[2] * 0.55]);
        });
        const c = verts.points.map((v) => {
            const lift = leafy ? 0.8 + 0.34 * (v[1] * 0.5 + 0.5) + (rand() - 0.5) * 0.18 : 0.9 + (rand() - 0.5) * 0.1;
            return [colour[0] * lift * (0.96 + rand() * 0.08), colour[1] * lift, colour[2] * lift * (0.94 + rand() * 0.1)] as [number, number, number];
        });
        // (A leaf face takes its corners' mean, one colour over the face: the shader reads the leaf tag from the colour's
        // fractions, which hold across a face only while its corners share one colour; the grain gives the variety.)
        const flat = this.surface === LEAF_SURFACE;
        for (const [a, b, d] of verts.faces) {
            if (!flat) {
                this.triShaded(p[a], p[b], p[d], n[a], n[b], n[d], c[a], c[b], c[d]);
                continue;
            }
            const m: [number, number, number] = [(c[a][0] + c[b][0] + c[d][0]) / 3, (c[a][1] + c[b][1] + c[d][1]) / 3, (c[a][2] + c[b][2] + c[d][2]) / 3];
            this.triShaded(p[a], p[b], p[d], n[a], n[b], n[d], m, m, m);
        }
    }

    /** A flat strip along a polyline at heights from `heightAt` (+ `lift`), `width` wide (roads, paths, kerbs). */
    ribbon(line: Array<{x: number; z: number}>, width: number, heightAt: (x: number, z: number) => number, lift: number, colour: [number, number, number], step = 2, offset = 0) {
        const pts: Array<{x: number; z: number}> = [];
        for (let i = 1; i < line.length; i++) {
            const a = line[i - 1];
            const b = line[i];
            const length = Math.hypot(b.x - a.x, b.z - a.z);
            const n = Math.max(1, Math.ceil(length / step));
            for (let k = 0; k < n; k++) pts.push({x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n});
        }
        pts.push(line[line.length - 1]);
        const left: V3[] = [];
        const right: V3[] = [];
        for (let i = 0; i < pts.length; i++) {
            const a = pts[Math.max(i - 1, 0)];
            const b = pts[Math.min(i + 1, pts.length - 1)];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const length = Math.hypot(dx, dz) || 1;
            const nx = -dz / length;
            const nz = dx / length;
            const half = width / 2;
            const lx = pts[i].x + nx * (offset + half);
            const lz = pts[i].z + nz * (offset + half);
            const rx = pts[i].x + nx * (offset - half);
            const rz = pts[i].z + nz * (offset - half);
            left.push([lx, heightAt(lx, lz) + lift, lz]);
            right.push([rx, heightAt(rx, rz) + lift, rz]);
        }
        for (let i = 1; i < pts.length; i++) this.quad(left[i - 1], left[i], right[i], right[i - 1], colour);
    }

    /** A box-shaped patch of ground draped on the terrain (a field, a garden, a paddock's sand), gridded every `step` m. */
    drape(frame: Frame, w: number, d: number, heightAt: (x: number, z: number) => number, lift: number, colour: (lx: number, lz: number) => [number, number, number], step = 2) {
        const nx = Math.max(1, Math.ceil(w / step));
        const nz = Math.max(1, Math.ceil(d / step));
        const grid: V3[] = [];
        for (let k = 0; k <= nz; k++) {
            for (let i = 0; i <= nx; i++) {
                const p = at(frame, -w / 2 + (w * i) / nx, 0, -d / 2 + (d * k) / nz);
                grid.push([p[0], heightAt(p[0], p[2]) + lift, p[2]]);
            }
        }
        for (let k = 0; k < nz; k++) {
            for (let i = 0; i < nx; i++) {
                const a = grid[k * (nx + 1) + i];
                const b = grid[k * (nx + 1) + i + 1];
                const c = grid[(k + 1) * (nx + 1) + i + 1];
                const e = grid[(k + 1) * (nx + 1) + i];
                const col = colour(-w / 2 + (w * (i + 0.5)) / nx, -d / 2 + (d * (k + 0.5)) / nz);
                this.quad(e, c, b, a, col);
            }
        }
    }

    /** Appends another (non-indexed or indexed) geometry with position, normal and colour, placed and turned about y. */
    addGeometry(geometry: BufferGeometry, x: number, y: number, z: number, turn = 0, scale = 1) {
        const flat = geometry.index ? geometry.toNonIndexed() : geometry;
        const p = flat.getAttribute("position");
        const n = flat.getAttribute("normal");
        const c = flat.getAttribute("color");
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        for (let i = 0; i < p.count; i++) {
            const px = p.getX(i) * scale;
            const pz = p.getZ(i) * scale;
            this.pos.push(x + px * cos - pz * sin, y + p.getY(i) * scale, z + px * sin + pz * cos);
            const nx = n ? n.getX(i) : 0;
            const nz = n ? n.getZ(i) : 0;
            this.nor.push(nx * cos - nz * sin, n ? n.getY(i) : 1, nx * sin + nz * cos);
            const plain = plainColour([c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1]);
            this.col.push(plain[0], plain[1], plain[2]);
            this.extra.push(this.tag);
        }
        if (flat !== geometry) flat.dispose();
    }

    sub(frame: Frame, lx: number, y: number, lz: number, turn: number): Frame {
        const p = at(frame, lx, 0, lz);
        return {x: p[0], y: frame.y + y, z: p[2], rot: frame.rot + turn};
    }

    /**
     * WORLD-TOWN (heap, 2026-12-02): lets its arrays go once its geometry is made (`toGeometry` copies them): a Geo still
     * held after (a hall's parts, kept in a closure's context by its plots) held its plain number arrays, 8 bytes a
     * number, as much again as the geometry's own. Drawn into after, it starts empty.
     */
    release(): void {
        this.pos.length = 0;
        this.nor.length = 0;
        this.col.length = 0;
        this.extra.length = 0;
    }

    toGeometry(withExtra = false): BufferGeometry {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
        geometry.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
        geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.col), 3));
        if (withExtra) geometry.setAttribute("aTag", new BufferAttribute(new Float32Array(this.extra), 1));
        geometry.computeBoundingSphere();
        geometry.computeBoundingBox();
        return geometry;
    }
}

/** A Geo that keeps nothing (a building drawn for its windows alone, or its near detail alone). */
export class NullGeo extends Geo {
    override tri() {}
}

/**
 * TOWN-FILM: a Geo that draws nothing and works nothing out, for a chunk outside a replay's piece of the town (`piece.ts`).
 * (`as` still runs what it is given, and `smoothLump` still takes its share of the caller's random numbers, so what the
 * builders draw after it is what they always draw.)
 */
export class VoidGeo extends NullGeo {
    override quad() {}
    override box() {}
    override gable() {}
    override hip() {}
    override pyramid() {}
    override cylinder() {}
    override blob() {}
    override rock() {}
    override triShaded() {}
    override triTagged() {}
    override bush() {}
    override ribbon() {}
    override drape() {}
    override addGeometry() {}
}

const spheres = new Map<number, {points: V3[]; faces: Array<[number, number, number]>}>();

/** A unit icosphere (`detail` subdivisions), cached. */
export function icosphere(detail: number): {points: V3[]; faces: Array<[number, number, number]>} {
    const cached = spheres.get(detail);
    if (cached) return cached;
    const t = (1 + Math.sqrt(5)) / 2;
    let points: V3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => normalise(p as V3));
    let faces: Array<[number, number, number]> = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let d = 0; d < detail; d++) {
        const mid = new Map<string, number>();
        const middle = (a: number, b: number) => {
            const key = a < b ? `${a}_${b}` : `${b}_${a}`;
            const found = mid.get(key);
            if (found !== undefined) return found;
            const p = normalise([(points[a][0] + points[b][0]) / 2, (points[a][1] + points[b][1]) / 2, (points[a][2] + points[b][2]) / 2]);
            points = [...points, p];
            mid.set(key, points.length - 1);
            return points.length - 1;
        };
        const next: Array<[number, number, number]> = [];
        for (const [a, b, c] of faces) {
            const ab = middle(a, b);
            const bc = middle(b, c);
            const ca = middle(c, a);
            next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
        }
        faces = next;
    }
    const out = {points, faces};
    spheres.set(detail, out);
    return out;
}

function normalise(p: V3): V3 {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return [p[0] / l, p[1] / l, p[2] / l];
}
