/**
 * SENSES (owner 12-04, "yes do all three"; coordinator 70: the page parts of senses-real.md items 2, 3 and 4): what a
 * steered animal can sense, by the engine's own rules, so the page shows what the engine would find and nothing more.
 *
 * Ports, exact (app repo `supabase/functions/_shared/ark-ecology/`, origin/main 2026-12-04; `ark-senses.test.ts` pins
 * values those files compute):
 * - `search.ts` (lane SEARCH-ABILITY, decision 433): each kind's senses 0-3 (`search-ability.json`, by kind id = species
 *   profile id; served at `/ark/engine/search-ability.json`), its search range for a purpose in its medium, its foray.
 * - `scent.ts` (DECISIONS 601, switch `wind_scent`): a nose-led search reaches further downwind of its quarry, less far
 *   upwind (Murlis, Elkinton & Cardé 1992), never less than its other senses give. The wind is the page's own
 *   (`lib/ark-clock.ts` weatherAt: the engine's wind.ts is its port).
 * - `trails.ts` (DECISIONS 602, switch `scent_trails`): a walker's trail is the last 8 points of its forays (a pure hash
 *   of its id and the step), fading by half each half Ark day (faster in rain: Syrotuck 1972); a tracker (smell 2-3, on
 *   the ground) follows one to its maker (Hepper & Wells 2005).
 * - `long-calls.ts` (DECISIONS 603, switch `long_calls`): kinds whose calls carry far find their own kind from far off
 *   (elephants' rumbles over the island, McComb et al. 2003; wolves' howls ~10 km, Harrington & Mech 1979; ...).
 *
 * The page's own rule on top (`senseOf`): which sense found it, for the icon (eye, nose, ear, trail): within its range,
 * its leading sense (sight needs a clear line over the ground, else its next sense); past it, the wind's cone (a nose),
 * an own kind's long call (an ear), a fresh trail (a tracker). Nothing else is sensed. Pure: no DOM, no three, no fetch
 * but `loadSenseTable`'s.
 */

// MARK: The table (search-ability.json)

export type SearchKind = {
    smell: number;
    sight: number;
    hearing: number;
    echo: number;
    electro: number;
    lateral: number;
    heat: number;
    vibration: number;
    pheromone: number;
    call: number;
    display: number;
    /** Daily roam: 0 sessile, 1 under ~1 km, 2 1-10 km, 3 over 10 km. */
    roam: number;
    /** Its stored diet names carrion. */
    carrion: boolean;
};

export type SenseTable = {order: readonly string[]; kinds: Record<string, readonly number[]>; v?: number};

/** Where the engine's table is served (a copy of the app repo's `search-ability.json`). */
export const SENSE_TABLE_URL = "/ark/engine/search-ability.json";

let table: SenseTable | null = null;
const decoded = new Map<string, SearchKind | null>();
let loading: Promise<boolean> | null = null;

/** The table (tests, the server): every kind decoded again from it. */
export function setSenseTable(next: SenseTable | null): void {
    table = next;
    decoded.clear();
}

export function senseTableReady(): boolean {
    return table !== null;
}

/** Fetches the table once (the page); true once it is in. A failed read leaves every kind generic (the engine's own fallback). */
export function loadSenseTable(fetcher: typeof fetch = fetch): Promise<boolean> {
    if (table) return Promise.resolve(true);
    loading ??= fetcher(SENSE_TABLE_URL)
        .then((r) => (r.ok ? r.json() : null))
        .then((json: unknown) => {
            const t = json as SenseTable | null;
            if (t && Array.isArray(t.order) && t.kinds && typeof t.kinds === "object") setSenseTable(t);
            return table !== null;
        })
        .catch(() => false)
        .finally(() => {
            if (!table) loading = null;
        });
    return loading;
}

/** A kind's senses by its kind id (species profile id), else null (not in the table, or the table not in yet). */
export function searchKindOf(id: string | null | undefined): SearchKind | null {
    if (!id || !table) return null;
    const hit = decoded.get(id);
    if (hit !== undefined) return hit;
    const row = table.kinds[id];
    let out: SearchKind | null = null;
    if (row) {
        const o: Record<string, number | boolean> = {};
        for (let i = 0; i < table.order.length; i++) o[table.order[i]] = table.order[i] === "carrion" ? row[i] === 1 : row[i];
        out = o as unknown as SearchKind;
    }
    decoded.set(id, out);
    return out;
}

// MARK: search.ts

