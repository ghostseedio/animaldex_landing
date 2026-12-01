/**
 * The terrain as movement sees it (design §4.4): one cell a metre, each with its ground height, what may be done on it
 * (walk, blocked, soil, climbable up to a height, shore), its zone, the water over it (depth, surface and kind), its
 * slope, what a flight keeps above there (the ground, a drawn rock's top, a roof) and the crowns' top, and the pen it
 * belongs to (a zoo enclosure, a farm's farmland, a household's ground: D4, DECISIONS.md #9 and #10).
 *
 * Each island in its own local frame (`islands.ts`), from the scene's own samplers for that island (`world-sampler.ts`:
 * `waterDepth`, `waterSurface`, `flightFloor`, `canopyTop`; the water's kind by the scene's own rule) through one
 * function (`cellAt`), so the views agree exactly:
 * - `Atlas`: every cell of an island, baked once (`scripts/ark-control-bake-atlas.mjs`, one island per process) and read
 *   by the server, and by the page's practice mode through a lazy chunk (the same bytes: `Atlas.fromBytes`, `fetchAtlas`).
 * - `LazyTerrain`: cells worked out as they are asked for, the most recently asked kept (an LRU cap: the page asks only
 *   near its own animal).
 *
 * Pure: no Node, no DOM, nothing from the scene but types and the zone list (an island's samplers, water rule and pens
 * come in a `CellSource`, `islands.ts` openIsland and islandSource).
 */

import type {ArkWorldSampler, AttachTag} from "@/ark-scene/world-sampler";
import {ARK_ZONES, type ArkZone} from "@/ark-scene/types";
import type {IslandId} from "@/ark-control/islands";

export const CELL_SIZE = 1;
/** The stored form's version (`Atlas.toBytes`): 2 adds the water's surface, the flight floor, the crowns, 16-bit pens. */
export const ATLAS_FORMAT = 2;

/**
 * What may be done on a cell. `ROOF`: what a flight keeps above stands over the ground here (a roof, a tower, a drawn
 * rock's top: the cell's `floor`).
 */
export const CELL = {WALK: 1, BLOCKED: 2, SOIL: 4, CLIMB: 8, SHORE: 16, WATER: 32, ROOF: 64} as const;
export const WATER_KIND = {NONE: 0, SALT: 1, FRESH: 2, BRACKISH: 3} as const;
export type WaterKindCode = (typeof WATER_KIND)[keyof typeof WATER_KIND];

/**
 * Pens: 0 none; 1–99 a zoo enclosure's plot (enclosures drawn on one plot share it); 100 + n a farm's farmland (a farm
 * plot's paddock, yard and run, or a countryside field); 1000 + n a household's ground (its garden, yard or courtyard).
 */
export const FARM_PEN_BASE = 100;
export const HOUSE_PEN_BASE = 1000;
export type PenKind = "zoo" | "farm" | "house";

export function penKind(pen: number): PenKind | null {
    if (!(pen > 0)) return null;
    if (pen < FARM_PEN_BASE) return "zoo";
    if (pen < HOUSE_PEN_BASE) return "farm";
    return "house";
}

/** A pen as the atlas keeps it: its number, kind, the container ids it answers to, and its barrier. */
export type PenInfo = {
    pen: number;
    kind: PenKind;
    /**
     * The ids it answers to (`Terrain.penOf`): a zoo enclosure's keys (`<type>-<n>`, several when they share a plot), a
     * farm plot's or a field's id (`smallholding-2`, `rural-sheep-fold`), a household's (`house-3#0`; its displays and
     * rooms, `house-3#0:tank`, `house-40#0~room`, answer through it).
     */
    keys: string[];
    /** Its barrier's top over the ground (m): a zoo fence's 2.6, the big cats' 4.5, an aviary's net 8; 0 for none. */
    top: number;
    /** Closed above (an aviary's net, a zoo house, the dome). */
    roofed: boolean;
    /** A dome's shell (its middle, radius at the ground, drum, rise and floor level, m): its roof (`dome.ts` domeShell). */
    cap?: {x: number; z: number; r: number; drum: number; rise: number; floor: number};
};

