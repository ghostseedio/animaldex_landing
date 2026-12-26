/**
 * Where the town island's animals can be (brief: "placement areas"; islands plan §3–§5, §7.1): pure spots and areas
 * from the plan, for placement, the server's slot atlas (encounter hunting) and player control.
 *
 * - **House** (pets; protected, D11): every household's outdoor spots (a house's garden 6, a terrace home's yard 2, a
 *   flat's balcony 1 and its block's courtyard 8) and indoor spots (by the windows, for tanks and cages).
 * - **Farm** (livestock; protected): each farm's paddock, yard and run spots (the D10 template).
 * - **Garden and countryside wildlife**: gardens, the park, allotments, the churchyard, the wood and wild corner,
 *   hedgerows and field margins, the canal, the millpond and the farm pond.
 * - **Urban wildlife**: rooftops and ridges, eaves, ledges, tall buildings' tops (peregrines: the church tower, the
 *   mill chimney, the lighthouse, the town hall's cupola), the belfry (bats), bins and drains (rats), the quay and the
 *   harbour wall (gulls), the square (pigeons), lamp-lit walls (house geckos).
 * - **Zoo**: each enclosure's mask (hard bounds), capacity, pool, house, feeding station and enrichment spots.
 *
 * Nothing here depends on who lives in the town: the town is complete from launch, so a spot never moves.
 */

// 3.3 fix: perches on the drawn roofs.
import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import {S} from "@/ark-scene/islands/town/spread";
import {buildingSolid, perchOnSurface, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {bridgeHeight} from "@/ark-scene/islands/town/canal-bridges";
import {corners, ellipse, hashText, hashTextOn, hashTextPrefix, inBox, inPoly, local, polylineAt, polylineLength, polylineNearest, rng, sub, toLocal, type Box, type Poly, type Pt} from "@/ark-scene/islands/town/geom";
import {sampleTownGround, townBuildingFloor, townHeight} from "@/ark-scene/islands/town/ground";
import {clearForItem, houseDoorU, terraceDoorU} from "@/ark-scene/islands/town/doors";
import {deadwoodFoot, townDeadwood} from "@/ark-scene/islands/town/deadwood";
import {CANAL, CANAL_LEVEL, CANAL_WIDTH, millpondAt, townPlan, type Building, type Parcel, type TownPlan, type ZooSlot} from "@/ark-scene/islands/town/plan";
import {ZOO_ENCLOSURE_TYPES, ZOO_TYPES, type ZooEnclosureType} from "@/ark-scene/islands/town/zoo-types";
import {townChunkOf} from "@/ark-scene/islands/town/chunks";
import {inTownPiece, townPiece} from "@/ark-scene/islands/town/piece";
import {SAFARI_KOPJES, SAFARI_TERMITES, SAFARI_WATERS, safariArea, safariWaterNorm} from "@/ark-scene/islands/town/safari";
import {DOME_FEEDERS, DOME_ID, DOME_LAGOON, domeSpots} from "@/ark-scene/islands/town/dome";
import {annexBox, takenPlots, zooAnnex, zooEnclosureOf, zooHomeOf} from "@/ark-scene/islands/town/zoo-homes";
import type {CarSpot} from "@/ark-scene/islands/town/people";
import type {SpotWhere} from "@/ark-scene/islands/town/niche";
import {WALL_SKIN, wallNormal} from "@/ark-scene/wall-climb";
import {isPenguinPool, penguinSpots, PENGUIN_POOL_BOX} from "@/ark-scene/islands/town/penguin-pool";

export type TownArea = "house" | "farm" | "garden_wildlife" | "urban_wildlife" | "zoo";
export type SpotSize = "small" | "medium" | "large";

export type {SpotWhere} from "@/ark-scene/islands/town/niche";

export type TownSpot = {x: number; y: number; z: number; area: TownArea; where: SpotWhere; /** The parcel, farm, enclosure or habitat it belongs to. */ place: string; sizes: readonly SpotSize[]; protected: boolean; /** 3.3 fix (wall): its place on a wall (on the face, `WALL_SKIN` out) and the wall's outward normal there (level), the body's up (`wall-climb.ts`); an eave's is a second place beside its own. */ wall?: {x: number; y: number; z: number; nx: number; nz: number}};

/** 3.3 fix (wall): how far under the eaves' line the wall place under an eave is (m): clear of the roof's overhang slab. */
export const EAVE_BELOW = 0.4;

const SMALL: readonly SpotSize[] = ["small"];
const SMALL_MEDIUM: readonly SpotSize[] = ["small", "medium"];
const ALL: readonly SpotSize[] = ["small", "medium", "large"];

/** Outdoor spots per home type (islands plan §3.3). */
export const HOME_OUTDOOR = {house: 6, terrace_home: 2, flat_balcony: 1, courtyard: 8} as const;
/** Outdoor spots per farm (the D10 template, scaled for the farmsteads). */
export const FARM_OUTDOOR = {smallholding: {paddock: 12, yard: 6, run: 6}, farmstead: {paddock: 26, yard: 12, run: 12}} as const;

function y(x: number, z: number): number {
    return townHeight(x, z);
}

/** Spots spread over a box on a jittered grid, `count` of them, deterministic from `seed`. */
function spread(b: Box, count: number, seed: number, margin = 0.6): Pt[] {
    const out: Pt[] = [];
    if (count <= 0) return out;
    const r = rng(seed);
    const w = Math.max(b.w - margin * 2, 0.2);
    const d = Math.max(b.d - margin * 2, 0.2);
    const columns = Math.max(1, Math.round(Math.sqrt((count * w) / d)));
    const rows = Math.ceil(count / columns);
    for (let i = 0; i < count; i++) {
        const c = i % columns;
        const k = Math.floor(i / columns);
        const lx = -w / 2 + (w * (c + 0.2 + r() * 0.6)) / columns;
        const lz = -d / 2 + (d * (k + 0.2 + r() * 0.6)) / rows;
        out.push(local(b, lx, lz));
    }
    return out;
}

/** Spots inside a polygon on a jittered grid `spacing` m apart. */
function scatter(poly: Poly, spacing: number, seed: number, keep: (x: number, z: number) => boolean = () => true): Pt[] {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const p of poly) {
        x0 = Math.min(x0, p.x);
        z0 = Math.min(z0, p.z);
        x1 = Math.max(x1, p.x);
        z1 = Math.max(z1, p.z);
    }
    const r = rng(seed);
    const out: Pt[] = [];
    for (let x = x0 + spacing / 2; x < x1; x += spacing) {
        for (let z = z0 + spacing / 2; z < z1; z += spacing) {
            const px = x + (r() - 0.5) * spacing * 0.7;
            const pz = z + (r() - 0.5) * spacing * 0.7;
            if (inPoly(poly, px, pz) && keep(px, pz)) out.push({x: px, z: pz});
        }
    }
    return out;
}

// MARK: - Homes and farms

export type Household = {id: string; building: string; parcel: string; kind: "house" | "terrace_home" | "flat"; index: number};

