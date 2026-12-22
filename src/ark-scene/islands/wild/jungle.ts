/**
 * The jungle (lane ARK-JUNGLE, board 2026-11-20: "a denser jungle area with open gaps in the canopy where swinging is
 * visible"; the monkeys lane swung its primates through the crowns, where the leaves hid them).
 *
 * The rainforest where the wild island's primates live (the siamang, the capuchin, the toque macaques, the chimpanzee,
 * the squirrel monkeys: the zone's own ground round its site) is made a jungle: a lower canopy of young emergents and
 * palms closed up between the big trees, crowns meshing, and a few treefall gaps kept open in it, each a few metres of
 * sky across with crowns all round its edge. A gibbon's swing and its flight across, a langur's leap, a capuchin's
 * bound go over open air there, seen from above and from beside, not inside a crown.
 *
 * What it is and is not:
 * - Trees only, at the forest fill's sizes (`decor.ts` settle's growth, `tree-spacing.ts`: no trunk in another, no crown
 *   grown into another, none in a rock or a mound), drawn as the fill is (`asset-trees.ts`), and solid as the fill is
 *   (`collide/colliders.ts`: nothing walks through a trunk; the camera's obstacles).
 * - A list of its own, after everything else: the decor and the forest fill are unchanged item for item (their indices
 *   are the animals' homes' hosts: `ledger.ts`), and so are the floor's logs and plants (a jungle tree keeps clear of
 *   each), the attach points and the map's lists. Its trees carry holds only for canopy travel (`jungleHolds`): no
 *   animal's home is on one, so no home moves (the server's pinned atlas, `ark-positions.test.ts`).
 * - Pure: the terrain, the scenery and fixed seeds; the same on every device.
 */

import {arkPatchView} from "@/ark-scene/world-patch";
import {hostName} from "@/ark-scene/host-ids";
import manifest from "@/ark-scene/assets-manifest.json";
import {addMoundsTo, addRockTo, forestFill, tone, worldDecor, type DecorItem, type FillItem} from "@/ark-scene/decor";
import {floorPlacements} from "@/ark-scene/floor-assets";
import {microDecor} from "@/ark-scene/micro-decor";
import {treeAttachPoints, type TreeAttach} from "@/ark-scene/tree-assets";
import {assetTreePlacement} from "@/ark-scene/tree-pick";
import {treeBody, TreeSpacing, type TreeBody} from "@/ark-scene/tree-spacing";
import {arkWildWorld, sampleGround, ZONE_SITES, zoneAt} from "@/ark-scene/world";
import type {ArkZone} from "@/ark-scene/types";
import type {WildGroundSample} from "@/ark-scene/islands/wild/ground";
import {gridSlope} from "@/ark-scene/islands/wild/terrain-cache";
import {onWildLayout, wildV3} from "@/ark-scene/islands/wild/layout";
import {habitatBandOf} from "@/ark-scene/islands/wild/habitat";
import {WILD_HALF} from "@/ark-scene/islands/wild/frame";
import {BAND_RECIPES} from "@/ark-scene/islands/wild/art/jungle-recipe";

type AssetInfo = {height: number; crown_radius?: number; bounds?: {min: [number, number, number]; max: [number, number, number]}};
const ASSETS = (manifest as unknown as {assets: Record<string, AssetInfo>}).assets;

/**
 * The stand: round the primates' ground in the rainforest (their homes, measured on the real Ark 2026-11-20: the siamang
 * at -160, 57, the capuchin at -167, 31, the chimpanzee at -134, 79, the squirrel monkeys at -142, 85, the toque macaques
 * at -194, 14), its edge feathered into the forest round it.
 */
export let JUNGLE = {x: -160, z: 56, r: 34};
/** WORLD-LAYOUT v3: the primates' core in the middle of the lowland jungle (the wet south-west), about 72 m across. */
const JUNGLE_V2 = JUNGLE;
const JUNGLE_V3 = {x: -168, z: 84, r: 36};
/**
 * v3 (PLAN §3.1, 4 ha of lowland jungle): the stand is the whole jungle band (habitat.ts), not a circle: its gaps and
 * its densest growth round the primates' core (`JUNGLE`), the rest of the band at a little more than the core's
 * spacing, feathered over its last few metres into the rainforest round it.
 */
