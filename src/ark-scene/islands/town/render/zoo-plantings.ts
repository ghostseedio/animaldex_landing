/**
 * The zoo enclosures' library plantings (p4 (townfix); the owner, 2026-11-17: "the elephant enclosure has objects in it
 * like tree trunks and mini pond and bushes etc. that all look so bad and cheap graphics, not detailed"): the fallen
 * logs with their root plates, the dead trees, the bushes, ferns, reeds and sedge that `zoo-habitat.ts` dressPaddock
 * puts in each outdoor enclosure, as the asset library's own (barked logs, leaf-picture bushes and ferns), instanced
 * with the town's trees (`render/assets.ts`: one draw per asset and level, levels of detail, no new material).
 *
 * The same run of the dressing as the scenery's (the same spots, the same ground), drawing nothing itself: where each
 * goes is where the dressing's footprints and colliders already are, unchanged.
 */

import {zooSpotsOf, type ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {ZOO_TYPES} from "@/ark-scene/islands/town/zoo-types";
import {Geo} from "@/ark-scene/islands/town/render/kit";
import {dressPaddock} from "@/ark-scene/islands/town/render/zoo-habitat";
import type {TownAssetPlacement} from "@/ark-scene/islands/town/render/assets";
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {at, type Frame} from "@/ark-scene/islands/town/render/kit";
import {hashText, rng} from "@/ark-scene/islands/town/geom";

/** A Geo that keeps nothing (the dressing's drawing is the scenery's). */
class Nothing extends Geo {
    override tri() {}
    override triShaded() {}
    override rock() {}
    override blob() {}
    override bush() {}
}

/** Past this far (m) a small planting is not drawn (as the town's reeds: `render/nature.ts`); the dead trees always are. */
function cullFor(asset: string): number {
    if (asset.startsWith("snag")) return Infinity;
    if (asset.startsWith("bush")) return 160;
    if (asset.startsWith("log")) return 110;
    return 70;
}

/** Every open outdoor enclosure's library plantings, as the town's asset placements. */
export function zooHabitatPlantings(enclosures: readonly ZooEnclosure[]): TownAssetPlacement[] {
    const out: TownAssetPlacement[] = [];
    const sink = new Nothing();
    for (const e of enclosures) {
        if (e.shared) continue;
        const form = ZOO_TYPES[e.type].form;
        if (form !== "paddock" && form !== "aviary") continue;
        const plot = dressPaddock(e, zooSpotsOf(e), sink, sink, townHeight, null);
        if (!plot) continue;
        if (TOWN_V3) out.push(...zooRockwork(e, plot), ...zooGrass(e, plot));
        for (const p of plot.plantings) out.push({asset: p.asset, x: p.x, y: p.y, z: p.z, rotation: p.rotation, scale: p.scale, stretch: p.stretch, shade: p.shade, cull: cullFor(p.asset), ...(p.tint ? {tint: p.tint} : {})});
    }
    return out;
}

/** The paddocks whose rockwork is warm sandstone ledges (the dry ones); the rest weathered granite boulders. */
const SANDSTONE = new Set(["savanna_paddocks", "big_cats", "small_mammals", "vultures"]);
/** Granite toned to the dry paddocks' buff ground (a multiplier over the Tripo boulders' own grey). */
const BUFF: [number, number, number] = [1.5, 1.32, 1.0];
/** The forest and meadow paddocks' granite (and the bears' den): the Tripo grey lifted to a weathered mid grey. */
const GRANITE: [number, number, number] = [1.6, 1.58, 1.5];

type Dressed = {spots: readonly {x: number; z: number}[]; footprints: readonly {x: number; z: number; r: number; what: string}[]};

/**
 * WORLD-TOWN v3 (the coordinator: "Tripo town assets where they lift the look most: zoo rockwork and enclosure features
 * first"; then "a real kopje of stacked rounded boulders, sunk in with a scree and grass skirt, a shade tree beside it"):
 * the Tripo rocks (`tripo-assets.json`) over each paddock's rockwork. A big kopje or cliff: a stack of rounded
 * granite boulders two to three times the old outcrop's size (smaller where the residents' spots are near), a scree
 * of small ones and dry grass round its foot, and a shade tree beside it toward the plot's middle; the scattered rocks
 * a boulder group each; the bears' and wolves' den a rock cave over their shelter. Drawing only: the dressing's own
 * footprints and colliders are unchanged.
 */
function zooRockwork(e: ZooEnclosure, plot: Dressed): TownAssetPlacement[] {
    const s = e.slot.at;
    const fr: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    const out: TownAssetPlacement[] = [];
    const dry = SANDSTONE.has(e.type);
    const W = s.w / 2, D = s.d / 2;
    // (How far a local point is from the nearest resident's spot.)
    const spotGap = (lx: number, lz: number) => plot.spots.reduce((m, p) => Math.min(m, Math.hypot(p.x - lx, p.z - lz)), Infinity);
    const inside = (lx: number, lz: number, r: number) => Math.abs(lx) <= W - r - 0.4 && Math.abs(lz) <= D - r - 0.4;
    plot.footprints.forEach((f, k) => {
        const r = rng(hashText(`${e.id}:tripo:${k}`));
        const put = (asset: string, lx: number, lz: number, halfWidth: number, sink: number, tint?: [number, number, number], turn = r() * Math.PI * 2) => {
            const [x, , z] = at(fr, lx, 0, lz);
            const scale = halfWidth / (HALF[asset] ?? 1);
            const shade = 0.92 + 0.12 * r();
            const t = tint ? ([tint[0] * shade, tint[1] * shade, tint[2] * shade] as [number, number, number]) : undefined;
            out.push({asset, x, y: townHeight(x, z) - sink * scale, z, rotation: turn, scale, shade, cull: asset.startsWith("grass") ? 90 : 240, ...(t ? {tint: t} : {})});
        };
        if (f.what === "shelter" && e.type === "bears_wolves") {
            put("zoo-rockwork-den", f.x, f.z, f.r * 1.25, 0.1, GRANITE, -s.rot);
            return;
        }
        if (f.what !== "rockwork" || f.r < 0.7) return;
        const tint = dry ? BUFF : GRANITE;
        if (f.r < 1.5) {
            put("zoo-rockwork-boulders", f.x, f.z, f.r * 1.25, 0.2, tint);
            return;
        }
        // The kopje: as big as the spots and the plot allow, 2.6 times the footprint at most, the old size at least.
        let half = f.r * 2.6;
        while (half > f.r * 1.45 && (spotGap(f.x, f.z) < half + 0.6 || !inside(f.x, f.z, half))) half -= 0.25;
        put("zoo-rockwork-boulders", f.x, f.z, half, 0.18, tint);
        // Two flanking boulder groups and one stacked on the main one's shoulder.
        for (let j = 0; j < 2; j++) {
            const a = r() * Math.PI * 2;
            const lx = f.x + Math.cos(a) * half * 0.85, lz = f.z + Math.sin(a) * half * 0.85;
            const h = half * (0.45 + 0.15 * r());
            if (inside(lx, lz, h) && spotGap(lx, lz) >= h + 0.4) put("zoo-rockwork-boulders", lx, lz, h, 0.25, tint);
        }
        {
            const a = r() * Math.PI * 2;
            const [x, , z] = at(fr, f.x + Math.cos(a) * half * 0.25, 0, f.z + Math.sin(a) * half * 0.25);
            const scale = (half * 0.42) / HALF["zoo-rockwork-boulders"];
            out.push({asset: "zoo-rockwork-boulders", x, y: townHeight(x, z) + (half / HALF["zoo-rockwork-boulders"]) * 2.5 * 0.62, z, rotation: r() * 6.28, scale, shade: 0.96, cull: 240, ...(tint ? {tint} : {})});
        }
        // The skirt: scree and dry grass round its foot.
        for (let j = 0; j < 14; j++) {
            const a = (j / 14) * Math.PI * 2 + r() * 0.4;
            const d = half * (1.0 + 0.35 * r());
            const lx = f.x + Math.cos(a) * d, lz = f.z + Math.sin(a) * d;
            if (!inside(lx, lz, 0.3) || spotGap(lx, lz) < 0.9) continue;
            if (j % 2) put("zoo-rockwork-boulders", lx, lz, 0.25 + 0.3 * r(), 0.3, tint);
            else put(dry ? (r() < 0.5 ? "grass-dry-a" : "grass-dry-b") : r() < 0.5 ? "grass-meadow-a" : "grass-broad-a", lx, lz, 0.5 + 0.4 * r(), 0);
        }
        // A shade tree beside it, toward the plot's middle.
        const l = Math.hypot(f.x, f.z) || 1;
        const tx = f.x - (f.x / l) * (half + 3.5), tz = f.z - (f.z / l) * (half + 3.5);
        if (inside(tx, tz, 1) && spotGap(tx, tz) >= 1.6) put(dry ? "acacia-b" : "oak-b", tx, tz, HALF_TREE[dry ? "acacia-b" : "oak-b"] * (0.85 + 0.25 * r()), 0);
    });
    return out;
}

/** Grass by habitat (the asset library's tussocks), a clump every 3 m² or so of open ground. */
const GRASS: Partial<Record<string, string[]>> = {
    savanna_paddocks: ["grass-dry-a", "grass-dry-b", "grass-dry-a", "grass-meadow-b"],
    big_cats: ["grass-dry-a", "grass-dry-b"],
    small_mammals: ["grass-dry-b", "grass-meadow-a"],
    hoofstock_paddocks: ["grass-meadow-a", "grass-meadow-b", "grass-broad-a"],
    childrens_farm: ["grass-meadow-a", "grass-lawn-a", "grass-meadow-b"],
    bears_wolves: ["grass-broad-a", "grass-broad-b", "grass-meadow-b"]
};

/**
 * WORLD-TOWN v3 (the coordinator: "grass cover matching the habitat (savanna tussock and mixed bare patches, not
 * uniform sand)"): tussocks clumped in beds over each paddock (the coordinator: "tussocks clumped, not evenly spread"),
 * clear of the residents' spots and the dressing's footprints.
 */
function zooGrass(e: ZooEnclosure, plot: Dressed): TownAssetPlacement[] {
    const kinds = GRASS[e.type];
    if (!kinds) return [];
    const s = e.slot.at;
    const fr: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    const r = rng(hashText(`${e.id}:grass`));
    const out: TownAssetPlacement[] = [];
    const W = s.w / 2 - 0.8, D = s.d / 2 - 0.8;
    // Clumps: a tussock bed every 12 m² or so, five to twelve tussocks in it, close at its heart and thinning out.
    const beds = Math.round((s.w * s.d) / 12);
    for (let b = 0; b < beds; b++) {
        const cx = (r() * 2 - 1) * W, cz = (r() * 2 - 1) * D;
        const n = 5 + Math.floor(r() * 8);
        const reach = 0.8 + r() * 1.4;
        for (let i = 0; i < n; i++) {
            const a = r() * 6.28, d = reach * Math.sqrt(r());
            const lx = cx + Math.cos(a) * d, lz = cz + Math.sin(a) * d;
            if (Math.abs(lx) > W || Math.abs(lz) > D) continue;
            if (plot.footprints.some((f) => Math.hypot(f.x - lx, f.z - lz) < f.r + 0.3)) continue;
            if (plot.spots.some((p) => Math.hypot(p.x - lx, p.z - lz) < 0.8)) continue;
            const [x, , z] = at(fr, lx, 0, lz);
            out.push({asset: kinds[Math.floor(r() * kinds.length)], x, y: townHeight(x, z), z, rotation: r() * 6.28, scale: (0.8 + 0.9 * r()) * (1 - 0.35 * (d / reach)), shade: 0.9 + 0.2 * r(), cull: 90});
        }
    }
    return out;
}

/** Each Tripo rock's half width (m, at scale 1: the larger of its half extents across). */
const HALF: Record<string, number> = {"zoo-rockwork-ledges": 2.73, "zoo-rockwork-den": 1.85, "zoo-rockwork-boulders": 1.7, "grass-dry-a": 1, "grass-dry-b": 1, "grass-meadow-a": 1, "grass-broad-a": 1};
/** A shade tree's crown half width at scale 1, near enough (the library's). */
const HALF_TREE: Record<string, number> = {"acacia-b": 1, "oak-b": 1};