/** The town's 360 households, in plan order (ids are stable: `<building>#<n>`). */
export function townHouseholds(plan: TownPlan = townPlan()): Household[] {
    const out: Household[] = [];
    for (const b of plan.buildings) {
        if (!b.households) continue;
        const kind = b.kind === "house" ? "house" : b.kind === "terrace" ? "terrace_home" : "flat";
        for (let i = 0; i < b.households; i++) out.push({id: `${b.id}#${i}`, building: b.id, parcel: b.parcel ?? b.id, kind, index: i});
    }
    return out;
}

/**
 * The household a pet lives with: a rendezvous hash of the animal's id over the eligible households, so a household's
 * pets never move as the town fills (D10's `plotOf`, generalised). Dogs, cats, rabbits and the like go to houses and
 * terrace homes; fish, caged birds, small reptiles and invertebrates may also go to flats (islands plan §3.3).
 */
export function householdOf(animalId: string, keptIndoors: boolean, households: Household[] = townHouseholds()): Household {
    let best: Household = households[0];
    let bestScore = -1;
    // (`hashText(`${animalId}|${h.id}`)`, the animal's part hashed once.)
    const prefix = hashTextPrefix(`${animalId}|`);
    for (const h of households) {
        if (!keptIndoors && h.kind === "flat") continue;
        const score = hashTextOn(prefix, h.id);
        if (score > bestScore) {
            bestScore = score;
            best = h;
        }
    }
    return best;
}

function homeSpots(plan: TownPlan, buildings: Map<string, Building>): TownSpot[] {
    const out: TownSpot[] = [];
    const courts = new Set<string>();
    for (const p of plan.parcels) {
        const b = buildings.get(p.building);
        if (!b) continue;
        if (p.kind === "house" && p.back) {
            for (const s of spread(p.back, HOME_OUTDOOR.house - 1, p.seed)) out.push({...s, y: y(s.x, s.z), area: "house", where: "lawn", place: `${b.id}#0`, sizes: ALL, protected: true});
            if (p.front) {
                const s = local(p.front, 0, 0);
                out.push({...s, y: y(s.x, s.z), area: "house", where: "lawn", place: `${b.id}#0`, sizes: SMALL_MEDIUM, protected: true});
            }
        } else if (p.kind === "terrace_home" && p.back) {
            for (let k = 0; k < 4; k++) {
                const yard = sub(p.back, -p.back.w / 2 + p.back.w * (k + 0.5) / 4, 0, p.back.w / 4, p.back.d);
                for (const s of spread(yard, HOME_OUTDOOR.terrace_home, p.seed + k)) out.push({...s, y: y(s.x, s.z), area: "house", where: "yard", place: `${b.id}#${k}`, sizes: SMALL_MEDIUM, protected: true});
            }
        } else if (p.kind === "flats") {
            // A balcony for each flat above the ground floor (ground-floor flats: their patio), and the courtyard.
            for (let i = 0; i < b.households; i++) {
                const floor = Math.floor(i / 2);
                const side = i % 2 ? 1 : -1;
                const s = local(b.at, (side * b.at.w) / 4, -b.at.d / 2 - 0.9);
                out.push({x: s.x, y: y(b.at.x, b.at.z) + 0.15 + floor * (b.eaves / b.floors), z: s.z, area: "house", where: "balcony", place: `${b.id}#${i}`, sizes: SMALL, protected: true});
            }
            const court = p.back;
            const key = court ? `${Math.round(court.x)},${Math.round(court.z)}` : b.id;
            if (court && !courts.has(key)) {
                courts.add(key);
                for (const s of spread(court, HOME_OUTDOOR.courtyard * Math.max(1, plan.parcels.filter((q) => q.back && Math.round(q.back.x) === Math.round(court.x) && Math.round(q.back.z) === Math.round(court.z)).length), p.seed, 1.2)) out.push({...s, y: y(s.x, s.z), area: "house", where: "courtyard", place: b.id, sizes: SMALL_MEDIUM, protected: true});
            }
        }
        // Indoors by a window: tanks, cages and baskets (one per household).
        for (let i = 0; i < b.households; i++) {
            const s = local(b.at, -b.at.w / 2 + b.at.w * ((i % 4) + 0.5) / Math.min(b.households, 4), b.at.d / 2 - 1.2);
            out.push({x: s.x, y: y(b.at.x, b.at.z) + 0.95 + Math.floor(i / 2) * (b.eaves / b.floors), z: s.z, area: "house", where: "window", place: `${b.id}#${i}`, sizes: SMALL, protected: true});
        }
    }
    return out;
}

function farmSpots(plan: TownPlan): TownSpot[] {
    const out: TownSpot[] = [];
    for (const f of plan.farms) {
        const n = FARM_OUTDOOR[f.kind];
        for (const s of spread(f.paddock, n.paddock, f.seed, 1.2)) out.push({...s, y: y(s.x, s.z), area: "farm", where: "paddock", place: f.id, sizes: ALL, protected: true});
        for (const s of spread(f.yard, n.yard, f.seed + 1)) out.push({...s, y: y(s.x, s.z), area: "farm", where: "farmyard", place: f.id, sizes: ALL, protected: true});
        if (f.run) for (const s of spread(f.run, n.run, f.seed + 2, 0.5)) out.push({...s, y: y(s.x, s.z), area: "farm", where: "run", place: f.id, sizes: SMALL, protected: true});
    }
    return out;
}

/** The farm a farm animal lives on: a rendezvous hash weighted by the farm's outdoor spots (farmsteads hold twice). */
export function farmOf(animalId: string, plan: TownPlan = townPlan()): string {
    let best = plan.farms[0]?.id ?? "";
    let bestScore = -Infinity;
    for (const f of plan.farms) {
        const weight = f.kind === "farmstead" ? 2 : 1;
        const u = (hashText(`${animalId}|${f.id}`) + 1) / 4294967297;
        const score = -weight / Math.log(u);
        if (score > bestScore) {
            bestScore = score;
            best = f.id;
        }
    }
    return best;
}

// MARK: - Town wildlife

