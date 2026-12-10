/**
 * ARK-CONTACT (the owner, 2026-11-21: "a Ruddy Ground Dove perched on a house roof is in mid-air", beside the roof's
 * edge or gutter): an eave's perch as drawn, on the drawn roof's lower edge.
 *
 * The plan's eave perch (`areas.ts` urbanSpots) is 0.2 m out from a building's front and back walls at the eaves'
 * height, lifted onto the drawn roof there (`roof-perch.ts`). Where those walls are gable ends (every gable house's,
 * 96 of 96: its eaves run along the other walls) or a flat roof's sides (no overhang), there is no drawn roof under it:
 * the bird stood in the air beside the house (210 of the town's 300 eave perches). The plan's spots are the server's
 * too (`positions/town-reach.json`, pinned), so the plan keeps them; the scene draws a bird resting on one at its
 * drawn eave instead: the same distance out from the side walls (the eaves of a roof built the other way round), else
 * moved in from its wall until the drawn roof is under it, onto that roof. Each building's solid is built once, when a
 * bird first rests on one of its eaves, and the answers kept.
 */

import {townAreas} from "@/ark-scene/islands/town/areas";
import {local, toLocal} from "@/ark-scene/islands/town/geom";
import {townBuildingFloor} from "@/ark-scene/islands/town/ground";
import {townPlan, type Building} from "@/ark-scene/islands/town/plan";
import {buildingSolid, perchOnSurface, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {SOFFIT_GAP} from "@/ark-scene/props/nest-kinds";

type Pt3 = {x: number; y: number; z: number};

/** An eave's perch on the drawn roof (pure in the building, its solid and the planned perch). */
export function eaveOnRoof(b: Building, solid: ArrayLike<number>, s: Pt3): Pt3 {
    const onRoof = (x: number, z: number, y: number) => {
        const lifted = perchOnSurface(solid, x, y, z);
        return lifted !== y ? {x, y: lifted, z} : null;
    };
    const here = onRoof(s.x, s.z, s.y);
    if (here) return here;
    const at = toLocal(b.at, s.x, s.z);
    const side = at.z < 0 ? -1 : 1;
    const turned = local(b.at, side * (b.at.w / 2 + 0.2), 0);
    const there = onRoof(turned.x, turned.z, s.y);
    if (there) return there;
    // (In from the wall, 5 cm at a time, onto the highest drawn surface under the point up to the roof's top.)
    const top = townBuildingFloor(b.at) + b.top + 0.6;
    for (let lz = Math.abs(at.z) - 0.05; lz > 0; lz -= 0.05) {
        const p = local(b.at, at.x, side * lz);
        const heights = surfacesAt(solid, p.x, p.z).filter((h) => h <= top);
        if (heights.length) return {x: p.x, y: perchOnSurface(solid, p.x, Math.max(...heights) - 0.005, p.z), z: p.z};
    }
    return s;
}

/** The plan's eave perches by their point (cm), with their building. */
let eaves: Map<string, {spot: Pt3; building: string}> | null = null;
const solids = new Map<string, ArrayLike<number>>();
const drawn = new Map<string, Pt3>();
const keyOf = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;

/**
 * Where a body resting at (x, y, z) on a planned eave perch is drawn: that eave's drawn point (null: not on an eave
 * perch, within 2 cm across and 5 cm up or down, or one already on its drawn roof).
 */
export function drawnEave(x: number, y: number, z: number): Pt3 | null {
    if (!eaves) {
        eaves = new Map();
        for (const s of townAreas().spots) if (s.where === "eave") eaves.set(keyOf(s.x, s.z), {spot: {x: s.x, y: s.y, z: s.z}, building: s.place});
    }
    let found: {spot: Pt3; building: string} | undefined;
    const cx = Math.round(x * 100);
    const cz = Math.round(z * 100);
    for (let dx = -2; dx <= 2 && !found; dx++) for (let dz = -2; dz <= 2 && !found; dz++) found = eaves.get(`${cx + dx},${cz + dz}`);
    if (!found || Math.abs(found.spot.y - y) > 0.05) return null;
    const key = keyOf(found.spot.x, found.spot.z);
    let out = drawn.get(key);
    if (!out) {
        const b = townPlan().buildings.find((it) => it.id === found!.building);
        if (!b) return null;
        let solid = solids.get(b.id);
        if (!solid) {
            solid = buildingSolid(b);
            solids.set(b.id, solid);
        }
        out = eaveOnRoof(b, solid, found.spot);
        drawn.set(key, out);
    }
    return out.x === found.spot.x && out.y === found.spot.y && out.z === found.spot.z ? null : out;
}

/**
 * An eave nester's nest under a town building's eave (lane SURFACES, the owner 2026-12-04: a Eurasian Tree Sparrow's
 * nest drawn halfway down a house's wall while its young sat up on the roof's edge, half in the roof). The nest was put
 * on the planned eave's own wall at the plan's eave line: on a gable house that wall is a gable end, with no eave over
 * it (its eaves run along the other walls), so the nest hung on the bare wall; and where there is an overhang, its
 * underside (the soffit) is about 0.3 m under the plan's line, so the nest's top was in the overhang's slab. The young,
 * resting at their parent's eave perch, were drawn on the drawn roof's edge (`drawnEave`), metres from the nest.
 *
 * Now one place per planned eave, the nest's and its young's: the eave as drawn (the planned eave's own wall where the
 * drawn roof overhangs it, else the side wall where the eaves of a roof built the other way round run, as `eaveOnRoof`),
 * against that wall under the soffit, the nest's top a few centimetres under it, out from the wall by the nest's depth.
 * Where no roof overhangs either wall (a flat roof's flats and towers, a lean-to, the lighthouse): a gap in the wall just
 * under the roofline, on the planned eave's own wall. In the town's own frame; `y` is the nest's floor.
 */
export type EaveNest = {x: number; y: number; z: number; /** The wall's outward normal (level). */ nx: number; nz: number; /** Under a drawn overhang (else a gap in the wall). */ under: boolean; /** Its building (`plan.ts`). */ building: string};

/** Where an overhang's underside is looked for, about the plan's eave line (m): its slab is 0.3 m deep. */
const SOFFIT_BELOW = 0.45;
const SOFFIT_ABOVE = 0.9;
/** Where along the wall from the planned eave's middle a nest is tried (m). */
const ALONG = [0, 0.6, -0.6, 1.2, -1.2];

/** The planned eave spots, each with its building (the town's frame). */
function eaveSpots(): Array<{spot: Pt3; building: string}> {
    if (!eaves) {
        eaves = new Map();
        for (const s of townAreas().spots) if (s.where === "eave") eaves.set(keyOf(s.x, s.z), {spot: {x: s.x, y: s.y, z: s.z}, building: s.place});
    }
    return Array.from(eaves.values());
}

function solidOf(b: Building): ArrayLike<number> {
    let solid = solids.get(b.id);
    if (!solid) {
        solid = buildingSolid(b);
        solids.set(b.id, solid);
    }
    return solid;
}

/** The nest under one planned eave, `depth` out from the wall and `tall` high (pure in the building and its solid). */
export function eaveNestOf(b: Building, solid: ArrayLike<number>, spot: {x: number; z: number}, depth: number, tall: number, radius: number): EaveNest {
    const eavesY = townBuildingFloor(b.at) + b.eaves;
    const at = toLocal(b.at, spot.x, spot.z);
    const side = at.z < 0 ? -1 : 1;
    const c = Math.cos(b.at.rot);
    const s = Math.sin(b.at.rot);
    // (Its own wall, then the side wall: each as a point `out` from the wall's face at `along` it, and the wall's normal.)
    const walls = [
        {at: (out: number, along: number) => local(b.at, along, side * (b.at.d / 2 + out)), n: {x: -s * side, z: c * side}},
        {at: (out: number, along: number) => local(b.at, side * (b.at.w / 2 + out), along), n: {x: c * side, z: s * side}}
    ];
    for (const wall of walls) {
        // (Along the wall from the eave's middle, to the first stretch clear under the overhang: a barn's hood over its
        // loft door stands under the middle of its eave.)
        for (const along of ALONG) {
            const q = wall.at(depth, along);
            const heights = surfacesAt(solid, q.x, q.z).filter((h) => h > eavesY - SOFFIT_BELOW && h < eavesY + SOFFIT_ABOVE);
            if (!heights.length) continue;
            const middle = Math.min(...heights);
            // (The overhang over it from the wall out to its middle, a radius each way along the wall (a short overhang, a
            // block of flats' roof slab, leaves its outer rim showing, as a real one under eaves). Its underside slopes
            // down outward, so the nest's top goes under its lowest over all of the nest where it reaches.)
            const footprint: Array<{x: number; z: number; inner: boolean}> = [];
            // (From the wall's face and 1.3 radii along it each way: a cavity's slot is in it, `props/nest-kinds.ts` eaveEntrance.)
            for (let out = 0.005; out < depth + radius + 0.005; out += 0.02) for (const side of [-radius * 1.3, 0, radius * 1.3]) footprint.push({...wall.at(out, along + side), inner: out < depth + 0.025});
            let soffit = middle;
            let covered = true;
            for (const p of footprint) {
                const under = surfacesAt(solid, p.x, p.z).filter((h) => Math.abs(h - middle) < 0.25);
                if (!under.length) {
                    if (p.inner) covered = false;
                    continue;
                }
                soffit = Math.min(soffit, ...under);
            }
            if (!covered) continue;
            const floor = soffit - SOFFIT_GAP - tall;
            // (Nothing drawn between its floor and the soffit over it.)
            if (footprint.some((p) => surfacesAt(solid, p.x, p.z).some((h) => h > floor - 0.005 && h < soffit - 0.001))) continue;
            return {x: q.x, y: floor, z: q.z, nx: wall.n.x, nz: wall.n.z, under: true, building: b.id};
        }
    }
    const q = walls[0].at(depth, 0);
    // (No overhang: a gap in its own wall under the roofline, under the lowest drawn surface over the wall's top there.)
    const over = surfacesAt(solid, q.x, q.z).filter((h) => h > eavesY - SOFFIT_BELOW);
    const top = Math.min(eavesY - SOFFIT_BELOW + 0.1, over.length ? Math.min(...over) - SOFFIT_GAP : Infinity);
    return {x: q.x, y: top - tall, z: q.z, nx: walls[0].n.x, nz: walls[0].n.z, under: false, building: b.id};
}

/**
 * The nest under the planned eave nearest (x, z) within `reach` (m, the town's frame), or null: none in reach. `keep`:
 * which spots may be used (in a kept bird's keep box).
 */
export function eaveNestNear(x: number, z: number, reach: number, depth: number, tall: number, radius: number, keep: (p: {x: number; z: number}) => boolean = () => true): EaveNest | null {
    let best: {spot: Pt3; building: string} | null = null;
    let near = reach;
    for (const e of eaveSpots()) {
        const d = Math.hypot(e.spot.x - x, e.spot.z - z);
        if (d <= near && keep(e.spot)) {
            near = d;
            best = e;
        }
    }
    if (!best) return null;
    const b = townPlan().buildings.find((it) => it.id === best!.building);
    return b ? eaveNestOf(b, solidOf(b), best.spot, depth, tall, radius) : null;
}

/**
 * The nest under the planned eave a body rests on at (x, y, z) (as `drawnEave` finds it: within 2 cm across, 5 cm up or
 * down), or null: not on one. A young eave nester resting at its parent's eave is drawn in it.
 */
export function eaveNestAt(x: number, y: number, z: number, depth: number, tall: number, radius: number): EaveNest | null {
    eaveSpots();
    let found: {spot: Pt3; building: string} | undefined;
    const cx = Math.round(x * 100);
    const cz = Math.round(z * 100);
    for (let dx = -2; dx <= 2 && !found; dx++) for (let dz = -2; dz <= 2 && !found; dz++) found = eaves!.get(`${cx + dx},${cz + dz}`);
    if (!found || Math.abs(found.spot.y - y) > 0.05) return null;
    const b = townPlan().buildings.find((it) => it.id === found!.building);
    return b ? eaveNestOf(b, solidOf(b), found.spot, depth, tall, radius) : null;
}

/**
 * A ledge nester's nest on a town building's ledge or tower top (`areas.ts` spots `ledge` and `tall`; lane SURFACES
 * 12-04, the audit of the town's broods on buildings): the plan's height is not the drawn one, and 21 of its 28 such
 * places stood off any drawn surface (a block of flats' ledge 0.44 m over its drawn roof, the town hall's 0.8 m, the
 * safari tower's inside its roof). On the highest drawn surface under the planned point that is under all of the nest,
 * with nothing drawn through it, from 2 m under the point to 0.6 m over it (the belfry's on its floor); null: none
 * (`brood-sites.ts` uses another place: the church spire's top is inside the spire). The
 * town's own frame. `index`: the spot's index in `townAreas().spots` (the attach point's id).
 */
export function ledgeNestOn(index: number, x: number, y: number, z: number, tall: number, radius: number): Pt3 | null {
    const spot = townAreas().spots[index];
    if (!spot || (spot.where !== "ledge" && spot.where !== "tall" && spot.where !== "belfry")) return null;
    const b = townPlan().buildings.find((it) => it.id === spot.place);
    if (!b) return null;
    const solid = solidOf(b);
    const footprint = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]].map(([dx, dz]) => ({x: x + dx, z: z + dz}));
    const heights = surfacesAt(solid, x, z).filter((h) => h > y - 2 && h < y + 0.6).sort((a, c) => c - a);
    for (const h of heights) {
        const holds = footprint.every((p) => surfacesAt(solid, p.x, p.z).some((s) => Math.abs(s - h) < 0.05));
        const clear = footprint.every((p) => !surfacesAt(solid, p.x, p.z).some((s) => s > h + 0.005 && s < h + tall));
        if (holds && clear) return {x, y: h, z};
    }
    return null;
}
