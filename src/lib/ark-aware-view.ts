/**
 * ARK-AWARE, what the person's own animal can be pointed at and how it is being guided, read from the Ark scene (client contract
 * ~/AnimalDex-work/ark-aware/SPEC.md sections 1 and 2). Pure over a small scene-shaped object (the scene handle's own methods), so the
 * page, the embed (`public/ark/embed.html` through `window.AnimalDexArk.arkInView`, for the iOS and Android WebViews) and the tests all
 * use one builder.
 *
 *  - `visibleAnimals`: the animals actually in view (in front of the camera, on screen), nearest first, at most 12, with their place on the
 *    screen (0..1), their distance in metres from the animal in focus and what the scene says they are doing. The person's own animal
 *    is never in the list. The server re-reads each by its id; nothing here is trusted but the id.
 *  - `guideProbe`: while guiding, how the guided animal is moving (still, walk, run), the animal it is heading at (the scene's nearest
 *    animal within ~60 m of its heading), and deep water under it.
 */

import {awareDoingWord, isAwareId, type AwareGuide} from "@/lib/ark-aware";

/** At most this many animals are told (SPEC section 2). */
export const AWARE_VISIBLE_MOST = 12;
/** An animal further than this from the animal in focus is out of what it can be asked about from here. */
export const AWARE_VISIBLE_FAR_M = 600;
/** "Toward": the nearest animal within this far of the guided animal's heading, inside this angle. */
export const AWARE_TOWARD_M = 60;
export const AWARE_TOWARD_ANGLE = (30 * Math.PI) / 180;

type Located = {x: number; y: number; z: number; height?: number; length?: number; yaw?: number; shown?: boolean; under?: number};
type Near = {id: string; drawn?: boolean; town?: boolean; distance?: number | null};

/** The parts of the scene handle this reads (all optional: a scene without them gives an empty list). */
export type AwareScene = {
    practiceNearby?: (limit: number) => Near[];
    practiceRoster?: () => Near[];
    practiceState?: (id: string) => Near | null;
    locate?: (id: string) => Located | null;
    screenOf?: (x: number, y: number, z: number, out: {x: number; y: number; front: boolean}) => {x: number; y: number; front: boolean};
    relationView?: () => {width: number; height: number};
    animalStatus?: (id: string) => {activity?: string | null} | null;
};

/** One animal as the chat request carries it (`visible_animals`). */
export type VisibleAnimal = {id: string; x: number; y: number; dist_m: number; doing?: string};

const round = (value: number, digits: number) => {
    const k = 10 ** digits;
    return Math.round(value * k) / k;
};

/**
 * The animals on screen, nearest first. `ownId`: the person's own animal (left out; also where distances are measured from when it can
 * be located, else from the camera). `viewSize`: the scene's view in pixels when `relationView` is not there.
 */
