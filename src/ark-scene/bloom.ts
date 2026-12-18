/**
 * Mast years, blooms and insect emergences in the scene (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §13,
 * amendments C1-C2): the engine decides (AnimalDex `_shared/ark-ecology/mast.ts`, `emergence.ts`: which zone, which year,
 * how big a crop, which nights), the scene narrates. Everything here is a pure function of shared data, so every viewer
 * sees the same:
 *   - the record's vegetation read (`/api/ark/vegetation`): per wild zone, while a crop is on, `mast` (today's largest
 *     food multiplier, ramping in and out with the engine's capacity), `mastType` (mast | general_flowering | superbloom),
 *     `mastPhase` (flowers | crop) and `mastUntil` (the Ark day it ends); while an emergence is on, `emergence` (alates |
 *     mayflies) and `emergenceUntil`;
 *   - the record's `mast_began` / `mast_ended` / `emergence` rows (the live log's lines; the zone from the events read's
 *     `mast` / `emergence` object, else the raw payload, else where the row's kind lives on the wild island);
 *   - the Ark day now (the shared clock).
 *
 * What it gives the scene (`bloom-look.ts` and `emergence-look.ts` draw it): per zone, the blossom on the crowns, the
 * crop of nuts or fruit, the litter under the trees, a desert's carpet of flowers and its seed heads; per zone, the night's
 * swarm (termite alates rising from the mounds, mayflies over the water) and how strong it is.
 *
 * Behind the app switch `ark_environment` (`env-flag.ts`): with it off nothing here is ever called.
 */

import {ARK_ZONES, type ArkSnapshot, type ArkZone} from "@/ark-scene/types";
import {clamp01, smoothstep} from "@/ark-scene/drought";

/** The engine's mast zones and what each does (mast.ts MAST_ZONES). */
export const MAST_ZONES: Readonly<Partial<Record<ArkZone, MastType>>> = {woodland: "mast", mountains: "mast", rainforest: "general_flowering", desert: "superbloom"};
export type MastType = "mast" | "general_flowering" | "superbloom";
export type MastPhase = "flowers" | "crop";
/** The engine's emergence zones and their kind (emergence.ts EMERGENCE_ZONES). */
export const EMERGENCE_ZONES: Readonly<Partial<Record<ArkZone, EmergenceType>>> = {grassland: "alates", woodland: "alates", rainforest: "alates", desert: "alates", river_lake: "mayflies", wetland: "mayflies"};
export type EmergenceType = "alates" | "mayflies";
/**
 * Each emergence's nights as the engine's pulses (emergence.ts PULSES: the K share stood on the insects patch each night):
 * alates 0.5, 0.3, 0.15 (the first flight the biggest), mayflies 0.4, 1.0, 0.5 (the middle night the biggest). The scene
 * draws each night's swarm by its pulse over the type's biggest.
 */
export const EMERGENCE_PULSES: Readonly<Record<EmergenceType, readonly number[]>> = {alates: [0.5, 0.3, 0.15], mayflies: [0.4, 1.0, 0.5]};
/** After a crop's end its litter lies this many Ark days (acorns through the winter; Darley-Hill & Johnson 1981: most taken in months). */
export const LITTER_DAYS = 45;

export const MAST_KINDS = ["mast_began", "mast_ended"] as const;
export const EMERGENCE_KINDS = ["emergence"] as const;
export type BloomKind = (typeof MAST_KINDS)[number] | (typeof EMERGENCE_KINDS)[number];

/** A zone's crop as the read has it. */
export type MastState = {type: MastType; phase: MastPhase; mast: number; until: number | null};
/** A zone's emergence as the read has it. */
export type EmergenceState = {type: EmergenceType; until: number | null};
/** The record's blooms: per zone, and the read's Ark day. */
export type ArkBloom = {day: number | null; masts: Map<ArkZone, MastState>; emergences: Map<ArkZone, EmergenceState>};

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const finite = (value: unknown): number | null => {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? n : null;
};

/** Whether the vegetation read carries a crop or an emergence (a wild zone's `mast*` or `emergence*`). */
export function hasBloomLevels(raw: unknown): boolean {
    const zones = record(record(raw)?.zones);
    if (!zones) return false;
    return Object.entries(zones).some(([key, value]) => key.startsWith("wild|") && record(value) !== null && ("mast" in record(value)! || "mastType" in record(value)! || "emergence" in record(value)!));
}

/**
 * The vegetation read's blooms, checked: only the wild island's mast and emergence zones, each with the type the engine
 * gives that zone (a read that says otherwise is ignored), a finite multiplier at least 1.
 */