function wildlifeSpots(plan: TownPlan): TownSpot[] {
    const out: TownSpot[] = [];
    const greenWhere: Partial<Record<string, SpotWhere>> = {park: "park", allotments: "allotment", churchyard: "churchyard", wood: "wood", wild_corner: "wild_corner", green: "garden", beach: "beach"};
    for (const g of plan.greens) {
        const where = greenWhere[g.kind];
        if (!where) continue;
        for (const s of scatter(g.poly, where === "garden" ? 4 : 5, hashText(g.id), (x, z) => sampleTownGround(x, z).surface !== "water")) out.push({...s, y: y(s.x, s.z), area: "garden_wildlife", where, place: g.id, sizes: where === "wood" || where === "park" ? ALL : SMALL_MEDIUM, protected: false});
    }
    // p2 (town2): at the foot of each fallen log and stump, and at each nettle patch beside them (`deadwood.ts`).
    const dead = townDeadwood(plan);
    for (const item of dead.items) {
        const foot = deadwoodFoot(item);
        out.push({...foot, y: y(foot.x, foot.z), area: "garden_wildlife", where: "deadwood", place: item.id, sizes: SMALL, protected: false});
    }
    for (const p of dead.patches) out.push({x: p.x, y: y(p.x, p.z), z: p.z, area: "garden_wildlife", where: "leaves", place: p.id, sizes: SMALL, protected: false});
    // Back gardens: the hedges and borders at their edges (shared with the pets, who are protected).
    for (const p of plan.parcels) {
        if (p.kind !== "house" || !p.back) continue;
        // (WORLD-TOWN, v3: the spread gardens are half as deep again (13–16 m): its spot on the side border as far from
        // the house as today's far corner (8.5 m), not 16 m out, past a wall gecko's reach of the house's walls.)
        const s = TOWN_V3 ? local(p.back, p.back.w / 2 - 0.5, p.back.d / 2 - Math.min(p.back.d - 0.6, 8.5)) : local(p.back, p.back.w / 2 - 0.5, -p.back.d / 2 + 0.6);
        out.push({...s, y: y(s.x, s.z), area: "garden_wildlife", where: "garden", place: p.id, sizes: SMALL, protected: false});
    }
    // Hedgerows and field margins.
    for (const h of plan.hedges) {
        if (h.kind !== "hedge" || !(h.id.startsWith("field") || h.id.startsWith("rural") || h.id.includes("smallholding") || h.id.includes("farmstead"))) continue;
        const length = polylineLength(h.line);
        for (let a = 3; a < length; a += 8) {
            const {point} = polylineAt(h.line, a);
            out.push({...point, y: y(point.x, point.z), area: "garden_wildlife", where: h.id.startsWith("field") ? "field_margin" : "hedgerow", place: h.id, sizes: SMALL_MEDIUM, protected: false});
        }
    }
    // The canal (both banks and the water), the millpond, the farm pond.
    const canalLength = polylineLength(CANAL);
    for (let a = 4; a < canalLength; a += 6) {
        const {point, dir} = polylineAt(CANAL, a);
        for (const side of [-1, 1]) {
            const off = side * (CANAL_WIDTH / 2 - 1.2);
            out.push({x: point.x - dir.z * off, y: CANAL_LEVEL, z: point.z + dir.x * off, area: "garden_wildlife", where: "canal", place: "canal", sizes: SMALL_MEDIUM, protected: false});
        }
    }
    for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        const r = k % 2 ? 0.55 : 1.08;
        const {x, z} = millpondAt(a, r);
        // (p2 (land): a bank spot on the bank's ground, which now stands over the water's level.)
        out.push({x, y: r > 1 ? y(x, z) : CANAL_LEVEL, z, area: "garden_wildlife", where: "millpond", place: "millpond", sizes: SMALL_MEDIUM, protected: false});
    }
    // p2 (land): the town's wetland: the open water in the middle (fish, ducks) and the reeds' shallow shelf (waders, frogs).
    for (let k = 0; k < 12; k++) {
        const a = ((k + 0.5) / 12) * Math.PI * 2;
        const r = k % 2 ? 0.9 : 0.3;
        out.push({...millpondAt(a, r), y: CANAL_LEVEL, area: "garden_wildlife", where: "millpond", place: "millpond", sizes: SMALL_MEDIUM, protected: false});
    }
    for (const w of plan.waters) {
        if (w.kind !== "farm_pond") continue;
        for (const p of w.poly.filter((_, i) => i % 3 === 0)) out.push({...p, y: y(p.x, p.z), area: "garden_wildlife", where: "farm_pond", place: w.id, sizes: SMALL_MEDIUM, protected: false});
    }
    return out;
}

/** Rooftops, eaves, ledges, tall tops, the belfry, bins, drains, the quay and the square: urban wildlife's spots. */
function urbanSpots(plan: TownPlan): TownSpot[] {
    const out: TownSpot[] = [];
    for (const b of plan.buildings) {
        // (The floor the building is drawn on, its highest ground: its roof's spots on its drawn roof, never in it.)
        const floor = townBuildingFloor(b.at);
        // (p5 (rural): nor a pig ark's half-barrel or a mobile hen house: low shelters, as a coop is; a bird's roof spot on
        // the curve of a pig ark stood inside it.)
        if (b.kind === "coop" || b.kind === "stable" || b.kind === "pig_ark" || b.kind === "hen_house") continue;
        const first = out.length;
        // The ridge (or a flat roof's middle), and the eaves front and back.
        const ridge = local(b.at, 0, 0);
        out.push({...ridge, y: floor + b.top, z: ridge.z, area: "urban_wildlife", where: b.roof === "flat" ? "ledge" : "roof", place: b.id, sizes: SMALL_MEDIUM, protected: false});
        if (b.at.w > 9) {
            for (const lx of [-b.at.w / 3, b.at.w / 3]) {
                const p = local(b.at, lx, 0);
                out.push({...p, y: floor + b.top, area: "urban_wildlife", where: "roof", place: b.id, sizes: SMALL_MEDIUM, protected: false});
            }
        }
        for (const lz of [b.at.d / 2 + 0.2, -b.at.d / 2 - 0.2]) {
            const p = local(b.at, 0, lz);
            // (3.3 fix (wall): and its place on the wall's face under the eave, the wall's normal out of it, where a gecko
            // climbs to and clings (`wall-climb.ts` WALL_FACE): the eave's own place, on the roof, stays the birds'.)
            const face = local(b.at, 0, Math.sign(lz) * (b.at.d / 2 + WALL_SKIN));
            const n = wallNormal(b.at.rot + (lz < 0 ? Math.PI : 0));
            out.push({...p, y: floor + b.eaves - 0.2, area: "urban_wildlife", where: "eave", place: b.id, sizes: SMALL, protected: false, wall: {x: face.x, y: floor + b.eaves - EAVE_BELOW, z: face.z, nx: n.x, nz: n.z}});
        }
        // (A tower, a chimney: drawn up from the building's own floor too.)
        if (b.tall) out.push({x: b.tall.x, y: floor + b.tall.y, z: b.tall.z, area: "urban_wildlife", where: "tall", place: b.id, sizes: SMALL_MEDIUM, protected: false});
        if (b.kind === "church" && b.tall) out.push({x: b.tall.x, y: floor + 18.5, z: b.tall.z, area: "urban_wildlife", where: "belfry", place: b.id, sizes: SMALL, protected: false});
        // A lamp-lit wall by the door (house geckos hunt moths there at night).
        // (3.3 fix (wall): on the wall's face, its normal out of the wall: a gecko there is drawn belly to the wall, not
        // upright on flat ground 5 cm out from it in the air. The owner, 2026-11-16; `wall-climb.ts`.)
        if (b.households > 0) {
            const p = local(b.at, -b.at.w / 4, b.at.d / 2 + WALL_SKIN);
            const n = wallNormal(b.at.rot);
            out.push({...p, y: floor + 2.4, area: "urban_wildlife", where: "lamp_wall", place: b.id, sizes: SMALL, protected: false, wall: {x: p.x, y: floor + 2.4, z: p.z, nx: n.x, nz: n.z}});
        }
        // 3.3 fix: its roof's, eaves' and ledge's perches on its drawn roof, not inside it (`roof-perch.ts`).
        const solid = buildingSolid(b);
        for (let i = first; i < out.length; i++) {
            const s = out[i];
            if (s.where === "roof" || s.where === "eave" || s.where === "ledge") s.y = perchOnSurface(solid, s.x, s.y, s.z);
        }
    }
    for (const bin of binSpots(plan)) out.push({x: bin.home.x, y: y(bin.home.x, bin.home.z), z: bin.home.z, area: "urban_wildlife", where: "bin", place: bin.id, sizes: SMALL, protected: false});
    for (const d of drainSpots(plan)) out.push({...d, y: y(d.x, d.z) - 0.3, area: "urban_wildlife", where: "drain", place: "drains", sizes: SMALL, protected: false});
    const quay = plan.streets.find((s) => s.id === "quay");
    if (quay) {
        const length = polylineLength(quay.line);
        for (let a = 2; a < length; a += 5) {
            const {point} = polylineAt(quay.line, a);
            out.push({...point, y: y(point.x, point.z), area: "urban_wildlife", where: "quay", place: "quay", sizes: SMALL_MEDIUM, protected: false});
        }
    }
    for (const s of spread(plan.square, 24, 7, 2)) out.push({...s, y: y(s.x, s.z), area: "urban_wildlife", where: "square", place: "square", sizes: SMALL_MEDIUM, protected: false});
    return out;
}

