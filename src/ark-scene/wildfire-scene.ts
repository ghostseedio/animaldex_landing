/**
 * Wildfire in the scene (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §5, §12 and amendment B1): the engine
 * decides (AnimalDex `_shared/ark-ecology/wildfire.ts`: lightning on cured fuel, the front, who dies, who flees), the scene
 * narrates. The public vegetation read carries each burning or recovering zone's fire as the engine stored it
 * (`zones["wild|<zone>"].fire`: a FireSpec with `out`; `burnt`; `flushUntil` once out), and the scene REPLAYS the front with
 * the same shared module (`positions/wildfire.ts`, a byte-identical, sha-pinned copy) on the same ground (the v3 positions
 * atlas's fire grid, `positions/fire-grid-v3.json`): every viewer sees the same front reach the same spot at the same Ark
 * moment, where the engine's animals died or fled.
 *
 * Pure: no three.js. `wildfire-look.ts` draws it (the flame line, smoke, the black scar, the flush); the reactive layer is
 * handed the flames as a chase so the animals ahead of the front run (`fireAgents`).
 *
 * Behind the app switch `ark_environment` (`env-flag.ts`): with it off nothing here is ever called.
 */

import gridFile from "@/ark-scene/positions/fire-grid-v3.json";
import {FIRE_BANDS, FLAME_DAYS, fireBurning, fireCellCentre, fireFront, flamingCells, type FireFront, type FireGrid, type FireSpec} from "@/ark-scene/positions/wildfire";
import {ARK_ZONES, type ArkSnapshot, type ArkZone} from "@/ark-scene/types";
import {clamp01, smoothstep} from "@/ark-scene/drought";

/** The engine's FLUSH_DAYS: the green flush on the burnt ground lasts this many Ark days after the fire is out. */
export const FIRE_FLUSH_DAYS = 60;
/** The scar's black fades into the flush over this share of the flush (charred stubble, then green). */
export const SCAR_SHARE = 0.4;
/** A fire is shown from its start until its flush is over. */
export const FIRE_KINDS = ["fire_started", "fire_spread", "fire_out", "burned"] as const;
export type FireKind = (typeof FIRE_KINDS)[number];

type GridFile = {x0: number; z0: number; cell: number; nx: number; nz: number; bands: string[]; runs: number[]};

let grid: FireGrid | null = null;
/** The wild island's fire grid (the atlas's, `fire-grid-v3.json` expanded), built once. */
export function wildFireGrid(file: GridFile = gridFile as GridFile): FireGrid {
    if (grid && file === (gridFile as GridFile)) return grid;
    const fuel: number[] = [];
    for (let i = 0; i < file.runs.length; i += 2) for (let k = 0; k < file.runs[i + 1]; k++) fuel.push(file.runs[i]);
    const out = {x0: file.x0, z0: file.z0, cell: file.cell, nx: file.nx, nz: file.nz, bands: file.bands.slice(), fuel};
    if (file === (gridFile as GridFile)) grid = out;
    return out;
}

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const ZONE_SET = new Set<string>(ARK_ZONES);

/** A fire as the scene keeps it: the engine's spec, the day it is out (the engine's, as the read says), its flush's end. */
export type SceneFire = {spec: FireSpec; out: number | null; burnt: number | null; flushUntil: number | null};

/** A FireSpec from the read, checked (every number finite, the winds [wx, wz, lb, ros] rows), or null. */
export function decodeFireSpec(raw: unknown): FireSpec | null {
    const f = record(raw);
    if (!f || typeof f.id !== "string" || typeof f.zone !== "string" || !ZONE_SET.has(f.zone)) return null;
    const nums = ["start", "until", "x", "z", "ros", "lb", "wx", "wz", "share"].map((k) => finite(f[k]));
    if (nums.some((n) => n === null)) return null;
    const [start, until, x, z, ros, lb, wx, wz, share] = nums as number[];
    const spec: FireSpec = {id: f.id.slice(0, 80), zone: f.zone, start, until, x, z, ros, lb, wx, wz, share};
    if (Array.isArray(f.winds)) {
        const winds = f.winds.filter((w): w is number[] => Array.isArray(w) && w.length >= 4 && w.slice(0, 4).every((n) => typeof n === "number" && Number.isFinite(n))).map((w) => w.slice(0, 4));
        if (winds.length === f.winds.length && winds.length) spec.winds = winds;
    }
    return spec;
}

/** Whether the vegetation read carries a fire (a wild zone's `fire`). */
export function hasFireLevels(raw: unknown): boolean {
    const zones = record(record(raw)?.zones);
    return Boolean(zones && Object.keys(zones).some((key) => key.startsWith("wild|") && record(record(zones[key])?.fire) !== null));
}