/**
 * The highest a pen's resident may be at a point (m): under a dome's shell, else under its net or roof or no higher than
 * its fence's top (§12.6: zoo flyers fly only in aviaries, under the roof); no bound for the farms' and homes' pens.
 */
export function penCeiling(info: PenInfo, x: number, z: number, ground: number, reach = 0): number {
    if (info.cap) {
        const c = info.cap;
        // (The cap's sphere through the drum's top at the rim and the crown `rise` over it: `dome.ts` domeShell; `reach`
        // m further out, for the lowest of the shell over a cell.)
        const sphere = (c.r * c.r + c.rise * c.rise) / (2 * c.rise);
        const q = Math.min(Math.max(Math.hypot(x - c.x, z - c.z) + reach, 0), c.r);
        return c.floor + c.drum + c.rise - sphere + Math.sqrt(sphere * sphere - q * q);
    }
    return info.kind === "zoo" ? ground + info.top : Infinity;
}

export type TerrainCell = {
    /** The ground (or the water's floor) at the cell's middle (m). */
    height: number;
    flags: number;
    zone: ArkZone;
    /** The water over it (m; 0 on land). */
    depth: number;
    water: WaterKindCode;
    /** Rise over run. */
    slope: number;
    pen: number;
    /** How high above the ground it can be climbed (m; 0 where it can't). */
    climbTop: number;
    /**
     * The water's surface where there is water (m: a lake's, a river's, the canal's or a pond's own level, else the
     * sea's 0); the ground where dry. Absent: the ground plus the depth.
     */
    surface?: number;
    /** What a flight keeps above here (m): the ground, a drawn rock's top or a roof. Absent: the ground. */
    floor?: number;
    /** The highest drawn crown's top over it (m); -Infinity where no crown reaches. Absent: not known. */
    canopy?: number;
    /**
     * Its pen's barrier (`PenInfo`): the fence's top over the ground (m), whether the pen is closed above, and the
     * highest its residents may be over this cell (m: `penCeiling` at the cell's far edge from a dome's middle). Absent:
     * no pen, or a farm's or a home's (no bound overhead).
     */
    penTop?: number;
    penRoofed?: boolean;
    penCeiling?: number;
    island?: IslandId;
};

export interface Terrain {
    readonly island: IslandId;
    readonly half: number;
    /** The cell under a point, or null outside the island's square. */
    cell(x: number, z: number): TerrainCell | null;
    /** The ground's height at a point (m). */
    height(x: number, z: number): number;
    /**
     * The pen a container answers to (`PenInfo.keys`: a zoo enclosure's key, a farm's or field's id, a household's or one
     * of its displays' or rooms'), or null when this island has none by that key.
     */
    penOf?(key: string): number | null;
    /** A pen's row (its kind, keys and barrier), or null. */
    penInfo?(pen: number): PenInfo | null;
    /** Every pen the island has, in pen order. */
    readonly pens?: readonly PenInfo[];
}

/**
 * An island as the terrain reads it: the scene's own sampler for it, set up for that island (`islands.ts`), the water's
 * kind by the scene's own rule there, and its pens.
 */
export interface CellSource {
    readonly island: IslandId;
    readonly half: number;
    /** What the cells are built from (the atlas's version): the code's version, the sampler's and the zoo's open set. */
    readonly version: string;
    readonly sampler: ArkWorldSampler;
    /** The water's kind over a point that has water (salt or fresh). */
    waterKind(x: number, z: number): WaterKindCode;
    /** The pen a point lies in (0: none). */
    penAt(x: number, z: number): number;
    readonly pens: readonly PenInfo[];
}

/**
 * A source from a sampler alone, for callers that have only the scene's live sampler: the water fresh where the
 * island's own water stands above the sea's level (the sea's surface is 0), salt elsewhere, and no pens. It misses the
 * lowest reach of a river that runs out at the sea's level (about 3 % of the wild island's fresh water); `islands.ts`
 * islandSource gives the scene's own rule and the pens.
 */
