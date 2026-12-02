/**
 * The Ark's islands as player control sees them (docs/ark/player-control-contract.md §1; lane PC-LIVE-TERRAIN).
 *
 * Two islands, `wild` and `town`, each in its own local frame (1 cm a unit on the wire): the wild island is world v2's
 * (`setArkWorld("v2")`, which also sets `setNoHamlet`: no hamlet on it), 528 m square round its middle; the town is
 * Part C's, 633.6 m square round its own middle (`ARK_ISLANDS`). A session lives on one island (no crossings in v2).
 *
 * The table and its helpers are pure and light (the server, the page and the wire share them). `openIsland` and
 * `islandSource` bring in the scene's own samplers for an island, its water rule and its pens on demand, through
 * dynamic imports, so nothing of the scene comes with this module (the page's practice mode: its lazy chunk).
 */

import type {CellSource, PenInfo, WaterKindCode} from "@/ark-control/terrain";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";

export const ISLAND_IDS = ["wild", "town"] as const;
export type IslandId = (typeof ISLAND_IDS)[number];

export function isIslandId(value: unknown): value is IslandId {
    return typeof value === "string" && (ISLAND_IDS as readonly string[]).includes(value);
}

export function islandIndex(id: IslandId): number {
    return ISLAND_IDS.indexOf(id);
}

export function islandFromIndex(index: number): IslandId | null {
    return ISLAND_IDS[index] ?? null;
}

export type IslandConfig = {
    id: IslandId;
    /** The terrain's half-width (m): the island fits in [-half, half] on x and z, in its own frame. */
    half: number;
    /** Metres per unit of the wire's i16 positions (1 cm covers ±327 m; 2 cm covers ±655 m). */
    unit: number;
};

/**
 * Each island's square and wire unit, as `ARK_ISLANDS` has them with world v2 (the tests hold them to it); an atlas's
 * header replaces an entry when the server loads it (`configureIsland`). 1 cm covers ±327 m: both islands fit.
 */
export const ISLANDS: Record<IslandId, IslandConfig> = {
    // World v2's wild island (`world.ts` TERRAIN_HALF with v2, decision #21's bigger island).
    wild: {id: "wild", half: 264, unit: 0.01},
    // The town (Part C, `islands/town/plan.ts` TOWN_HALF: a 12 × 12 grid of 52.8 m chunks).
    town: {id: "town", half: 316.8, unit: 0.01}
};

/** Replace an island's square from its own data (an atlas's header). */
export function configureIsland(id: IslandId, config: {half: number; unit?: number}): void {
    const unit = config.unit ?? (config.half <= 327 ? 0.01 : 0.02);
    ISLANDS[id] = {id, half: config.half, unit};
}

// MARK: The islands' own data (loaded on demand)

export type IslandOptions = {
    /**
     * The town zoo's open enclosures (`areas.ts` enclosuresIn of a snapshot's zoo animals); default its launch set. The
     * same set as the scene's, or the zoo's fences and pens differ from what viewers see.
     */
    open?: readonly string[];
    /** The code's version (the bake script's bundle hash): part of the source's version, so a code change re-bakes. */
    code?: string;
};

/**
 * Set this process up for one island the way the scene builds it and return its source (Node: the bake script and the
 * tests). The scene's samplers are process-wide (the world switch, the hamlet switch, the island's water, the installed
 * sampler), so a process opens one island:
 * - wild: world v2, chosen before the world module first loads (`globalThis.__ARK_WORLD__`, which `world.ts` reads as it
 *   loads); then `worldSampler()`.
 * - town: `setIslandWater` with the town's own water (as `islands/town/validate-animals.ts`, the scene's local-frame
 *   mirror), then `townWorldSampler(open, origin 0, townColliderSet(open, origin 0))`.
 */
export async function openIsland(id: IslandId, options: IslandOptions = {}): Promise<CellSource> {
    if (id === "wild") {
        const g = globalThis as {__ARK_WORLD__?: string};
        g.__ARK_WORLD__ ??= "v2";
        const world = await import("@/ark-scene/world");
        // (Already loaded as today's island: switched now, which warns if anything sampled it first.)
        if (!world.arkWildWorld()) world.setArkWorld("v2");
        // WORLD-LAYOUT's v3 (asked for before the world loaded): its bigger square.
        if (world.arkWorld() === "v3") configureIsland("wild", {half: (await import("@/ark-scene/islands/wild/frame")).WILD_HALF});
        const {worldSampler} = await import("@/ark-scene/world-sampler");
        return islandSource("wild", worldSampler(), options);
    }
    const open = await openSet(options.open);
    const {setIslandWater} = await import("@/ark-scene/water-level");
    const {townWaterLevel, townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    setIslandWater({level: townWaterLevel, surface: townWaterSurface});
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const sampler = townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0}));
    return islandSource("town", sampler, {...options, open});
}

