/**
 * The rocks as drawn, for the walkers (lane SURFACES, the owner 2026-12-03: "rocks need better collision. A small lizard
 * trying to walk around one doesn't work; again it appears sitting in mid air. It should be able to stick to all its
 * sides and roundedness").
 *
 * A rock's solid (`solids.ts`: the circles covering what stands out of its ground, `collide/rock-parts.ts`) has one top,
 * the highest of what it covers, and a body on it stood there anywhere over the circle: on a rounded boulder's flank, at
 * its rim, a lizard stood at the boulder's crown height in mid air. Here each placed rock is its drawn triangles: its
 * shape's own (an asset rock's near level of detail, `rock-meshes.json`; one made in code, its mesh as drawn) set in the
 * world by the very matrix the renderer draws it with (`asset-rocks.ts` placementMatrix, `props/areas.ts`
 * mountainPieceMatrix). A body stands on the drawn surface at its point, its body normal to it (`terrain.ts`
 * standingCell, `tiltOnto`).
 *
 * Asked along a vertical line: the line is taken into the shape's own frame (the matrix's inverse) and met with its
 * triangles through a bounding-volume tree built once a shape (every placement of it shares the tree), so the line's
 * parameter at a hit is the world height there. Pure (no Node, no DOM, nothing from the scene): the shapes and the
 * placements come in as data, the page's from the scene, the server's from the atlas (`stored`/`fromStored`).
 */

/** A shape: its corners (float32 xyz, its own frame) and its triangles (three corners each). */
export type RockShape = {positions: Float32Array; index: Uint16Array | Uint32Array};

/**
 * A placed rock: its id (the solids' `rock:<…>`, whose parts are `rock:<…>:<k>`), its shape's key, and its matrix as the
 * renderer has it (three's Matrix4 elements, column-major: 0, 1, 2 its x axis, 4, 5, 6 its y, 8, 9, 10 its z, 12, 13, 14
 * its place).
 */
export type RockPlace = {id: string; shape: string; m: readonly number[]};

/** As the atlas keeps them: each shape's corners and triangles in base64 (float32, and 16- or 32-bit), and the places. */
export type StoredRocks = {shapes: Record<string, {p: string; i: string; w: 2 | 4}>; places: RockPlace[]};

/** A hit on a drawn rock: the height there, the surface's normal (world, unit, out of the rock), and the rock's id. */
export type RockHit = {y: number; nx: number; ny: number; nz: number; id: string};

/** A triangle faces up when its normal's up part is over this: what a body stands on (an underside is not). */
export const UP_FACING = 1e-4;

type Tree = {
    /** Per node: its box (6 floats), then its first triangle and count for a leaf, or its children (count 0). */
    box: Float64Array;
    first: Int32Array;
    count: Int32Array;
    left: Int32Array;
    right: Int32Array;
    /** Triangles in the leaves' order (each its three corners' indices). */
    order: Int32Array;
};

type Shape = RockShape & {tree: Tree; lo: [number, number, number]; hi: [number, number, number]};

type Placed = {
    id: string;
    shape: Shape;
    m: readonly number[];
    /** The inverse of the matrix's 3 × 3 part (row-major) and its place. */
    inv: Float64Array;
    /** Its world bounds (from its shape's box). */
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    z0: number;
    z1: number;
};

const LEAF = 6;
const BUCKET = 4;
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