/** The read's fires (`zones["wild|<zone>"].fire`, `.burnt`, `.flushUntil`), checked, in start order. */
export function decodeFireLevels(raw: unknown): SceneFire[] {
    const zones = record(record(raw)?.zones);
    const out: SceneFire[] = [];
    if (!zones) return out;
    for (const zone of ARK_ZONES) {
        const entry = record(zones[`wild|${zone}`]);
        const spec = entry ? decodeFireSpec(entry.fire) : null;
        if (!spec || spec.zone !== zone) continue;
        out.push({spec, out: finite(record(entry!.fire)?.out), burnt: finite(entry!.burnt), flushUntil: finite(entry!.flushUntil)});
    }
    return out.sort((a, b) => a.spec.start - b.spec.start || (a.spec.id < b.spec.id ? -1 : 1));
}

/** A fire row as the log reads it. */
export type FireRow = {id: string; kind: FireKind; at: number; day: number | null; zone: ArkZone; fire: string | null; species: string; animal: {id: string; name: string; species_profile_id: string | null} | null};

function rowsOf(raw: unknown): Array<Record<string, unknown>> {
    const list = Array.isArray(raw) ? raw : Array.isArray(record(raw)?.events) ? (record(raw)!.events as unknown[]) : [];
    return list.map(record).filter((row): row is Record<string, unknown> => row !== null);
}

/** Whether a page of rows holds a fire row. */
export function hasFireRows(raw: unknown): boolean {
    return rowsOf(raw).some((row) => (FIRE_KINDS as readonly unknown[]).includes(row.kind));
}

/** The zone a fire row is about: the read's `fire.zone` (or the raw payload's), a burned animal's own zone, else the row's kind's wild zone. */
function fireRowZone(row: Record<string, unknown>, snapshot: Pick<ArkSnapshot, "animals"> | null): ArkZone | null {
    const said = record(row.fire) ?? record(row.payload);
    if (said && typeof said.zone === "string" && ZONE_SET.has(said.zone)) return said.zone as ArkZone;
    const animal = record(row.animal);
    if (animal && typeof animal.zone === "string" && ZONE_SET.has(animal.zone)) return animal.zone as ArkZone;
    const species = typeof row.species_profile_id === "string" ? row.species_profile_id : null;
    if (!species || !snapshot) return null;
    const count = new Map<string, number>();
    for (const a of snapshot.animals) if (a.species_profile_id === species && (a.island === undefined || a.island === null || a.island === "wild")) count.set(a.zone, (count.get(a.zone) ?? 0) + 1);
    let best: ArkZone | null = null;
    for (const zone of ARK_ZONES) if ((count.get(zone) ?? 0) > 0 && (best === null || (count.get(zone) ?? 0) > (count.get(best) ?? 0))) best = zone;
    return best;
}

/** The rows' fire moments, oldest first; one whose zone cannot be told is dropped (a burned row needs its animal's name). */
export function fireRows(raw: unknown, snapshot: Pick<ArkSnapshot, "animals"> | null): FireRow[] {
    const out: FireRow[] = [];
    for (const row of rowsOf(raw)) {
        const kind = row.kind as FireKind;
        if (!(FIRE_KINDS as readonly string[]).includes(kind)) continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const zone = fireRowZone(row, snapshot);
        if (!Number.isFinite(at) || !zone) continue;
        const a = record(row.animal);
        const animal = a && typeof a.id === "string" && typeof a.name === "string" && a.name ? {id: a.id, name: a.name.slice(0, 120), species_profile_id: typeof a.species_profile_id === "string" ? a.species_profile_id : null} : null;
        if (kind === "burned" && !animal) continue;
        const said = record(row.fire) ?? record(row.payload);
        out.push({id: String(row.id ?? `${kind}:${zone}:${at}`), kind, at, day: finite(row.ark_day), zone, fire: typeof said?.fire === "string" ? said.fire : typeof said?.id === "string" ? said.id : null, species: typeof row.species === "string" ? row.species.slice(0, 120) : "", animal});
    }
    return out.sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
}

/** A spec's key: a fire replays the same front for as long as its spec is the same. */
export function fireKey(spec: FireSpec): string {
    return JSON.stringify([spec.id, spec.zone, spec.start, spec.until, spec.x, spec.z, spec.ros, spec.lb, spec.wx, spec.wz, spec.share, spec.winds ?? null]);
}

/**
 * The fires kept over a visit: the latest read's, and each fire seen earlier (until its flush is over), so the scar and
 * the flush go on whatever a later read leaves out. Fronts are built once per spec.
 */
export class FireRecord {
    private fires = new Map<string, SceneFire>();
    private fronts = new Map<string, FireFront>();

    constructor(private readonly gridOf: () => FireGrid = wildFireGrid) {}

    setLevels(fires: readonly SceneFire[]): void {
        for (const fire of fires) this.fires.set(fire.spec.id, fire);
    }

    /** The front of a fire (the shared module's replay on the atlas's grid). */
    front(fire: SceneFire): FireFront {
        const key = fireKey(fire.spec);
        let front = this.fronts.get(key);
        if (!front) {
            front = fireFront(this.gridOf(), fire.spec);
            this.fronts.set(key, front);
        }
        return front;
    }

