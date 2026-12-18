/**
 * Drought in the scene (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §2.4, §2.6 D-ENV-1 (c), §3.4): the engine
 * decides (a zone's failed rainy season, AnimalDex `_shared/ark-ecology/drought.ts`), the scene narrates. Everything here
 * is a pure function of shared data, so every viewer sees the same:
 *   - the record's vegetation (`/api/ark/vegetation`): per wild zone, while a drought is on, `drought` (today's severity,
 *     0-1: the share of the season's plant capacity lost) and `droughtUntil` (the Ark day the rains are back);
 *     `droughtEnded` (the Ark day the rains came back, for the green flush after it) when the read carries it;
 *   - the record's `drought_began` / `drought_ended` rows (the live log's lines; the zone from the read's `drought`, else
 *     the row's species' zone in the snapshot);
 *   - the Ark day now (the shared clock: `arkDayAt`), so the returning rains' front moves at the same place for everyone.
 *
 * What it gives the scene (`drought-look.ts` draws it):
 *   - per zone: `dry` (the look's dryness: straw grass, sparser tufts, cracked ground, shrunk ponds, dust), `flush` (the
 *     green flush after the rains), `rain` (the rain front of the returning rains) and `wet` (the ground they left wet);
 *   - the weather at the view (D-ENV-1 (c)): the calendar's rain thinned by the drought (rain days × (1 − severity): a
 *     deterministic share of the calendar's rain windows stays dry), the rains' front, dust haze over dry ground.
 *
 * Behind the app switch `ark_environment` (`env-flag.ts`): with it off nothing here is ever called.
 */

import {ARK_ZONES, type ArkSnapshot, type ArkZone} from "@/ark-scene/types";

/** The zones the engine can dry out (AnimalDex drought.ts DROUGHT_ZONES): wild, dry-land zones. */
export const DROUGHT_ZONES: readonly ArkZone[] = ["desert", "grassland", "wetland", "river_lake", "mountains", "seashore", "woodland", "rainforest"];
/** The engine's BREAK_DAYS: the drought breaks over its last this many Ark days (its severity falls to 0 at `until`). */
export const BREAK_DAYS = 10;
/** The returning rains: a heavy spell over the zone for this many Ark days from the break's start, its front crossing the zone in the first `FRONT_CROSS_DAYS`. */
export const RAINS_DAYS = 2.6;
export const FRONT_CROSS_DAYS = 0.6;
/** The ground they leave wet dries over this many Ark days after the spell. */
export const WET_DAYS = 8;
/**
 * The green flush after the rains (DESIGN §3.1: "the grass to plenty within one growing season", new shoots within days of
 * the first rain): rising from the break's start, full a day after the rains are back, gone by this many Ark days after.
 */
export const FLUSH_DAYS = 60;
/** The calendar's rain windows (ms): each is wet or kept dry as a whole, by a hash of the window and the zone. */
export const RAIN_WINDOW_MS = 3 * 3600_000;

export type DroughtZone = {
    /** Today's severity (the read's `drought`), 0-1. */
    severity: number;
    /** The Ark day the rains are back (the read's `droughtUntil`, or a `drought_ended` row's day), or null. */
    until: number | null;
};

/** The record's drought as the scene keeps it: per zone, and the read's Ark day. */
export type ArkDrought = {day: number | null; zones: Map<ArkZone, DroughtZone>};

/** One zone's look at an Ark day. */
export type DroughtLook = {dry: number; flush: number; rain: number; wet: number; severity: number; front: number};

const NONE: DroughtLook = {dry: 0, flush: 0, rain: 0, wet: 0, severity: 0, front: 1};

export const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
export const smoothstep = (a: number, b: number, v: number) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};

/** A deterministic unit draw (FNV-1a over the text), the same on every page. */
export function droughtHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const finite = (value: unknown): number | null => {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? n : null;
};

/** Whether the vegetation read carries any drought (a zone's `drought`, `droughtUntil` or `droughtEnded`). */
export function hasDroughtLevels(raw: unknown): boolean {
    const zones = record(record(raw)?.zones);
    if (!zones) return false;
    return Object.entries(zones).some(([key, value]) => key.startsWith("wild|") && record(value) !== null && ("drought" in record(value)! || "droughtUntil" in record(value)! || "droughtEnded" in record(value)!));
}

/**
 * The vegetation read's drought (`{day, zones: {"wild|grassland": {level, drought?, droughtUntil?, droughtEnded?}}}`),
 * checked: only the wild island's drought-capable zones; a zone with neither a severity nor a day says nothing.
 */
export function decodeDroughtLevels(raw: unknown): ArkDrought {
    const body = record(raw);
    const zones = new Map<ArkZone, DroughtZone>();
    const read = record(body?.zones);
    for (const zone of DROUGHT_ZONES) {
        const entry = record(read?.[`wild|${zone}`]);
        if (!entry) continue;
        const severity = finite(entry.drought);
        const until = finite(entry.droughtUntil);
        const ended = finite(entry.droughtEnded);
        if (severity === null && until === null && ended === null) continue;
        zones.set(zone, {severity: severity === null ? 0 : clamp01(severity), until: until ?? ended});
    }
    const day = finite(body?.day);
    return {day, zones};
}