export type Purpose = "mate" | "prey" | "food" | "carrion";
export type Medium = "fly" | "swim" | "ground";

export const BASE = {fly: 8, swim: 5, ground: 4, perLength: 2};
export const SCORE_REF = 3.5;
export const REF: Record<Purpose, number> = {prey: SCORE_REF, food: SCORE_REF, carrion: SCORE_REF, mate: 3.0};
export const PER_LEVEL = 1.6;
export const BOUNDS: Record<Purpose, [number, number]> = {prey: [1, 30], food: [1, 30], carrion: [1, 60], mate: [1.5, 80]};
export const ROAM_SCALE = [0.9, 1.5, 1.8, 2.1];
export const FORAY_BOUNDS: [number, number] = [2, 60];

function top2(v: number[]): number {
    let a = 0;
    let b = 0;
    for (const x of v) {
        if (x > a) {
            b = a;
            a = x;
        } else if (x > b) b = x;
    }
    return a + 0.5 * b;
}

export function searchScore(k: SearchKind, purpose: Purpose, medium: Medium): number {
    const water = medium === "swim";
    if (purpose === "carrion") return top2([k.smell, medium === "fly" ? k.sight : Math.min(k.sight, 2)]);
    if (purpose === "mate") return top2([k.pheromone, k.hearing > 0 || k.call >= 2 ? k.call : 0, Math.min(k.display, Math.max(k.sight, 1)), k.smell]);
    return top2([k.smell, k.sight, k.hearing, k.echo, k.vibration, water ? k.electro : 0, water ? k.lateral : 0, purpose === "prey" && !water ? k.heat : 0]);
}

/** How far (m) a kind finds what it searches for (null kind: the generic range). `len`: its drawn length (m). */
export function searchRange(kind: SearchKind | null, purpose: Purpose, medium: Medium, len = 0): number {
    const raw = BASE[medium] + BASE.perLength * (len > 0 ? len : 0);
    const [lo, hi] = BOUNDS[purpose];
    if (!kind) return Math.min(Math.max(raw, 1.5), 18);
    return Math.min(Math.max(raw * searchFactor(kind, purpose, medium), lo), hi);
}

export function searchFactor(kind: SearchKind | null, purpose: Purpose, medium: Medium): number {
    if (!kind) return 1;
    let m = Math.pow(PER_LEVEL, searchScore(kind, purpose, medium) - REF[purpose]);
    if (purpose === "carrion" && kind.smell >= 3) m *= 2;
    if (purpose === "mate" && (kind.pheromone >= 3 || kind.call >= 3)) m *= 2;
    return m;
}

/** How far from home it ranges (m): its home range × its roam's scale. */
export function searchForay(kind: SearchKind | null, hr: number): number {
    if (!kind) return Math.min(Math.max(1.5 * hr, 2), 40);
    const s = ROAM_SCALE[Math.min(Math.max(kind.roam | 0, 0), 3)];
    return Math.min(Math.max(s * hr, FORAY_BOUNDS[0]), FORAY_BOUNDS[1]);
}

export function mediumOf(sheet: {flies: boolean; aquatic: boolean; amphibious: boolean}): Medium {
    return sheet.flies ? "fly" : sheet.aquatic && !sheet.amphibious ? "swim" : "ground";
}

// MARK: scent.ts

export type ScentPurpose = "prey" | "carrion" | "mate";
export const SCENT_CAP: Record<ScentPurpose, number> = {prey: 150, carrion: 500, mate: 300};
export const UPWIND = 0.25;
export const PLUME = 4;
export type ScentProfile = {k: number; floor: number; cap: number};
/** The wind as the engine reads it (`weatherAt(..).wind`, `.windDirection`: toward which it blows, from +x toward +z). */
export type Wind = {strength: number; dir: number};

function noseLeads(k: SearchKind, purpose: ScentPurpose, medium: Medium): boolean {
    const water = medium === "swim";
    if (purpose === "carrion") return k.smell > 0 && k.smell >= (medium === "fly" ? k.sight : Math.min(k.sight, 2));
    if (purpose === "mate") {
        const nose = Math.max(k.pheromone, k.smell);
        return nose > 0 && nose >= Math.max(k.hearing > 0 || k.call >= 2 ? k.call : 0, Math.min(k.display, Math.max(k.sight, 1)));
    }
    const others = Math.max(k.sight, k.hearing, k.echo, k.vibration, water ? k.electro : 0, water ? k.lateral : 0, !water ? k.heat : 0);
    return k.smell > 0 && k.smell >= others;
}