export function samplerSource(island: IslandId, half: number, sampler: ArkWorldSampler): CellSource {
    return {
        island,
        half,
        version: sampler.version,
        sampler,
        waterKind: (x, z) => (sampler.waterSurface && sampler.waterSurface(x, z) > 0.01 ? WATER_KIND.FRESH : WATER_KIND.SALT),
        penAt: () => 0,
        pens: []
    };
}

/** Tags a climber can hold on to, and how close (m) a cell's middle must be to one. */
const CLIMB_TAGS: AttachTag[] = ["bark", "branch", "canopy_hang", "tree_hollow", "cliff_ledge", "rock_face", "post"];
const CLIMB_REACH = 0.9;
const CLIMB_MAX = 25;
/** Zones whose ground can be dug. */
const SOIL_ZONES = new Set<ArkZone>(["grassland", "woodland", "rainforest", "farm_garden", "desert", "seashore", "wetland"]);
/** A shore: shallow water, or dry ground less than this over the sea's level (m). */
const SHORE_M = 0.6;

/** One cell from the island's samplers: the one rule every view uses. */
export function cellAt(source: CellSource, x: number, z: number): TerrainCell {
    const s = source.sampler;
    // (Each number through a float, as stored: the same from a cold sampler and a warm one, `f` below.)
    const height = Math.fround(s.heightAt(x, z));
    // The island's own water over its bed, at its own surface (v2's lake and river, the town's canal and ponds); a
    // sampler without them has only the sea's, below 0.
    const depth = Math.fround(s.waterDepth ? Math.max(s.waterDepth(x, z), 0) : s.isWater(x, z) ? Math.max(-height, 0) : 0);
    const water: WaterKindCode = depth > 0 ? source.waterKind(x, z) : WATER_KIND.NONE;
    const surface = depth > 0 ? Math.fround(s.waterSurface ? s.waterSurface(x, z) : height + depth) : height;
    const floor = s.flightFloor ? Math.max(height, Math.fround(s.flightFloor(x, z))) : height;
    const canopy = s.canopyTop ? Math.fround(s.canopyTop(x, z)) : -Infinity;
    const blocked = s.blocked(x, z, 0);
    const slope = Math.fround(s.slope(x, z));
    const zone = s.zoneAt(x, z);
    let flags = 0;
    if (depth > 0) flags |= CELL.WATER;
    if (!blocked && depth <= 0) flags |= CELL.WALK;
    if (blocked) flags |= CELL.BLOCKED;
    if (!blocked && depth <= 0 && SOIL_ZONES.has(zone) && slope < 1) flags |= CELL.SOIL;
    if ((depth > 0 && depth < SHORE_M) || (depth <= 0 && height < SHORE_M)) flags |= CELL.SHORE;
    if (floor > height + 0.05) flags |= CELL.ROOF;
    let climbTop = 0;
    for (const tag of CLIMB_TAGS) {
        for (const p of s.attachPoints(tag, {x, z, r: CLIMB_REACH})) climbTop = Math.max(climbTop, Math.min(p.y - height, CLIMB_MAX));
    }
    if (climbTop > 0.2) flags |= CELL.CLIMB;
    else climbTop = 0;
    const pen = source.penAt(x, z);
    return {height, flags, zone, depth, water, slope, pen, climbTop, surface, floor, canopy, island: source.island};
}

// MARK: Storage

const ZONE_INDEX = new Map<string, number>(ARK_ZONES.map((zone, i) => [zone, i]));
/** The crowns' none (-Infinity), as stored. */
const NO_CANOPY = -32768;

const i16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const u16 = (v: number) => Math.max(0, Math.min(0xffff, Math.round(v)));
const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
/**
 * A sampler's number as a float before it is rounded for storage: the scene's water lattice answers a point's first
 * ask in doubles and later asks from its float cache, so a value on a centimetre's edge rounded either way (16 of
 * 9,216 cells' surfaces in one test). Through a float, a cold bake, a warm page and a second bake store the same.
 */
