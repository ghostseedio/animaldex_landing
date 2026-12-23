/**
 * The pure rules of the moment's 3D replay (`/ark/moment/<event>`): when it may play in the 3D Ark, and when it stops
 * on its last frame. Everything else (words and icons) is the fallback.
 */

/** The replays the 3D Ark can act that are a death or an escape. A fight's row is not one of them. */
const PLAYS = new Set(["meal", "escaped", "death", "extinct"]);
/** A replay runs at least this long and never longer (clip seconds). */
export const MOMENT_MIN_S = 6;
export const MOMENT_MAX_S = 12;
/** Kept after the telling moment (the catch, the miss, the body lying): short, so nothing is watched being eaten. */
export const MOMENT_AFTER_S = 2.5;

export function survivalMomentPlays(kind: string): boolean {
    return PLAYS.has(kind);
}

/** Every one of the cast has a model in the set (`manifest.json`): a placeholder figure is never the killer. */
export function survivalMomentModelled(manifest: unknown, slugs: ReadonlyArray<string | null | undefined>): boolean {
    const row = manifest as {models?: Record<string, unknown>; fallback?: Record<string, unknown>} | null;
    if (!row?.models || !slugs.length) return false;
    return slugs.every((slug) => Boolean(slug && (row.models![slug] || row.fallback?.[slug])));
}

/** Whether anyone of the cast was really in the picture (the shot's own count, `report().seen`): a third of the act's frames. */
export function survivalMomentSeen(seen: Record<string, {frames: number; shown: number}>): boolean {
    return Object.values(seen).some((row) => row.frames > 0 && row.shown / row.frames >= 1 / 3);
}

/** Whether to stop on this frame: `keyAt` the telling moment, `doneAt` the act's end (clip seconds; null: not yet). */
export function survivalMomentOver(t: number, keyAt: number | null, doneAt: number | null): boolean {
    if (t >= MOMENT_MAX_S) return true;
    const told = keyAt ?? doneAt;
    return told !== null && t >= Math.max(told + MOMENT_AFTER_S, MOMENT_MIN_S);
}