/**
 * Each home's bin: by the house (`home`) and at the kerb (`kerb`) when it is out (`people.ts` binsOut).
 * p2 (town2): each spot is the first of its candidates that stands clear of every wall, boundary, door way and bin
 * already placed (`doors.ts` clearForItem; `src/lib/ark-town-bins-bikes.test.ts` over the whole island): a semi's bin
 * goes on its free side, never into the neighbour it is joined to; a terrace's in its front garden, off its own wall.
 * A home with no clear spot keeps its bin in (none drawn).
 */
export function binSpots(plan: TownPlan = townPlan()): Array<{id: string; street: string; home: Pt; kerb: Pt; turn: number}> {
    const memo = binsMemo.get(plan);
    if (memo) return memo;
    const out: Array<{id: string; street: string; home: Pt; kerb: Pt; turn: number}> = [];
    const taken: Box[] = [];
    const pick = (cands: Pt[], rot: number): Pt | null => {
        for (const c of cands) {
            const fp: Box = {x: c.x, z: c.z, w: BIN_SIZE, d: BIN_SIZE, rot};
            if (clearForItem(fp, taken, plan)) return c;
        }
        return null;
    };
    const add = (id: string, street: string, homes: Pt[], kerbs: Pt[], rot: number, turn: number) => {
        const home = pick(homes, rot);
        if (!home) return;
        taken.push({x: home.x, z: home.z, w: BIN_SIZE, d: BIN_SIZE, rot});
        const kerb = pick(kerbs, rot);
        if (!kerb) {
            taken.pop();
            return;
        }
        taken.push({x: kerb.x, z: kerb.z, w: BIN_SIZE, d: BIN_SIZE, rot});
        out.push({id, street, home, kerb, turn});
    };
    for (const p of plan.parcels) {
        const b = plan.buildings.find((q) => q.id === p.building);
        if (!b) continue;
        if (p.kind === "house") {
            const side = p.drive ? (local(p.at, 0, 0).x < p.drive.x ? -1 : 1) : 1;
            const door = houseDoorU(b);
            const homes = [
                local(b.at, side * (b.at.w / 2 + 0.7), b.at.d / 2 - 1.2),
                local(b.at, -side * (b.at.w / 2 + 0.7), b.at.d / 2 - 1.2),
                local(b.at, side * (b.at.w / 2 + 0.7), -b.at.d / 2 + 1.2),
                local(b.at, -side * (b.at.w / 2 + 0.7), -b.at.d / 2 + 1.2),
                // In the front garden, against the wall at the end away from the door.
                local(b.at, (door > 0 ? -1 : 1) * (b.at.w / 2 - 0.6), b.at.d / 2 + 0.6)
            ];
            const kerbs = [side, -side].flatMap((s) => [local(p.at, s * (p.at.w / 2 - 1.2), p.at.d / 2 + 0.5), local(p.at, s * (p.at.w / 2 - 2.2), p.at.d / 2 + 0.5)]);
            add(`${b.id}#0`, p.street, homes, kerbs, b.at.rot, p.at.rot);
        } else if (p.kind === "terrace_home") {
            for (let k = 0; k < 4; k++) {
                const u = -b.at.w / 2 + b.at.w * (k + 0.5) / 4;
                // (By the window, on the side away from its front door and the door's path: `doors.ts`, gfx (props).)
                const away = terraceDoorU(b, k) > u ? -1 : 1;
                const homes = [0.6, 0.9].flatMap((out_) => [local(b.at, u + away * 1.3, b.at.d / 2 + out_), local(b.at, u + away * 0.8, b.at.d / 2 + out_)]);
                const kerbs = [1.3, 0.3, -0.7].map((du) => local(p.at, u + du, p.at.d / 2 + 0.5));
                add(`${b.id}#${k}`, p.street, homes, kerbs, b.at.rot, p.at.rot);
            }
        } else if (p.kind === "flats") {
            // A bin store by the block: four big bins, out together (on whichever side of the block is free).
            for (let k = 0; k < 4; k++) {
                const homes = [1, -1].flatMap((s) => [local(b.at, s * (b.at.w / 2 + 1.0), b.at.d / 2 - 1.0 - k * 1.3), local(b.at, s * (b.at.w / 2 + 1.0), -b.at.d / 2 + 1.0 + k * 1.3)]);
                const kerbs = [1, -1].flatMap((s) => [local(b.at, s * (b.at.w / 2 + 1.0 + k * 1.3), b.at.d / 2 + 2.6), local(b.at, s * (b.at.w / 2 - 1.0 - k * 1.3), b.at.d / 2 + 2.6)]);
                add(`${b.id}#bin${k}`, p.street, homes, kerbs, b.at.rot, b.at.rot + Math.PI / 2);
            }
        }
    }
    binsMemo.set(plan, out);
    return out;
}

/** A wheelie bin's footprint, with a hand's room (m): `render/instanced.ts` binGeometry is 0.62 × 0.78. */
export const BIN_SIZE = 0.85;
const binsMemo = new WeakMap<TownPlan, Array<{id: string; street: string; home: Pt; kerb: Pt; turn: number}>>();

