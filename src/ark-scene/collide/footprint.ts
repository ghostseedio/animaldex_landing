/**
 * A rock's footprint from its own drawn triangles (lane CONTACT, 2026-12-01). A rock's collider was its asset's
 * bounding box, turned: a cluster of boulders is mostly air at the box's corners and between its boulders, a rock sunk
 * half into its slope is narrower at the ground than at its widest, and a rock leaned along a steep slope (most of the
 * wild island's: 184 of 297 lean more than 25 degrees) stands out of the ground on its downhill side only. The census's
 * scan found 850 m² of collider with nothing drawn on the wild island's stops, most of it round the rocks, and its "in a
 * rock" animals stood beside the drawn rock inside its box.
 *
 * So each rock shape is kept as its solid columns (`RockColumns`: over a grid of its own x, z, the lowest and highest
 * of its surface, the space between filled), and a placed rock's columns are set in the world as the renderer sets the
 * shape (turned, leaned, sized: `orient`), read top-down onto a world grid against its ground there; the cells where
 * the rock stands out of the ground are covered with a few circles (the largest that fit first: a boulder is round, a
 * cluster a few of them), each to the top of what it covers. Pure in the triangles: the asset rocks' columns are
 * written by `scripts/ark-rock-footprints.mts` from their GLBs (`rock-footprints.json`, checked against the files by a
 * test); a rock made in code (`gen-boulder-1`, the mountain's crags) is read from its mesh at first use.
 */

/** A shape's solid columns: an n × n grid over its own x, z; each cell's foot and top (0…255 across y0…y1), or none. */
export type RockColumns = {n: number; x0: number; z0: number; cell: number; y0: number; y1: number; /** 2 per cell, foot then top; 255, 0: empty. */ cols: Uint8Array};

/** One circle of a footprint: its middle (x, z), radius and the top of what it covers (world). */
export type FootCircle = [x: number, z: number, r: number, top: number];

/** The columns across a shape. */
export const COLUMNS = 24;
/** The most circles a placed rock is covered with. */
const MOST = 8;
/** Covered enough: this share of the cells standing out of the ground. */
const COVER = 0.94;
/**
 * How far past the nearest outside cell's middle a circle reaches (cells): the drawn rim lies somewhere in between.
 * Half a cell covered 97% of what the made rocks show out of the ground with 19% of the circles over none of it; none,
 * 90% and 11% (an animal stood in the rock's edge). A few centimetres of gap beside a rock reads; a hoof in it does not.
 */
const SLACK = 0.5;
/** Standing out of the ground: at least this much of the rock over it (m). */
const PROUD = 0.04;

/** A shape's columns from its triangles: each cell's lowest and highest surface (its triangles sampled at the cell). */
export function columnsOf(positions: ArrayLike<number>, index: ArrayLike<number> | null, n = COLUMNS): RockColumns {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
        x0 = Math.min(x0, positions[i]);
        x1 = Math.max(x1, positions[i]);
        y0 = Math.min(y0, positions[i + 1]);
        y1 = Math.max(y1, positions[i + 1]);
        z0 = Math.min(z0, positions[i + 2]);
        z1 = Math.max(z1, positions[i + 2]);
    }
    const cell = Math.max(x1 - x0, z1 - z0, 1e-6) / n;
    const lo = new Float32Array(n * n).fill(Infinity);
    const hi = new Float32Array(n * n).fill(-Infinity);
    const put = (x: number, z: number, y: number) => {
        const i = Math.min(Math.max(Math.floor((x - x0) / cell), 0), n - 1);
        const j = Math.min(Math.max(Math.floor((z - z0) / cell), 0), n - 1);
        const k = j * n + i;
        if (y < lo[k]) lo[k] = y;
        if (y > hi[k]) hi[k] = y;
    };
    const count = index ? index.length : positions.length / 3;
    for (let t = 0; t + 2 < count; t += 3) {
        const a = (index ? index[t] : t) * 3;
        const b = (index ? index[t + 1] : t + 1) * 3;
        const c = (index ? index[t + 2] : t + 2) * 3;
        const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
        const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
        const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
        put(ax, az, ay);
        put(bx, bz, by);
        put(cx, cz, cy);
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-12) continue;
        const i0 = Math.max(Math.floor((Math.min(ax, bx, cx) - x0) / cell), 0);
        const i1 = Math.min(Math.floor((Math.max(ax, bx, cx) - x0) / cell), n - 1);
        const j0 = Math.max(Math.floor((Math.min(az, bz, cz) - z0) / cell), 0);
        const j1 = Math.min(Math.floor((Math.max(az, bz, cz) - z0) / cell), n - 1);
        for (let j = j0; j <= j1; j++) {
            const pz = z0 + (j + 0.5) * cell;
            for (let i = i0; i <= i1; i++) {
                const px = x0 + (i + 0.5) * cell;
                const u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
                const v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
                const w = 1 - u - v;
                if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
                put(px, pz, u * ay + v * by + w * cy);
            }
        }
    }
    const span = Math.max(y1 - y0, 1e-6);
    const cols = new Uint8Array(n * n * 2);
    for (let k = 0; k < n * n; k++) {
        if (hi[k] === -Infinity) {
            cols[2 * k] = 255;
            cols[2 * k + 1] = 0;
            continue;
        }
        // (Rounded outwards: the foot down, the top up.)
        cols[2 * k] = Math.max(Math.floor(((lo[k] - y0) / span) * 254), 0);
        cols[2 * k + 1] = Math.min(Math.ceil(((hi[k] - y0) / span) * 254), 254);
    }
    return {n, x0: round(x0), z0: round(z0), cell: round(cell, 1e5), y0: round(y0), y1: round(y1), cols};
}

