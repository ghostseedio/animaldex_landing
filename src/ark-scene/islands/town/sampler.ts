/**
 * What the behaviour schedule knows of the town (the wild island's `world-sampler.ts` interface, `ArkWorldSampler`):
 * the ground's height, water, slope and zone, the places animals go to, and what stands in the way. So the town's
 * animals live on the same schedule, the same walk grid and the same motion pass as the wild island's.
 *
 * - **Places** (attach points) from the town's own spots (`areas.ts`) and trees: lawns, yards, paddocks, runs, the
 *   park and the enclosures are grass; the wood and churchyard leaf litter; the canal's banks, the ponds and the zoo's
 *   pools water edges; ridges, ledges and tall tops posts and ledges; eaves house walls; lamp-lit walls porch lights;
 *   bins and drains burrow mouths; each tree's trunk, limbs, crown and shade. Each zoo enclosure's feeding station is a
 *   grass place too (the keepers' food is put down there).
 * - **In the way**: the buildings, the tree trunks, and the zoo's fences and nets (raised thick on the 1 m raster so
 *   the 2 m walk grid has no gap through them: an enclosure is its own room). Garden hedges, walls and fences are not
 *   (cats, foxes, rats and hedgehogs go through and over them).
 *
 * Pure in the plan and the open enclosures: the same for every viewer.
 */

import {arkWorld} from "@/ark-scene/world";
import {domeBoardwalkTop} from "@/ark-scene/islands/town/dome-boardwalk";
import {DOME, domePerches} from "@/ark-scene/islands/town/dome";
import type {ArkZone} from "@/ark-scene/types";
import type {ArkWorldSampler, AttachPoint, AttachTag} from "@/ark-scene/world-sampler";
import type {ColliderSet} from "@/ark-scene/collide/colliders";
import {inBox, inPoly, polyEdgeDistance, polylineDistance, type Box, type Poly} from "@/ark-scene/islands/town/geom";
import {sampleTownGround, townBuildingFloor, townHeight, type TownSurface} from "@/ark-scene/islands/town/ground";
import {TOWN_HALF, townPlan} from "@/ark-scene/islands/town/plan";
import {townAreas, zooLayout, zooSpotsFor, type SpotWhere, type TownSpot} from "@/ark-scene/islands/town/areas";
import {townObstacles} from "@/ark-scene/islands/town/obstacles";
import {townTreePerches, townTrees} from "@/ark-scene/islands/town/trees";
import {townWaterSurface} from "@/ark-scene/islands/town/drawn-ground";
import {homeSiteFootprints, inTownSolid} from "@/ark-scene/islands/town/tanks";
import {corners, local} from "@/ark-scene/islands/town/geom";
import {ZOO_TYPES} from "@/ark-scene/islands/town/zoo-types";
import {townHouseholds} from "@/ark-scene/islands/town/areas";
import {WALL_FACE} from "@/ark-scene/wall-climb";
import {placedTrunk} from "@/ark-scene/tree-climb";
import {deadwoodPlaces, leafPatchPlaces, townDeadwood} from "@/ark-scene/islands/town/deadwood";
import {buildingDrawn, buildingWallFaces, faceCovered, type WallFace} from "@/ark-scene/islands/town/wall-faces";
import {onDoorWay} from "@/ark-scene/islands/town/doors";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";

/** Lane TB: spots on raised things (roofs, eaves, ledges, a balcony, a lamp-lit wall); every other spot is on the ground. */
const RAISED_WHERE = new Set<SpotWhere>(["roof", "eave", "ledge", "tall", "belfry", "balcony", "window", "lamp_wall"]);

const RASTER = 1;
const BUCKET = 12;

