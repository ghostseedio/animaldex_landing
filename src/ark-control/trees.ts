/**
 * Lane SURFACES, live trees (coordinator 70 for the owner, 2026-12-02: steered climbers and birds walk branches and perch
 * live, not only in practice). The drawn trees' places (their lod0 attach points: leaves, branches and bark, each with
 * its surface's normal and a patch round it, `canopy-points.ts`), held where the page and the server both read them: in
 * the island's source and in its baked atlas. Pure: the island's source makes the list from its sampler
 * (`islands.ts` treePlacesOf); the atlas stores it compactly (positions as Float32, normals as Int8, patches in cm).
 *
 * The cells read them at a point (`terrain.ts` cellAtPoint): within `PLACE_REACH` of a place, a climber may hold on up
 * to its height and a flyer may perch there (`TerrainCell.perch`). The walk over them is `canopy-walk.ts`.
 */

export type TreeTag = "leaf" | "branch" | "bark";

/** One of a tree's places (the same shape as `canopy-walk.ts` CanopyPoint). */
export type TreePlace = {
    id: string;
    host: string;
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    r: number;
    blade: boolean;
    tag: TreeTag;
};

export type StoredTrees = {hosts: string[]; host: string; xyz: string; n: string; r: string; tag: string};

/** How near a place (m, across) a point is held to it: the cells' own reach for a tree's attach points (`terrain.ts`). */
export const PLACE_REACH = 0.9;
const BUCKET = 2;
const TAGS: readonly TreeTag[] = ["leaf", "branch", "bark"];
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export class TreeIndex {
    readonly list: readonly TreePlace[];
    private readonly buckets = new Map<number, TreePlace[]>();
    /** The 1 m squares with a place within `PLACE_REACH` of any point in them: elsewhere `top` asks nothing. */
    private readonly reached = new Set<number>();

    /** Places in a canonical order (by tree, then height, then position), each named by its tree and its index there. */
    constructor(places: readonly Omit<TreePlace, "id">[]) {
        const sorted = places.slice().sort((a, b) => (a.host < b.host ? -1 : a.host > b.host ? 1 : a.y - b.y || a.x - b.x || a.z - b.z));
        const count = new Map<string, number>();
        this.list = sorted.map((p) => {
            const k = count.get(p.host) ?? 0;
            count.set(p.host, k + 1);
            return {...p, id: `${p.host}#${k}`};
        });
        for (const p of this.list) {
            const k = key(Math.floor(p.x / BUCKET), Math.floor(p.z / BUCKET));
            const at = this.buckets.get(k);
            if (at) at.push(p);
            else this.buckets.set(k, [p]);
            for (let i = Math.floor(p.x - PLACE_REACH); i <= Math.floor(p.x + PLACE_REACH); i++) {
                for (let j = Math.floor(p.z - PLACE_REACH); j <= Math.floor(p.z + PLACE_REACH); j++) this.reached.add(key(i, j));
            }
        }
    }

    /** The places within `r` of (x, z) across. */
    near(x: number, z: number, r: number, out: TreePlace[] = []): TreePlace[] {
        out.length = 0;
        const hidden = this.forestOut;
        const most = r * r * 1.000001;
        for (let i = Math.floor((x - r) / BUCKET); i <= Math.floor((x + r) / BUCKET); i++) {
            for (let j = Math.floor((z - r) / BUCKET); j <= Math.floor((z + r) / BUCKET); j++) {
                const at = this.buckets.get(key(i, j));
                if (!at) continue;
                for (const p of at) {
                    const dx = p.x - x;
                    const dz = p.z - z;
                    // (Well past it by its squares: most of a bucket's, without a root for each.)
                    if (dx * dx + dz * dz > most) continue;
                    if (Math.hypot(dx, dz) <= r && !hidden?.has(p.host)) out.push(p);
                }
            }
        }
        if (this.forestIn) for (const p of this.forestIn.near(x, z, r, forestScratch)) out.push(p);
        return out;
    }

    /** The highest place within `PLACE_REACH` of (x, z) across (m), or -Infinity: none. */
    top(x: number, z: number): number {
        const k = key(Math.floor(x), Math.floor(z));
        if (!this.reached.has(k) && !this.forestIn?.reached.has(k)) return -Infinity;
        let top = -Infinity;
        for (const p of this.near(x, z, PLACE_REACH, scratch)) top = Math.max(top, p.y);
        return top;
    }

    /** Whether a tree's places are drawn now (false: logging felled it, `setForest`). */
    standing(host: string): boolean {
        return !this.forestOut?.has(host);
    }

    /** Lane SURFACES, logging (`forest.ts`): the felled trees' places left out, the saplings' as drawn now. */
    private forestOut: ReadonlySet<string> | null = null;
    private forestIn: TreeIndex | null = null;
    /** Where a tree's places changed (its foot, its crown's reach): the cells' climb there is the places' now (`cleared`). */
    private forestDiscs: ReadonlyArray<{x: number; z: number; r: number}> = [];

    /**
     * What logging changes (`forest.ts` applyForest): the places of these trees (by host) are left out (a felled tree's),
     * these added (a sapling's, scaled as drawn), and in these discs the cells' baked climb ceiling, from every tree's
     * places as built, is not believed (`terrain.ts` cellAtPoint). Null: the island's trees as built.
     */
    setForest(out: ReadonlySet<string> | null, added: readonly Omit<TreePlace, "id">[] | null, discs: ReadonlyArray<{x: number; z: number; r: number}>): void {
        this.forestOut = out && out.size ? out : null;
        this.forestIn = added && added.length ? new TreeIndex(added) : null;
        this.forestDiscs = discs;
    }

    /** Whether a point's cell climb ceiling, baked from the trees as built, is stale there (a felled tree, a sapling). */
    cleared(x: number, z: number): boolean {
        for (const d of this.forestDiscs) if ((x - d.x) ** 2 + (z - d.z) ** 2 <= d.r * d.r) return true;
        return false;
    }

    stored(): StoredTrees {
        const hosts: string[] = [];
        const hostIndex = new Map<string, number>();
        const n = this.list.length;
        const host = new Uint16Array(n);
        const xyz = new Float32Array(n * 3);
        const nrm = new Int8Array(n * 3);
        const r = new Uint8Array(n);
        const tag = new Uint8Array(n);
        this.list.forEach((p, i) => {
            let h = hostIndex.get(p.host);
            if (h === undefined) {
                h = hosts.length;
                hosts.push(p.host);
                hostIndex.set(p.host, h);
            }
            host[i] = h;
            xyz[i * 3] = p.x;
            xyz[i * 3 + 1] = p.y;
            xyz[i * 3 + 2] = p.z;
            nrm[i * 3] = Math.round(p.nx * 127);
            nrm[i * 3 + 1] = Math.round(p.ny * 127);
            nrm[i * 3 + 2] = Math.round(p.nz * 127);
            r[i] = Math.min(255, Math.round(p.r * 100));
            tag[i] = TAGS.indexOf(p.tag);
        });
        return {hosts, host: b64(host), xyz: b64(xyz), n: b64(nrm), r: b64(r), tag: b64(tag)};
    }

    /** The places as stored, read back (positions exact to Float32; normals to 1/127; patches to the cm). */
    static fromStored(s: StoredTrees): TreeIndex {
        const host = new Uint16Array(unb64(s.host).buffer);
        const xyz = new Float32Array(unb64(s.xyz).buffer);
        const nrm = new Int8Array(unb64(s.n).buffer);
        const r = unb64(s.r);
        const tag = unb64(s.tag);
        const places: Omit<TreePlace, "id">[] = [];
        for (let i = 0; i < host.length; i++) {
            const t = TAGS[tag[i]] ?? "branch";
            places.push({host: s.hosts[host[i]], x: xyz[i * 3], y: xyz[i * 3 + 1], z: xyz[i * 3 + 2], nx: nrm[i * 3] / 127, ny: nrm[i * 3 + 1] / 127, nz: nrm[i * 3 + 2] / 127, r: r[i] / 100, blade: t === "leaf", tag: t});
        }
        return new TreeIndex(places);
    }

    /** The places as the atlas keeps them (what the server reads), so the page reads the same. */
    canonical(): TreeIndex {
        return TreeIndex.fromStored(this.stored());
    }
}
const scratch: TreePlace[] = [];
const forestScratch: TreePlace[] = [];