/** Columns as JSON (their cells as base64). */
export function packColumns(c: RockColumns): {n: number; x0: number; z0: number; cell: number; y0: number; y1: number; cols: string} {
    let bin = "";
    for (let i = 0; i < c.cols.length; i++) bin += String.fromCharCode(c.cols[i]);
    return {...c, cols: typeof btoa === "function" ? btoa(bin) : Buffer.from(c.cols).toString("base64")};
}

/** Columns from JSON. */
export function unpackColumns(p: {n: number; x0: number; z0: number; cell: number; y0: number; y1: number; cols: string}): RockColumns {
    const bin = typeof atob === "function" ? atob(p.cols) : Buffer.from(p.cols, "base64").toString("binary");
    const cols = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) cols[i] = bin.charCodeAt(i);
    return {...p, cols};
}

/** A rock as placed: its middle, turn (`orient`'s, the renderer's: its own point to the world's offset) and size. */
export type ColumnPlacement = {x: number; y: number; z: number; scale: number; turn: (x: number, y: number, z: number) => [number, number, number]};

/** A world grid of a placed rock seen from above: its top over each cell and whether it stands out of its ground. */
export type WorldField = {x0: number; z0: number; nx: number; nz: number; cell: number; top: Float32Array; ground: Float32Array};

/**
 * A placed rock's columns read top-down onto a world grid (each column sampled along its length and across its cell,
 * so a leaning rock fills the cells it covers), with the ground under each cell (`groundAt`, read on a coarse grid and
 * interpolated: the ground's own function is too dear per cell).
 */
export function placedField(c: RockColumns, at: ColumnPlacement, groundAt: (x: number, z: number) => number): WorldField {
    const {n, cols} = c;
    const span = (c.y1 - c.y0) / 254;
    const s = at.scale;
    // (The turn is a rotation: its axes once, each point by hand.)
    const [ax, ay, az] = at.turn(s, 0, 0);
    const [bx, by, bz] = at.turn(0, s, 0);
    const [cx, cy, cz] = at.turn(0, 0, s);
    // (Along a column, as many samples as it crosses world cells sideways: one for a rock standing upright.)
    const lean = Math.hypot(bx, bz) / s;
    // (The world grid no finer than `FINEST`: a small rock's columns are finer than any body needs, one sample each.)
    const cell = Math.max(c.cell * s, FINEST);
    const sub = c.cell * s >= cell * 0.75 ? SUB : MIDDLE;
    const steps = new Uint16Array(n * n);
    let count = 0;
    for (let k = 0; k < n * n; k++) {
        if (cols[2 * k] > cols[2 * k + 1]) continue;
        steps[k] = Math.max(Math.ceil(((cols[2 * k + 1] - cols[2 * k]) * span * s * lean) / cell), 1);
        count += (steps[k] + 1) * sub.length;
    }
    if (!count) return {x0: at.x, z0: at.z, nx: 0, nz: 0, cell, top: new Float32Array(0), ground: new Float32Array(0)};
    const points = new Float32Array(count * 3);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    let p = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (!steps[k]) continue;
        const ya = c.y0 + cols[2 * k] * span;
        const dy = ((cols[2 * k + 1] - cols[2 * k]) * span) / steps[k];
        for (const [ox, oz] of sub) {
            const lx = c.x0 + (i + ox) * c.cell;
            const lz = c.z0 + (j + oz) * c.cell;
            for (let t = 0; t <= steps[k]; t++) {
                const ly = ya + dy * t;
                const wx = at.x + lx * ax + ly * bx + lz * cx;
                const wz = at.z + lx * az + ly * bz + lz * cz;
                points[p++] = wx;
                points[p++] = at.y + lx * ay + ly * by + lz * cy;
                points[p++] = wz;
                if (wx < x0) x0 = wx;
                if (wx > x1) x1 = wx;
                if (wz < z0) z0 = wz;
                if (wz > z1) z1 = wz;
            }
        }
    }
    const nx = Math.max(Math.ceil((x1 - x0) / cell), 1);
    const nz = Math.max(Math.ceil((z1 - z0) / cell), 1);
    const top = new Float32Array(nx * nz).fill(-Infinity);
    for (let q = 0; q < points.length; q += 3) {
        const i = Math.min(Math.floor((points[q] - x0) / cell), nx - 1);
        const j = Math.min(Math.floor((points[q + 2] - z0) / cell), nz - 1);
        if (points[q + 1] > top[j * nx + i]) top[j * nx + i] = points[q + 1];
    }
    // The ground: read every few metres over the grid, bilinear between.
    const gx = Math.max(Math.ceil((nx * cell) / GROUND_STEP), 1);
    const gz = Math.max(Math.ceil((nz * cell) / GROUND_STEP), 1);
    const read = new Float32Array((gx + 1) * (gz + 1));
    for (let j = 0; j <= gz; j++) for (let i = 0; i <= gx; i++) read[j * (gx + 1) + i] = groundAt(x0 + (i * nx * cell) / gx, z0 + (j * nz * cell) / gz);
    const ground = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const u = (((i + 0.5) / nx) * gx);
        const v = (((j + 0.5) / nz) * gz);
        const iu = Math.min(Math.floor(u), gx - 1);
        const iv = Math.min(Math.floor(v), gz - 1);
        const fu = u - iu;
        const fv = v - iv;
        const a = read[iv * (gx + 1) + iu];
        const b = read[iv * (gx + 1) + iu + 1];
        const d = read[(iv + 1) * (gx + 1) + iu];
        const e = read[(iv + 1) * (gx + 1) + iu + 1];
        ground[j * nx + i] = (a * (1 - fu) + b * fu) * (1 - fv) + (d * (1 - fu) + e * fu) * fv;
    }
    return {x0, z0, nx, nz, cell, top, ground};
}