const TAGS_BY_WHERE: Partial<Record<SpotWhere, AttachTag[]>> = {
    lawn: ["grass"],
    yard: ["grass"],
    courtyard: ["grass", "shade"],
    paddock: ["grass"],
    farmyard: ["grass"],
    run: ["grass"],
    garden: ["grass", "flower"],
    park: ["grass"],
    allotment: ["grass", "worm_hole"],
    churchyard: ["grass", "leaf_litter"],
    wood: ["leaf_litter", "shade"],
    wild_corner: ["grass", "leaf_litter"],
    // p2 (town2): the ground at a log's foot and in a nettle patch; the log's and patch's own places are added from `deadwood.ts`.
    deadwood: ["leaf_litter", "shade"],
    leaves: ["leaf_litter"],
    hedgerow: ["grass", "shade"],
    field_margin: ["grass", "flower"],
    canal: ["water_edge", "reeds"],
    millpond: ["water_edge", "reeds"],
    farm_pond: ["water_edge", "reeds"],
    beach: ["grass"],
    roof: ["post"],
    eave: ["house_wall"],
    ledge: ["cliff_ledge", "post"],
    tall: ["cliff_ledge", "post"],
    belfry: ["cliff_ledge", "tree_hollow"],
    bin: ["burrow_entrance"],
    drain: ["burrow_entrance", "worm_hole"],
    quay: ["rock_top", "post"],
    square: ["grass"],
    lamp_wall: ["porch_light", "house_wall"],
    enclosure: ["grass"],
    pool: ["water_edge", "pond_surface"],
    balcony: ["post"]
};

const SIZE_BY_TAG: Partial<Record<AttachTag, [number, number]>> = {
    grass: [0.02, 8],
    leaf_litter: [0.005, 1.2],
    shade: [0.05, 6],
    flower: [0.005, 0.12],
    worm_hole: [0.005, 0.4],
    water_edge: [0.05, 6],
    reeds: [0.02, 1.5],
    pond_surface: [0.01, 1.5],
    post: [0.05, 1.2],
    cliff_ledge: [0.05, 1.2],
    house_wall: [0.005, 0.35],
    porch_light: [0.005, 0.3],
    burrow_entrance: [0.03, 0.5],
    rock_top: [0.05, 1.5],
    tree_hollow: [0.02, 0.6],
    branch: [0.02, 1.4],
    bark: [0.005, 0.8],
    leaf: [0.003, 0.3]
};
/** A dome snag's broken top (0.27 to 0.37 m across as drawn, `render/zoo-habitat.ts`): bodies from 2 cm to 0.3 m long. */
const SNAG_TOP_SIZE: readonly [number, number] = [0.02, 0.3];

const ZONE_BY_SURFACE: Record<TownSurface, ArkZone> = {
    sea: "open_ocean",
    sand: "seashore",
    shore: "seashore",
    grass: "farm_garden",
    lawn: "farm_garden",
    park: "farm_garden",
    meadow: "grassland",
    wood: "woodland",
    field: "grassland",
    orchard: "farm_garden",
    paddock: "grassland",
    farmyard: "farm_garden",
    zoo: "farm_garden",
    allotment: "farm_garden",
    churchyard: "farm_garden",
    square: "farm_garden",
    bank: "river_lake",
    water: "river_lake",
    savanna: "grassland",
    desert: "desert",
    mud: "wetland"
};

/** How far over a roof (or a tower's top) a flight keeps, and how far round its walls that holds (m). */
const ROOF_CLEAR = 0.3;
const ROOF_REACH = 0.15;

/**
 * The town's roofs as a flight's floor (lane town birds, `ArkWorldSampler.flightFloor`): over a building's footprint
 * (and ROOF_REACH round it) its roof's top (its drawn floor, `townBuildingFloor`, and its height), and over a tower or
 * a chimney (`Building.tall`) its top, ROOF_CLEAR higher; elsewhere -Infinity (the ground's own height rules). Before,
 * the town had none: a sparrow's 1.6 m cruise and a gull's 6 m flew through the houses in their way (1,256 daytime
 * flight samples inside a building on the real town; the colliders scraped all but 20 along a wall). In the town's own
 * frame, bucketed by BUCKET m, made once.
 */
