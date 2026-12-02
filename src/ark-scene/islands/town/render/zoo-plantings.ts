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
import {hashText} from "@/ark-scene/islands/town/geom";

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
        if (TOWN_V3) out.push(...zooRockwork(e, plot.footprints));
        for (const p of plot.plantings) out.push({asset: p.asset, x: p.x, y: p.y, z: p.z, rotation: p.rotation, scale: p.scale, stretch: p.stretch, shade: p.shade, cull: cullFor(p.asset), ...(p.tint ? {tint: p.tint} : {})});
    }
    return out;
}

/** The paddocks whose rockwork is warm sandstone ledges (the dry ones); the rest weathered granite boulders. */
const SANDSTONE = new Set(["savanna_paddocks", "big_cats", "small_mammals", "vultures"]);

/**
 * WORLD-TOWN v3 (the coordinator: "Tripo town assets where they lift the look most: zoo rockwork and enclosure features
 * first"): over each paddock's rockwork, the Tripo rocks (`zoo-rockwork-assets.json`): stepped sandstone ledges or a
 * granite boulder group over the big kopjes and cliffs, smaller boulder groups over the scattered rocks, and the bears'
 * and wolves' den a rock cave over their shelter, its mouth to the visitors. Drawing only: they stand on the dressing's
 * own footprints, round its procedural rocks (which keep the colliders), sized to the footprint so nothing new crowds a spot.
 */
function zooRockwork(e: ZooEnclosure, footprints: readonly {x: number; z: number; r: number; what: string}[]): TownAssetPlacement[] {
    const s = e.slot.at;
    const fr: Frame = {x: s.x, y: 0, z: s.z, rot: s.rot};
    const out: TownAssetPlacement[] = [];
    const sand = SANDSTONE.has(e.type);
    footprints.forEach((f, k) => {
        const seed = hashText(`${e.id}:tripo:${k}`);
        const turn = ((seed % 1000) / 1000) * Math.PI * 2;
        const [x, , z] = at(fr, f.x, 0, f.z);
        const place = (asset: string, halfWidth: number, rotation: number, sink: number) => {
            const scale = (f.r * halfWidth) / HALF[asset];
            const shade = 0.92 + 0.12 * (((seed >>> 8) % 100) / 100);
            // (The Tripo sandstone's ochre toned to the kopjes' tan, `zoo-habitat.ts` "#9a8a72".)
            const tint: [number, number, number] | undefined = asset === "zoo-rockwork-ledges" ? [0.8 * shade, 0.9 * shade, 1.1 * shade] : undefined;
            out.push({asset, x, y: townHeight(x, z) - sink * scale, z, rotation, scale, shade, cull: 220, ...(tint ? {tint} : {})});
        };
        if (f.what === "shelter" && e.type === "bears_wolves") place("zoo-rockwork-den", 1.25, -s.rot, 0.1);
        else if (f.what === "rockwork" && f.r >= 1.5) place(sand ? "zoo-rockwork-ledges" : "zoo-rockwork-boulders", 1.45, turn, 0.15);
        else if (f.what === "rockwork" && f.r >= 0.7) place("zoo-rockwork-boulders", 1.25, turn, 0.2);
    });
    return out;
}

/** Each Tripo rock's half width (m, at scale 1: the larger of its half extents across). */
const HALF: Record<string, number> = {"zoo-rockwork-ledges": 2.73, "zoo-rockwork-den": 1.85, "zoo-rockwork-boulders": 1.7};