/** Storm drains along the streets' kerbs (every ~24 m) and the canal's outfalls: the rats' way in and out. */
export function drainSpots(plan: TownPlan = townPlan()): Pt[] {
    const out: Pt[] = [];
    for (const s of plan.streets) {
        if (!(s.kind === "high" || s.kind === "road")) continue;
        const length = polylineLength(s.line);
        for (let a = 10; a < length; a += 24) {
            const {point, dir} = polylineAt(s.line, a);
            const off = s.width / 2 - 0.3;
            out.push({x: point.x - dir.z * off, z: point.z + dir.x * off});
        }
    }
    const canal = polylineLength(CANAL);
    for (let a = 20; a < canal; a += 40) {
        const {point, dir} = polylineAt(CANAL, a);
        const off = CANAL_WIDTH / 2 + 0.2;
        out.push({x: point.x - dir.z * off, z: point.z + dir.x * off});
    }
    return out;
}

/**
 * 3.3 fix: the harbour's car park, one row nose to the quay on the dry strip between Harbour Road (its pavement ends at
 * about z 93) and the quay (from z 99), east of the shed at x 25 to 30. Its rows were at z 108 and 115, inside the
 * harbour basin (z 105 to 157): the cars stood in the water by the lighthouse.
 */
export const HARBOUR_BAYS: ReadonlyArray<{x: number; z: number; turn: number}> = Array.from({length: 8}, (_, i) => ({x: S(32) + i * 2.7, z: S(101.5) - 4.5, turn: 0}));

/** Car spots: every house's drive, kerbs along the residential streets, the farms' yards, the harbour. */
export function carSpots(plan: TownPlan = townPlan()): CarSpot[] {
    const out: CarSpot[] = [];
    for (const p of plan.parcels) {
        if (!p.drive) continue;
        const s = local(p.drive, 0, 0.3);
        out.push({id: `drive:${p.id}`, kind: "drive", x: s.x, z: s.z, turn: p.drive.rot});
    }
    for (const s of plan.streets) {
        if (s.kind !== "road" && s.kind !== "high") continue;
        const length = polylineLength(s.line);
        for (let a = 12; a < length - 12; a += 6.5) {
            const {point, dir} = polylineAt(s.line, a);
            const side = Math.floor(a / 6.5) % 2 ? 1 : -1;
            const off = side * (s.width / 2 - 1.05);
            const x = point.x - dir.z * off;
            const z = point.z + dir.x * off;
            // Not on a junction, a bridge or by a drive.
            if (plan.streets.some((o) => o.id !== s.id && o.kind !== "path" && o.kind !== "zoo_path" && nearLine(o.line, x, z, o.width / 2 + o.pavement + 4))) continue;
            if (nearLine(CANAL, x, z, CANAL_WIDTH / 2 + 7)) continue;
            out.push({id: `kerb:${s.id}:${Math.round(a)}`, kind: "kerb", x, z, turn: Math.atan2(dir.x, dir.z)});
        }
    }
    for (const f of plan.farms) {
        const s = local(f.yard, f.yard.w / 4, 0);
        out.push({id: `farm:${f.id}`, kind: "farm", x: s.x, z: s.z, turn: f.at.rot + Math.PI / 2});
    }
    HARBOUR_BAYS.forEach((bay, i) => out.push({id: `harbour:${i}`, kind: "harbour", x: bay.x, z: bay.z, turn: bay.turn}));
    return out;
}

function nearLine(line: Poly, x: number, z: number, r: number): boolean {
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l = dx * dx + dz * dz;
        const t = l > 0 ? Math.min(Math.max(((x - a.x) * dx + (z - a.z) * dz) / l, 0), 1) : 0;
        if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < r) return true;
    }
    return false;
}

// MARK: - The zoo

export type ZooEnclosure = {
    /** The server's enclosure name (`<type>-<n>`, `voyage_animals.enclosure`). */
    id: string;
    /** The plot it is drawn on: its type's own slot, or a spare (`slot.id` is the enclosure's name either way). */
    slot: ZooSlot;
    place: string;
    /** Drawn in its type's last own slot with that enclosure's residents (past every slot and spare). */
    shared: boolean;
    type: ZooEnclosureType;
    /** The fence: residents stay inside (hard bounds for placement, behaviour, the walk grid and player control). */
    mask: Poly;
    capacity: number;
    /** The pool (penguins and seals, bears, otters, the primates' moat) or none. */
    pool: Poly | null;
    /** Indoors (a house): the exhibit behind the glass. */
    indoor: boolean;
    /** Where food appears at feeding time (the keepers' hatch). */
    feeding: Pt;
    enrichment: Array<{what: string; at: Pt}>;
    feedingTimes: number[];
};

export type ZooLayout = {enclosures: ZooEnclosure[]; /** Plots with nothing open on them: landscaped (plan §3.5). */ closed: Array<{id: string; at: Box}>};

/**
 * TOWN-FILM: the plots a replay's piece of the town builds (`piece.ts`; every one without a piece): a plot is drawn whole
 * into the chunk of its middle (`render/scenery.ts` enclosure), so it goes by that chunk, its solids with it.
 */
export function layoutInPiece(layout: ZooLayout): ZooLayout {
    if (!townPiece()) return layout;
    const here = (at: Box) => inTownPiece(townChunkOf(at.x, at.z));
    return {enclosures: layout.enclosures.filter((e) => here(e.slot.at)), closed: layout.closed.filter((p) => here(p.at))};
}

/** The enclosures open at launch with no snapshot: each type's first `launch` (the plan's 26). */
export function launchEnclosures(): string[] {
    return ZOO_ENCLOSURE_TYPES.flatMap((type) => Array.from({length: ZOO_TYPES[type].launch}, (_, i) => `${type}-${i + 1}`));
}

/** The open enclosures named in a snapshot's zoo animals (`enclosure`), in name order. */
export function enclosuresIn(animals: ReadonlyArray<{area?: string | null; enclosure?: string | null; model_slug?: string; scientific_name?: string | null}>): string[] {
    const names = new Set<string>();
    // p4 (safari): a resident moved to the safari opens its safari area, not the zoo enclosure it was named for. p5
    // (zoospace): one moved to a new home or spread over its type's plots opens that (`zoo-homes.ts`), unless the plot
    // under a new home is still its own type's (a resident the rule leaves there).
    const zoo = animals.filter((a) => a.area === "zoo" && a.enclosure);
    const taken = takenPlots(zoo.map((a) => (a.model_slug ? zooHomeOf({...a, model_slug: a.model_slug}) : a.enclosure) ?? ""));
    for (const a of zoo) {
        const e = a.model_slug ? zooEnclosureOf({...a, model_slug: a.model_slug}, taken) : a.enclosure;
        if (e) names.add(e);
    }
    return Array.from(names).sort();
}