/** A tree's trunk as drawn (`tree-climb.ts` Trunk): its axis from its foot (x, y, z) leaning (lx, lz) a metre up, its radius r0 there tapering by `taper` a metre, up to `height`. */
export type DrawnTrunk = {x: number; y: number; z: number; lx: number; lz: number; r0: number; taper: number; height: number};

/**
 * Inside a drawn trunk's wood at a point, by more than `margin` (m) (lane SURFACES, PC-FEEL's case 2026-12-03: a limb
 * place 0.57 m from a trunk's axis, over the collider's top and inside the drawn near-detail trunk, where a perched bird
 * was hidden in the wood from every side). Of the wild island's 28,883 branch and leaf places 1,345 were (a median 10 cm
 * in, 28 cm at p95); the trunk fitted to each asset's own bark meets the bark places to 1.8 cm (p95).
 */
export function inTrunkWood(t: DrawnTrunk, x: number, y: number, z: number, margin = 0.02): boolean {
    const h = y - t.y;
    if (h < 0 || h > t.height) return false;
    const r = t.r0 + t.taper * h;
    return r > margin && Math.hypot(x - (t.x + t.lx * h), z - (t.z + t.lz * h)) < r - margin;
}

/** What `treeIndexOf` reads of a sampler: its attach points by tag (`world-sampler.ts` attachPoints). */
type AttachSource = {attachPoints?(tag: string, near: {x: number; z: number; r: number}): readonly {id: string; x: number; y: number; z: number; nx: number; ny: number; nz: number; size: readonly number[]; radius?: number}[]};