/** A drought row as the log and the scene read it. */
export type DroughtRow = {id: string; kind: "drought_began" | "drought_ended"; at: number; day: number | null; zone: ArkZone; species: {id: string | null; name: string}; until: number | null};

/** Whether a page of rows holds a drought row. */
export function hasDroughtRows(raw: unknown): boolean {
    return rowsOf(raw).some((row) => row && (row.kind === "drought_began" || row.kind === "drought_ended"));
}

function rowsOf(raw: unknown): Array<Record<string, unknown>> {
    const list = Array.isArray(raw) ? raw : Array.isArray(record(raw)?.events) ? (record(raw)!.events as unknown[]) : [];
    return list.map(record).filter((row): row is Record<string, unknown> => row !== null);
}

/**
 * The zone a drought row is about: the read's `drought.zone` (or the raw `payload.zone`); else the zone where the row's
 * kind lives on the wild island in the snapshot (most of them; then the zones' order), as the engine's voice is the zone's
 * most numerous plant eater; else null.
 */
export function droughtRowZone(row: Record<string, unknown>, snapshot: Pick<ArkSnapshot, "animals"> | null): ArkZone | null {
    const said = record(row.drought) ?? record(row.payload);
    if (said && typeof said.zone === "string" && (DROUGHT_ZONES as readonly string[]).includes(said.zone)) return said.zone as ArkZone;
    const species = typeof row.species_profile_id === "string" ? row.species_profile_id : null;
    if (!species || !snapshot) return null;
    const count = new Map<ArkZone, number>();
    for (const animal of snapshot.animals) {
        const island = (animal as {island?: unknown}).island;
        if (animal.species_profile_id !== species || (island !== undefined && island !== null && island !== "wild")) continue;
        if (!(DROUGHT_ZONES as readonly string[]).includes(animal.zone)) continue;
        count.set(animal.zone, (count.get(animal.zone) ?? 0) + 1);
    }
    let best: ArkZone | null = null;
    for (const zone of ARK_ZONES) {
        const n = count.get(zone) ?? 0;
        if (n > 0 && (best === null || n > (count.get(best) ?? 0))) best = zone;
    }
    return best;
}