const BAND_CELL = 4;
const BAND_FEATHER = 8;
const OUTER_STEP = 3.1;
type Stand = {minX: number; maxX: number; minZ: number; maxZ: number; cells: Set<string>; edge: Map<string, number>};
let stand: Stand | null = null;
function v3Stand(): Stand {
    if (stand) return stand;
    const cells = new Set<string>();
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    // (The west half of the island south of the spine; the band grows with the island.)
    const half = Math.floor(WILD_HALF / BAND_CELL) * BAND_CELL;
    for (let x = -half; x < 40; x += BAND_CELL) {
        for (let z = -160; z < half; z += BAND_CELL) {
            const s = sampleGround(x + BAND_CELL / 2, z + BAND_CELL / 2) as unknown as WildGroundSample;
            if (habitatBandOf(s, x + BAND_CELL / 2, z + BAND_CELL / 2) !== "jungle") continue;
            cells.add(`${x / BAND_CELL},${z / BAND_CELL}`);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x + BAND_CELL);
            minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z + BAND_CELL);
        }
    }
    // How far each band cell is from the band's edge (m, in cells' steps, up to the feather).
    const edge = new Map<string, number>();
    const reach = Math.ceil(BAND_FEATHER / BAND_CELL);
    cells.forEach((key) => {
        const [i, j] = key.split(",").map(Number);
        let d = BAND_FEATHER;
        for (let di = -reach; di <= reach; di++) for (let dj = -reach; dj <= reach; dj++) if (!cells.has(`${i + di},${j + dj}`)) d = Math.min(d, Math.hypot(di, dj) * BAND_CELL - BAND_CELL / 2);
        edge.set(key, Math.max(d, 0));
    });
    return (stand = {minX, maxX, minZ, maxZ, cells, edge});
}
/** How far inside the stand a point is (m, up to the feather's width); null outside it. */
function inside(x: number, z: number): number | null {
    if (!wildV3()) {
        const d = Math.hypot(x - JUNGLE.x, z - JUNGLE.z);
        return d > JUNGLE.r ? null : JUNGLE.r - d;
    }
    const key = `${Math.floor(x / BAND_CELL)},${Math.floor(z / BAND_CELL)}`;
    return v3Stand().edge.get(key) ?? null;
}
/** Whether a point is within `pad` m of the stand's box (the floor's keep-outs are gathered there). */
function nearStand(x: number, z: number, pad: number): boolean {
    if (!wildV3()) return Math.hypot(x - JUNGLE.x, z - JUNGLE.z) < JUNGLE.r + pad;
    const b = v3Stand();
    return x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad;
}

/** A treefall gap: open sky over it, crowns round its edge (m). */
export type JungleGap = {x: number; z: number; r: number};

/** How many gaps, how wide (radius, m), and how far apart their middles keep. */
const GAPS = 7;
const GAP_R = [2.2, 3.0] as const;
const GAP_APART = 10;
/** The trees offered: on a jittered grid this far apart (m), most of them left out by the spacing. */
const STEP = 2.6;
/** A jungle tree's trunk keeps this clear of a fallen log's or a ground plant's middle (m), and of a micro patch. */
const FLOOR_CLEAR = 0.55;
/** A crown keeps out of a gap: its widest reach this share of the way to the gap's middle at most. */
const CROWN_SHARE = 0.85;
/** The jungle's rank in the fill's tiers: drawn on every tier (`tree-pick.ts` WOODS_FILL), so its holds are on every tier too. */
const RANK = 0.05;

const frac = (v: number) => v - Math.floor(v);
function unit(x: number, z: number, salt: number): number {
    return frac(Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453);
}

/**
 * v3's layers (the coordinator, 2026-12-02, from WORLD-ART's recipe `art/jungle-recipe.ts`: "make the jungle trees TALL,
 * the way real rainforest is"): the kapoks, emergents 30 m and more over everything; the canopy, emergent-b and grown
 * emergent-a with their crowns' tops 18–25 m up; under them the young of the same trees (the sub-canopy, 9–15 m); and
 * the recipe's palms, small, only under a crown. Rolls under `V3_KAPOK` offer a kapok, under `V3_PALM` a palm.
 */