/**
 * An island's source from a sampler already built for it (the page: the scene's own, `practiceSampler`), with the
 * island's water rule and pens. Sets nothing: the sampler must be that island's, in its own frame.
 * - wild: fresh where the scene draws the lake or the river (`water-level.ts` freshWaterAt ≥ 0.5), else the sea; no pens
 *   (world v2's wild island has no hamlet, farm or zoo).
 * - town: fresh where the town has its own water's surface (`townWaterSurface`: the canal, the millpond, the farm and
 *   safari ponds), else the sea (the harbour's basin is the sea's); the zoo's, the farms' and the households' pens.
 */
export async function islandSource(id: IslandId, sampler: ArkWorldSampler, options: IslandOptions = {}): Promise<CellSource> {
    const {WATER_KIND, ATLAS_FORMAT} = await import("@/ark-control/terrain");
    const half = sampler.half ?? ISLANDS[id].half;
    const code = options.code ?? "dev";
    if (id === "wild") {
        const {freshWaterAt} = await import("@/ark-scene/water-level");
        return {
            island: id,
            half,
            version: `atlas${ATLAS_FORMAT}|${id}|${code}|${sampler.version}`,
            sampler,
            waterKind: (x, z): WaterKindCode => (freshWaterAt(x, z) >= 0.5 ? WATER_KIND.FRESH : WATER_KIND.SALT),
            penAt: () => 0,
            pens: []
        };
    }
    const open = await openSet(options.open);
    const {townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    const pens = await townPens(open);
    return {
        island: id,
        half,
        version: `atlas${ATLAS_FORMAT}|${id}|${code}|${sampler.version}|open:${open.join(",")}`,
        sampler,
        waterKind: (x, z): WaterKindCode => (townWaterSurface(x, z) !== null ? WATER_KIND.FRESH : WATER_KIND.SALT),
        penAt: pens.penAt,
        pens: pens.pens
    };
}

/** The zoo's open set, in name order (the scene's `enclosuresIn` order), the launch set by default. */
async function openSet(open: readonly string[] | undefined): Promise<string[]> {
    if (open) return [...open].sort();
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    return launchEnclosures().sort();
}

type Region = {pen: number; x0: number; x1: number; z0: number; z1: number; inside: (x: number, z: number) => boolean};
/** The pens' lookup grid (m a bucket). */
const BUCKET = 8;

/**
 * The town's pens (D4; DECISIONS.md #9, #10): where its kept animals live, by the town's own data, in this order (the
 * first that holds a point is its pen):
 * - the zoo's open enclosures, one pen a plot (`zooLayout`: enclosures drawn on one plot share it), inside the fence
 *   (`mask`; the free-flight dome also inside its drum), with the fence's or net's height from the town's own barriers
 *   (`townObstacles`), roofed for an aviary, a zoo house and the dome (whose shell is its roof: `domeShell` over
 *   `domeFloor`);
 * - the farms: a farm plot whole (its paddock, run and yard are one container, `containers.ts`) and each countryside
 *   field (`RURAL_PENS`);
 * - the households: a house's or a block of flats' gardens (back and front: the flats' share one), a terrace home's
 *   quarter of the back yard, and the terrace's shared front (as `placement.ts` homePen draws them).
 */
async function townPens(open: readonly string[]): Promise<{pens: PenInfo[]; penAt: (x: number, z: number) => number}> {
    const {FARM_PEN_BASE, HOUSE_PEN_BASE} = await import("@/ark-control/terrain");
    const {zooLayout, townHouseholds} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {RURAL_PENS} = await import("@/ark-scene/islands/town/rural");
    const {corners, inBox, inPoly, sub} = await import("@/ark-scene/islands/town/geom");
    const {townObstacles} = await import("@/ark-scene/islands/town/obstacles");
    const {DOME} = await import("@/ark-scene/islands/town/dome");
    const {domeFloor} = await import("@/ark-scene/islands/town/placement");
    type Box = import("@/ark-scene/islands/town/geom").Box;
    type Poly = import("@/ark-scene/islands/town/geom").Poly;
    const plan = townPlan();
    const pens: PenInfo[] = [];
    const regions: Region[] = [];
    const polyRegion = (pen: number, poly: Poly, inside: (x: number, z: number) => boolean): Region => ({
        pen,
        x0: Math.min(...poly.map((p) => p.x)),
        x1: Math.max(...poly.map((p) => p.x)),
        z0: Math.min(...poly.map((p) => p.z)),
        z1: Math.max(...poly.map((p) => p.z)),
        inside
    });
    const boxRegion = (pen: number, b: Box) => polyRegion(pen, corners(b), (x, z) => inBox(b, x, z));

    // The zoo.
    const fences = new Map<string, number>();
    for (const o of townObstacles(plan, open)) if (o.kind === "barrier") fences.set(o.id, o.height);
    const byPlace = new Map<string, PenInfo>();
    for (const e of zooLayout(open, plan).enclosures) {
        const known = byPlace.get(e.place);
        if (known) {
            known.keys.push(e.id);
            continue;
        }
        const pen = byPlace.size + 1;
        if (pen >= FARM_PEN_BASE) throw new Error(`islands: more than ${FARM_PEN_BASE - 1} zoo plots`);
        const dome = e.slot.annex === "dome";
        const info: PenInfo = {
            pen,
            kind: "zoo",
            keys: [e.id],
            top: fences.get(`${e.slot.id}-fence`) ?? 0,
            roofed: dome || e.type === "aviaries" || e.indoor,
            ...(dome ? {cap: {x: DOME.x, z: DOME.z, r: DOME.r, drum: DOME.drum, rise: DOME.rise, floor: domeFloor()}} : {})
        };
        byPlace.set(e.place, info);
        pens.push(info);
        const mask = e.mask;
        const inside = dome ? (x: number, z: number) => inPoly(mask, x, z) && Math.hypot(x - DOME.x, z - DOME.z) <= DOME.r - 0.5 : (x: number, z: number) => inPoly(mask, x, z);
        regions.push(polyRegion(pen, mask, inside));
    }

    // The farms and the fields.
    let farm = FARM_PEN_BASE;
    for (const f of plan.farms) {
        pens.push({pen: farm, kind: "farm", keys: [f.id], top: 0, roofed: false});
        regions.push(boxRegion(farm++, f.at));
    }
    for (const field of RURAL_PENS) {
        pens.push({pen: farm, kind: "farm", keys: [field.id], top: 0, roofed: false});
        regions.push(boxRegion(farm++, field.at));
    }
    if (farm >= HOUSE_PEN_BASE) throw new Error(`islands: more than ${HOUSE_PEN_BASE - FARM_PEN_BASE} farm pens`);

    // The households, by building.
    const parcels = new Map(plan.parcels.map((p) => [p.building, p]));
    const homes = new Map<string, ReturnType<typeof townHouseholds>>();
    for (const h of townHouseholds(plan)) homes.set(h.building, [...(homes.get(h.building) ?? []), h]);
    let house = HOUSE_PEN_BASE;
    const addHouse = (keys: string[], boxes: Box[]) => {
        if (!boxes.length) return;
        pens.push({pen: house, kind: "house", keys, top: 0, roofed: false});
        for (const b of boxes) regions.push(boxRegion(house, b));
        house++;
    };
    for (const [building, list] of Array.from(homes.entries())) {
        const parcel = parcels.get(building);
        if (!parcel) continue;
        const ids = list.map((h) => h.id);
        if (list[0].kind === "terrace_home") {
            const back = parcel.back;
            if (back) for (const h of list) addHouse([h.id], [sub(back, -back.w / 2 + (back.w * (h.index + 0.5)) / 4, 0, back.w / 4, back.d)]);
            if (parcel.front) addHouse(ids, [parcel.front]);
        } else {
            addHouse(ids, [parcel.back, parcel.front].filter((b): b is Box => b !== null));
        }
    }
    if (house > 0xffff) throw new Error("islands: too many household pens");

    // A coarse grid of the regions over each bucket, in their order.
    const grid = new Map<number, Region[]>();
    const key = (i: number, j: number) => i * 4096 + j;
    for (const r of regions) {
        for (let i = Math.floor(r.x0 / BUCKET); i <= Math.floor(r.x1 / BUCKET); i++) {
            for (let j = Math.floor(r.z0 / BUCKET); j <= Math.floor(r.z1 / BUCKET); j++) {
                const k = key(i, j);
                const list = grid.get(k);
                if (list) list.push(r);
                else grid.set(k, [r]);
            }
        }
    }
    const penAt = (x: number, z: number): number => {
        const list = grid.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET)));
        if (!list) return 0;
        for (const r of list) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && r.inside(x, z)) return r.pen;
        return 0;
    };
    return {pens, penAt};
}