/** A shape's bounding-volume tree (median split on the longest axis of its triangles' middles). */
function buildTree(s: RockShape): Tree {
    const n = s.index.length / 3;
    const mid = new Float64Array(n * 3);
    const p = s.positions;
    for (let t = 0; t < n; t++) {
        for (let k = 0; k < 3; k++) mid[t * 3 + k] = (p[s.index[t * 3] * 3 + k] + p[s.index[t * 3 + 1] * 3 + k] + p[s.index[t * 3 + 2] * 3 + k]) / 3;
    }
    const order = new Int32Array(n);
    for (let t = 0; t < n; t++) order[t] = t;
    const boxes: number[] = [];
    const first: number[] = [];
    const count: number[] = [];
    const left: number[] = [];
    const right: number[] = [];
    const node = (a: number, b: number): number => {
        const id = first.length;
        first.push(a);
        count.push(b - a);
        left.push(-1);
        right.push(-1);
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let q = a; q < b; q++) {
            const t = order[q];
            for (let c = 0; c < 3; c++) {
                const v = s.index[t * 3 + c] * 3;
                x0 = Math.min(x0, p[v]);
                x1 = Math.max(x1, p[v]);
                y0 = Math.min(y0, p[v + 1]);
                y1 = Math.max(y1, p[v + 1]);
                z0 = Math.min(z0, p[v + 2]);
                z1 = Math.max(z1, p[v + 2]);
            }
        }
        boxes.push(x0, y0, z0, x1, y1, z1);
        if (b - a <= LEAF) return id;
        // (The longest axis of the middles, split at the median.)
        let m0 = Infinity, m1 = -Infinity, axis = 0, span = -1;
        for (let k = 0; k < 3; k++) {
            m0 = Infinity;
            m1 = -Infinity;
            for (let q = a; q < b; q++) {
                const v = mid[order[q] * 3 + k];
                m0 = Math.min(m0, v);
                m1 = Math.max(m1, v);
            }
            if (m1 - m0 > span) {
                span = m1 - m0;
                axis = k;
            }
        }
        const part = Array.from(order.subarray(a, b)).sort((u, v) => mid[u * 3 + axis] - mid[v * 3 + axis] || u - v);
        order.set(part, a);
        const half = (a + b) >> 1;
        const l = node(a, half);
        const r = node(half, b);
        count[id] = 0;
        left[id] = l;
        right[id] = r;
        return id;
    };
    node(0, n);
    return {box: Float64Array.from(boxes), first: Int32Array.from(first), count: Int32Array.from(count), left: Int32Array.from(left), right: Int32Array.from(right), order};
}

/** The inverse of a column-major 3 × 3 (its rows, row-major), with its place: local = inv · (world − place). */
function inverseOf(m: readonly number[]): Float64Array {
    const a = m[0], b = m[4], c = m[8];
    const d = m[1], e = m[5], f = m[9];
    const g = m[2], h = m[6], i = m[10];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C;
    const k = 1 / det;
    return Float64Array.from([A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k]);
}

/**
 * Every placed rock's drawn surface. Its shapes' trees are built when first asked; its places are indexed by 4 m
 * bucket over their world bounds.
 */
export class RockSurfaces {
    private readonly shapes = new Map<string, Shape>();
    private readonly raw: ReadonlyMap<string, RockShape>;
    readonly places: readonly RockPlace[];
    private readonly byId = new Map<string, Placed>();
    private readonly buckets = new Map<number, Placed[]>();
    private readonly scratch: Placed[] = [];
    /** The places `setExtra` added (and their shapes): not the island's, never stored. */
    /** Each slot's places that come and go (`setExtra`) and their shapes. */
    private readonly extras = new Map<string, {placed: Placed[]; shapes: ReadonlyMap<string, RockShape>}>();

    constructor(shapes: ReadonlyMap<string, RockShape>, places: readonly RockPlace[]) {
        this.raw = shapes;
        this.places = places;
        for (const place of places) this.place(place);
    }

    /** The same rocks read in a frame whose origin is at `centre` in this one's (practice's town: `ark-practice/terrain.ts`). */
    centred(centre: {x: number; z: number}): RockSurfaces {
        return new RockSurfaces(
            this.raw,
            this.places.map((p) => {
                const m = p.m.slice();
                m[12] += centre.x;
                m[14] += centre.z;
                return {...p, m};
            })
        );
    }

    /**
     * Places that come and go over the island's own (lane SURFACES: what logging leaves on the ground, `forest.ts`), on
     * their own shapes: every ask answers for them as for the island's rocks; the slot's last call's are taken out first.
     * Never stored with the atlas. Slots: `forest` (logging), `mounds` (the page's termite mounds, `props/drawn-mounds.ts`).
     */
    setExtra(places: readonly RockPlace[], shapes: ReadonlyMap<string, RockShape>, slot = "forest"): void {
        for (const p of this.extras.get(slot)?.placed ?? []) {
            if (this.byId.get(p.id) === p) this.byId.delete(p.id);
            this.unbucket(p);
        }
        const own = {placed: [] as Placed[], shapes};
        this.extras.set(slot, own);
        for (const place of places) {
            const p = this.place(place);
            if (p) own.placed.push(p);
        }
    }

    private extraShape(name: string): RockShape | undefined {
        let found: RockShape | undefined;
        this.extras.forEach((e) => (found ??= e.shapes.get(name)));
        return found;
    }