export function parseEnclosure(id: string): {type: ZooEnclosureType; n: number} | null {
    // p4 (safari): a safari area takes its plan slot's own spec type.
    const area = safariArea(id);
    if (area) return {type: area.type, n: 1};
    // p5 (zoospace): the free-flight dome is an aviary; a new home takes its own spec type.
    if (id === DOME_ID) return {type: "aviaries", n: 1};
    const annex = zooAnnex(id);
    if (annex) return {type: annex.type, n: 1};
    const match = /^([a-z_]+)-([0-9]{1,3})$/.exec(id);
    if (!match || !(ZOO_ENCLOSURE_TYPES as readonly string[]).includes(match[1])) return null;
    return {type: match[1] as ZooEnclosureType, n: Number(match[2])};
}

/**
 * Where each open enclosure is drawn. `<type>-<n>` takes its type's own slot n (the plan's slots are named the
 * server's way); one past its type's slots takes a spare, the lowest numbers first (then the types in order), so an
 * enclosure keeps its spare as others open after it; past the spares it shares its type's last own slot (more
 * residents per enclosure, decision 23). Unknown names are left out. Every other slot and spare is landscaped.
 */
export function zooLayout(open: readonly string[] = launchEnclosures(), plan: TownPlan = townPlan()): ZooLayout {
    const parsed = open.map((id) => ({id, p: parseEnclosure(id)})).filter((x): x is {id: string; p: {type: ZooEnclosureType; n: number}} => x.p !== null);
    const used = new Set<string>();
    const placed: Array<{id: string; type: ZooEnclosureType; n: number; slot: ZooSlot; place: string; shared: boolean}> = [];
    const overflow: typeof parsed = [];
    // p5 (zoospace): the new homes on their plots (another type's own slot, free: `zoo-homes.ts`); one whose plot is open
    // as its own type's is left out (its residents keep their type's spread, `zooEnclosureOf`).
    const named = new Set(parsed.map((x) => x.id));
    for (const x of parsed) {
        const annex = zooAnnex(x.id);
        if (!annex) continue;
        const plot = plan.zoo.slots.find((s) => s.id === annex.plot);
        if (!plot || named.has(plot.id)) continue;
        used.add(plot.id);
        const at = annexBox(annex, plot.at);
        placed.push({id: x.id, type: annex.type, n: 1, slot: {id: x.id, type: annex.type, rank: 0, at, path: plot.path, seed: hashText(x.id), annex: annex.theme, capacity: annex.capacity}, place: x.id, shared: false});
    }
    for (const x of parsed) {
        if (zooAnnex(x.id)) continue;
        const own = plan.zoo.slots.find((s) => s.id === x.id);
        if (own) {
            used.add(own.id);
            placed.push({id: x.id, type: x.p.type, n: x.p.n, slot: own, place: own.id, shared: false});
        } else overflow.push(x);
    }
    overflow.sort((a, b) => a.p.n - b.p.n || ZOO_ENCLOSURE_TYPES.indexOf(a.p.type) - ZOO_ENCLOSURE_TYPES.indexOf(b.p.type));
    const spares = plan.zoo.spares.slice();
    for (const x of overflow) {
        const spare = spares.shift();
        if (spare) {
            used.add(spare.id);
            placed.push({id: x.id, type: x.p.type, n: x.p.n, slot: {id: x.id, type: x.p.type, rank: x.p.n - 1, at: spare.at, path: spare.path, seed: hashText(x.id)}, place: spare.id, shared: false});
            continue;
        }
        const own = plan.zoo.slots.filter((s) => s.type === x.p.type && !s.annex).sort((a, b) => b.rank - a.rank)[0];
        if (own) placed.push({id: x.id, type: x.p.type, n: x.p.n, slot: own, place: own.id, shared: true});
    }
    const enclosures = placed.filter((x) => !x.shared).map((x) => enclosureOn(x.id, x.slot, x.place, false));
    for (const x of placed.filter((y) => y.shared)) enclosures.push(enclosureOn(x.id, x.slot, x.place, true));
    // (p5 (zoospace): the free-flight dome with no birds is its own building, not a lawn plot.)
    const closed = [...plan.zoo.slots.filter((s) => !used.has(s.id) && !s.annex).map((s) => ({id: s.id, at: s.at})), ...plan.zoo.spares.filter((s) => !used.has(s.id)).map((s) => ({id: s.id, at: s.at}))];
    return {enclosures, closed};
}

function enclosureOn(id: string, slot: ZooSlot, place: string, shared: boolean): ZooEnclosure {
    if (slot.safari) return safariEnclosureOn(id, slot, place, shared);
    const spec = ZOO_TYPES[slot.type];
    const inner = sub(slot.at, 0, 0, slot.at.w - 0.8, slot.at.d - 0.8);
    const indoor = spec.form === "house";
    // (Lane SURFACES, the owner 12-05, "a proboscis monkey sunk into its enclosure's floor": no raised pool in a house.
    // The primate house's outdoor one, from before it was a hall, was built at the ground's height under the hall's floor,
    // its bed 0.3 m under that floor and its water 5 cm over it, on the page and the server alike: a body walked down into
    // it to its back. The hall's own pool is the hall's, `render/zoo-houses.ts`.)
    // ZOO-PENGUINS: the penguins' pool runs to the visitors' glass (`penguin-pool.ts` PENGUIN_POOL_BOX; it was 4.8 m behind it).
    const pool = slot.type === "penguin_seal_pools" ? corners(sub(slot.at, slot.at.w * PENGUIN_POOL_BOX.x, slot.at.d * PENGUIN_POOL_BOX.z, slot.at.w * PENGUIN_POOL_BOX.w, slot.at.d * PENGUIN_POOL_BOX.d)) : slot.type === "bears_wolves" || slot.type === "small_mammals" ? corners(sub(slot.at, slot.at.w * 0.28, slot.at.d * 0.22, slot.at.w * 0.28, slot.at.d * 0.26)) : null;
    const feeding = local(slot.at, slot.at.w * 0.3, -slot.at.d / 2 + 1.4);
    const r = rng(hashText(id));
    const enrichment = spec.enrichment.map((what) => ({what, at: local(slot.at, (r() - 0.5) * (slot.at.w - 3), (r() - 0.5) * (slot.at.d - 3))}));
    // p5 (zoospace): the dome: its lagoon (cut into the ground, `dome.ts`) is its swimmers' pool; fed at its stations.
    if (slot.annex === "dome") return {id, slot, place, shared, type: slot.type, mask: corners(inner), capacity: slot.capacity ?? spec.capacity, pool: ellipse(DOME_LAGOON.x, DOME_LAGOON.z, DOME_LAGOON.rx * 0.74, DOME_LAGOON.rz * 0.74, 20, DOME_LAGOON.rot), indoor, feeding: DOME_FEEDERS[0], enrichment: [], feedingTimes: spec.feeding};
    // p5 (zoospace): a new home's own capacity; its waters are its dressing's (`zoo-habitat.ts`), no raised pool.
    if (slot.annex) return {id, slot, place, shared, type: slot.type, mask: corners(inner), capacity: slot.capacity ?? spec.capacity, pool: null, indoor, feeding, enrichment, feedingTimes: spec.feeding};
    return {id, slot, place, shared, type: slot.type, mask: corners(inner), capacity: spec.capacity, pool, indoor, feeding, enrichment, feedingTimes: spec.feeding};
}