    /** The fires showing at Ark day `day` (lit, flush not over), in start order. */
    showing(day: number): Array<{fire: SceneFire; front: FireFront; flushUntil: number}> {
        const out: Array<{fire: SceneFire; front: FireFront; flushUntil: number}> = [];
        Array.from(this.fires.values())
            .sort((a, b) => a.spec.start - b.spec.start || (a.spec.id < b.spec.id ? -1 : 1))
            .forEach((fire) => {
                if (day < fire.spec.start) return;
                const front = this.front(fire);
                const flushUntil = fire.flushUntil ?? front.out + FIRE_FLUSH_DAYS;
                if (day >= flushUntil || front.burnt === 0) return;
                out.push({fire, front, flushUntil});
            });
        return out;
    }

    /** Whether any fire is known at all. */
    any(): boolean {
        return this.fires.size > 0;
    }
}

/** A burning or recovering fire's look at Ark day `day`. */
export type FireLook = {burning: boolean; scar: number; flush: number; smoke: number};

/** The fire's look: burning, the scar's black (fading into the flush), the flush's green, the smoke (gone soon after it is out). */
export function fireLookAt(front: FireFront, flushUntil: number, day: number): FireLook {
    const out = front.out;
    const span = Math.max(flushUntil - out, 1);
    const scar = day < front.spec.start ? 0 : 1 - smoothstep(out, out + span * SCAR_SHARE, day);
    const flush = day < out ? 0 : smoothstep(out + 0.5, out + 6, day) * (1 - smoothstep(flushUntil - span * 0.3, flushUntil, day));
    const smoke = day < front.spec.start ? 0 : fireBurning(front, day) ? 1 : 1 - smoothstep(out, out + 0.08, day);
    return {burning: fireBurning(front, day), scar, flush, smoke};
}

/** The day's wind of a fire (its `winds` row for the Ark day, else the spec's): a unit vector toward which it blows. */
export function fireWind(spec: FireSpec, day: number): {x: number; z: number} {
    const winds = spec.winds;
    if (!winds || !winds.length) return {x: spec.wx, z: spec.wz};
    const k = Math.min(Math.max(Math.floor(day) - Math.floor(spec.start), 0), winds.length - 1);
    return {x: winds[k][0], z: winds[k][1]};
}

/**
 * Points along the flame line: up to `max` of the flaming cells, evenly through them in arrival order (the same for every
 * viewer), each with its arrival day. The flames, the smoke's columns and the fleeing all start from these.
 */
export function flamePoints(gridIn: FireGrid, front: FireFront, day: number, max: number): Array<{x: number; z: number; at: number}> {
    const cells = flamingCells(front, day);
    const out: Array<{x: number; z: number; at: number}> = [];
    if (!cells.length || max <= 0) return out;
    const step = cells.length / Math.min(max, cells.length);
    for (let k = 0; k < Math.min(max, cells.length); k++) {
        const c = cells[Math.floor(k * step)];
        const centre = fireCellCentre(gridIn, c);
        out.push({x: centre.x, z: centre.z, at: front.at[c]});
    }
    return out;
}

/** A fire's band spread share at a cell (how fiercely it burns there: grass 1 … forest litter 0.1), 0 off its fuel. */
export function fireFierceness(gridIn: FireGrid, c: number): number {
    const f = c >= 0 && c < gridIn.fuel.length ? gridIn.fuel[c] : -1;
    return f >= 0 ? FIRE_BANDS[gridIn.bands[f]].spread : 0;
}

/**
 * The burn map's texels (RGBA bytes, the grid's nx × nz): RG the arrival (16 bits, Ark days after `base` over `span`), B 255
 * where a fire burns the cell, A the fire's index (its `out` and flush in the shader's table). Later fires over earlier
 * ones. Pure: the same fires give the same bytes on every page.
 */
export function burnMapBytes(gridIn: FireGrid, fronts: ReadonlyArray<FireFront>, base: number, span: number, out = new Uint8Array(gridIn.nx * gridIn.nz * 4)): Uint8Array {
    out.fill(0);
    fronts.forEach((front, index) => {
        for (let k = 0; k < front.burnt; k++) {
            const c = front.cells[k];
            const rel = Math.round(clamp01((front.times[k] - base) / span) * 65535);
            out[c * 4] = rel >> 8;
            out[c * 4 + 1] = rel & 255;
            out[c * 4 + 2] = 255;
            out[c * 4 + 3] = Math.min(index, 3);
        }
    });
    return out;
}

/** The weather at the view with a fire's smoke in it (`smoke`, 0-1, for the weather's fog). The same object with none. */
export function fireWeather<W extends {fog: number; smoke?: number}>(env: W, smoke: number): W & {smoke?: number} {
    if (smoke <= 0.001) return env;
    return {...env, smoke: Math.max(env.smoke ?? 0, smoke)};
}

/** The fires' flames as the reactive layer's chasers: animals ahead of the front run from them (a chase's scatter). */
export const FIRE_AGENT_LENGTH = 5;
export const FIRE_FLAMES_MAX = 900;
export const FIRE_AGENTS_MAX = 10;
export {FLAME_DAYS};