const f = Math.fround;

/** The planes in stored order: name and bytes a cell. */
const PLANES = [
    ["height", 4],
    ["flags", 1],
    ["zone", 1],
    ["depth", 2],
    ["water", 1],
    ["slope", 1],
    ["pen", 2],
    ["climbTop", 1],
    ["surface", 2],
    ["floor", 2],
    ["canopy", 2]
] as const;
/** Bytes a cell takes when stored. */
export const BYTES_PER_CELL = PLANES.reduce((sum, [, size]) => sum + size, 0);

/** The stored header (the first line of `Atlas.toBytes`). */
export type AtlasHeader = {
    v: number;
    island: IslandId;
    half: number;
    n: number;
    /** What the cells are built from (`CellSource.version`). */
    version: string;
    /** The planes in stored order (`name:bytes`). */
    planes: string[];
    pens: PenInfo[];
};

/**
 * A cell as the atlas stores it: heights as 32-bit floats; depth, surface, floor and crowns to the centimetre; slope to
 * a fortieth; climbable heights to the decimetre. The lazy view rounds the same way, so the views agree to the byte.
 */
export function storedCell(c: TerrainCell): TerrainCell {
    const height = f(c.height);
    const depth = i16(f(c.depth) * 100) / 100;
    const canopy = c.canopy !== undefined && Number.isFinite(c.canopy) ? Math.max(-32767, i16(f(c.canopy) * 100)) / 100 : -Infinity;
    return {
        height,
        flags: c.flags,
        zone: c.zone,
        depth,
        water: c.water,
        slope: u8(f(c.slope) * 40) / 40,
        pen: u16(c.pen),
        climbTop: u8(f(c.climbTop) * 10) / 10,
        surface: depth > 0 ? i16(f(c.surface ?? c.height + c.depth) * 100) / 100 : height,
        floor: height + u16((f(c.floor ?? c.height) - height) * 100) / 100,
        canopy,
        ...(c.island ? {island: c.island} : {})
    };
}

/** Every cell of an island, in typed arrays (`BYTES_PER_CELL` a cell when stored). */
export class Atlas implements Terrain {
    readonly n: number;
    readonly height_: Float32Array;
    readonly flags: Uint8Array;
    readonly zone: Uint8Array;
    readonly depthCm: Int16Array;
    readonly water: Uint8Array;
    readonly slope: Uint8Array;
    readonly pen: Uint16Array;
    readonly climbTop: Uint8Array;
    /** The water's surface (cm; 0 where dry), the flight floor over the ground (cm) and the crowns' top (cm, or none). */
    readonly surfaceCm: Int16Array;
    readonly floorCm: Uint16Array;
    readonly canopyCm: Int16Array;
    private pensList: PenInfo[] = [];
    private byPen = new Map<number, PenInfo>();
    private byKey = new Map<string, number>();

    constructor(readonly island: IslandId, readonly half: number, readonly version: string) {
        this.n = Math.round((half * 2) / CELL_SIZE);
        const size = this.n * this.n;
        this.height_ = new Float32Array(size);
        this.flags = new Uint8Array(size);
        this.zone = new Uint8Array(size);
        this.depthCm = new Int16Array(size);
        this.water = new Uint8Array(size);
        this.slope = new Uint8Array(size);
        this.pen = new Uint16Array(size);
        this.climbTop = new Uint8Array(size);
        this.surfaceCm = new Int16Array(size);
        this.floorCm = new Uint16Array(size);
        this.canopyCm = new Int16Array(size);
    }