/** p4 (safari): a safari area as an enclosure: its own capacity, no raised pool (its waters are in the ground), no enrichment props. */
function safariEnclosureOn(id: string, slot: ZooSlot, place: string, shared: boolean): ZooEnclosure {
    const spec = ZOO_TYPES[slot.type];
    const inner = sub(slot.at, 0, 0, slot.at.w - 0.8, slot.at.d - 0.8);
    const feeding = local(slot.at, slot.at.w * 0.3, slot.at.d / 2 - 2.2);
    return {id, slot, place, shared, type: slot.type, mask: corners(inner), capacity: slot.capacity ?? spec.capacity, pool: null, indoor: false, feeding, enrichment: [], feedingTimes: spec.feeding};
}

/** The open enclosures (the launch set by default). */
export function zooEnclosures(plan: TownPlan = townPlan(), open?: readonly string[]): ZooEnclosure[] {
    return zooLayout(open ?? launchEnclosures(), plan).enclosures;
}

/** Which of the plan's own slots are open for these arrived residents per type (decision 23), in opening order. */
export function openZooSlots(arrived: Partial<Record<ZooEnclosureType, number>>, plan: TownPlan = townPlan()): ZooSlot[] {
    const out: ZooSlot[] = [];
    for (const slot of plan.zoo.slots) {
        // p4 (safari): a safari area opens by its own residents (`enclosuresIn`), not by its type's count.
        if (slot.safari || slot.annex) continue;
        const spec = ZOO_TYPES[slot.type];
        const residents = arrived[slot.type] ?? 0;
        const open = residents > 0 ? Math.min(spec.slots, Math.max(1, Math.ceil(residents / spec.capacity))) : 0;
        if (slot.rank < open) out.push(slot);
    }
    return out;
}

/** Spots inside each open enclosure: outdoors on the ground, the pool's surface, indoors behind the glass. */
/**
 * The resident spots of one enclosure (where its animals are placed: an indoor resident is held there). p2 (zoo): the
 * enclosures' dressing (`render/zoo-habitat.ts`) keeps its rocks, posts and pools clear of them, so no animal stands
 * inside a rock or a climbing frame's post.
 */
export function zooSpotsOf(e: Pick<ZooEnclosure, "capacity" | "slot"> & Partial<Pick<ZooEnclosure, "id" | "type" | "pool">>): Pt[] {
    if (e.slot.safari) return safariSpotsOf(e);
    // ZOO-PENGUINS: the penguin exhibit's own: on its land clear of its rocks, burrows and nest boxes, and on its water.
    if (e.id && e.type && e.pool && isPenguinPool({type: e.type, pool: e.pool, slot: e.slot})) return penguinSpots({id: e.id, pool: e.pool, slot: e.slot, capacity: e.capacity});
    if (e.slot.annex === "wetland") return wetlandSpotsOf(e);
    if (e.slot.annex === "dome") return domeSpots(e.slot.seed);
    const inner = sub(e.slot.at, 0, -0.6, e.slot.at.w - 2.2, e.slot.at.d - 2.6);
    return spread(inner, Math.min(e.capacity, 40), e.slot.seed);
}

/**
 * p4 (safari): a safari area's spots, clear of its ditch (3.4 m in from the sides), its kopjes and termite mounds and
 * the deep middle of its waters (a hippo's or a crocodile's may be in the shallows; nobody else's is in the water).
 */
function safariSpotsOf(e: Pick<ZooEnclosure, "capacity" | "slot">): Pt[] {
    const inner = sub(e.slot.at, 0, 0, e.slot.at.w - 6.8, e.slot.at.d - 6.8);
    const wet = e.slot.safari === "wetland" || e.slot.safari === "river";
    const ok = (p: Pt) => SAFARI_KOPJES.every((k) => Math.hypot(p.x - k.x, p.z - k.z) > k.r + 1.6) && SAFARI_TERMITES.every((t) => Math.hypot(p.x - t.x, p.z - t.z) > 2.2) && SAFARI_WATERS.every((w) => safariWaterNorm(w, p.x, p.z) > (wet ? 0.55 : 1.25));
    const want = Math.min(e.capacity, 40);
    const all = spread(inner, want * 2, e.slot.seed).filter(ok);
    // (Evenly through the jittered grid, which runs row by row: the whole area, not its first rows.)
    return Array.from({length: Math.min(want, all.length)}, (_, i) => all[Math.floor((i * all.length) / Math.min(want, all.length))]);
}

/**
 * p5 (zoospace): the wetland lagoon's spots: round its lagoon (`WETLAND_LAGOON`, kept clear for the water) on the
 * banks and the reed beds, never in the water.
 */
function wetlandSpotsOf(e: Pick<ZooEnclosure, "capacity" | "slot">): Pt[] {
    const inner = sub(e.slot.at, 0, -0.6, e.slot.at.w - 2.2, e.slot.at.d - 2.6);
    const want = Math.min(e.capacity, 60);
    const lagoon = wetlandLagoon(e.slot.at);
    const all = spread(inner, want * 3, e.slot.seed).filter((p) => {
        const l = toLocal(e.slot.at, p.x, p.z);
        return lagoon.every((w) => Math.hypot((l.x - w.x) / (w.r + 1.6), (l.z - w.z) / (w.r + 1.6)) > 1);
    });
    return Array.from({length: Math.min(want, all.length)}, (_, i) => all[Math.floor((i * all.length) / Math.min(want, all.length))]);
}

/** p5 (zoospace): the wetland lagoon's waters (local to its plot: a big lagoon and a pond by the front). */
export function wetlandLagoon(at: Box): Array<{x: number; z: number; r: number}> {
    return [
        {x: at.w * 0.08, z: -at.d * 0.12, r: Math.min(at.w, at.d) * 0.27},
        {x: -at.w * 0.28, z: at.d * 0.3, r: Math.min(at.w, at.d) * 0.11}
    ];
}

function zooSpots(plan: TownPlan, open?: readonly string[]): TownSpot[] {
    const out: TownSpot[] = [];
    for (const e of zooEnclosures(plan, open)) {
        if (e.shared) continue;
        for (const s of zooSpotsOf(e)) {
            const inPool = e.pool ? inPoly(e.pool, s.x, s.z) : false;
            out.push({...s, y: y(s.x, s.z), area: "zoo", where: e.indoor ? "indoor" : inPool ? "pool" : "enclosure", place: e.id, sizes: ALL, protected: true});
        }
    }
    return out;
}

// MARK: - All of it

/** The zoo's spots for the open enclosures (the snapshot's names): the enclosures' spots move only when one opens. */
export function zooSpotsFor(open: readonly string[]): TownSpot[] {
    return zooSpots(townPlan(), open);
}

export type TownAreas = {spots: TownSpot[]; households: Household[]; enclosures: ZooEnclosure[]};

let cached: TownAreas | null = null;