/** The rows' drought moments, oldest first: a row without a zone (none said, none found) is dropped. */
export function droughtRows(raw: unknown, snapshot: Pick<ArkSnapshot, "animals"> | null): DroughtRow[] {
    const out: DroughtRow[] = [];
    for (const row of rowsOf(raw)) {
        if (row.kind !== "drought_began" && row.kind !== "drought_ended") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        if (!Number.isFinite(at)) continue;
        const zone = droughtRowZone(row, snapshot);
        if (!zone) continue;
        const said = record(row.drought) ?? record(row.payload);
        const day = finite(row.ark_day);
        const until = row.kind === "drought_ended" ? (day ?? finite(said?.until)) : finite(said?.until);
        const name = typeof row.species === "string" ? row.species.slice(0, 120) : "";
        out.push({id: String(row.id ?? `${row.kind}:${zone}:${at}`), kind: row.kind, at, day, zone, species: {id: typeof row.species_profile_id === "string" ? row.species_profile_id : null, name}, until});
    }
    return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

/**
 * A zone's look at Ark day `day` (fractional: the shared clock), from its severity today and the day its rains are back.
 *   dry   = the severity eased (moderate ≈ 0.3-0.5, severe ≈ 0.6-0.8, extreme ≈ 0.9-1)
 *   rain  = the returning rains: a heavy spell from the break's start (`until − BREAK_DAYS`) for RAINS_DAYS
 *   front = how far the spell's front has crossed the zone (0-1, over FRONT_CROSS_DAYS)
 *   wet   = the ground the rains leave wet, drying over WET_DAYS after the spell
 *   flush = the green flush: from the break's start, full a day after the rains are back, gone FLUSH_DAYS after
 */
export function droughtLookAt(zone: DroughtZone | undefined, day: number): DroughtLook {
    if (!zone) return NONE;
    const severity = clamp01(zone.severity);
    let dry = smoothstep(0.12, 0.75, severity);
    let rain = 0;
    let wet = 0;
    let flush = 0;
    let front = 1;
    if (zone.until !== null && Number.isFinite(day)) {
        const into = day - (zone.until - BREAK_DAYS);
        if (into >= 0) {
            front = clamp01(into / FRONT_CROSS_DAYS);
            rain = smoothstep(0, 0.08, into) * (1 - smoothstep(RAINS_DAYS - 0.6, RAINS_DAYS, into));
            wet = smoothstep(0, 0.5, into) * (1 - smoothstep(RAINS_DAYS + 1, RAINS_DAYS + WET_DAYS, into));
            flush = smoothstep(0.5, BREAK_DAYS + 1, into) * (1 - smoothstep(BREAK_DAYS + 15, BREAK_DAYS + FLUSH_DAYS, into));
            // Past the rains' return the ground is no longer dry, whatever an old read says.
            if (day >= zone.until) dry = 0;
        }
    }
    return {dry, flush, rain, wet, severity: day >= (zone.until ?? Infinity) ? 0 : severity, front};
}

/** Every zone's look at Ark day `day`. */
export function droughtLooks(drought: ArkDrought | null, day: number): Map<ArkZone, DroughtLook> {
    const out = new Map<ArkZone, DroughtLook>();
    if (!drought) return out;
    drought.zones.forEach((state, zone) => out.set(zone, droughtLookAt(state, day)));
    return out;
}

/** Whether any zone shows anything at this look (a page with none draws nothing). */
export function droughtShows(looks: ReadonlyMap<ArkZone, DroughtLook>): boolean {
    return Array.from(looks.values()).some((look) => look.dry > 0.001 || look.flush > 0.001 || look.rain > 0.001 || look.wet > 0.001);
}

/**
 * The record's drought kept over a visit: the latest read, and each zone's `until` remembered from earlier reads and from
 * `drought_ended` rows, so the rains' front, the wet ground and the green flush go on after the read stops carrying the
 * zone (the engine drops it from the levels on the day the rains are back). Pure state: no clock of its own.
 */
export class DroughtRecord {
    private read: ArkDrought | null = null;
    private remembered = new Map<ArkZone, number>();

    /** A vegetation read (decoded). */
    setLevels(drought: ArkDrought | null): void {
        this.read = drought;
        drought?.zones.forEach((state, zone) => {
            if (state.until !== null) this.remembered.set(zone, state.until);
        });
    }

    /** The record's drought rows: an ended row is the day its zone's rains came back; a began row, its `until` when said. */
    addRows(rows: readonly DroughtRow[]): void {
        for (const row of rows) {
            if (row.until === null) continue;
            const known = this.remembered.get(row.zone);
            // (A later episode's day wins; an old row read after a newer one changes nothing.)
            if (known === undefined || row.until > known) this.remembered.set(row.zone, row.until);
        }
    }

    /** Every zone with a drought on, or one whose rains came back (remembered), as `droughtLooks` reads it. */
    state(): ArkDrought {
        const zones = new Map<ArkZone, DroughtZone>();
        for (const zone of DROUGHT_ZONES) {
            const read = this.read?.zones.get(zone);
            const until = read?.until ?? this.remembered.get(zone) ?? null;
            if (!read && until === null) continue;
            zones.set(zone, {severity: read?.severity ?? 0, until});
        }
        return {day: this.read?.day ?? null, zones};
    }
}

/** The weather the scene draws (the liveliness layer's environment), as far as a drought changes it. */
export type DroughtWeather = {rain: number; wetness: number; puddles?: number; storm: number; cloud: number; wind: number; fog: number; dust?: number};

/**
 * D-ENV-1 (c): the calendar's weather at the view, with the engine's drought over it. `here` is the zones' looks blended by
 * how much the view's ground is each (weights summing to at most 1).
 *   - Rain: a failed rainy season is fewer rain days (the deficit), so a share `severity` of the calendar's rain windows
 *     (RAIN_WINDOW_MS) is kept dry, chosen by a hash of the window: the rain over a drought zone is the calendar's ×
 *     (1 − severity) on average, and none at all in a dry window (as every viewer sees).
 *   - The returning rains: their spell over the zone (`rain`), heavy, with cloud and some storm (the rains often break in
 *     thunderstorms).
 *   - Dust: dry ground, no rain, a little wind: a warm haze (`dust`, 0-1), for the weather's fog.
 * Wetness and puddles stay the calendar's (the ground shader dries them per point, `drought-look.ts`), except the wet the
 * returning rains leave at the view. Returns the same object when nothing changes.
 */
export function droughtWeather<W extends DroughtWeather>(env: W, here: {severity: number; dry: number; rain: number; wet: number}, nowMs: number, key = "view"): W & {dust?: number} {
    if (here.severity <= 0.001 && here.dry <= 0.001 && here.rain <= 0.001 && here.wet <= 0.001) return env;
    const window = Math.floor(nowMs / RAIN_WINDOW_MS);
    const draw = droughtHash(`drought-rain|${window}|${key}`);
    // Kept: 1 in a wet window, 0 in a dry one, eased over a narrow band so a severity that changes slowly never flickers.
    const kept = smoothstep(here.severity - 0.04, here.severity + 0.04, draw);
    const rain = Math.max(env.rain * kept, here.rain);
    const storm = Math.max(env.storm, here.rain * 0.55);
    const cloud = Math.max(env.cloud * (1 - here.dry * 0.5), here.rain * 0.92);
    const wetness = Math.max(env.wetness, here.wet);
    const puddles = env.puddles === undefined ? undefined : Math.max(env.puddles, here.wet * 0.6);
    const dust = clamp01(here.dry * (1 - rain) * (1 - wetness) * (0.55 + 0.45 * clamp01(env.wind / 0.8)));
    const fog = env.fog * (1 - here.dry * 0.6);
    return {...env, rain, storm, cloud, wetness, ...(puddles === undefined ? {} : {puddles}), fog, dust};
}
