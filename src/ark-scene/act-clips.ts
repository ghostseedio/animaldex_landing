/**
 * ANIM-CLIPS: the strike, feed and sleep a rig lacks, from the Roblox game's own clips for the same skeleton (ANIM-PORT-2:
 * and its fight, run, climb and gallop, `ACT_CLIP_NAMES`)
 * (`act-clips.json` beside the v3 rig set, made by AnimalDex scripts/talking-models/rig/actclips_ship.py, picture-checked
 * on the web's own skin by fmoves_review.py, softened toward the idle by actclips_fix.py where it sank or tore; the
 * format is that of `fmove-clips.json`, with `act_clips` and the web's own names).
 *
 * Unlike the F-moves these keep the web's names (`strike`, `graze`, `sleep`) and are appended to the rig as it loads,
 * only where it has no clip of that name (`RigLibrary.addActClips`; `appendClips` never shadows one): every path that
 * asks the rig for a strike, a graze or a sleep (a hunt's or an order's strike, a meal, the schedule's peck, sleep and
 * rest, a replay) then finds it. A rig with its own never changes. Only on the very rig file the clips were converted
 * for (its set and version, the same bones); otherwise, and until the list and the bin are in, the rig plays as before.
 *
 * Scene switch: on by default, `?actclips=0` (or `globalThis.__arkActClips = false`) turns it off. Rollback on the
 * server: delete `ark-rig/v3/act-clips.json` (the list missing, nothing is added).
 */

import type {RigClip} from "@/ark-scene/rig-clips";

/**
 * The web names an act clip may fill: a strike, a feed (`graze`, played by meals, pecks and orders' eat) and a sleep;
 * ANIM-PORT-2: a fight (courts' and recipes' contests, an order's "go fight", a box or a play-fight on a rig without its
 * own; made from the rig's own threat posture and strike), and the gaits Roblox baked for the same skeleton that the rig
 * lacks (a bird's or a crab's run, a cat's or a monitor's climb, a marmot's gallop).
 */
export const ACT_CLIP_NAMES: readonly string[] = ["strike", "graze", "sleep", "fight", "run", "climb", "gallop"];
/** The act clips played by the distance covered: each must say its pace (`ground_speed`, model units a second). */
export const ACT_CLIP_MOVING: readonly string[] = ["run", "climb", "gallop"];

export type ArkActClipSpec = RigClip & {name: string; row: number; rows: number; base?: string};
export type ArkActClipSpecies = {set: 3 | 6; rig: string; file: string; bones: number; rows: number; clips: ArkActClipSpec[]};

/** The scene switch: on by default; `?actclips=0` turns it off, `__arkActClips` (true or false) wins over the address. */
export function arkActClipsOn(): boolean {
    const g = globalThis as {__arkActClips?: boolean; location?: {search?: string}};
    if (g.__arkActClips === true) return true;
    if (g.__arkActClips === false) return false;
    try {
        return new URLSearchParams(g.location?.search ?? "").get("actclips") !== "0";
    } catch {
        return true;
    }
}

/** Reads `act-clips.json` (as `fmove-clips.json`: unknown keys ignored, a malformed clip or species left out). */
export function decodeActClips(raw: unknown): Map<string, ArkActClipSpecies> | null {
    const root = raw as {kind?: unknown; version?: unknown; species?: Record<string, unknown>} | null;
    if (!root || root.kind !== "ark-act-clips" || root.version !== 1 || !root.species || typeof root.species !== "object") return null;
    const out = new Map<string, ArkActClipSpecies>();
    for (const [slug, value] of Object.entries(root.species)) {
        const s = value as Record<string, unknown> | null;
        if (!s || typeof s.rig !== "string" || typeof s.file !== "string" || !/^[0-9a-f]{12}\.act\.bin$/.test(s.file)) continue;
        const set = Number(s.set ?? 3);
        if (set !== 3 && set !== 6) continue;
        const bones = Number(s.bones);
        const rows = Number(s.rows);
        if (!Number.isInteger(bones) || bones < 1 || !Number.isInteger(rows) || rows < 2) continue;
        const clips: ArkActClipSpec[] = [];
        for (const c of Array.isArray(s.act_clips) ? (s.act_clips as Array<Record<string, unknown>>) : []) {
            if (!c || typeof c.name !== "string" || !ACT_CLIP_NAMES.includes(c.name) || (c.file !== undefined && c.file !== s.file)) continue;
            if (clips.some((have) => have.name === c.name)) continue;
            const row = Number(c.row);
            const clipRows = Number(c.rows);
            const seconds = Number(c.duration);
            if (!Number.isInteger(row) || row < 0 || !Number.isInteger(clipRows) || clipRows < 2 || row + clipRows > rows || !(seconds > 0)) continue;
            // (A gait without its pace would be played by the distance at no speed: left out.)
            const pace = Number(c.ground_speed);
            if (ACT_CLIP_MOVING.includes(c.name) && !(pace > 0 && Number.isFinite(pace))) continue;
            clips.push({...(c as object), name: c.name, row, rows: clipRows, seconds, frames: Number(c.frames) || clipRows - 1, loop: c.loop === true} as ArkActClipSpec);
        }
        if (clips.length) out.set(slug, {set, rig: s.rig, file: s.file, bones, rows, clips});
    }
    return out;
}

