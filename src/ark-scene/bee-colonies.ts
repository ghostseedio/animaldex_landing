/**
 * BEE HOMES (the owner, 12-05: "do bees have hives?"): every bee aboard belongs to a real home of its kind, and its day
 * is foraging trips between that home and real flowering plants. Pure: the home (where it is, its form), the trip a
 * bee is on (out, at a flower, back, at home) and the colony's own bees round the home (guards at the entrance, foragers
 * coming and going, a giant honey bees' curtain with its shimmering wave, the waggle dance on an open comb) are
 * functions of the homes, the bee's id and the shared clock: the same for every viewer.
 *
 * The homes by kind, from the literature:
 * - western honey bee (Apis mellifera): kept in wooden hives (the Langstroth box, Langstroth 1853), several in an apiary;
 *   the entrance at the foot of the front, a landing board under it, guards on it (Butler & Free 1952).
 * - giant honey bee (Apis dorsata): a single flat, vertical comb, half an ellipse up to 1.5–2 m across and about 1 m
 *   deep, hung from the underside of a high branch, a cliff or a building's ledge, often several colonies side by side;
 *   both its faces covered by a living curtain of bees several deep, thickest where they cluster; at a threat the curtain sends "shimmering"
 *   waves across it, bees flipping their abdomens up in turn (Kastberger et al. 2008); its dances are on the comb's
 *   open face (Oldroyd & Wongsiri 2006).
 * - Asian honey bee (Apis cerana): parallel combs in a cavity (a tree hollow, a gap in a wall) or a small hive
 *   (Oldroyd & Wongsiri 2006).
 * - stingless bees (Tetragonula carbonaria): a nest in a tree hollow, its entrance a small hole rimmed with resin and
 *   wax, in some species drawn out into a tube (Heard 2016; Roubik 2006).
 * - carpenter bees (Xylocopa): solitary, each female in her own round bore about 1–1.5 cm across in dead wood or
 *   timber, several bores together in a good piece of wood (Gerling, Velthuis & Hefetz 1989).
 * - paper wasps (Polistes): a single open comb of grey paper (chewed wood fibre), its cells open downward, hung by one
 *   stalk (the petiole) under an overhang, an eave the classic place; 10–20 cm across late in the season, its workers
 *   resting on the comb's face; no envelope (Reeve 1991, in Ross & Matthews, The Social Biology of Wasps).
 * - yellowjackets (Vespula germanica, V. maculifrons; the Ark's "Yellowjacket & Hornet"): a paper nest underground, in an
 *   old rodent burrow or a cavity in a bank, its only sign a single entrance hole with a steady stream of workers in
 *   and out, a bare, worn patch round it (Spradbery 1973, Wasps; Edwards 1980, Social Wasps).
 * Their "flowers" are their foraging round: the garden's beds and shrubs, where they hunt caterpillars and flies and
 * take nectar (Spradbery 1973).
 *
 * Trips: a honey bee forager makes some 10–15 trips a day, each from a few minutes to over an hour, visiting flowers of
 * one kind (Seeley 1995); flights at 6–8 m/s (Wenner 1963). Here a trip's flights are drawn at 3–4 m/s (a bee at full
 * speed is a blur at Ark scale) and its stays shortened, so a visitor sees one go and come back. Bees fly by day
 * (honey bees about 07:00–19:00; carpenter bees from dawn); at night every one is at home.
 */