const V3_KAPOK = 0.03;
const V3_PALM = 0.112;
/** The height (m) under which a crown is no canopy, for a palm to stand under (the sub-canopy's tops are lower). */
const CANOPY_FLOOR = 16;
type Pick = {asset: string; kind: "rainforest" | "palm"; scale: number};

/** What grows at a spot, by a roll: mostly young emergents (the lower canopy), palms between, a few taller emergents. */
function offer(x: number, z: number, roll: number, size: number): Pick {
    if (wildV3()) {
        // (Scales by the manifest's heights: kapok-a 36.9 m, kapok-b 30.9, emergent-a 28.0, emergent-b 21.8, palm-a 8.6,
        // palm-c 6.7. The passes may grow a tree at 0.96 of this (kapoks) or 0.92 (canopy): still 30 m and 18 m.)
        if (roll < V3_KAPOK) return size < 0.5 ? {asset: "kapok-b", kind: "rainforest", scale: 1.02 + 0.13 * (size * 2)} : {asset: "kapok-a", kind: "rainforest", scale: 0.85 + 0.15 * (size * 2 - 1)};
        if (roll < V3_PALM) return frac(size * 7) < 0.4 ? {asset: "palm-a", kind: "palm", scale: 0.55 + 0.25 * size} : {asset: "palm-c", kind: "palm", scale: 0.5 + 0.25 * size};
        return frac(roll * 13) < 0.72 ? {asset: "emergent-b", kind: "rainforest", scale: 0.9 + 0.25 * size} : {asset: "emergent-a", kind: "rainforest", scale: 0.7 + 0.2 * size};
    }
    if (roll < 0.22) return {asset: ["palm-a", "palm-b", "palm-c"][Math.floor(size * 3) % 3], kind: "palm", scale: 0.95 + 0.45 * size};
    if (roll < 0.34) return {asset: "emergent-a", kind: "rainforest", scale: 0.42 + 0.22 * size};
    return {asset: "emergent-b", kind: "rainforest", scale: 0.48 + 0.3 * size};
}

/** v3: which layer an offer is in (the passes' order: kapoks, canopy, sub-canopy, palms). */
function layerOf(pick: Pick): "kapok" | "tree" | "palm" {
    return pick.asset.startsWith("kapok-") ? "kapok" : pick.kind === "palm" ? "palm" : "tree";
}

