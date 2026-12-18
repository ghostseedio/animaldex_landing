/**
 * The environment layer's front door (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §2.4, amendments A1, A8):
 * the only environment code the scene and the live log carry before one is shown. Two cheap looks at what the record
 * hands the page: does a vegetation read carry a drought, a fire, a crop or an emergence; does a page of rows carry one of
 * the environment's rows. Only when one does is the app switch `ark_environment` read (`env-flag.ts`), and only when it is
 * on are the looks and the lines loaded (`env/scene.ts`, `env/lines.ts`: lazy chunks). Pure, import-free.
 */

/** The environment layer's event kinds (drought, wildfire, mast years and blooms, emergences). */
export const ENV_KINDS: readonly string[] = ["drought_began", "drought_ended", "fire_started", "fire_spread", "fire_out", "burned", "mast_began", "mast_ended", "emergence"];

/** A wild zone's keys that say an environment moment is on (or was: the drought's `droughtEnded`, a fire's `flushUntil`). */
const LEVEL_KEYS = ["drought", "droughtUntil", "droughtEnded", "fire", "mast", "mastType", "emergence"];

const object = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);

/** Whether a vegetation read (`{zones: {"wild|<zone>": {...}}}`) carries any environment moment. */
export function hasEnvLevels(raw: unknown): boolean {
    const zones = object(object(raw)?.zones);
    if (!zones) return false;
    for (const key of Object.keys(zones)) {
        if (key.indexOf("wild|") !== 0) continue;
        const zone = object(zones[key]);
        if (zone && LEVEL_KEYS.some((k) => k in zone && zone[k] !== null && zone[k] !== undefined)) return true;
    }
    return false;
}

/** Whether a page of rows (an array, or `{events: [...]}`) holds an environment row. */
export function hasEnvRows(raw: unknown): boolean {
    const list = Array.isArray(raw) ? raw : Array.isArray(object(raw)?.events) ? (object(raw)!.events as unknown[]) : [];
    return list.some((row) => ENV_KINDS.indexOf(String(object(row)?.kind)) >= 0);
}