    private unbucket(p: Placed): void {
        for (let i = Math.floor(p.x0 / BUCKET); i <= Math.floor(p.x1 / BUCKET); i++) {
            for (let j = Math.floor(p.z0 / BUCKET); j <= Math.floor(p.z1 / BUCKET); j++) {
                const at = this.buckets.get(key(i, j));
                const k = at ? at.indexOf(p) : -1;
                if (k >= 0) at!.splice(k, 1);
            }
        }
    }

    private place(place: RockPlace): Placed | null {
        {
            const shape = this.shapeOf(place.shape);
            if (!shape) return null;
            const m = place.m;
            // (Its world bounds: the shape's box's eight corners set in the world.)
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
            for (let c = 0; c < 8; c++) {
                const lx = c & 1 ? shape.hi[0] : shape.lo[0];
                const ly = c & 2 ? shape.hi[1] : shape.lo[1];
                const lz = c & 4 ? shape.hi[2] : shape.lo[2];
                const wx = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
                const wy = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
                const wz = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
                x0 = Math.min(x0, wx);
                x1 = Math.max(x1, wx);
                y0 = Math.min(y0, wy);
                y1 = Math.max(y1, wy);
                z0 = Math.min(z0, wz);
                z1 = Math.max(z1, wz);
            }
            const p: Placed = {id: place.id, shape, m, inv: inverseOf(m), x0, x1, y0, y1, z0, z1};
            this.byId.set(place.id, p);
            for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) {
                for (let j = Math.floor(z0 / BUCKET); j <= Math.floor(z1 / BUCKET); j++) {
                    const k = key(i, j);
                    const at = this.buckets.get(k);
                    if (at) at.push(p);
                    else this.buckets.set(k, [p]);
                }
            }
            return p;
        }
    }

    private shapeOf(name: string): Shape | null {
        let s = this.shapes.get(name);
        if (s) return s;
        const r = this.raw.get(name) ?? this.extraShape(name);
        if (!r) return null;
        const lo: [number, number, number] = [Infinity, Infinity, Infinity];
        const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (let v = 0; v < r.positions.length; v += 3) {
            for (let k = 0; k < 3; k++) {
                lo[k] = Math.min(lo[k], r.positions[v + k]);
                hi[k] = Math.max(hi[k], r.positions[v + k]);
            }
        }
        s = {...r, tree: buildTree(r), lo, hi};
        this.shapes.set(name, s);
        return s;
    }

    /** The rock of this id (a solid's part's id, `rock:<…>:<k>`, or the rock's own), or undefined. */
    has(id: string): boolean {
        return this.byId.has(id) || this.byId.has(rockOfPart(id));
    }

    /** The placed rocks whose bounds come within `r` of a point. */
    private near(x: number, z: number, r: number): Placed[] {
        const out = this.scratch;
        out.length = 0;
        for (let i = Math.floor((x - r) / BUCKET); i <= Math.floor((x + r) / BUCKET); i++) {
            for (let j = Math.floor((z - r) / BUCKET); j <= Math.floor((z + r) / BUCKET); j++) {
                const at = this.buckets.get(key(i, j));
                if (!at) continue;
                for (const p of at) if (p.x0 <= x + r && p.x1 >= x - r && p.z0 <= z + r && p.z1 >= z - r && !out.includes(p)) out.push(p);
            }
        }
        return out;
    }

    /**
     * How far apart a way is looked at against these rocks (m; absent: the rules' own 2 cm, `rules.ts` ROCK_WALL_STEP), and only
     * once, with its padding: a search for a way on its own copy of the ground (`order-way.ts`), never a body's step.
     */
    readonly lookEvery?: number;

    /** The rocks whose bounds reach into this square (a whole way's, with a body's width round it), or null: none do. */
    within(x0: number, z0: number, x1: number, z1: number): ReadonlyArray<{readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number}> | null {
        let out: Placed[] | null = null;
        for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) {
            for (let j = Math.floor(z0 / BUCKET); j <= Math.floor(z1 / BUCKET); j++) {
                const at = this.buckets.get(key(i, j));
                if (!at) continue;
                for (const p of at) if (p.x0 <= x1 && p.x1 >= x0 && p.z0 <= z1 && p.z1 >= z0 && !out?.includes(p)) (out ??= []).push(p);
            }
        }
        return out;
    }

    /**
     * Every crossing of the vertical line through (x, z) with one placed rock's triangles: `visit(y, nx, ny, nz)` with the
     * height and the world normal (unit, as the triangle is wound: out of the rock).
     */
    private cross(p: Placed, x: number, z: number, visit: (y: number, nx: number, ny: number, nz: number) => void): void {
        const {m, inv, shape} = p;
        // The line in the shape's frame: o + s d, s the world height.
        const wx = x - m[12];
        const wy = -m[13];
        const wz = z - m[14];
        const ox = inv[0] * wx + inv[1] * wy + inv[2] * wz;
        const oy = inv[3] * wx + inv[4] * wy + inv[5] * wz;
        const oz = inv[6] * wx + inv[7] * wy + inv[8] * wz;
        const dx = inv[1];
        const dy = inv[4];
        const dz = inv[7];
        const {tree, positions: P, index: I} = shape;
        const ix = 1 / dx;
        const iy = 1 / dy;
        const iz = 1 / dz;
        const flatX = Math.abs(dx) < 1e-12;
        const flatY = Math.abs(dy) < 1e-12;
        const flatZ = Math.abs(dz) < 1e-12;
        const box = tree.box;
        const stack = crossStack;
        let top = 0;
        stack[top++] = 0;
        while (top > 0) {
            const n = stack[--top];
            const b = n * 6;
            // (The line against the node's box: the slabs' overlap.)
            let t0 = -Infinity;
            let t1 = Infinity;
            // (Across it, along it, up it: the same three sums, written out. This runs thousands of times a second.)
            if (flatX) {
                if (ox < box[b] - 1e-9 || ox > box[b + 3] + 1e-9) continue;
            } else {
                const a = (box[b] - ox) * ix;
                const c = (box[b + 3] - ox) * ix;
                t0 = a > c ? c : a;
                t1 = a > c ? a : c;
            }
            if (flatY) {
                if (oy < box[b + 1] - 1e-9 || oy > box[b + 4] + 1e-9) continue;
            } else {
                const a = (box[b + 1] - oy) * iy;
                const c = (box[b + 4] - oy) * iy;
                const near = a > c ? c : a;
                const far = a > c ? a : c;
                if (near > t0) t0 = near;
                if (far < t1) t1 = far;
                if (t0 > t1 + 1e-9) continue;
            }
            if (flatZ) {
                if (oz < box[b + 2] - 1e-9 || oz > box[b + 5] + 1e-9) continue;
            } else {
                const a = (box[b + 2] - oz) * iz;
                const c = (box[b + 5] - oz) * iz;
                const near = a > c ? c : a;
                const far = a > c ? a : c;
                if (near > t0) t0 = near;
                if (far < t1) t1 = far;
                if (t0 > t1 + 1e-9) continue;
            }
            const count = tree.count[n];
            if (!count) {
                stack[top++] = tree.left[n];
                stack[top++] = tree.right[n];
                continue;
            }
            for (let q = tree.first[n]; q < tree.first[n] + count; q++) {
                const t = tree.order[q] * 3;
                const a = I[t] * 3, bb = I[t + 1] * 3, c = I[t + 2] * 3;
                // Möller–Trumbore, both faces.
                const e1x = P[bb] - P[a], e1y = P[bb + 1] - P[a + 1], e1z = P[bb + 2] - P[a + 2];
                const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
                const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
                const det = e1x * px + e1y * py + e1z * pz;
                if (Math.abs(det) < 1e-14) continue;
                const f = 1 / det;
                const sx = ox - P[a], sy = oy - P[a + 1], sz = oz - P[a + 2];
                const u = (sx * px + sy * py + sz * pz) * f;
                if (u < -1e-9 || u > 1 + 1e-9) continue;
                const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
                const v = (dx * qx + dy * qy + dz * qz) * f;
                if (v < -1e-9 || u + v > 1 + 1e-9) continue;
                const s = (e2x * qx + e2y * qy + e2z * qz) * f;
                // The normal in the world: the inverse's transpose times the shape's (e1 × e2).
                const lx = e1y * e2z - e1z * e2y, ly = e1z * e2x - e1x * e2z, lz = e1x * e2y - e1y * e2x;
                const nx = inv[0] * lx + inv[3] * ly + inv[6] * lz;
                const ny = inv[1] * lx + inv[4] * ly + inv[7] * lz;
                const nz = inv[2] * lx + inv[5] * ly + inv[8] * lz;
                const l = Math.hypot(nx, ny, nz) || 1;
                visit(s, nx / l, ny / l, nz / l);
            }
        }
    }

    /**
     * The highest drawn surface facing up over a point at most `most` and over `least` (m), of any rock or of the one
     * named; null where there is none.
     */
    top(x: number, z: number, most = Infinity, least = -Infinity, only?: string): RockHit | null {
        let best: RockHit | null = null;
        const list = only ? [this.byId.get(only) ?? this.byId.get(rockOfPart(only))].filter((p): p is Placed => Boolean(p)) : this.near(x, z, 0);
        for (const p of list) {
            if (p.y1 <= least || p.y0 > most || x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
            this.cross(p, x, z, (y, nx, ny, nz) => {
                if (ny <= UP_FACING || y > most || y <= least) return;
                if (!best || y > best.y) best = {y, nx, ny, nz, id: p.id};
            });
        }
        return best;
    }

    /**
     * The highest drawn surface facing up over a point that a body with its feet at `from` gets onto there, at most `most`
     * and over `least` (m); null where there is none. Only a stretch of rock rising from under its feet (`spans`: from no
     * more than `REACH_OVER_FEET` over them), or from the top of one that does (a rock on a rock): the top of an overhang or
     * a ledge over its head is not under its feet, however near. With the ground there given, a stretch starting less
     * than `LIP_FILL` over it rises from the ground (`spans`).
     */
    reach(x: number, z: number, from: number, most = Infinity, least = -Infinity, ground?: number): RockHit | null {
        const stretches: Array<{lo: number; hit: RockHit}> = [];
        for (const p of this.near(x, z, 0).slice()) {
            if (p.y0 > most || x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
            const hits: Array<{y: number; nx: number; ny: number; nz: number}> = [];
            this.cross(p, x, z, (y, nx, ny, nz) => {
                if (Math.abs(ny) > UP_FACING) hits.push({y, nx, ny, nz});
            });
            if (!hits.length) continue;
            hits.sort((u, v) => u.y - v.y);
            let lo = -Infinity;
            let inside = hits[0].ny > 0;
            let last = -Infinity;
            for (const h of hits) {
                if (h.ny < 0) {
                    if (!inside) lo = h.y;
                    inside = true;
                } else {
                    // (A face up with none down under it since the last: a second skin over the first, from there.)
                    const from0 = inside ? lo : last;
                    stretches.push({lo: ground !== undefined && from0 < ground + LIP_FILL ? -Infinity : from0, hit: {y: h.y, nx: h.nx, ny: h.ny, nz: h.nz, id: p.id}});
                    inside = false;
                }
                last = h.y;
            }
        }
        stretches.sort((u, v) => u.lo - v.lo);
        let feet = from;
        let best: RockHit | null = null;
        for (const s of stretches) {
            if (s.lo > feet + REACH_OVER_FEET) break;
            if (s.hit.y > most) continue;
            if (s.hit.y > least && (!best || s.hit.y > best.y)) best = s.hit;
            feet = Math.max(feet, s.hit.y);
        }
        return best;
    }

    /** The highest of a rock's drawn surface over a point (any facing: its outline seen from above), or -Infinity. */
    highest(id: string, x: number, z: number): number {
        const p = this.byId.get(id) ?? this.byId.get(rockOfPart(id));
        if (!p || x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) return -Infinity;
        let best = -Infinity;
        this.cross(p, x, z, (y) => {
            if (y > best) best = y;
        });
        return best;
    }

    /**
     * What of each placed rock the vertical line through (x, z) is inside: `visit(id, lo, hi)` for each stretch of it,
     * from where the line enters it (a face facing down) to where it leaves (one facing up); under a rock's lowest face
     * facing up with none facing down below it, from -Infinity (its foot is buried, its mesh open there). A ledge under
     * an overhang is two stretches with the room between them. With the ground there given, one starting less than
     * `LIP_FILL` over it is solid down to it: the round underside of a lying log, a boulder's low lip.
     */
    spans(x: number, z: number, visit: (id: string, lo: number, hi: number) => void, ground?: number): void {
        for (const p of this.near(x, z, 0).slice()) {
            if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
            const hits: Array<{y: number; up: boolean}> = [];
            this.cross(p, x, z, (y, _nx, ny) => {
                if (Math.abs(ny) > UP_FACING) hits.push({y, up: ny > 0});
            });
            if (!hits.length) continue;
            hits.sort((u, v) => u.y - v.y);
            // (Under its lowest face: inside where that face faces up, its foot buried.)
            let lo = -Infinity;
            let inside = hits[0].up;
            for (const h of hits) {
                if (!h.up) {
                    // (Into it from below; a second face down while inside, a seam: the first holds.)
                    if (!inside) lo = h.y;
                    inside = true;
                } else if (inside) {
                    visit(p.id, ground !== undefined && lo < ground + LIP_FILL ? -Infinity : lo, h.y);
                    inside = false;
                }
            }
        }
    }

    /** A rock's highest point (m), or -Infinity: none of that id. */
    peak(id: string): number {
        return (this.byId.get(id) ?? this.byId.get(rockOfPart(id)))?.y1 ?? -Infinity;
    }

    /** As the atlas keeps them. */
    stored(): StoredRocks {
        const shapes: StoredRocks["shapes"] = {};
        const used = new Set(this.places.map((p) => p.shape));
        for (const name of Array.from(used).sort()) {
            const r = this.raw.get(name);
            if (!r) continue;
            const w = r.index instanceof Uint16Array ? 2 : 4;
            shapes[name] = {p: toBase64(new Uint8Array(r.positions.buffer, r.positions.byteOffset, r.positions.byteLength)), i: toBase64(new Uint8Array(r.index.buffer, r.index.byteOffset, r.index.byteLength)), w};
        }
        return {shapes, places: this.places.map((p) => ({id: p.id, shape: p.shape, m: p.m.slice()}))};
    }

    static fromStored(s: StoredRocks): RockSurfaces {
        const shapes = new Map<string, RockShape>();
        for (const [name, v] of Object.entries(s.shapes)) {
            const pb = fromBase64(v.p);
            const ib = fromBase64(v.i);
            shapes.set(name, {positions: new Float32Array(pb.buffer, pb.byteOffset, pb.byteLength / 4), index: v.w === 2 ? new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2) : new Uint32Array(ib.buffer, ib.byteOffset, ib.byteLength / 4)});
        }
        return new RockSurfaces(shapes, s.places);
    }
}
const crossStack = new Int32Array(256);
/**
 * A gap under a rock or a log lower than this over the ground (m) is solid down to it (lane SURFACES: the owner's bearded
 * dragon and a fallen log): the round underside of a lying log, a boulder's low lip. Nothing standing goes in under it,
 * and its side is a face from the ground up, to step or climb, not an overhang to stop under.
 */