/**
 * The drawn trees' places on an island: every leaf, branch and bark attach point of a tree (`hostOf`: its tree, null for
 * anything else), as `canopy-points.ts` reads them for practice (a leaf's patch about its size, wood round its point,
 * bark a hand's reach), as the atlas keeps them (`canonical`), none inside its trunk's wood (`trunkOf`). Null: none.
 */
export function treeIndexOf(sampler: AttachSource, half: number, hostOf: (id: string) => string | null, trunkOf?: ((host: string) => DrawnTrunk | null) | null): TreeIndex | null {
    if (!sampler.attachPoints) return null;
    const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
    const seen = new Set<string>();
    const places: Omit<TreePlace, "id">[] = [];
    const step = 16;
    for (const tag of TAGS) {
        for (let x = -half; x < half; x += step) {
            for (let z = -half; z < half; z += step) {
                for (const p of sampler.attachPoints(tag, {x: x + step / 2, z: z + step / 2, r: step * 0.75})) {
                    if (seen.has(p.id)) continue;
                    seen.add(p.id);
                    const host = hostOf(p.id);
                    if (!host) continue;
                    // (Never a leaf's or a limb's place inside its own trunk's wood, as drawn: `inTrunkWood`.)
                    const trunk = tag === "bark" ? null : trunkOf?.(host) ?? null;
                    if (trunk && inTrunkWood(trunk, p.x, p.y, p.z)) continue;
                    const r = tag === "leaf" ? clamp(p.size[1], 0.05, 0.15) : tag === "bark" ? 0.2 : clamp(Math.max(p.radius ?? 0, p.size[1]), 0.06, 0.25);
                    places.push({host, x: p.x, y: p.y, z: p.z, nx: p.nx, ny: p.ny, nz: p.nz, r, blade: tag === "leaf", tag});
                }
            }
        }
    }
    return places.length ? new TreeIndex(places).canonical() : null;
}

function b64(a: ArrayBufferView): string {
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    let out = "";
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
    return btoa(out);
}

function unb64(s: string): Uint8Array {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}