/** The areas worked out elsewhere (the town's prebuild worker, decision 153). */
export function primeTownAreas(areas: TownAreas): void {
    cached ??= areas;
}

/** From the canal's line (m): the bank's ground slopes down into the bed inside this (`ground.ts`), under the walls' coping (0.55 m of stone from the walls' face, `render/scenery.ts`). */
const CANAL_BANK = CANAL_WIDTH / 2 + 0.55;
/** The water's spots, in it by design (a duck's, a reed's). */
const WATER_SPOTS = new Set<SpotWhere>(["canal", "millpond", "farm_pond", "pool"]);

/**
 * SURFACES (coordinator 70's canal item, 12-06: "a Red-tailed Hawk's meal drawn under the quay at the canal wall's foot;
 * meals and perches must sit on the quay top or walkway"), the v3 town: a land spot over a canal bridge stands on its deck
 * (the quay's perch where the quay crosses the canal's mouth was on the canal's bed, 3.2 m under the deck), and one in
 * the canal's channel or under its walls' coping (the canal's outfall drains, a park's edge) is moved out onto the
 * towpath behind the coping, at the same place along the canal: the ground under them there was the bank sloping down
 * into the bed, inside the wall. Pure in the spot: the same on the page and the server.
 */
function clearOfCanal(s: TownSpot): TownSpot {
    if (WATER_SPOTS.has(s.where) || s.wall) return s;
    const deck = bridgeHeight(s.x, s.z, townHeight);
    if (deck !== null) return deck > s.y ? {...s, y: deck} : s;
    const near = polylineNearest(CANAL, s.x, s.z);
    if (near.distance >= CANAL_BANK + 0.1) return s;
    // (Out from the canal's line on the spot's own side; one on the line itself to the left of the canal's way.)
    const ox = near.distance > 1e-3 ? (s.x - near.point.x) / near.distance : -near.dir.z;
    const oz = near.distance > 1e-3 ? (s.z - near.point.z) / near.distance : near.dir.x;
    const out = CANAL_BANK + 0.35;
    const x = near.point.x + ox * out;
    const z = near.point.z + oz * out;
    if (bridgeHeight(x, z, townHeight) !== null) return s;
    return {...s, x, z, y: townHeight(x, z) - (s.where === "drain" ? 0.3 : 0)};
}

export function townAreas(): TownAreas {
    if (cached) return cached;
    const plan = townPlan();
    const buildings = new Map(plan.buildings.map((b) => [b.id, b] as [string, Building]));
    const all = [...homeSpots(plan, buildings), ...farmSpots(plan), ...wildlifeSpots(plan), ...urbanSpots(plan), ...zooSpots(plan)];
    const spots = TOWN_V3 ? all.map(clearOfCanal) : all;
    cached = {spots, households: townHouseholds(plan), enclosures: zooEnclosures(plan)};
    return cached;
}

export {TOWN_HABITATS_BY_ZONE, urbanNiche} from "@/ark-scene/islands/town/niche";

export {inBox};
export type {Parcel};

/**
 * p5 (census): a roosting cluster's members side by side along their roof (the coordinator's census, 2026-11-17: "urban
 * roof clusters (flats-11: 16, house-5: 13 ... sparrows, jackdaws, gulls) get ONE identical spot each"). The cluster's
 * first keeps its spot; the rest, by their place in the cluster (`rank`), take the next places along the ridge (a flat
 * roof's: a grid over it), then halfway down the roof's faces, a body and a half apart, each lifted onto the drawn roof
 * there (`perchOnSurface`). Pure in the spot, the rank and the body: the same for every viewer.
 */
export function spreadPerch(spot: TownSpot, rank: number, length: number, plan: TownPlan = townPlan()): TownSpot {
    if (rank <= 0 || (spot.where !== "roof" && spot.where !== "eave" && spot.where !== "ledge")) return spot;
    const b = plan.buildings.find((x) => x.id === spot.place);
    if (!b) return spot;
    const gap = Math.max(length * 1.5, 0.35);
    const floor = townBuildingFloor(b.at);
    const at = toLocal(b.at, spot.x, spot.z);
    const lines: Array<{lz: number; y: number; half: number}> = [];
    if (b.roof === "flat" || spot.where === "ledge") {
        for (let lz = -b.at.d / 2 + 0.8; lz <= b.at.d / 2 - 0.8; lz += gap) lines.push({lz, y: spot.y, half: b.at.w / 2 - 0.6});
    } else {
        const ridgeHalf = b.roof === "hip" ? Math.max((b.at.w - b.at.d) / 2, 0.4) : b.at.w / 2 - 0.5;
        lines.push({lz: 0, y: floor + b.top, half: ridgeHalf});
        // (Then halfway down the roof's two faces, lifted onto them: not the eaves, under the roof's overhang, where a
        // bird's flight out clipped the house.)
        // (Only a small bird on a slope: a kestrel or a gull asleep across a pitched face lay into it; the bigger ones,
        // past the ridge's places, share them in turn.)
        if (length < 0.25) for (const lz of [b.at.d / 4, -b.at.d / 4]) lines.push({lz, y: floor + (b.eaves + b.top) / 2 - 0.3, half: (b.roof === "hip" ? b.at.w / 2 - b.at.d / 4 : b.at.w / 2) - 0.5});
    }
    // (The spot's own line first, then the rest; along each, the places out from the spot both ways.)
    lines.sort((p, q) => Math.abs(p.lz - at.z) - Math.abs(q.lz - at.z));
    const solid = buildingSolid(b);
    let k = rank;
    for (const line of lines) {
        const from = Math.max(Math.min(at.x, line.half), -line.half);
        const places: number[] = [];
        for (let i = 1; i <= Math.ceil((2 * line.half) / gap) + 1; i++) {
            for (const lx of [from + i * gap, from - i * gap]) if (Math.abs(lx) <= line.half) places.push(lx);
        }
        // (The spot's own line skips its own place, taken by the cluster's first.)
        const own = Math.abs(line.lz - at.z) < 0.3 ? places : [from, ...places];
        if (k <= own.length) {
            const p = local(b.at, own[k - 1], line.lz);
            // (PC-FEEL, item 4 (eaves): never under a drawn surface of its building: lifted onto the one over it, up to the
            // top. A house's ridge runs along its longer side, and the lines here assume its width: on 29 of the census's
            // places a line's height was under the drawn roof, out of `perchOnSurface`'s reach, and the animal was drawn
            // in the loft, inside the roof.)
            let y = perchOnSurface(solid, p.x, line.y, p.z);
            for (let up = 0; up < 8; up++) {
                const over = surfacesAt(solid, p.x, p.z).filter((h) => h > y + 0.02);
                if (!over.length) break;
                y = perchOnSurface(solid, p.x, Math.min(...over), p.z);
            }
            return {...spot, x: p.x, z: p.z, y};
        }
        k -= own.length;
    }
    // (Past every place: round them again, the first line's first.)
    const total = rank - k;
    return total > 0 ? spreadPerch(spot, 1 + ((rank - 1) % total), length, plan) : spot;
}
