/**
 * INJURIES in the scene (lane INJURIES, 2026-12-19; AnimalDex docs/ark/injuries.md): an animal with an open injury of a leg, a wing, a
 * fin or a tail moves with it, by how much of its pace the injury costs now (the engine's `fx.pace`, faded as a temporary one heals:
 * `voyage_injured_v1` through `/api/ark/injured`). Other places (an eye, the face, the neck, the back, a flank, the skin) show nothing.
 *
 *   ground (a leg)          a hitch: the two halves of each stride take unequal time (the hurt leg's step hurried, the sound one's
 *                           held), the body dipping onto the sound leg and leaning off the hurt side
 *   air (a wing)            an uneven wingbeat (one stroke hurried) and a list toward the hurt wing, wobbling with each beat
 *   water (a fin, a tail)   a weaker beat: its swim played slower, and a slight list
 *
 * Its path is the shared schedule's (every viewer sees it in the same place at the same time), so the limp is in how it moves, not
 * where it is. Looping gaits on a rig only: everything else is exactly as before, and with nobody hurt nothing here runs. PURE.
 */

export type LimpMedium = "ground" | "air" | "water";

/** One row of `voyage_injured_v1`: an animal, where it is hurt, whether it lasts, and its pace loss now (0-1). */
export type ArkInjuredRow = {animalId: string; region: string; perm: boolean; pace: number};

/** An animal's limp by how it moves: its leg's, its wing's and its swimming (fin or tail) pace loss now (0-1). */
export type ArkLimp = {leg: number; wing: number; swim: number};

/** The most of a stride's (or a beat's) timing an injury can skew: a = HITCH x pace, at most HITCH_MOST. */
export const LIMP_HITCH = 0.7;
export const LIMP_HITCH_MOST = 0.45;
/** A walker's dip onto its sound leg (a share of its drawn length, x pace) and its lean off the hurt side (radians, x pace). */
export const LIMP_DIP = 0.03;
export const LIMP_LEAN = 0.07;
/** A flier's list toward its hurt wing and its wobble each beat (radians, x pace). */
export const LIMP_WING_LIST = 0.09;
export const LIMP_WING_WOBBLE = 0.05;
/** A swimmer's beat at full pace loss: its swim played at (1 - SWIM_WEAK x pace) of its pace; its list (radians, x pace). */
export const LIMP_SWIM_WEAK = 0.45;
export const LIMP_SWIM_LIST = 0.05;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGIONS: ReadonlySet<string> = new Set(["leg", "wing", "fin", "tail", "eye", "face", "neck", "back", "flank", "skin"]);
const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function number(value: unknown): number | null {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? n : null;
}

/** `voyage_injured_v1`'s rows (`animal_id`, or the route's own `animalId`), or `{injured: [...]}`; anything broken is left out. */
export function decodeArkInjured(raw: unknown): ArkInjuredRow[] {
    const rows = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {injured?: unknown}).injured) ? (raw as {injured: unknown[]}).injured : [];
    const out: ArkInjuredRow[] = [];
    for (const row of rows.slice(0, 5000)) {
        if (!row || typeof row !== "object") continue;
        const r = row as Record<string, unknown>;
        const id = typeof r.animal_id === "string" ? r.animal_id : typeof r.animalId === "string" ? r.animalId : null;
        const region = typeof r.region === "string" ? r.region : null;
        const pace = number(r.pace);
        if (!id || !UUID.test(id) || !region || !REGIONS.has(region) || pace === null) continue;
        out.push({animalId: id.toLowerCase(), region, perm: r.perm === true, pace: clamp01(pace)});
    }
    return out;
}

/** Each hurt animal's limp (by its lowercased id): the worst pace loss of its legs, its wings, and its fins and tail. */
export function arkLimps(rows: readonly ArkInjuredRow[]): Map<string, ArkLimp> {
    const out = new Map<string, ArkLimp>();
    for (const row of rows) {
        const key = row.region === "leg" ? "leg" : row.region === "wing" ? "wing" : row.region === "fin" || row.region === "tail" ? "swim" : null;
        if (!key || !(row.pace > 0)) continue;
        const limp = out.get(row.animalId) ?? {leg: 0, wing: 0, swim: 0};
        limp[key] = Math.max(limp[key], clamp01(row.pace));
        out.set(row.animalId, limp);
    }
    return out;
}

/** How much it limps in what it is doing now (0: not at all). */
export function limpShare(limp: ArkLimp | null | undefined, medium: LimpMedium): number {
    if (!limp) return 0;
    return clamp01(medium === "ground" ? limp.leg : medium === "air" ? limp.wing : limp.swim);
}

/** The skew of a stride's or a beat's timing for a share (0 to LIMP_HITCH_MOST). */
export function limpHitch(share: number): number {
    return Math.min(LIMP_HITCH_MOST, LIMP_HITCH * clamp01(share));
}

const frac = (phase: number) => phase - Math.floor(phase);

/**
 * The gait clip's pace this moment, as a multiple of its own: on the ground and in the air the cycle's first half is hurried and its
 * second held (1 + a cos 2πf, f the point in the cycle; over a whole cycle it averages a touch slower, √(1 - a²)); in the water a
 * weaker, slower beat throughout.
 */
export function limpRate(phase: number, share: number, medium: LimpMedium): number {
    const s = clamp01(share);
    if (s <= 0) return 1;
    if (medium === "water") return 1 - LIMP_SWIM_WEAK * s;
    return 1 + limpHitch(s) * Math.cos(TAU * frac(phase));
}

/**
 * A phase the scene sets directly (a flight frame's clock-driven beat) skewed the same way: f + (a / 2π) sin 2πf within each cycle
 * (the integral of `limpRate`, so it never runs backwards and each cycle still starts and ends where it did). The water's slower beat
 * cannot be set on a clock-driven phase: unchanged there.
 */
export function limpWarp(phase: number, share: number, medium: LimpMedium): number {
    const s = clamp01(share);
    if (s <= 0 || medium === "water") return phase;
    const f = frac(phase);
    return Math.floor(phase) + f + (limpHitch(s) / TAU) * Math.sin(TAU * f);
}

/**
 * The body's own movement with it at this point of the cycle: `dip` (m, down) and `roll` (radians, added to its roll). A walker dips
 * onto its sound leg in the held half of its stride and leans off the hurt side; a flier lists toward its hurt wing and wobbles with
 * each beat; a swimmer lists a little.
 */
export function limpBody(phase: number, share: number, medium: LimpMedium, length: number): {dip: number; roll: number} {
    const s = clamp01(share);
    if (s <= 0) return {dip: 0, roll: 0};
    const wave = Math.sin(TAU * frac(phase));
    if (medium === "ground") {
        const down = Math.max(0, -wave);
        return {dip: LIMP_DIP * s * Math.max(length, 0) * down * down, roll: LIMP_LEAN * s * (0.35 + 0.65 * wave)};
    }
    if (medium === "air") return {dip: 0, roll: s * (LIMP_WING_LIST + LIMP_WING_WOBBLE * wave)};
    return {dip: 0, roll: LIMP_SWIM_LIST * s};
}