export function scentProfile(k: SearchKind | null, purpose: ScentPurpose, medium: Medium, len = 0): ScentProfile | null {
    if (!k || !noseLeads(k, purpose, medium)) return null;
    const base = searchRange(k, purpose, medium, len);
    if (!(base > 0)) return null;
    const noseless: SearchKind = purpose === "mate" ? {...k, smell: 0, pheromone: 0} : {...k, smell: 0};
    const floor = Math.min(1, searchRange(noseless, purpose, medium, len) / base);
    const hi = BOUNDS[purpose][1];
    const top = purpose === "mate" ? k.pheromone >= 3 || k.smell >= 3 : k.smell >= 3;
    const capM = top ? SCENT_CAP[purpose] : SCENT_CAP[purpose] / 2;
    return {k: SCENT_CAP[purpose] / hi - 1, floor, cap: Math.max(1, capM / base)};
}

/** Its range's factor for a source the odour travels (dx, dz) from to the nose ((dx, dz) = nose - source). */
export function scentFactor(p: ScentProfile, wind: Wind, dx: number, dz: number, both = false): number {
    const s = wind.strength;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (!(s > 0) || !(d > 0)) return 1;
    let c = (dx * Math.cos(wind.dir) + dz * Math.sin(wind.dir)) / d;
    if (both) c = Math.abs(c);
    const g = UPWIND + (1 + p.k - UPWIND) * Math.pow(Math.max(0, c), PLUME);
    return Math.min(Math.max(1 + s * (g - 1), p.floor), p.cap);
}

export function scentMax(p: ScentProfile, wind: Wind): number {
    return Math.min(Math.max(1 + wind.strength * p.k, p.floor), p.cap);
}

// MARK: trails.ts

export const TRAIL = {points: 8, stride: 6, halfLife: 48, max: 120, minFresh: 0.2};
/** The engine's steps per Ark day (positions.ts STEPS_PER_ARK_DAY): a trail's clock. */
export const TRAIL_STEPS_PER_DAY = 96;
export const WEATHER_HALF: Partial<Record<string, number>> = {light_rain: 0.6, heavy_rain: 0.3, storm: 0.25};