let roofs: {buckets: Map<number, Array<{box: Box; top: number}>>} | null = null;
function townRoofTop(x: number, z: number): number {
    if (!roofs) {
        const buckets = new Map<number, Array<{box: Box; top: number}>>();
        const put = (box: Box, top: number) => {
            const r = Math.hypot(box.w, box.d) / 2 + ROOF_REACH;
            for (let i = Math.floor((box.x - r + 1000) / BUCKET); i <= Math.floor((box.x + r + 1000) / BUCKET); i++) {
                for (let j = Math.floor((box.z - r + 1000) / BUCKET); j <= Math.floor((box.z + r + 1000) / BUCKET); j++) {
                    const key = i * 4096 + j;
                    const list = buckets.get(key) ?? [];
                    if (!list.length) buckets.set(key, list);
                    list.push({box, top});
                }
            }
        };
        for (const b of townPlan().buildings) {
            const floor = townBuildingFloor(b.at);
            put(b.at, floor + b.top + ROOF_CLEAR);
            // (A tower or a chimney over the roof: the church's tower is 7.4 m across, a chimney 2.5 m.)
            if (b.tall) {
                const side = b.kind === "church" ? 7.4 : 2.5;
                put({x: b.tall.x, z: b.tall.z, w: side, d: side, rot: b.at.rot}, floor + b.tall.y + ROOF_CLEAR);
            }
        }
        roofs = {buckets};
    }
    let top = -Infinity;
    for (const r of roofs.buckets.get(Math.floor((x + 1000) / BUCKET) * 4096 + Math.floor((z + 1000) / BUCKET)) ?? []) {
        if (r.top > top && inBox(r.box, x, z, ROOF_REACH)) top = r.top;
    }
    return top;
}

export type TownSampler = ArkWorldSampler & {
    readonly half: number;
    readonly centre: {x: number; z: number};
    /**
     * Lane CLIMB: the drawn top of the building at a world point (its roof's surface, as drawn: `roof-perch.ts`), or null
     * where no building is. A steered gecko walks over it (`ark-practice/cling.ts`).
     */
    readonly climbTop?: (x: number, z: number) => number | null;
};

/**
 * The town's behaviour world for these open enclosures (the snapshot's names, or the launch set), in the world frame:
 * the town's local frame moved to `origin` (decision 141: one world, the town across the strait). (0, 0): its own frame.
 */
export type TownSamplerData = {solid: Uint8Array; points: AttachPoint[]};

/** TOWN-FILM: a world nobody lives a day in (`film.ts`: every animal is a puppet on its recorded way): no obstacle, no place. */
export function emptyTownSampler(): TownSamplerData {
    const n = Math.ceil((TOWN_HALF * 2) / RASTER);
    return {solid: new Uint8Array(n * n), points: []};
}