export type ArkActClipRigs = {
    /** The v3 rig folder (where `act-clips.json` and the bins are), or null: nothing is loaded. */
    base: string | null;
    /** The loaded rig of a species (its set, file version, bone count, and whether it has a clip), or null. */
    loaded: (slug: string) => {set: number; version?: string; bones: number; has: (name: string) => boolean} | null;
    add: (slug: string, set: 3 | 6, rig: string, bin: ArrayBuffer, clips: ArkActClipSpec[]) => boolean;
};

export type ArkActClips = {
    /** A rig has just loaded: its missing clips are asked for (the list first, once). */
    onRig: (slug: string) => void;
    dispose: () => void;
};

export function createArkActClips(rigs: ArkActClipRigs, fetcher: typeof fetch = (...args) => fetch(...args)): ArkActClips {
    let list: Map<string, ArkActClipSpecies> | null = null;
    let listing = false;
    /** Rigs that loaded before the list came: looked at once it is in. */
    const waiting = new Set<string>();
    /** Bins on their way, by species (a second load of the same rig while one is coming waits for it). */
    const loading = new Set<string>();
    const abort = new AbortController();
    let disposed = false;

    const wanted = (slug: string): {spec: ArkActClipSpecies; clips: ArkActClipSpec[]} | null => {
        const spec = list?.get(slug);
        const rig = rigs.loaded(slug);
        if (!spec || !rig) return null;
        // (Converted for another rig file: the rows would bend the wrong bones. As before until they are made again.)
        if (rig.set !== spec.set || rig.version !== spec.rig || rig.bones !== spec.bones) return null;
        const clips = spec.clips.filter((clip) => !rig.has(clip.name));
        return clips.length ? {spec, clips} : null;
    };

    const fetchBin = (slug: string) => {
        const want = wanted(slug);
        if (!want || loading.has(slug) || !rigs.base) return;
        loading.add(slug);
        fetcher(`${rigs.base}/${encodeURIComponent(slug)}/${want.spec.file}`, {signal: abort.signal})
            .then((response) => (response.ok ? response.arrayBuffer() : null))
            .then((bin) => {
                loading.delete(slug);
                if (disposed || !bin || bin.byteLength !== want.spec.rows * want.spec.bones * 24) return;
                // (The rig as it is now: let go meanwhile, or given its own since, nothing is added.)
                const now = wanted(slug);
                if (now) rigs.add(slug, want.spec.set, want.spec.rig, bin, now.clips);
            })
            .catch(() => {
                loading.delete(slug);
            });
    };

    const fetchList = () => {
        if (listing || !rigs.base) return;
        listing = true;
        fetcher(`${rigs.base}/act-clips.json`, {signal: abort.signal})
            .then((response) => (response.ok ? response.json() : null))
            .then((raw) => {
                if (disposed) return;
                list = decodeActClips(raw) ?? new Map();
                const slugs = Array.from(waiting);
                waiting.clear();
                slugs.forEach(fetchBin);
            })
            .catch(() => {
                if (!disposed) list = new Map();
                waiting.clear();
            });
    };

    return {
        onRig: (slug) => {
            if (disposed || !rigs.base) return;
            if (!list) {
                waiting.add(slug);
                fetchList();
                return;
            }
            fetchBin(slug);
        },
        dispose: () => {
            disposed = true;
            abort.abort();
            waiting.clear();
            loading.clear();
            list = null;
        }
    };
}