    /**
     * Bake every cell from an island's source (`onRow` reports progress). The older form (an island, its half and a
     * sampler) bakes from the sampler alone (`samplerSource`: no pens), for development tools.
     */
    static bake(source: CellSource, onRow?: (row: number, of: number) => void): Atlas;
    static bake(island: IslandId, half: number, sampler: ArkWorldSampler, pens?: unknown, onRow?: (row: number, of: number) => void): Atlas;
    static bake(first: CellSource | IslandId, ...rest: unknown[]): Atlas {
        const legacy = typeof first === "string";
        const source = legacy ? samplerSource(first, rest[0] as number, rest[1] as ArkWorldSampler) : first;
        const onRow = (legacy ? rest[3] : rest[0]) as ((row: number, of: number) => void) | undefined;
        const atlas = new Atlas(source.island, source.half, source.version);
        atlas.setPens(source.pens);
        for (let j = 0; j < atlas.n; j++) {
            for (let i = 0; i < atlas.n; i++) atlas.set(j * atlas.n + i, cellAt(source, atlas.middle(i), atlas.middle(j)));
            onRow?.(j, atlas.n);
        }
        return atlas;
    }

    /** A cell's middle along x or z (m), by its index. */
    middle(i: number): number {
        return -this.half + (i + 0.5) * CELL_SIZE;
    }

    get pens(): readonly PenInfo[] {
        return this.pensList;
    }

    setPens(pens: readonly PenInfo[]): void {
        this.pensList = pens.map((p) => ({...p, keys: p.keys.slice()}));
        this.byPen = new Map(this.pensList.map((p) => [p.pen, p]));
        this.byKey = keyIndex(this.pensList);
    }

    private set(k: number, raw: TerrainCell): void {
        const c = storedCell(raw);
        this.height_[k] = c.height;
        this.flags[k] = c.flags;
        this.zone[k] = ZONE_INDEX.get(c.zone) ?? 0;
        this.depthCm[k] = i16(c.depth * 100);
        this.water[k] = c.water;
        this.slope[k] = u8(c.slope * 40);
        this.pen[k] = c.pen;
        this.climbTop[k] = u8(c.climbTop * 10);
        this.surfaceCm[k] = c.depth > 0 ? i16(c.surface! * 100) : 0;
        this.floorCm[k] = u16((c.floor! - c.height) * 100);
        this.canopyCm[k] = Number.isFinite(c.canopy!) ? i16(c.canopy! * 100) : NO_CANOPY;
    }

    penOf(key: string): number | null {
        return penOfKey(this.byKey, key);
    }

    penInfo(pen: number): PenInfo | null {
        return this.byPen.get(pen) ?? null;
    }

    index(x: number, z: number): number {
        const i = Math.floor((x + this.half) / CELL_SIZE);
        const j = Math.floor((z + this.half) / CELL_SIZE);
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
        return j * this.n + i;
    }

    cell(x: number, z: number): TerrainCell | null {
        const k = this.index(x, z);
        return k < 0 ? null : this.cellAtIndex(k);
    }

    cellAtIndex(k: number): TerrainCell {
        const height = this.height_[k];
        const depth = this.depthCm[k] / 100;
        const pen = this.pen[k];
        const canopy = this.canopyCm[k];
        const cell: TerrainCell = {
            height,
            flags: this.flags[k],
            zone: ARK_ZONES[this.zone[k]] ?? "grassland",
            depth,
            water: this.water[k] as WaterKindCode,
            slope: this.slope[k] / 40,
            pen,
            climbTop: this.climbTop[k] / 10,
            surface: depth > 0 ? this.surfaceCm[k] / 100 : height,
            floor: height + this.floorCm[k] / 100,
            canopy: canopy === NO_CANOPY ? -Infinity : canopy / 100,
            island: this.island
        };
        return withPen(cell, pen ? this.byPen.get(pen) : undefined, this.middle(k % this.n), this.middle(Math.floor(k / this.n)));
    }

    /** The ground's height, bilinear between cell middles. */
    height(x: number, z: number): number {
        return bilinear(this.n, this.half, x, z, (i, j) => this.height_[j * this.n + i]);
    }