/** The canopy's crowns (tops over `CANOPY_FLOOR`) by 8 m cell: a palm stands only under one. */
class Crowns {
    private readonly cells = new Map<string, TreeBody[]>();
    add(body: TreeBody) {
        const top = Math.max(...body.bands.map((b) => b[1])) - body.y;
        if (body.low || top < CANOPY_FLOOR) return;
        const key = `${Math.floor(body.cx / 8)},${Math.floor(body.cz / 8)}`;
        (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(body);
    }
    over(x: number, z: number): boolean {
        for (let i = Math.floor(x / 8) - 2; i <= Math.floor(x / 8) + 2; i++)
            for (let k = Math.floor(z / 8) - 2; k <= Math.floor(z / 8) + 2; k++) for (const b of this.cells.get(`${i},${k}`) ?? []) if (Math.hypot(x - b.cx, z - b.cz) < crownReach(b) * 0.8) return true;
        return false;
    }
}

/** Open ground for a trunk: land, not water nor its bank, not steep, in the rainforest, out of the zones' clearings. */
function ground(x: number, z: number): WildGroundSample | null {
    const s = sampleGround(x, z) as unknown as WildGroundSample;
    if (s.height < 0.6 || s.land < 0.9 || s.fresh >= 0.3 || s.riverHit.d < s.riverHit.width + 2.5) return null;
    if (gridSlope(x, z) > 0.55) return null;
    if (zoneAt(s as never) !== "rainforest") return null;
    return s;
}

/** The land zones' clearings (the animals' own ground, as `decor-v2.ts` keeps its scatter out of them). */
function clearings(): Array<{x: number; z: number; r: number}> {
    return (Object.keys(ZONE_SITES) as ArkZone[]).map((zone) => ZONE_SITES[zone]).filter((site) => site.kind === "land" && site.clearing > 0).map((site) => ({x: site.x, z: site.z, r: site.clearing}));
}

/** The places a jungle trunk may not stand: the floor's logs and plants, the micro patches, the clearings. */
function floorKeepOut(): (x: number, z: number, r: number) => boolean {
    const cells = new Map<string, Array<[number, number, number]>>();
    const add = (x: number, z: number, r: number) => {
        const key = `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
        const list = cells.get(key) ?? [];
        list.push([x, z, r]);
        cells.set(key, list);
    };
    for (const p of floorPlacements()) {
        if (!nearStand(p.x, p.z, 8)) continue;
        const b = ASSETS[p.id]?.bounds;
        if (p.id.startsWith("log-") && b) {
            // A log along its length: three discs.
            const half = ((b.max[0] - b.min[0]) / 2) * p.scale;
            for (const t of [-0.8, -0.4, 0, 0.4, 0.8]) add(p.x + Math.cos(p.yaw) * half * t, p.z - Math.sin(p.yaw) * half * t, 0.6 * p.scale + 0.3);
        } else add(p.x, p.z, 0.2);
    }
    for (const item of microDecor()) if (nearStand(item.x, item.z, 8)) add(item.x, item.z, item.kind === "canopy" ? 1.4 : 0.8);
    const cleared = clearings();
    return (x, z, r) => {
        for (const c of cleared) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return true;
        for (let i = Math.floor((x - 2) / 4); i <= Math.floor((x + 2) / 4); i++) {
            for (let j = Math.floor((z - 2) / 4); j <= Math.floor((z + 2) / 4); j++) {
                for (const [ox, oz, or] of cells.get(`${i},${j}`) ?? []) if (Math.hypot(ox - x, oz - z) < or + r) return true;
            }
        }
        return false;
    };
}

/** The crown's widest reach round its middle (m). */
function crownReach(body: TreeBody): number {
    return Math.max(...body.bands.map((band) => band[2])) * Math.max(...body.sectors);
}

/** Whether a crown overhangs a gap. */
function overGap(body: TreeBody, gaps: readonly JungleGap[]): boolean {
    for (const g of gaps) {
        if (Math.hypot(body.cx - g.x, body.cz - g.z) < g.r + crownReach(body) * CROWN_SHARE) return true;
        if (Math.hypot(body.x - g.x, body.z - g.z) < g.r + body.trunk + 0.3) return true;
    }
    return false;
}

let cached: {trees: FillItem[]; gaps: JungleGap[]} | null = null;

/** The scenery's trees and rocks as the spacing knows them (decor and fill), and the mounds. */
function sceneSpacing(): TreeSpacing {
    const spacing = new TreeSpacing();
    for (const item of [...worldDecor(), ...forestFill()]) {
        const body = treeBody(item);
        if (body) spacing.add(body);
        if (item.kind === "rock") addRockTo(spacing, item);
    }
    addMoundsTo(spacing);
    return spacing;
}

/**
 * The gaps: open places in the stand with no crown of the scenery over the ground yet (on a 2 m grid), where the
 * scenery's crowns stand close round (the more crowns whose edge is within a couple of metres of the gap's, the better:
 * a gap a gibbon can cross, with holds on its far side), apart from each other.
 */
function findGaps(bodies: readonly TreeBody[]): JungleGap[] {
    const near = bodies.filter((b) => !b.low && Math.hypot(b.cx - JUNGLE.x, b.cz - JUNGLE.z) < JUNGLE.r + 20);
    const spots: Array<{x: number; z: number; clear: number; score: number}> = [];
    for (let x = JUNGLE.x - JUNGLE.r * 0.8; x <= JUNGLE.x + JUNGLE.r * 0.8; x += 2) {
        for (let z = JUNGLE.z - JUNGLE.r * 0.8; z <= JUNGLE.z + JUNGLE.r * 0.8; z += 2) {
            if (Math.hypot(x - JUNGLE.x, z - JUNGLE.z) > JUNGLE.r * 0.8 || !ground(x, z)) continue;
            // How far it is to the nearest crown's edge (negative: under one), and to the nearest trunk.
            let clear = Infinity;
            const edges: number[] = [];
            for (const b of near) {
                const edge = Math.hypot(x - b.cx, z - b.cz) - crownReach(b) * CROWN_SHARE;
                edges.push(edge);
                clear = Math.min(clear, edge, Math.hypot(x - b.x, z - b.z) - b.trunk - 1);
            }
            if (clear < GAP_R[0]) continue;
            const round = edges.filter((e) => e < clear + 2.5).length;
            spots.push({x, z, clear, score: round - 0.25 * clear + 0.01 * unit(x, z, 5)});
        }
    }
    spots.sort((a, b) => b.score - a.score);
    const gaps: JungleGap[] = [];
    for (const o of spots) {
        if (gaps.length >= GAPS) break;
        if (gaps.some((g) => Math.hypot(g.x - o.x, g.z - o.z) < GAP_APART)) continue;
        gaps.push({x: o.x, z: o.z, r: Math.min(GAP_R[0] + (GAP_R[1] - GAP_R[0]) * unit(o.x, o.z, 6), o.clear)});
    }
    return gaps;
}

/** The jungle: its trees (after the forest fill, in their own list) and its gaps. Empty off the v2 island. */
export function wildJungle(): {trees: FillItem[]; gaps: JungleGap[]} {
    if (cached) return cached;
    if (!arkWildWorld()) return {trees: [], gaps: []};
    const spacing = sceneSpacing();
    const gaps = findGaps(spacing.bodies);
    const blocked = floorKeepOut();
    // Offers: round each gap first (a ring of crowns just meeting its edge), then the stand's jittered grid.
    type Offer = {x: number; z: number; roll: number; size: number; yaw: number};
    const offers: Offer[] = [];
    gaps.forEach((g, k) => {
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + unit(g.x, g.z, 10 + k) * 0.7;
            const d = g.r + 4.2 + 1.2 * unit(g.x + i, g.z, 11);
            offers.push({x: g.x + Math.cos(a) * d, z: g.z + Math.sin(a) * d, roll: 0.3 + 0.7 * unit(g.x, g.z + i, 12), size: unit(g.x + i, g.z, 13), yaw: unit(g.z, g.x + i, 14) * Math.PI * 2});
        }
    });
    if (!wildV3()) {
        for (let x = JUNGLE.x - JUNGLE.r; x <= JUNGLE.x + JUNGLE.r; x += STEP) {
            for (let z = JUNGLE.z - JUNGLE.r; z <= JUNGLE.z + JUNGLE.r; z += STEP) {
                const jx = x + (unit(x, z, 1) - 0.5) * STEP * 0.8;
                const jz = z + (unit(x, z, 2) - 0.5) * STEP * 0.8;
                const d = Math.hypot(jx - JUNGLE.x, jz - JUNGLE.z);
                // (Feathered: thinning out over the stand's outer fifth.)
                if (d > JUNGLE.r || (d > JUNGLE.r * 0.8 && unit(jx, jz, 3) < (d - JUNGLE.r * 0.8) / (JUNGLE.r * 0.2))) continue;
                offers.push({x: jx, z: jz, roll: unit(jx, jz, 4), size: unit(jx, jz, 7), yaw: unit(jz, jx, 8) * Math.PI * 2});
            }
        }
    } else {
        // v3: the whole band; the core at the stand's spacing, the rest a little sparser; feathered at the band's edge.
        const b = v3Stand();
        for (let x = b.minX; x <= b.maxX; x += STEP) {
            for (let z = b.minZ; z <= b.maxZ; z += STEP) {
                const jx = x + (unit(x, z, 1) - 0.5) * STEP * 0.8;
                const jz = z + (unit(x, z, 2) - 0.5) * STEP * 0.8;
                const depth = inside(jx, jz);
                if (depth === null) continue;
                const core = Math.hypot(jx - JUNGLE.x, jz - JUNGLE.z) < JUNGLE.r;
                if (!core && unit(jx, jz, 15) > (STEP / OUTER_STEP) ** 2) continue;
                if (depth < BAND_FEATHER && unit(jx, jz, 3) > depth / BAND_FEATHER) continue;
                offers.push({x: jx, z: jz, roll: unit(jx, jz, 4), size: unit(jx, jz, 7), yaw: unit(jz, jx, 8) * Math.PI * 2});
            }
        }
    }
    const trees: FillItem[] = [];
    // Full size first, then younger in the gaps left (`decor.ts` settle's order: a sapling never takes a big tree's place).
    const done = new Set<number>();
    // (v3: the layers top down: the kapoks, the canopy at its full height, the sub-canopy (the canopy's young, under the
    // crowns), then the palms under them; v2: one pass, as it was.)
    const passes: Array<{sizes: number[]; only: "kapok" | "tree" | "palm" | "all"}> = wildV3()
        ? [{sizes: [1, 0.96], only: "kapok"}, {sizes: [1, 0.92], only: "tree"}, {sizes: [0.62, 0.5], only: "tree"}, {sizes: [1, 0.85], only: "palm"}]
        : [{sizes: [1, 0.85], only: "all"}, {sizes: [0.7, 0.55], only: "all"}];
    const crowns = new Crowns();
    if (wildV3()) for (const body of spacing.bodies) crowns.add(body);
    for (const {sizes, only} of passes) {
        offers.forEach((o, i) => {
            if (done.has(i)) return;
            const pick = offer(o.x, o.z, o.roll, o.size);
            if (only !== "all" && layerOf(pick) !== only) return;
            const s = ground(o.x, o.z);
            if (!s || blocked(o.x, o.z, FLOOR_CLEAR)) return;
            // (A palm only under the canopy's crowns, never in the open or as the canopy: the recipe's understorey.)
            if (only === "palm" && !crowns.over(o.x, o.z)) return;
            for (const f of sizes) {
                const item: FillItem = {kind: pick.kind, variant: Math.max(0, "abc".indexOf(pick.asset.slice(-1))), x: o.x, y: s.height, z: o.z, scale: pick.scale * f, rotation: o.yaw, color: tone("rainforest", pick.kind, unit(o.x, o.z, 9)), asset: pick.asset, rank: RANK};
                if (!assetTreePlacement(item)) break;
                const body = treeBody(item);
                if (!body || overGap(body, gaps) || !spacing.fits(body)) continue;
                spacing.add(body);
                if (wildV3()) crowns.add(body);
                trees.push(item);
                done.add(i);
                break;
            }
        });
    }
    return (cached = {trees, gaps});
}

/**
 * The jungle as built elsewhere by this very code (`runtime/world-data.ts`: the build's world data, made in the same
 * engine): the mount and the places worker then find it built. Off the wild island, nothing.
 */
/** REPLAY-FAST: how far a jungle tree's art reaches (m): its crown, its lianas (`prebuild.ts` patchNearJungle too). */
export const JUNGLE_REACH = 40;

export function primeWildJungle(value: {trees: FillItem[]; gaps: JungleGap[]}): void {
    if (!arkWildWorld()) return;
    // REPLAY-FAST (`world-patch.ts`): a replay page whose frame can show no jungle tree (none within a crown's and a
    // liana's reach of what it can show) has none at all; one that can has the whole jungle, as the live Ark (its art is
    // drawn tree by tree in the list's order, with caps over the whole band: a part of it would draw other vines).
    const v = arkPatchView();
    const R = JUNGLE_REACH;
    cached = v && !value.trees.some((t) => t.x > v.x0 - R && t.x < v.x1 + R && t.z > v.z0 - R && t.z < v.z1 + R) ? {trees: [], gaps: []} : value;
}

/** Built (or primed) already: `wildJungle` would answer at once (ARK-SLOW: the places worker's is taken only before). */
export function wildJungleReady(): boolean {
    return cached !== null;
}

/** The jungle's trees, as the forest fill's are listed (`decor.ts` jungleFill). */
export function jungleTrees(): FillItem[] {
    return wildJungle().trees;
}

/**
 * v3: the jungle trees a strangler fig grows on, by index in `jungleTrees()` (ascending): the recipe's share
 * (`stranglerShare`) of the big trees (the kapoks and the canopy grown to 18 m and more), by a seed of each tree's place.
 * WORLD-ART draws the figs round their trunks. Empty on v2.
 */
export function jungleStranglers(): number[] {
    if (!wildV3()) return [];
    const share = BAND_RECIPES.jungle!.stranglerShare;
    const out: number[] = [];
    jungleTrees().forEach((t, j) => {
        if (t.kind === "rainforest" && (ASSETS[t.asset ?? ""]?.height ?? 0) * t.scale >= 18 && unit(t.x, t.z, 16) < share) out.push(j);
    });
    return out;
}

/** The canopy holds of the jungle's trees (limbs' tops, hang points under them, branches): for canopy travel only. */
export type JungleHold = TreeAttach & {id: string; host: string};

let holds: JungleHold[] | null = null;
const HOLD_CAP: Partial<Record<TreeAttach["tag"], number>> = {limb: 10, canopy_hang: 6, branch: 8};

export function jungleHolds(): JungleHold[] {
    if (holds) return holds;
    const out: JungleHold[] = [];
    jungleTrees().forEach((item, j) => {
        for (const hold of holdsOfTree(item, j)) out.push(hold);
    });
    return (holds = out);
}

/** One jungle tree's holds (as `jungleHolds` lists them). */
function holdsOfTree(item: FillItem, j: number): JungleHold[] {
    const host = hostName("jungle", jungleTrees(), j);
    const kept: Record<string, number> = {};
    const out: JungleHold[] = [];
    for (const point of treeAttachPoints(item as DecorItem)) {
        const cap = HOLD_CAP[point.tag];
        if (!cap || (kept[point.tag] = (kept[point.tag] ?? 0) + 1) > cap) continue;
        out.push({...point, id: `${point.tag}:${host}:${point.n}`, host});
    }
    return out;
}

/** How far a tree's holds reach from its trunk at most (m): a kapok's crown, scaled, with room to spare. */
const HOLD_REACH = 24;
const HOLD_CELL = 16;
/** The trees by 16 m cell (their indices, ascending), and each tree's holds as asked for (at most `HOLD_TREES` kept). */
let holdIndex: Map<number, number[]> | null = null;
const treeHolds = new Map<number, JungleHold[]>();
const HOLD_TREES = 400;
const cellOf = (i: number, k: number) => (i + 4096) * 8192 + (k + 4096);

/**
 * WORLD-LAYOUT's heap pass (v3 has 8 times v2's jungle trees): the holds of the trees whose holds may lie within `reach`
 * of (x, z), in `jungleHolds()`'s own order (by tree, then by point), built per tree as asked for instead of the whole
 * jungle's at once. A filter of this by distance is the same as that filter of `jungleHolds()`.
 */
export function jungleHoldsNear(x: number, z: number, reach: number): JungleHold[] {
    if (holds) return holds;
    const trees = jungleTrees();
    if (!holdIndex) {
        holdIndex = new Map();
        trees.forEach((item, j) => {
            const key = cellOf(Math.floor(item.x / HOLD_CELL), Math.floor(item.z / HOLD_CELL));
            const list = holdIndex!.get(key);
            if (list) list.push(j);
            else holdIndex!.set(key, [j]);
        });
    }
    const r = reach + HOLD_REACH;
    const found: number[] = [];
    for (let i = Math.floor((x - r) / HOLD_CELL); i <= Math.floor((x + r) / HOLD_CELL); i++)
        for (let k = Math.floor((z - r) / HOLD_CELL); k <= Math.floor((z + r) / HOLD_CELL); k++) for (const j of holdIndex.get(cellOf(i, k)) ?? []) found.push(j);
    found.sort((a, b) => a - b);
    const out: JungleHold[] = [];
    for (const j of found) {
        let list = treeHolds.get(j);
        if (!list) {
            if (treeHolds.size >= HOLD_TREES) treeHolds.clear();
            list = holdsOfTree(trees[j], j);
            treeHolds.set(j, list);
        }
        for (const hold of list) out.push(hold);
    }
    return out;
}

// WORLD-LAYOUT: made again for the layout in use.
onWildLayout((layout) => {
    JUNGLE = layout === "v3" ? JUNGLE_V3 : JUNGLE_V2;
    stand = null;
    cached = null;
    holds = null;
    holdIndex = null;
    treeHolds.clear();
});