export function visibleAnimals(scene: AwareScene | null | undefined, options: {ownId?: string | null; viewSize?: {width: number; height: number}; limit?: number} = {}): VisibleAnimal[] {
    if (!scene || !scene.locate || !scene.screenOf) return [];
    const ownId = options.ownId?.toLowerCase() ?? null;
    let view = options.viewSize ?? null;
    try {
        view = scene.relationView?.() ?? view;
    } catch {
        // the scene's own size stands in
    }
    if (!view || !(view.width > 0) || !(view.height > 0)) return [];
    const own = ownId ? safeLocate(scene, ownId) : null;
    const seen = new Set<string>();
    const pool: Near[] = [];
    try {
        pool.push(...(scene.practiceNearby?.(AWARE_VISIBLE_MOST * 4) ?? []));
        // The person's other animals are drawn animals too ("go and say hello to my otter").
        pool.push(...(scene.practiceRoster?.() ?? []));
    } catch {
        return [];
    }
    const ownTown = ownId ? scene.practiceState?.(ownId)?.town ?? null : null;
    const out: Array<VisibleAnimal & {sort: number}> = [];
    const point = {x: 0, y: 0, front: false};
    for (const item of pool) {
        const id = typeof item.id === "string" ? item.id.toLowerCase() : "";
        if (!isAwareId(id) || id === ownId || seen.has(id)) continue;
        seen.add(id);
        if (item.drawn === false) continue;
        if (ownTown !== null && item.town !== undefined && item.town !== ownTown) continue;
        const at = safeLocate(scene, id);
        if (!at || at.shown === false) continue;
        scene.screenOf(at.x, at.y + (at.height ?? 0) * 0.5, at.z, point);
        if (!point.front) continue;
        const x = point.x / view.width;
        const y = point.y / view.height;
        if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) continue;
        const metres = own ? Math.hypot(at.x - own.x, at.z - own.z) : typeof item.distance === "number" ? item.distance : null;
        if (metres === null || !Number.isFinite(metres) || metres > AWARE_VISIBLE_FAR_M) continue;
        const doing = awareDoingWord(scene.animalStatus?.(id)?.activity ?? null);
        out.push({id, x: round(x, 2), y: round(y, 2), dist_m: Math.round(metres), ...(doing ? {doing} : {}), sort: metres});
    }
    out.sort((a, b) => a.sort - b.sort);
    return out.slice(0, Math.min(options.limit ?? AWARE_VISIBLE_MOST, AWARE_VISIBLE_MOST)).map(({sort: _sort, ...animal}) => animal);
}

function safeLocate(scene: AwareScene, id: string): Located | null {
    try {
        return scene.locate?.(id) ?? null;
    } catch {
        return null;
    }
}

/** The embed's answer to the host's `{type:"ark:in-view?"}`: `{type:"ark:in-view", animals:[{id,x,y,distance,activity}]}`. */
export function inViewForHost(scene: AwareScene | null | undefined, options: {ownId?: string | null} = {}): {type: "ark:in-view"; animals: Array<{id: string; x: number; y: number; distance: number; activity?: string}>} {
    return {
        type: "ark:in-view",
        animals: visibleAnimals(scene, {ownId: options.ownId ?? null, viewSize: typeof window !== "undefined" ? {width: window.innerWidth, height: window.innerHeight} : undefined}).map((animal) => ({
            id: animal.id, x: animal.x, y: animal.y, distance: animal.dist_m, ...(animal.doing ? {activity: animal.doing} : {})
        }))
    };
}

/** The host's `ark:in-view` answer as the chat request carries it. Anything unreadable is dropped; more than 12 are cut. */
export function visibleFromHost(message: unknown): VisibleAnimal[] {
    const animals = message && typeof message === "object" && Array.isArray((message as {animals?: unknown}).animals) ? (message as {animals: unknown[]}).animals : [];
    const out: VisibleAnimal[] = [];
    for (const item of animals) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        const id = typeof r.id === "string" ? r.id.toLowerCase() : "";
        if (!isAwareId(id) || out.some((a) => a.id === id)) continue;
        const x = Number(r.x), y = Number(r.y), d = Number(r.distance ?? r.dist_m);
        if (![x, y, d].every(Number.isFinite)) continue;
        const doing = typeof r.activity === "string" ? awareDoingWord(r.activity) : typeof r.doing === "string" ? awareDoingWord(r.doing) : undefined;
        out.push({id, x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)), dist_m: Math.max(0, Math.round(d)), ...(doing ? {doing} : {})});
        if (out.length >= AWARE_VISIBLE_MOST) break;
    }
    return out;
}

// ---------------------------------------------------------------------------------------------------------------- guiding

/** A few recent positions of the guided animal (the host keeps them: about one a second). */
export type AwareTrack = Array<{t: number; x: number; z: number}>;

export const AWARE_TRACK_MS = 4000;

/** Appends a position and drops the old ones. */
export function trackStep(track: AwareTrack, at: {t: number; x: number; z: number}): AwareTrack {
    return [...track.filter((p) => at.t - p.t <= AWARE_TRACK_MS), at];
}