    /** The stored form: a header line (JSON), then the planes, little-endian, in `PLANES` order. */
    toBytes(): Uint8Array {
        const header: AtlasHeader = {v: ATLAS_FORMAT, island: this.island, half: this.half, n: this.n, version: this.version, planes: PLANES.map(([name, size]) => `${name}:${size}`), pens: this.pensList};
        const head = new TextEncoder().encode(JSON.stringify(header) + "\n");
        const size = this.n * this.n;
        const out = new Uint8Array(head.length + size * BYTES_PER_CELL);
        out.set(head, 0);
        let o = head.length;
        for (const plane of this.planes()) {
            out.set(littleEndian(new Uint8Array(plane.buffer, plane.byteOffset, plane.byteLength), plane.BYTES_PER_ELEMENT), o);
            o += plane.byteLength;
        }
        return out;
    }

    /** A stored atlas's header, without reading its planes. */
    static headerOf(bytes: Uint8Array): AtlasHeader {
        const nl = bytes.indexOf(10);
        if (nl < 0) throw new Error("atlas: no header line");
        return JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl))) as AtlasHeader;
    }

    static fromBytes(bytes: Uint8Array): Atlas {
        const meta = Atlas.headerOf(bytes);
        if (meta.v !== ATLAS_FORMAT) throw new Error(`atlas: stored as format ${meta.v}; this code reads ${ATLAS_FORMAT} (bake it again)`);
        const atlas = new Atlas(meta.island, meta.half, meta.version);
        if (atlas.n !== meta.n) throw new Error(`atlas: ${meta.n} cells a side, its half gives ${atlas.n}`);
        atlas.setPens(meta.pens ?? []);
        let o = bytes.indexOf(10) + 1;
        const want = atlas.n * atlas.n * BYTES_PER_CELL;
        if (bytes.length - o !== want) throw new Error(`atlas: ${bytes.length - o} bytes of cells, want ${want}`);
        for (const plane of atlas.planes()) {
            const len = plane.byteLength;
            new Uint8Array(plane.buffer, plane.byteOffset, len).set(littleEndian(bytes.subarray(o, o + len), plane.BYTES_PER_ELEMENT));
            o += len;
        }
        return atlas;
    }

    private planes(): Array<Float32Array | Uint8Array | Int16Array | Uint16Array> {
        return [this.height_, this.flags, this.zone, this.depthCm, this.water, this.slope, this.pen, this.climbTop, this.surfaceCm, this.floorCm, this.canopyCm];
    }
}

/**
 * Whether a point lies in the pen a container answers to (`Terrain.penOf`): the farm raid's attestation (rule book §7:
 * "the hunter's pose lies inside that farm's pen", in the town's atlas). False when the island has no such pen.
 */
export function inPenOf(terrain: Terrain, key: string, x: number, z: number): boolean {
    const pen = terrain.penOf?.(key) ?? null;
    if (pen === null || pen <= 0) return false;
    return terrain.cell(x, z)?.pen === pen;
}

/** An atlas from a URL (the page's practice mode, the server's local file served over HTTP): fetch, then read. */
export async function fetchAtlas(url: string, init?: RequestInit): Promise<Atlas> {
    const response = await fetch(url, init);
    if (!response.ok) throw new Error(`atlas: ${url} answered ${response.status}`);
    return Atlas.fromBytes(new Uint8Array(await response.arrayBuffer()));
}

/** Typed arrays are in the machine's order; the stored form is little-endian (a copy only on a big-endian machine). */
const LITTLE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
function littleEndian(bytes: Uint8Array, width: number): Uint8Array {
    if (LITTLE || width === 1) return bytes;
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += width) for (let b = 0; b < width; b++) out[i + b] = bytes[i + width - 1 - b];
    return out;
}