/** The sampler's heavy part (its obstacle raster and its places, world frame): pure, so the prebuild worker makes it (decision 153). */
export function townSamplerData(open: readonly string[], origin: {x: number; z: number} = {x: 0, z: 0}): TownSamplerData {
    const plan = townPlan();
    const half = TOWN_HALF;
    const ox = origin.x;
    const oz = origin.z;
    const n = Math.ceil((half * 2) / RASTER);
    const solid = new Uint8Array(n * n);
    const cellOf = (x: number, z: number) => {
        const i = Math.floor((x + half) / RASTER);
        const j = Math.floor((z + half) / RASTER);
        return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
    };
    // (Lane TB: `margin`: every cell within it of the footprint too, so a 1 m cell's centre test leaves no half-metre
    // strip inside a building's wall for a small animal to rest in.)
    const fillPoly = (poly: Poly, margin = 0) => {
        let x0 = Infinity;
        let z0 = Infinity;
        let x1 = -Infinity;
        let z1 = -Infinity;
        for (const p of poly) {
            x0 = Math.min(x0, p.x - margin);
            z0 = Math.min(z0, p.z - margin);
            x1 = Math.max(x1, p.x + margin);
            z1 = Math.max(z1, p.z + margin);
        }
        // (Each raster cell by its own middle. Lane kestrel: the cells start at the town's half (237.6 m), not on whole
        // metres, and the old loop tested whole metres plus a half, 0.1 m into a cell that reached 0.9 m past it: strips
        // up to 0.4 m inside a wall on a building's far sides were never marked.)
        const i0 = Math.max(Math.floor((x0 + half) / RASTER), 0);
        const i1 = Math.min(Math.floor((x1 + half) / RASTER), n - 1);
        const j0 = Math.max(Math.floor((z0 + half) / RASTER), 0);
        const j1 = Math.min(Math.floor((z1 + half) / RASTER), n - 1);
        for (let i = i0; i <= i1; i++) {
            const x = -half + (i + 0.5) * RASTER;
            for (let j = j0; j <= j1; j++) {
                const z = -half + (j + 0.5) * RASTER;
                if (!inPoly(poly, x, z) && !(margin > 0 && polyEdgeDistance(poly, x, z) < margin)) continue;
                solid[j * n + i] = 1;
            }
        }
    };
    const fillLine = (line: Poly, width: number) => {
        for (let s = 1; s < line.length; s++) {
            const a = line[s - 1];
            const b = line[s];
            const length = Math.hypot(b.x - a.x, b.z - a.z);
            const steps = Math.max(1, Math.ceil(length / 0.4));
            for (let t = 0; t <= steps; t++) {
                const x = a.x + ((b.x - a.x) * t) / steps;
                const z = a.z + ((b.z - a.z) * t) / steps;
                for (let dx = -width / 2; dx <= width / 2; dx += 0.5) {
                    for (let dz = -width / 2; dz <= width / 2; dz += 0.5) {
                        const k = cellOf(x + dx, z + dz);
                        if (k >= 0) solid[k] = 1;
                    }
                }
            }
        }
    };
    const fillDisc = (x: number, z: number, r: number) => {
        for (let dx = -r; dx <= r; dx += 0.5) {
            for (let dz = -r; dz <= r; dz += 0.5) {
                if (dx * dx + dz * dz > r * r) continue;
                const k = cellOf(x + dx, z + dz);
                if (k >= 0) solid[k] = 1;
            }
        }
    };
    for (const o of townObstacles(plan, open)) {
        if (o.kind === "building" || o.kind === "prop") fillPoly(o.poly, 0.5);
        else if (o.kind === "tree") fillDisc(o.x, o.z, Math.max(o.r, 0.25));
        // (A zoo fence or net 2.5 m thick on the raster: the walk grid's 2 m cells have no way through it.)
        else if (o.kind === "barrier" && o.hard) fillLine(o.line, 2.5);
    }
    // (Lane TB: the garden rooms and the raised garden ponds stand in the way too: nobody walks through their glass.)
    // (Lane SURFACES 12-04, world v3: they are drawn only where a household keeps pets in them (`render/pet-homes.ts`),
    // 244 of them invisible walls in the back gardens; the walkers' cells read this raster, so they are not in it. The
    // page keeps its walkers out of the ones it draws (`drawn-homes.ts`); the scene's colliders keep its acts out of all.)
    if (arkWorld() !== "v3") for (const b of homeSiteFootprints(townHouseholds(plan), plan)) fillPoly(corners(b), 0.5);

    // The places.
    const points: AttachPoint[] = [];
    // (Places are made in the town's own frame and stored in the world's.)
    const add = (tag: AttachTag, id: string, x: number, y: number, z: number, nx = 0, ny = 1, nz = 0, yaw = 0, sized?: readonly [number, number]) => {
        const size = sized ?? SIZE_BY_TAG[tag] ?? [0.02, 4];
        points.push({id, tag, x: x + ox, y, z: z + oz, nx, ny, nz, yaw, size: [size[0], size[1]], zone: localZone(x, z)});
    };
    const localZone = (x: number, z: number): ArkZone => {
        const g = sampleTownGround(x, z);
        return g.height < 0 ? "open_ocean" : ZONE_BY_SURFACE[g.surface] ?? "farm_garden";
    };
    // Lane CLIMB: every building's drawn walls, a sparse grid of places on the face for the wall climbers (`wall-faces.ts`;
    // the owner, 2026-12-01: "common wall geckos should often be on walls not the ground"). Climbers' only (WALL_FACE).
    const faceBy = new Map<string, {cover: number[]; faces: WallFace[]}>();
    for (const b of plan.buildings) {
        const floor = townBuildingFloor(b.at);
        const drawn = buildingDrawn(b);
        const faces = buildingWallFaces(b, drawn.solid, (x, z, y) => !inTownSolid(x, z, 0) && !(y < floor + 2.4 && onDoorWay(x, z, 0.2, plan)), drawn.cover);
        faceBy.set(b.id, {cover: drawn.cover, faces});
        for (const f of faces) add("house_wall", `town:face:${b.id}:${f.side}:${f.k}:house_wall${WALL_FACE}`, f.x, f.y, f.z, f.nx, 0, f.nz, f.side * 1.5708 + f.k);
    }
    // (Lane CLIMB: a lamp-lit wall's or an eave's place on the face, where a window's lintel, frame or sill is drawn over
    // it, moves to the nearest clear place on the same wall within 3 m: a gecko there was drawn inside the trim.)
    const clearWall = (building: string, w: {x: number; y: number; z: number; nx: number; nz: number}): {x: number; y: number; z: number; nx: number; nz: number} => {
        const by = faceBy.get(building);
        if (!by || !faceCovered(by.cover, w.x, w.y, w.z, w.nx, w.nz)) return w;
        let best: WallFace | null = null;
        let near = 3;
        for (const f of by.faces) {
            if (f.nx * w.nx + f.nz * w.nz < 0.99) continue;
            const d = Math.hypot(f.x - w.x, f.y - w.y, f.z - w.z);
            if (d < near) (best = f), (near = d);
        }
        return best ? {x: best.x, y: best.y, z: best.z, nx: best.nx, nz: best.nz} : w;
    };
    const spots: TownSpot[] = [...townAreas().spots.filter((s) => s.area !== "zoo"), ...zooSpotsFor(open)];
    spots.forEach((s, i) => {
        const tags = TAGS_BY_WHERE[s.where];
        if (!tags) return;
        // (Lane TB: a place on the ground never in a building's footprint, a garden room's or a pond's: some gardens and
        // bins lie under a block of flats; an animal going there rested inside its walls.)
        if (!RAISED_WHERE.has(s.where) && s.area !== "zoo" && inTownSolid(s.x, s.z, 0.3)) return;
        const yaw = ((i * 2654435761) >>> 0) % 6283 / 1000;
        // (A place on the ground is on it, or on the water's surface over it: a drain's mouth, a bank's edge, never under them.)
        const g = townHeight(s.x, s.z);
        const water = townWaterSurface(s.x, s.z);
        const y = RAISED_WHERE.has(s.where) || s.area === "zoo" ? s.y : water !== null && g < water ? water : Math.max(s.y, g);
        // (3.3 fix (wall): a lamp-lit wall's places, its house wall and its light, are on the wall's face with the wall's
        // normal out of it: the schedule climbs the wall to them and the scene draws the body there belly to the wall, not
        // upright as on flat ground. An eave keeps its place on the roof (the birds'), and has a second on the wall's face
        // under it (WALL_FACE: the climbers'). Every other place as before, up.)
        const onWall = s.wall && s.where === "lamp_wall" ? clearWall(s.place, s.wall) : null;
        for (const tag of tags) {
            if (onWall && (tag === "house_wall" || tag === "porch_light")) add(tag, `town:${s.where}:${i}:${tag}`, onWall.x, onWall.y, onWall.z, onWall.nx, 0, onWall.nz, yaw);
            else add(tag, `town:${s.where}:${i}:${tag}`, s.x, y, s.z, 0, 1, 0, yaw);
        }
        const eaveFace = s.wall && s.where === "eave" ? clearWall(s.place, s.wall) : null;
        if (eaveFace) add("house_wall", `town:${s.where}:${i}:house_wall${WALL_FACE}`, eaveFace.x, eaveFace.y, eaveFace.z, eaveFace.nx, 0, eaveFace.nz, yaw);
    });
    for (const e of zooLayout(open).enclosures) {
        if (e.shared) continue;
        add("grass", `town:feed:${e.id}`, e.feeding.x, townHeight(e.feeding.x, e.feeding.z), e.feeding.z);
        e.enrichment.forEach((r, k) => add(r.what === "logs" ? "log_top" : "grass", `town:enrich:${e.id}:${k}`, r.at.x, townHeight(r.at.x, r.at.z) + (r.what === "logs" ? 0.5 : 0), r.at.z));
    }
    // p5 (zoospace): the free-flight dome's perches (`dome.ts`: the snags' limbs and tops, the cliff's nest ledges, the
    // feeding trays), at their drawn heights over its floor: its birds' places off the ground, to the canopy's height.
    if (zooLayout(open).enclosures.some((e) => e.slot.annex === "dome")) {
        const floor = townHeight(DOME.x, DOME.z);
        // (Lane SURFACES, resume14 item 3: a snag's broken top is 0.27 to 0.37 m across: no body over 0.3 m long on it. A
        // great white pelican, a golden pheasant, a kookaburra and a cockatoo asleep on one overhung it; they take the
        // snags' limbs and the trees.)
        for (const p of domePerches()) add(p.kind === "ledge" ? "rock_top" : "branch", `town:dome:${p.id}`, p.x, floor + p.y, p.z, 0, 1, 0, 0, p.id.endsWith(":top") ? SNAG_TOP_SIZE : undefined);
    }
    // p2 (town2): on the dead wood (a log's top and bark, the litter and shade at its foot; a stump's top and side) and
    // on the nettle patches' tops (leaf).
    const dead = townDeadwood(plan);
    dead.items.forEach((item) => deadwoodPlaces(item).forEach((p, k) => add(p.tag, `town:deadwood:${item.id}:${k}`, p.x, p.y, p.z, p.nx, p.ny, p.nz, p.yaw)));
    dead.patches.forEach((patch) => leafPatchPlaces(patch).forEach((p, k) => add(p.tag, `town:leaves:${patch.id}:${k}`, p.x, p.y, p.z, p.nx, p.ny, p.nz, p.yaw)));
    // Each tree's places on the drawn tree itself (its asset's bark, branch tops and leaves: `trees.ts`, lane GC), and its shade.
    townTrees(plan).forEach((t, i) => {
        if (t.low) return;
        // (Its shade on the ground beside it: never in a building's footprint, a garden room's or a pond's; lane TB.)
        if (!inTownSolid(t.x + 1.2, t.z + 0.6, 0.3)) add("shade", `town:tree:${i}:shade`, t.x + 1.2, townHeight(t.x + 1.2, t.z + 0.6), t.z + 0.6);
        let limb = 0;
        for (const p of townTreePerches(t)) add(p.tag, p.tag === "branch" ? `town:tree:${i}:limb${limb++}` : `town:tree:${i}:${p.tag}`, p.x, p.y, p.z, p.nx, p.ny, p.nz, p.yaw);
    });
    // Lane ark-sleep (`sleep-sites.ts`): where the farms' stock, the garden pets and the zoo's paddock animals sleep, in
    // the lee of their shelter: before a field shelter's open front, a pig ark's mouth, along a stable or a barn, by a
    // home's back wall, before a zoo paddock's keepers' shed (the way to its night quarters). Shade places, as under a
    // tree; never in a solid's footprint.
    const lee = (id: string, x: number, z: number) => {
        if (!inTownSolid(x, z, 0.3)) add("shade", id, x, townHeight(x, z), z);
    };
    for (const b of plan.buildings) {
        if (!SLEEP_SHELTERS.has(b.kind)) continue;
        const out = b.kind === "pig_ark" ? 0.7 : 1.1;
        const front = local(b.at, 0, b.at.d / 2 + out);
        lee(`town:sleep:${b.id}:front`, front.x, front.z);
        if (b.kind === "barn" || b.kind === "stable") {
            // (Along a long wall: two more, a third of the way in from each end, front and back.)
            for (const [k, lx, lz] of [[1, -b.at.w / 3, b.at.d / 2 + out], [2, b.at.w / 3, b.at.d / 2 + out], [3, -b.at.w / 3, -b.at.d / 2 - out], [4, b.at.w / 3, -b.at.d / 2 - out]] as const) {
                const p = local(b.at, lx, lz);
                lee(`town:sleep:${b.id}:${k}`, p.x, p.z);
            }
        }
    }
    // (A garden pet's bed by its home's back wall, one per household of a house or a terrace: the garden is behind it.)
    for (const b of plan.buildings) {
        if (b.kind !== "house" && b.kind !== "terrace") continue;
        const n = Math.max(b.households, 1);
        for (let k = 0; k < n; k++) {
            const p = local(b.at, -b.at.w / 2 + (b.at.w * (k + 0.5)) / n, -b.at.d / 2 - 0.9);
            lee(`town:sleep:${b.id}:back${k}`, p.x, p.z);
        }
    }
    for (const e of zooLayout(open).enclosures) {
        const form = ZOO_TYPES[e.type].form;
        if (e.shared || e.slot.safari || e.type === "penguin_seal_pools" || (form !== "paddock" && form !== "pool")) continue;
        const s = e.slot.at;
        // (Its shed as `solids.ts` places it: at the back, 1.5 m deep; its front faces into the paddock.)
        for (const [k, dx] of [[0, 0], [1, -1.6], [2, 1.6]] as const) {
            const p = local(s, s.w / 2 - 4 + dx, -s.d / 2 + 2.2 + 1.5 + 1.0);
            lee(`town:sleep:zoo:${e.id}:${k}`, p.x, p.z);
        }
    }
    return {solid, points};
}