/**
 * How it is moving: from the last few seconds' positions. "still" under 0.3 m/s; "run" when it goes faster than about 1.2 body lengths a
 * second (held to 1.5-6 m/s: a mouse's run, an elephant's), else "walk". Null: too little to say.
 */
export function movingOf(track: AwareTrack, length: number | null): "still" | "walk" | "run" | null {
    if (track.length < 2) return null;
    const first = track[0];
    const last = track[track.length - 1];
    const seconds = (last.t - first.t) / 1000;
    if (seconds < 1) return null;
    const speed = Math.hypot(last.x - first.x, last.z - first.z) / seconds;
    if (speed < 0.3) return "still";
    const runAt = Math.min(6, Math.max(1.5, 1.2 * (length && length > 0 ? length : 1)));
    return speed > runAt ? "run" : "walk";
}

/** The animal in the way of its heading: the nearest within `AWARE_TOWARD_M` and 30 degrees of where it faces (yaw 0 = +z). */
export function towardOf(own: {x: number; z: number; yaw: number}, others: ReadonlyArray<{id: string; x: number; z: number}>): string | null {
    let best: {id: string; d: number} | null = null;
    const hx = Math.sin(own.yaw), hz = Math.cos(own.yaw);
    for (const other of others) {
        const dx = other.x - own.x, dz = other.z - own.z;
        const d = Math.hypot(dx, dz);
        if (!(d > 0.5) || d > AWARE_TOWARD_M) continue;
        const cos = (dx * hx + dz * hz) / d;
        if (Math.acos(Math.min(1, Math.max(-1, cos))) > AWARE_TOWARD_ANGLE) continue;
        if (!best || d < best.d) best = {id: other.id, d};
    }
    return best?.id ?? null;
}

/** Deep water under its middle (m): the animal is out of its depth when it is this far under. */
export const AWARE_DEEP_M = 0.6;

/**
 * What the look's `guide` object can say from the scene: `moving` (from `track`), `toward` (the nearest drawn animal in its heading)
 * and `terrain` (deep water under it). Fields the scene cannot read are left out. `mode`/`since_s` belong to the guide's own state.
 */
export function guideProbe(scene: AwareScene | null | undefined, ownId: string, track: AwareTrack): Pick<AwareGuide, "moving" | "toward" | "terrain"> {
    const out: Pick<AwareGuide, "moving" | "toward" | "terrain"> = {};
    if (!scene || !scene.locate) return out;
    const own = safeLocate(scene, ownId.toLowerCase());
    if (!own) return out;
    const moving = movingOf(track, own.length ?? null);
    if (moving) out.moving = moving;
    if ((own.under ?? 0) >= AWARE_DEEP_M) out.terrain = "deep_water";
    try {
        const near = [...(scene.practiceNearby?.(24) ?? []), ...(scene.practiceRoster?.() ?? [])];
        const others = near.flatMap((item) => {
            const id = typeof item.id === "string" ? item.id.toLowerCase() : "";
            if (!isAwareId(id) || id === ownId.toLowerCase() || item.drawn === false) return [];
            const at = safeLocate(scene, id);
            return at ? [{id, x: at.x, z: at.z}] : [];
        });
        const heading = movingHeading(track) ?? own.yaw ?? 0;
        const toward = towardOf({x: own.x, z: own.z, yaw: heading}, others);
        if (toward) out.toward = {animal_id: toward};
    } catch {
        // no neighbour read
    }
    return out;
}

/** Its heading from where it has been going (yaw, 0 = +z) while it moves; null: standing (its facing stands in). */
function movingHeading(track: AwareTrack): number | null {
    if (track.length < 2) return null;
    const first = track[0], last = track[track.length - 1];
    const dx = last.x - first.x, dz = last.z - first.z;
    return Math.hypot(dx, dz) < 1 ? null : Math.atan2(dx, dz);
}