export function decodeBloomLevels(raw: unknown): ArkBloom {
    const body = record(raw);
    const read = record(body?.zones);
    const masts = new Map<ArkZone, MastState>();
    const emergences = new Map<ArkZone, EmergenceState>();
    for (const zone of ARK_ZONES) {
        const entry = record(read?.[`wild|${zone}`]);
        if (!entry) continue;
        const type = MAST_ZONES[zone];
        const mast = finite(entry.mast);
        if (type && entry.mastType === type && mast !== null && mast >= 1) {
            masts.set(zone, {type, phase: entry.mastPhase === "flowers" ? "flowers" : "crop", mast: Math.min(mast, 5), until: finite(entry.mastUntil)});
        }
        const kind = EMERGENCE_ZONES[zone];
        if (kind && entry.emergence === kind) emergences.set(zone, {type: kind, until: finite(entry.emergenceUntil)});
    }
    return {day: finite(body?.day), masts, emergences};
}

/** A crop's or an emergence's row as the log reads it. */
export type BloomRow = {id: string; kind: BloomKind; at: number; day: number | null; zone: ArkZone; type: MastType | EmergenceType; cue: string | null; species: {id: string | null; name: string}; from: number | null; until: number | null};

function rowsOf(raw: unknown): Array<Record<string, unknown>> {
    const list = Array.isArray(raw) ? raw : Array.isArray(record(raw)?.events) ? (record(raw)!.events as unknown[]) : [];
    return list.map(record).filter((row): row is Record<string, unknown> => row !== null);
}

/** Whether a page of rows holds a crop's or an emergence's row. */
export function hasBloomRows(raw: unknown): boolean {
    return rowsOf(raw).some((row) => row.kind === "mast_began" || row.kind === "mast_ended" || row.kind === "emergence");
}

/** The zone a row is about: the read's object (or the raw payload); else where the row's kind lives most on the wild island, among the type's zones. */
function bloomRowZone(row: Record<string, unknown>, said: Record<string, unknown> | null, zones: readonly ArkZone[], snapshot: Pick<ArkSnapshot, "animals"> | null): ArkZone | null {
    if (said && typeof said.zone === "string" && (zones as readonly string[]).includes(said.zone)) return said.zone as ArkZone;
    const species = typeof row.species_profile_id === "string" ? row.species_profile_id : null;
    if (!species || !snapshot) return null;
    const count = new Map<string, number>();
    for (const a of snapshot.animals) {
        const island = (a as {island?: unknown}).island;
        if (a.species_profile_id === species && (island === undefined || island === null || island === "wild") && (zones as readonly string[]).includes(a.zone)) count.set(a.zone, (count.get(a.zone) ?? 0) + 1);
    }
    let best: ArkZone | null = null;
    for (const zone of ARK_ZONES) if ((count.get(zone) ?? 0) > 0 && (best === null || (count.get(zone) ?? 0) > (count.get(best) ?? 0))) best = zone;
    return best;
}