/** The farm buildings stock sleeps by (lane ark-sleep). */
const SLEEP_SHELTERS: ReadonlySet<string> = new Set(["field_shelter", "pig_ark", "stable", "barn"]);

/**
 * The town's ground as its sampler gives it to the walk grid (`heightAt`, and `waterDepth`: the canal's, the millpond's
 * and the farm pond's water over its bed, the sea's below 0), for the walk grid's heights worked out in a worker too
 * (PERF 12-04, `nav-ground.ts`).
 */
export function townNavGround(origin: {x: number; z: number} = {x: 0, z: 0}): {half: number; centre: {x: number; z: number}; heightAt: (x: number, z: number) => number; waterDepth: (x: number, z: number) => number} {
    const ox = origin.x;
    const oz = origin.z;
    return {
        half: TOWN_HALF,
        centre: {x: ox, z: oz},
        heightAt: (x, z) => townHeight(x - ox, z - oz),
        waterDepth: (x, z) => Math.max((townWaterSurface(x - ox, z - oz) ?? 0) - townHeight(x - ox, z - oz), 0)
    };
}

/** The town's behaviour world (see the top); `data`: its raster and places worked out already (`townSamplerData`). */
export function townWorldSampler(open: readonly string[], origin: {x: number; z: number} = {x: 0, z: 0}, colliders?: ColliderSet, data?: TownSamplerData): TownSampler {
    const half = TOWN_HALF;
    const ox = origin.x;
    const oz = origin.z;
    const n = Math.ceil((half * 2) / RASTER);
    const cellOf = (x: number, z: number) => {
        const i = Math.floor((x + half) / RASTER);
        const j = Math.floor((z + half) / RASTER);
        return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
    };
    const localZone = (x: number, z: number): ArkZone => {
        const g = sampleTownGround(x, z);
        return g.height < 0 ? "open_ocean" : ZONE_BY_SURFACE[g.surface] ?? "farm_garden";
    };
    const {solid, points} = data ?? townSamplerData(open, origin);

    // By tag, in buckets for the near queries.
    const byTag = new Map<AttachTag, {all: AttachPoint[]; buckets: Map<number, AttachPoint[]>}>();
    const bucketOf = (x: number, z: number) => Math.floor((x + 1000) / BUCKET) * 4096 + Math.floor((z + 1000) / BUCKET);
    for (const p of points) {
        let entry = byTag.get(p.tag);
        if (!entry) byTag.set(p.tag, (entry = {all: [], buckets: new Map()}));
        entry.all.push(p);
        const key = bucketOf(p.x, p.z);
        let list = entry.buckets.get(key);
        if (!list) entry.buckets.set(key, (list = []));
        list.push(p);
    }
    const version = `town@${ox},${oz}:${open.join(",")}`;
    const ground = townNavGround(origin);
    // (Lane MA3: the roads' carriageways, the high streets and the roads, where the cars drive and park; a quarter metre
    // over their kerbs. Not the lanes, tracks, paths, the towpath, the quay nor the zoo's paths.)
    const roads = townPlan().streets.filter((s) => s.kind === "high" || s.kind === "road").map((s) => ({line: s.line, reach: s.width / 2 + 0.25}));
    // (Lane CLIMB: a building's drawn solid, made the first time something climbs onto it.)
    const buildingsById = new Map(townPlan().buildings.map((b) => [b.id, b]));
    const roofs = new Map<string, number[]>();
    const heights: number[] = [];
    const climbTop = (x: number, z: number): number | null => {
        let best: number | null = null;
        for (const c of colliders?.near(x, z, 0.01) ?? []) {
            if (c.kind !== "building" || !c.id.startsWith("town:")) continue;
            const b = buildingsById.get(c.id.slice(5));
            if (!b) continue;
            let pos = roofs.get(b.id);
            if (!pos) roofs.set(b.id, (pos = buildingSolid(b)));
            for (const h of surfacesAt(pos, x - ox, z - oz, heights)) if (best === null || h > best) best = h;
        }
        return best;
    };
    return {
        climbTop,
        version,
        half,
        centre: {x: ox, z: oz},
        // (L5: the walk grid's clearance and its paths exact against the town's own colliders, `colliders.ts`.)
        ...(colliders ? {colliders} : {}),
        heightAt: ground.heightAt,
        // (ZOO-FIX: the dome's boardwalk deck, walked by a steered animal.)
        walkTop: (x, z) => domeBoardwalkTop(x - ox, z - oz),
        // (ARK-CANOPY, the owner's black rat climbing beside its street tree: the trunk a climb goes up is the drawn one,
        // its asset's own bark fitted with its lean and taper, where the town places that asset; not a 0.22 m stand-in.)
        treeTrunk: (host) => {
            const m = /^town:tree:(\d+)$/.exec(host);
            const t = m ? townTrees(townPlan())[Number(m[1])] : undefined;
            return t && !t.low ? placedTrunk(t.asset, {root: {x: t.x + ox, y: t.y, z: t.z + oz}, rotation: t.rotation, scale: t.scale}) : null;
        },
        // (Lane town birds: a flight keeps over the roofs, the towers and the chimneys in its way: `townRoofTop`.)
        flightFloor: (x, z) => townRoofTop(x - ox, z - oz),
        roofTop: (x, z) => townRoofTop(x - ox, z - oz),
        // (Lane TB: the canal's, the millpond's and the farm pond's own level, held by the lock; the sea's 0 elsewhere,
        // under every bit of the town's dry land. A swimmer floats on the water that is drawn, never 1 m under it.)
        waterSurface: (x, z) => townWaterSurface(x - ox, z - oz) ?? 0,
        // (Ark ducks: and the depth of that water over its bed, which the walk grid reads for the swimmers' cells and takes
        // out of the walkable ones: a floater's pond, canal or millpond is swum, and its swim targets were the sea's, 45 m
        // off, where a penned duck stood at its rail. The sea's below 0 is as before: `surface` 0 there, `-height`.)
        waterDepth: ground.waterDepth,
        roadway: (x, z) => roads.some((road) => polylineDistance(road.line, x - ox, z - oz) <= road.reach),
        isWater: (x, z) => {
            const g = sampleTownGround(x - ox, z - oz);
            return g.surface === "water" || g.height < 0;
        },
        slope: (x, z) => {
            const d = 0.75;
            const lx = x - ox;
            const lz = z - oz;
            return Math.max(Math.abs(townHeight(lx + d, lz) - townHeight(lx - d, lz)), Math.abs(townHeight(lx, lz + d) - townHeight(lx, lz - d))) / (2 * d);
        },
        zoneAt: (x, z) => localZone(x - ox, z - oz),
        attachPoints: (tag, near) => {
            const entry = byTag.get(tag);
            if (!entry) return [];
            if (!near) return entry.all;
            const out: AttachPoint[] = [];
            const r2 = near.r * near.r;
            const i0 = Math.floor((near.x - near.r + 1000) / BUCKET);
            const i1 = Math.floor((near.x + near.r + 1000) / BUCKET);
            const j0 = Math.floor((near.z - near.r + 1000) / BUCKET);
            const j1 = Math.floor((near.z + near.r + 1000) / BUCKET);
            for (let i = i0; i <= i1; i++) {
                for (let j = j0; j <= j1; j++) {
                    for (const p of entry.buckets.get(i * 4096 + j) ?? []) if ((p.x - near.x) ** 2 + (p.z - near.z) ** 2 <= r2) out.push(p);
                }
            }
            return out;
        },
        blocked: (x, z, clearance) => {
            // (The square of `clearance` round the point, the point itself among it, sampled no further apart than the
            // raster's cells, so no cell it overlaps goes unread. Lane kestrel: the old steps (one of `max(r, 0.5)`) read
            // only the square's corner for a clearance under half a metre, never the point: the walk grid's cell middles
            // (read at 0.2 m) stood 0.3 m inside a terrace's wall walkable, and a kestrel hover-hunted on its floor.)
            const r = Math.max(clearance, 0);
            const n = r > 0 ? Math.max(2, Math.ceil((2 * r) / RASTER)) : 0;
            for (let a = 0; a <= n; a++) {
                const dx = n ? -r + (2 * r * a) / n : 0;
                for (let b = 0; b <= n; b++) {
                    const k = cellOf(x - ox + dx, z - oz + (n ? -r + (2 * r * b) / n : 0));
                    if (k >= 0 && solid[k]) return true;
                }
            }
            return false;
        }
    };
}