function bilinear(n: number, half: number, x: number, z: number, h: (i: number, j: number) => number): number {
    const fx = (x + half) / CELL_SIZE - 0.5;
    const fz = (z + half) / CELL_SIZE - 0.5;
    const i = Math.max(0, Math.min(n - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(n - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i));
    const v = Math.max(0, Math.min(1, fz - j));
    const a = h(i, j);
    const b = h(i + 1, j);
    const c = h(i, j + 1);
    const d = h(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Half a cell's diagonal (m): a cell's far edge from a point beside it. */
const HALF_DIAGONAL = (CELL_SIZE * Math.SQRT2) / 2;

/** A cell with its pen's barrier (`TerrainCell.penTop` etc.; x, z in the pen's own frame). */
export function withPen(cell: TerrainCell, info: PenInfo | undefined, x: number, z: number): TerrainCell {
    if (!info) return cell;
    const ceiling = penCeiling(info, x, z, cell.height, HALF_DIAGONAL);
    return {...cell, penTop: info.top, penRoofed: info.roofed, ...(Number.isFinite(ceiling) ? {penCeiling: ceiling} : {})};
}

export function keyIndex(pens: readonly PenInfo[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const p of pens) for (const key of p.keys) if (!out.has(key)) out.set(key, p.pen);
    return out;
}

/** A container's pen: its own key, else (a household's display or room: `<home>:tank`, `<home>~room`) its home's. */
export function penOfKey(byKey: Map<string, number>, key: string): number | null {
    const own = byKey.get(key);
    if (own !== undefined) return own;
    const home = /^([^:~]+#\d+)[:~]/.exec(key);
    return home ? byKey.get(home[1]) ?? null : null;
}

/** How many cells the lazy view keeps by default: the most recently asked, 192 m square round its animal. */
export const LAZY_CELLS = 36_864;

/**
 * Cells worked out on demand from an island's source, the most recently asked kept (the page: only near its animal).
 * The older form (an island, its half and a sampler) reads the sampler alone (`samplerSource`: no pens).
 */
export class LazyTerrain implements Terrain {
    private readonly cells = new Map<number, TerrainCell>();
    private readonly source: CellSource;
    private readonly cap: number;
    private readonly byPen: Map<number, PenInfo>;
    private readonly byKey: Map<string, number>;
    readonly n: number;
    readonly island: IslandId;
    readonly half: number;

    constructor(source: CellSource, cap?: number);
    constructor(island: IslandId, half: number, sampler: ArkWorldSampler, pens?: unknown);
    constructor(first: CellSource | IslandId, ...rest: unknown[]) {
        const legacy = typeof first === "string";
        this.source = legacy ? samplerSource(first, rest[0] as number, rest[1] as ArkWorldSampler) : first;
        this.cap = !legacy && typeof rest[0] === "number" ? Math.max(Math.floor(rest[0]), 16) : LAZY_CELLS;
        this.island = this.source.island;
        this.half = this.source.half;
        this.n = Math.round((this.half * 2) / CELL_SIZE);
        this.byPen = new Map(this.source.pens.map((p) => [p.pen, p]));
        this.byKey = keyIndex(this.source.pens);
    }

    cell(x: number, z: number): TerrainCell | null {
        const i = Math.floor((x + this.half) / CELL_SIZE);
        const j = Math.floor((z + this.half) / CELL_SIZE);
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) return null;
        return this.cellOf(i, j);
    }

    private cellOf(i: number, j: number): TerrainCell {
        const k = j * this.n + i;
        const hit = this.cells.get(k);
        if (hit) {
            // (The most recently asked last: the first is the next to go.)
            this.cells.delete(k);
            this.cells.set(k, hit);
            return hit;
        }
        const x = -this.half + (i + 0.5) * CELL_SIZE;
        const z = -this.half + (j + 0.5) * CELL_SIZE;
        const raw = storedCell(cellAt(this.source, x, z));
        const c = withPen(raw, raw.pen ? this.byPen.get(raw.pen) : undefined, x, z);
        this.cells.set(k, c);
        if (this.cells.size > this.cap) this.cells.delete(this.cells.keys().next().value as number);
        return c;
    }

    penOf(key: string): number | null {
        return penOfKey(this.byKey, key);
    }

    penInfo(pen: number): PenInfo | null {
        return this.byPen.get(pen) ?? null;
    }

    get pens(): readonly PenInfo[] {
        return this.source.pens;
    }

    /** The ground's height, bilinear between cell middles: exactly the atlas's, so the page and the server agree. */
    height(x: number, z: number): number {
        return bilinear(this.n, this.half, x, z, (i, j) => this.cellOf(i, j).height);
    }

    size(): number {
        return this.cells.size;
    }
}