/** FNV-1a (as world.ts), kept here so this module stays free of the world's imports. */
export function hashString(value: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) {
        h ^= value.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

/** mulberry32 (as world.ts `seeded`). */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export type BeeHomeForm = "hives" | "open_comb" | "cavity" | "resin_hollow" | "bores" | "paper_comb" | "ground_nest";

/** The kinds that have a home here and its form. */
export const BEE_HOME_FORM: Readonly<Record<string, BeeHomeForm>> = {
    "western-honey-bee": "hives",
    "giant-honey-bee": "open_comb",
    "asian-honey-bee": "cavity",
    "australian-stingless-bee": "resin_hollow",
    "tropical-carpenter-bee": "bores",
    // WASP HOMES (coordinator 70, 12-05): the social wasps, on the same trips (their hunting and nectar round).
    "paper-wasp": "paper_comb",
    "red-paper-wasp": "paper_comb",
    "mexican-paper-wasp": "paper_comb",
    "german-yellowjacket": "ground_nest",
    "eastern-yellowjacket": "ground_nest",
    "yellowjacket-hornet": "ground_nest"
};

type P = {x: number; y: number; z: number};

/** An open comb: its top edge's middle, its half width and its depth (m), its front face's way (unit, level). */
export type BeeComb = P & {half: number; drop: number; nx: number; nz: number};

/** A colony's home in the world frame: its entrances (each hive's, each bore's, the comb's face) and the way they face. */
export type BeeHome = {
    slug: string;
    form: BeeHomeForm;
    island: "wild" | "town";
    /** Where its bees go in and out (world frame); one per hive or bore, one for a comb or a hollow. */
    entrances: Array<P & {nx: number; nz: number}>;
    /** The flowering plants its foragers visit (world frame, the flower heads' height). */
    flowers: P[];
    /**
     * An open nest's combs (`open_comb` only): each hung from its top edge's middle (x, y, z), its half width and depth
     * (m), the way its front face looks; giant honey bees' colonies often hang side by side under one limb.
     */
    combs?: Array<BeeComb>;
};

// (On the global object, as the world's switch (`world.ts`): a loader holding two copies of the scene's modules still
// shares the one set of homes.)
const homes: Map<string, BeeHome> = (((globalThis as Record<string, unknown>).__arkBeeHomes as Map<string, BeeHome> | undefined) ??= new Map());
const key = (slug: string, island: string) => `${island}|${slug}`;

/** The island scenes tell the homes they built (world frame); a home goes when its island's are set again. */
export function setBeeHomes(island: "wild" | "town", list: readonly BeeHome[]): void {
    for (const k of Array.from(homes.keys())) if (k.startsWith(`${island}|`)) homes.delete(k);
    for (const h of list) homes.set(key(h.slug, island), h);
}

/** A kind's home on an island, or null (no home for its kind there: it keeps its own place). */
export function beeHomeOf(slug: string, island: "wild" | "town"): BeeHome | null {
    return homes.get(key(slug, island)) ?? null;
}

/** For tests. */
export function allBeeHomes(): BeeHome[] {
    return Array.from(homes.values());
}

/** Its hours abroad (island hours): honey bees 07–19, carpenter bees from dawn to dusk. */
export function beeFlies(slug: string, hours: number): boolean {
    const h = ((hours % 24) + 24) % 24;
    return BEE_HOME_FORM[slug] === "bores" ? h >= 6 && h < 18.5 : h >= 7 && h < 19;
}

export type BeeTripPose = P & {yaw: number; pitch: number; flying: boolean; phase: "home" | "out" | "flower" | "back"};

/** How fast it flies (m/s, drawn) and how long it stays at its flowers, all three (s). */
export const BEE_TRIP = {speed: 3.5, flower: [14, 40] as const, flowersEach: 3};

/**
 * A trip's plan (pure in the bee, the home, the trip's number): which entrance, which flowers (up to three of one bed:
 * flower constancy), how long it stays at each and at home after.
 */
function tripPlan(id: string, home: BeeHome, trip: number) {
    const r = rng(hashString(`${id}#trip#${trip}`));
    const entrance = home.entrances[Math.floor(rng(hashString(`${id}#door`))() * home.entrances.length)];
    const near = home.flowers;
    const first = near[Math.floor(r() * near.length)];
    const stops: P[] = [first];
    for (let k = 1; k < BEE_TRIP.flowersEach; k++) {
        const a = r() * Math.PI * 2;
        const d = 0.3 + r() * 0.9;
        stops.push({x: first.x + Math.cos(a) * d, y: first.y + (r() - 0.5) * 0.15, z: first.z + Math.sin(a) * d});
    }
    const stay = stops.map(() => BEE_TRIP.flower[0] / BEE_TRIP.flowersEach + r() * (BEE_TRIP.flower[1] - BEE_TRIP.flower[0]) / BEE_TRIP.flowersEach);
    return {entrance, stops, stay};
}

/** A flight from a to b over `s` seconds at time t in it: up and over (a hop of a fifth of its length, at most 4 m). */
function flight(a: P, b: P, u: number, seed: number): P & {yaw: number; pitch: number} {
    const k = u * u * (3 - 2 * u);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const arc = Math.min(d * 0.2, 4) * Math.sin(Math.PI * u);
    // (A bee's line weaves a little.)
    const weave = 0.25 * Math.sin(u * 9 + seed) * Math.sin(Math.PI * u);
    const px = -(b.z - a.z) / Math.max(d, 1e-6);
    const pz = (b.x - a.x) / Math.max(d, 1e-6);
    return {
        x: a.x + (b.x - a.x) * k + px * weave,
        y: a.y + (b.y - a.y) * k + arc,
        z: a.z + (b.z - a.z) * k + pz * weave,
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
        pitch: -Math.atan2((b.y - a.y) + Math.PI * Math.min(d * 0.2, 4) * Math.cos(Math.PI * u), Math.max(d, 0.1)) * 0.5
    };
}

/** The length of a trip (s) and its legs. */
function tripLegs(id: string, home: BeeHome, trip: number) {
    const plan = tripPlan(id, home, trip);
    const legs: Array<{kind: BeeTripPose["phase"]; from: P; to: P; s: number}> = [];
    const door = {x: plan.entrance.x, y: plan.entrance.y, z: plan.entrance.z};
    let at: P = door;
    plan.stops.forEach((stop, i) => {
        legs.push({kind: i === 0 ? "out" : "flower", from: at, to: stop, s: Math.max(Math.hypot(stop.x - at.x, stop.y - at.y, stop.z - at.z) / BEE_TRIP.speed, 0.6)});
        legs.push({kind: "flower", from: stop, to: stop, s: plan.stay[i]});
        at = stop;
    });
    legs.push({kind: "back", from: at, to: door, s: Math.max(Math.hypot(door.x - at.x, door.y - at.y, door.z - at.z) / BEE_TRIP.speed, 0.6)});
    return {legs, total: legs.reduce((s, l) => s + l.s, 0), entrance: plan.entrance};
}

/**
 * Trips are laid on a grid of this (s): one a cell, starting at a seeded point in its first quarter, or when the one
 * before is home if that runs on (so they never overlap); the rest of the cell at home. A trip of nearby flowers is
 * about a minute, so a bee is out about half the day.
 */
const CELL = 150;

function tripStart(id: string, home: BeeHome, trip: number): number {
    const seeded = (k: number) => k * CELL + rng(hashString(`${id}#start#${k}`))() * CELL * 0.25;
    const before = tripLegs(id, home, trip - 1);
    return Math.max(seeded(trip), seeded(trip - 1) + before.total);
}

/**
 * Where a bee of a home is now (world frame) and what it is doing: on a trip by day (out to a flower bed, from flower
 * to flower in it, back), at its entrance between trips and all night. Pure in its id, the home and the shared clock.
 */
export function beeTripPose(id: string, home: BeeHome, epoch: number, hours: number): BeeTripPose {
    const door = home.entrances[Math.floor(rng(hashString(`${id}#door`))() * home.entrances.length)];
    const atDoor = (k: number): BeeTripPose => {
        // On its entrance: a few centimetres out from it, facing out, a slow shuffle.
        const r = rng(hashString(`${id}#guard`));
        const s = 0.03 + r() * 0.05;
        const a = r() * Math.PI * 2 + 0.2 * Math.sin(k * 0.3);
        return {x: door.x + door.nx * s + Math.cos(a) * 0.03, y: door.y, z: door.z + door.nz * s + Math.sin(a) * 0.03, yaw: Math.atan2(door.nx, door.nz), pitch: 0, flying: false, phase: "home"};
    };
    if (!home.flowers.length || !beeFlies(home.slug, hours)) return atDoor(epoch);
    const cell = Math.floor(epoch / CELL);
    // (A trip may run past its cell: the one before is asked first.)
    for (const trip of [cell - 1, cell]) {
        const start = tripStart(id, home, trip);
        const {legs, total} = tripLegs(id, home, trip);
        let t = epoch - start;
        if (t < 0 || t >= total) continue;
        for (const leg of legs) {
            if (t < leg.s) {
                const u = Math.min(Math.max(t / leg.s, 0), 1);
                if (leg.from === leg.to) {
                    // At a flower: on its head, turning a little as it works it.
                    return {x: leg.to.x, y: leg.to.y, z: leg.to.z, yaw: Math.sin(epoch * 0.7 + hashString(id)) * 1.2, pitch: 0.2, flying: false, phase: "flower"};
                }
                const f = flight(leg.from, leg.to, u, hashString(id) % 7);
                return {...f, flying: true, phase: leg.kind};
            }
            t -= leg.s;
        }
    }
    return atDoor(epoch);
}