/** Where a column is sampled across its cell. */
const SUB: Array<[number, number]> = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
const MIDDLE: Array<[number, number]> = [[0.5, 0.5]];
/** The finest world grid a placed rock is read on (m). */
const FINEST = 0.1;
/** How far apart the ground is read under a rock (m). */
const GROUND_STEP = 1.2;

/** The cells of a placed rock standing out of its ground, covered by a few circles, the largest that fit first. */
export function coverCircles(field: WorldField, most = MOST, cover = COVER): FootCircle[] {
    const {x0, z0, nx, nz, cell, top, ground} = field;
    const inside = new Uint8Array(nx * nz);
    let total = 0;
    for (let k = 0; k < nx * nz; k++) if (top[k] > ground[k] + PROUD) {
        inside[k] = 1;
        total++;
    }
    if (!total) return [];
    // Each cell's distance to the nearest cell not standing out (or past the grid's edge): the largest circle there.
    // (An exact distance transform, Felzenszwalb's, on the grid padded by one cell of outside.)
    const w = nx + 2;
    const h = nz + 2;
    const d2 = new Float64Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const inner = i > 0 && j > 0 && i <= nx && j <= nz && inside[(j - 1) * nx + (i - 1)];
        d2[j * w + i] = inner ? 1e20 : 0;
    }
    const line = new Float64Array(Math.max(w, h));
    const res = new Float64Array(Math.max(w, h));
    for (let i = 0; i < w; i++) {
        for (let j = 0; j < h; j++) line[j] = d2[j * w + i];
        edt(line, h, res);
        for (let j = 0; j < h; j++) d2[j * w + i] = res[j];
    }
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) line[i] = d2[j * w + i];
        edt(line, w, res);
        for (let i = 0; i < w; i++) d2[j * w + i] = res[i];
    }
    const room = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        // (To the outside cell's far side: a half cell of slack past its middle, the drawn rim's curve between cell middles.)
        if (inside[k]) room[k] = Math.max(Math.sqrt(d2[(j + 1) * w + (i + 1)]) + SLACK, 0.5) * cell;
    }
    const covered = new Uint8Array(nx * nz);
    let done = 0;
    const out: FootCircle[] = [];
    while (out.length < most && done < total * cover) {
        // The cell with the most room among those not yet covered.
        let pick = -1;
        for (let k = 0; k < nx * nz; k++) if (inside[k] && !covered[k] && (pick < 0 || room[k] > room[pick])) pick = k;
        if (pick < 0) break;
        const pi = pick % nx;
        const pj = (pick - pi) / nx;
        const r = room[pick];
        // (A sliver: not worth a circle; it is left to the rock round it.)
        if (r < cell * 1.5 && out.length) break;
        let high = -Infinity;
        let gained = 0;
        const reach = Math.ceil(r / cell + 1);
        for (let j = Math.max(pj - reach, 0); j <= Math.min(pj + reach, nz - 1); j++) {
            for (let i = Math.max(pi - reach, 0); i <= Math.min(pi + reach, nx - 1); i++) {
                const k = j * nx + i;
                if (Math.hypot(i - pi, j - pj) * cell > r + cell * 0.5) continue;
                if (inside[k]) {
                    high = Math.max(high, top[k]);
                    if (!covered[k]) {
                        covered[k] = 1;
                        gained++;
                    }
                }
            }
        }
        done += gained;
        out.push([round(x0 + (pi + 0.5) * cell), round(z0 + (pj + 0.5) * cell), round(r), round(high)]);
    }
    return out;
}

/** The squared distance transform of one line (Felzenszwalb and Huttenlocher): `f` 0 at a source, huge elsewhere. */
function edt(f: Float64Array, n: number, out: Float64Array): void {
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < n; q++) {
        let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) {
            k--;
            s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        out[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
}

const round = (v: number, by = 1000) => Math.round(v * by) / by;