/** The rows' crops and emergences, oldest first; one whose zone cannot be told is dropped. */
export function bloomRows(raw: unknown, snapshot: Pick<ArkSnapshot, "animals"> | null): BloomRow[] {
    const out: BloomRow[] = [];
    for (const row of rowsOf(raw)) {
        const kind = row.kind;
        if (kind !== "mast_began" && kind !== "mast_ended" && kind !== "emergence") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        if (!Number.isFinite(at)) continue;
        const mast = kind !== "emergence";
        const said = (mast ? record(row.mast) : record(row.emergence)) ?? record(row.payload);
        const table = (mast ? MAST_ZONES : EMERGENCE_ZONES) as Partial<Record<ArkZone, string>>;
        const zones = (Object.keys(table) as ArkZone[]).filter((zone) => !said || typeof said.type !== "string" || table[zone] === said.type);
        const zone = bloomRowZone(row, said, zones, snapshot);
        if (!zone) continue;
        const type = table[zone] as MastType | EmergenceType;
        out.push({
            id: String(row.id ?? `${kind}:${zone}:${at}`),
            kind,
            at,
            day: finite(row.ark_day),
            zone,
            type,
            cue: typeof said?.cue === "string" ? said.cue.slice(0, 20) : null,
            species: {id: typeof row.species_profile_id === "string" ? row.species_profile_id : null, name: typeof row.species === "string" ? row.species.slice(0, 120) : ""},
            from: finite(said?.from),
            until: finite(said?.until)
        });
    }
    return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

/** One zone's bloom look at an Ark day: blossom on the crowns, nuts or seeds, fruit, the litter, a desert's carpet. 0-1 each. */
export type BloomLook = {blossom: number; nuts: number; fruit: number; carpet: number; seeds: number; litter: number};
export const NO_BLOOM: BloomLook = {blossom: 0, nuts: 0, fruit: 0, carpet: 0, seeds: 0, litter: 0};

/**
 * How big a crop looks from its multiplier (the engine's capacity, already ramped in over 20 Ark days and out over 10): an
 * ordinary year's 1 shows nothing, a twofold crop most of the look, the threefold top of a strong mast all of it.
 */
export function cropShow(mast: number): number {
    return smoothstep(1.02, 2.6, mast);
}

/**
 * A zone's look at Ark day `day`: a mast year's nuts in the crowns and on the ground (the litter thickening as the crop
 * falls, lying LITTER_DAYS after the end); a general flowering's blossom, then its fruit and windfalls; a superbloom's carpet,
 * then its seed heads. `state` null with `ended` (the day a remembered crop ended): only the litter fading.
 */
export function bloomLookAt(state: MastState | null, day: number, ended: number | null = null): BloomLook {
    if (!state) {
        if (ended === null || !Number.isFinite(day) || day < ended) return NO_BLOOM;
        const left = 1 - smoothstep(ended, ended + LITTER_DAYS, day);
        return left > 0.001 ? {...NO_BLOOM, litter: left * 0.8} : NO_BLOOM;
    }
    const k = cropShow(state.mast);
    if (state.until !== null && Number.isFinite(day) && day >= state.until) return bloomLookAt(null, day, state.until);
    switch (state.type) {
        case "mast":
            return {...NO_BLOOM, nuts: k, litter: k};
        case "general_flowering":
            return state.phase === "flowers" ? {...NO_BLOOM, blossom: k} : {...NO_BLOOM, fruit: k, litter: k * 0.7};
        case "superbloom":
            return state.phase === "flowers" ? {...NO_BLOOM, carpet: k} : {...NO_BLOOM, seeds: k};
    }
}

/** Whether a look shows anything. */
export function bloomShows(look: BloomLook): boolean {
    return look.blossom > 0.001 || look.nuts > 0.001 || look.fruit > 0.001 || look.carpet > 0.001 || look.seeds > 0.001 || look.litter > 0.001;
}

/** A zone's emergence at Ark day `day`: the night's swarm (0-1, by the engine's pulse that night), 0 outside its nights. */
export function emergenceStrength(state: EmergenceState | null, day: number): number {
    if (!state || state.until === null || !Number.isFinite(day)) return 0;
    const pulses = EMERGENCE_PULSES[state.type];
    const from = state.until - pulses.length;
    if (day < from || day >= state.until) return 0;
    const night = Math.min(Math.floor(day - from), pulses.length - 1);
    // Eased in and out over the hour at each end (no swarm pops in or out).
    const edge = smoothstep(from, from + 0.04, day) * (1 - smoothstep(state.until - 0.04, state.until, day));
    return clamp01((pulses[night] / Math.max(...pulses)) * edge);
}

/**
 * The record's blooms over a visit: the latest read, and each zone's crop remembered after the read lets it go (its litter
 * fades LITTER_DAYS after its end), and each emergence remembered until its last night is over. Rows give the days when the
 * read is not there yet (`mast_began` / `emergence` carry from and until). Pure state: no clock of its own.
 */
export class BloomRecord {
    private read: ArkBloom | null = null;
    private masts = new Map<ArkZone, MastState>();
    private ended = new Map<ArkZone, number>();
    private emergences = new Map<ArkZone, EmergenceState>();

    setLevels(bloom: ArkBloom | null): void {
        this.read = bloom;
        bloom?.masts.forEach((state, zone) => this.masts.set(zone, state));
        bloom?.emergences.forEach((state, zone) => this.emergences.set(zone, state));
        // A crop the read no longer carries has ended: its litter from its last known end (or the read's day).
        this.masts.forEach((state, zone) => {
            if (bloom && !bloom.masts.has(zone)) {
                this.ended.set(zone, state.until ?? bloom.day ?? 0);
                this.masts.delete(zone);
            }
        });
    }

    /** The rows: an emergence's nights (before the read shows them); a crop's end. */
    addRows(rows: readonly BloomRow[]): void {
        for (const row of rows) {
            if (row.kind === "emergence" && row.until !== null && (row.type === "alates" || row.type === "mayflies")) {
                const known = this.emergences.get(row.zone);
                if (!known || known.until === null || row.until > known.until) this.emergences.set(row.zone, {type: row.type, until: row.until});
            }
            if (row.kind === "mast_ended" && row.until !== null && !this.masts.has(row.zone)) {
                const known = this.ended.get(row.zone);
                if (known === undefined || row.until > known) this.ended.set(row.zone, row.until);
            }
        }
    }

    /** Every zone's look at `day`. */
    looks(day: number): Map<ArkZone, BloomLook> {
        const out = new Map<ArkZone, BloomLook>();
        for (const zone of Object.keys(MAST_ZONES) as ArkZone[]) {
            const look = bloomLookAt(this.masts.get(zone) ?? null, day, this.ended.get(zone) ?? null);
            if (bloomShows(look)) out.set(zone, look);
        }
        return out;
    }

    /** Every zone's swarm at `day` (0-1), only those on. */
    swarms(day: number): Map<ArkZone, {type: EmergenceType; strength: number}> {
        const out = new Map<ArkZone, {type: EmergenceType; strength: number}>();
        this.emergences.forEach((state, zone) => {
            const strength = emergenceStrength(state, day);
            if (strength > 0.001) out.set(zone, {type: state.type, strength});
        });
        return out;
    }

    /** The read's Ark day (a page without the shared clock). */
    day(): number | null {
        return this.read?.day ?? null;
    }
}