export const LIP_FILL = 0.45;
/** How far over a body's feet a stretch of rock may begin and still rise from under them (m): the walls' own (`rules.ts` drawnRockWall). */
export const REACH_OVER_FEET = 0.02;

/**
 * Whether a solid (or a collider) is a part of a drawn rock or a drawn fallen log (`log:<k>:<n>`): stood on and walked
 * round as drawn, never by its own shape.
 */
export function isDrawnPart(rocks: RockSurfaces | null | undefined, s: {kind: string; id: string}): boolean {
    return Boolean(rocks && (s.kind === "rock" || s.kind === "log") && rocks.has(s.id));
}

/** A rock's id from its part's (`rock:decor12:3` → `rock:decor12`). */
export function rockOfPart(id: string): string {
    const k = id.lastIndexOf(":");
    return k > 0 ? id.slice(0, k) : id;
}

/**
 * The pitch and roll (rad, the scene's: yaw, then pitch about its side, then roll about its length, `YXZ`; pitch nose
 * down positive, roll its left (+x) side up positive) that turn a body facing `yaw` so its up is the normal `n`: its
 * body normal to the surface it stands on.
 */
export function tiltOnto(nx: number, ny: number, nz: number, yaw: number): {pitch: number; roll: number} {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    // (The normal in the body's own frame: across it (+x), up, along it (+z).)
    const a = nx * cy - nz * sy;
    const c = nx * sy + nz * cy;
    return {pitch: Math.atan2(c, ny), roll: -Math.asin(Math.max(-1, Math.min(1, a)))};
}

function toBase64(bytes: Uint8Array): string {
    let bin = "";
    for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(k, k + 0x8000)));
    return btoa(bin);
}

function fromBase64(text: string): Uint8Array {
    // (A copy, aligned for the typed views over it.)
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}