function h32(id: string, j: number, salt: number): number {
    let h = 0x811c9dc5 ^ salt;
    for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    h ^= j | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A kind that follows trails: smell 2 or 3, searching on the ground. */
export function tracks(k: SearchKind | null, medium: Medium): boolean {
    return !!k && k.smell >= 2 && medium === "ground";
}

/** An animal that walks lays a ground trail: not a flier, not one only in water. */
export function laysTrail(sheet: {flies: boolean; aquatic: boolean; amphibious: boolean}): boolean {
    return !sheet.flies && !(sheet.aquatic && !sheet.amphibious);
}

/** The trail's half-life (steps) in the period's weather (`weatherAt(..).kind`). */
export function halfLife(weather: string | null | undefined): number {
    return TRAIL.halfLife * (weather ? WEATHER_HALF[weather] ?? 1 : 1);
}

/** Where `id` (home at x, z; foray radius R) was at step j. */
export function trailPoint(id: string, x: number, z: number, R: number, j: number): {x: number; z: number} {
    const r = Math.max(R, 0) * Math.sqrt(h32(id, j, 0x5eed));
    const a = 2 * Math.PI * h32(id, j, 0xa11e);
    return {x: x + r * Math.cos(a), z: z + r * Math.sin(a)};
}

export type TrailHit = {x: number; z: number; fresh: number; age: number};

/** Its trail's points at step k, newest first, while fresh enough (each laid at a whole multiple of the stride). */
export function trailPoints(id: string, x: number, z: number, R: number, k: number, H: number): TrailHit[] {
    const last = k - (((k % TRAIL.stride) + TRAIL.stride) % TRAIL.stride);
    const out: TrailHit[] = [];
    for (let i = 0; i < TRAIL.points; i++) {
        const j = last - i * TRAIL.stride;
        const age = k - j;
        const fresh = Math.pow(0.5, age / H);
        if (fresh < TRAIL.minFresh) break;
        out.push({...trailPoint(id, x, z, R, j), fresh, age});
    }
    return out;
}

/** The freshest point of its trail within `reach` of (wx, wz), or null. */
export function freshestTrail(id: string, x: number, z: number, R: number, k: number, H: number, wx: number, wz: number, reach: number): TrailHit | null {
    for (const p of trailPoints(id, x, z, R, k, H)) if (Math.hypot(p.x - wx, p.z - wz) <= reach) return p;
    return null;
}

/** A trail the steered tracker could follow: its walker's id, home and foray radius (`trailRadius`). */
export type TrailSource = {id: string; x: number; z: number; R: number};
/** A trail's point to draw for the steered tracker: `fresh` 1 just laid, down to `TRAIL.minFresh`; `order` 0 the newest. */
export type TrailMark = TrailHit & {id: string; order: number};

/**
 * SENSES item 2 (owner 12-04, "draw the trail for a steered good nose"): the trails a steered tracker has the scent of
 * now, each whole (all its points still fresh enough, newest first) once any of them is within its nose's `reach` of
 * (wx, wz): the engine's rule for finding a trail (`freshestTrail`), drawn so the player sees where it leads. At most
 * `most` trails, the freshest first.
 */
export function trailsInReach(sources: readonly TrailSource[], k: number, H: number, wx: number, wz: number, reach: number, most = 4): TrailMark[] {
    const found: {best: number; points: TrailMark[]}[] = [];
    for (const src of sources) {
        const points = trailPoints(src.id, src.x, src.z, src.R, k, H);
        const hit = points.find((p) => Math.hypot(p.x - wx, p.z - wz) <= reach);
        if (!hit) continue;
        found.push({best: hit.fresh, points: points.map((p, order) => ({...p, id: src.id, order}))});
    }
    found.sort((a, b) => b.best - a.best);
    return found.slice(0, most).flatMap((f) => f.points);
}

/** The foray radius a trail is laid over (encounter.ts trailFound): its foray, at most its home range + TRAIL.max. */
export function trailRadius(kind: SearchKind | null, hr: number): number {
    return Math.min(searchForay(kind, hr), hr + TRAIL.max);
}

// MARK: long-calls.ts

/** The call a kind's own kind hears from far off: how far (m; Infinity: the island) and what the scene plays. */
export type LongCall = {name: string; range: number; sound: "rumble" | "song" | "howl" | "roar" | "whoop" | "buzz"};

const ELEPHANT = {range: Infinity, sound: "rumble"} as const;
const BALEEN = {range: Infinity, sound: "song"} as const;
const WOLF = {range: 10_000, sound: "howl"} as const;
const LION = {range: 8_000, sound: "roar"} as const;
const HOWLER = {range: 5_000, sound: "whoop"} as const;
const GIBBON = {range: 1_500, sound: "song"} as const;
const CICADA = {range: 1_500, sound: "buzz"} as const;

/** By kind id, as the engine's LONG_CALLS (sources there: McComb 2003, Payne & Webb 1971, Harrington & Mech 1979, Schaller 1972, ...). */
export const LONG_CALLS: Record<string, LongCall> = {
    "9923af79-7ca3-411d-b232-5668b7c3c5ba": {name: "African Bush Elephant", ...ELEPHANT},
    "57b848b6-5287-4d4e-a615-63e5cb883bbd": {name: "African Forest Elephant", ...ELEPHANT},
    "191f2749-42e2-4209-a400-3bc9d2b49b00": {name: "Asian Elephant", ...ELEPHANT},
    "6f7b0ca4-6fad-4a96-880e-cee3e1696da5": {name: "Bornean Pygmy Elephant", ...ELEPHANT},
    "b085e110-0e93-4301-8d02-03727f6d339d": {name: "Sri Lankan Elephant", ...ELEPHANT},
    "e75d8baa-8492-44fd-a116-e6b3d8f0682c": {name: "Bowhead Whale", ...BALEEN},
    "7bc3afb3-856c-4130-ab4e-dc2afc44a673": {name: "Blue Whale", ...BALEEN},
    "f792fe37-b61b-436c-be6c-b3707696a5ad": {name: "Common Minke Whale", ...BALEEN},
    "a2b8639e-5036-4777-bd27-7096dd429755": {name: "Fin Whale", ...BALEEN},
    "d3ddd438-7d1d-4bd9-9eb5-655298dd09b2": {name: "Sei Whale", ...BALEEN},
    "f198f99c-979a-4a31-922a-f0000a5c18c6": {name: "Gray Whale", ...BALEEN},
    "495921bd-99e0-4d73-8167-ede096731c83": {name: "Southern Right Whale", ...BALEEN},
    "78277eba-8a75-4f28-a41e-edf73f4d4014": {name: "Humpback Whale", ...BALEEN},
    "59f1a1a9-cf08-4418-9baf-b20ddd00ceb3": {name: "Gray Wolf", ...WOLF},
    "355114d7-d9b2-44bd-a567-cf23bd454456": {name: "Eurasian Wolf", ...WOLF},
    "7093e03a-669f-452b-a61a-021d619db4d4": {name: "Red Wolf", ...WOLF},
    "bc37d17e-df5e-4f0f-9ac0-4c375424874d": {name: "Ethiopian Wolf", ...WOLF},
    "7e7080ec-9c17-4a75-9d85-5a4f6a38e430": {name: "African Lion", ...LION},
    "cf736657-b518-4c8e-9ad5-fcc29cd490f3": {name: "Black Howler Monkey", ...HOWLER},
    "deaf44dd-c112-48b0-b4e8-bd6c8e483ce6": {name: "Mantled Howler Monkey", ...HOWLER},
    "decb3d60-21f1-4ccd-9e72-d3ce717982e2": {name: "Hoolock Gibbon", ...GIBBON},
    "a90258b3-b325-4eee-9759-e7c855efd336": {name: "Lar Gibbon", ...GIBBON},
    "aef35632-7e98-4a08-ae09-b58b3e0b3e73": {name: "Silvery Gibbon", ...GIBBON},
    "431a2c56-925d-4f51-bedb-4444f92821c6": {name: "Northern white-cheeked gibbon", ...GIBBON},
    "c513ebce-0421-4b92-8d29-a85ecc8e161d": {name: "Siamang", ...GIBBON, range: 2_000},
    "345709d8-1c8e-4bfa-ad81-51efb3bdbf9a": {name: "Cicada", ...CICADA},
    "aaa4fa05-74a7-4bf2-a770-6b59e444e2b0": {name: "Seventeen-year Cicada", ...CICADA},
    "21b390eb-b266-4aa5-b911-34364d9ff5ec": {name: "Green-winged Cicada", ...CICADA},
    "e54e0573-652d-4350-9c54-0d08ea0c5457": {name: "Hieroglyphic Cicada", ...CICADA}
};

/** Its kind's long call (by kind id, else its species id), or null. */
export function longCallOf(kind: string | null | undefined, species?: string | null): LongCall | null {
    return (kind && LONG_CALLS[kind]) || (species && LONG_CALLS[species]) || null;
}

/** How far (m) its own kind finds it by its call on an island `span` m across, or 0 (no long call). */
export function callReach(call: LongCall | null, span: number): number {
    return call ? Math.min(call.range, span) : 0;
}

/**
 * SENSES item 4 (owner 12-04, "elephants are able to know where other elephants are miles away"): a long call in the
 * scene: who called (by animal id; its model for its own kind), where from, when (epoch s on the shared clock) and how
 * far its own kind hear it (`callReach`).
 */
export type HeardCall = {caller: string; slug: string; x: number; z: number; at: number; reach: number; type: "territorial" | "contact"};
/** How long a listener stays turned to a long call (s), and sound's speed (m/s): the far ones hear it later. */
export const LONG_CALL_TURN_S = 6;
export const SOUND_M_S = 343;

/** The calling type its call plays as (the CALLS lane's types and poses): a howl or a roar head up, as a territorial call; the rest a contact call. */
export function longCallType(call: LongCall): HeardCall["type"] {
    return call.sound === "howl" || call.sound === "roar" ? "territorial" : "contact";
}

/** The long call of its own kind (same model) it hears now, other than its own, the latest heard; null if none. Pure. */
export function heardLongCall(me: {id: string; slug: string; x: number; z: number}, calls: readonly HeardCall[], now: number): HeardCall | null {
    let best: HeardCall | null = null;
    let bestAt = -Infinity;
    for (const c of calls) {
        if (c.caller === me.id || c.slug !== me.slug) continue;
        const d = Math.hypot(c.x - me.x, c.z - me.z);
        if (d > c.reach) continue;
        const heard = c.at + d / SOUND_M_S;
        if (now < heard || now > heard + LONG_CALL_TURN_S || heard <= bestAt) continue;
        best = c;
        bestAt = heard;
    }
    return best;
}

// MARK: The page's rule: which sense found it

/** The icon a line or prompt carries: an eye, a nose, an ear, a trail. */
export type Sense = "sight" | "smell" | "hearing" | "trail";
/** What it looks for: food (and the danger it watches for: its own detection), or a mate. */
export type SensePurpose = "prey" | "mate";

/**
 * Its leading sense for a purpose in its medium, as an icon's sense (the engine's `noseLeads` order: the nose wins a
 * tie): smell and pheromones a nose; sight, display and heat pits an eye; hearing, a call, echoes, vibration, the
 * lateral line and electroreception an ear. Unknown kind: sight.
 */
export function leadingSense(k: SearchKind | null, purpose: SensePurpose, medium: Medium): Exclude<Sense, "trail"> {
    return sensesBest(k, purpose, medium)[0];
}

/** Its senses for a purpose, best first (those it has at all; the nose first in a tie, then the eye, then the ear). */
function sensesBest(k: SearchKind | null, purpose: SensePurpose, medium: Medium): Array<Exclude<Sense, "trail">> {
    if (!k) return ["sight"];
    const water = medium === "swim";
    const levels: Array<[Exclude<Sense, "trail">, number]> =
        purpose === "mate"
            ? [
                  ["smell", Math.max(k.pheromone, k.smell)],
                  ["sight", Math.min(k.display, Math.max(k.sight, 1))],
                  ["hearing", k.hearing > 0 || k.call >= 2 ? k.call : 0]
              ]
            : [
                  ["smell", k.smell],
                  ["sight", Math.max(k.sight, !water ? k.heat : 0)],
                  ["hearing", Math.max(k.hearing, k.echo, k.vibration, water ? k.electro : 0, water ? k.lateral : 0)]
              ];
    const has = levels.filter(([, v]) => v > 0);
    if (!has.length) return ["sight"];
    return has.sort((a, b) => b[1] - a[1]).map(([s]) => s);
}

/** The steered animal sensing: its kind's senses, its drawn length, its medium, where it is and its eyes' height. */
export type SenseBody = {kind: SearchKind | null; len: number; medium: Medium; x: number; z: number; eye: number};
/**
 * What it might sense: where it is and the top of it; its long call's reach for an own kind it would find (0: none);
 * its trail's freshest point within reach (a tracker's, `freshestTrail`), or null.
 */
export type SenseTarget = {x: number; z: number; top: number; call?: number; trail?: TrailHit | null};
export type SenseContext = {
    purpose: SensePurpose;
    /** The wind while `wind_scent` is on, else null (no cone: its range as in still air). */
    wind: Wind | null;
    /** A clear line from (ax, ay, az) to (bx, by, bz) over the ground; absent: always clear. */
    clear?: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;
};

/**
 * Which sense finds it now, or null (it can't: no line, no prompt). Within its search range (the engine's, `searchM`),
 * its leading sense; sight needs a clear line, else the next sense it has. Past it: a nose downwind in the wind's cone
 * (the engine's scent factor), an own kind's long call (an ear), then a fresh trail (a tracker's).
 */
export function senseOf(me: SenseBody, target: SenseTarget, ctx: SenseContext): Sense | null {
    const d = Math.hypot(target.x - me.x, target.z - me.z);
    const purpose: Purpose = ctx.purpose;
    const range = searchRange(me.kind, purpose, me.medium, me.len);
    if (d <= range) {
        for (const sense of sensesBest(me.kind, ctx.purpose, me.medium)) {
            if (sense !== "sight" || !ctx.clear || ctx.clear(me.x, me.eye, me.z, target.x, target.top, target.z)) return sense;
        }
    }
    if (ctx.wind) {
        const nose = scentProfile(me.kind, ctx.purpose, me.medium, me.len);
        if (nose && d <= range * scentFactor(nose, ctx.wind, me.x - target.x, me.z - target.z, ctx.purpose === "mate")) return "smell";
    }
    if (ctx.purpose === "mate" && target.call && d <= target.call) return "hearing";
    if (target.trail) return "trail";
    return null;
}

/**
 * A clear line of sight over a ground (`ground(x, z)`, its drawn height): sampled every `step` m between the two eyes'
 * points, blocked where the ground rises over the line by more than `give`. Cheap (a hill or a dune between them hides it;
 * trees and rocks do not).
 */
export function clearOver(ground: (x: number, z: number) => number, step = 2, give = 0.15): NonNullable<SenseContext["clear"]> {
    return (ax, ay, az, bx, by, bz) => {
        const d = Math.hypot(bx - ax, bz - az);
        const n = Math.floor(d / step);
        for (let i = 1; i < n; i++) {
            const t = i / n;
            if (ground(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t + give) return false;
        }
        return true;
    };
}
