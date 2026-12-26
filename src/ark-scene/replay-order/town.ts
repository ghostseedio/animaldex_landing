/**
 * TOWN-FILM: what of a town replay is not the scene's (pure: no DOM, no scene; tests: src/lib/ark-town-film.test.ts).
 *
 * - Which way a file plays: on the wild island, in the town, or as words (`replayShow`).
 * - Where its animals are drawn: the room of an island records in that island's own frame (`ark-control/islands.ts`). The
 *   wild island's is the world's; the town's middle stands `townWorldOrigin()` away from it (the kit's), so a town file's
 *   poses are moved there once, before anything is drawn (`planInWorld`). Heights are the same in both.
 */

import type {OrderReplayPlan} from "@/ark-scene/replay-order/plan";

export type ReplayShow = "wild" | "town" | "words";

/** The film of the island it was recorded on; words without WebGL, when asked for (`view=text`), or for an island this page doesn't know. */
export function replayShow(island: unknown, o: {webgl: boolean; view?: string | null}): ReplayShow {
    if (!o.webgl || o.view === "text") return "words";
    return island === "wild" || island === "town" ? island : "words";
}

/** The plan with every drawn animal's poses in the world's frame (`origin`: the island's middle in it). The subject stays the first drawn. */
export function planInWorld(plan: OrderReplayPlan, origin: {x: number; z: number}): OrderReplayPlan {
    if (!origin.x && !origin.z) return plan;
    const drawn = plan.drawn.map((d) => ({...d, poses: d.poses.map((p) => ({...p, x: p.x + origin.x, z: p.z + origin.z}))}));
    return {...plan, drawn, subject: drawn[0]};
}

/** How far an animal goes between two points of the way the town's worker is told (m). */
const WAY_STEP = 2;
/** At most this many points of it (a file holds 20 s: a flyer's way at most). */
const WAY_MOST = 400;

/**
 * Where a file's animals are over the whole of it (m, in the file's own frame), thinned: what the town is built round. Read
 * from the tracks' own columns (`order-recorder.ts` ReplayTrack: x, y, z in cm, each from the one before), so the page
 * knows it before the scene's code is in; a track that is not one gives nothing.
 */
export function recordedWay(raw: Record<string, unknown>): Array<{x: number; y: number; z: number}> {
    const out: Array<{x: number; y: number; z: number}> = [];
    const follow = (track: unknown) => {
        const t = (track && typeof track === "object" ? track : {}) as Record<string, unknown>;
        const [xs, ys, zs] = [t.x, t.y, t.z];
        if (!Array.isArray(xs) || !Array.isArray(ys) || !Array.isArray(zs) || xs.length !== ys.length || xs.length !== zs.length) return;
        let [x, y, z] = [0, 0, 0];
        let last: {x: number; y: number; z: number} | null = null;
        for (let i = 0; i < xs.length && out.length < WAY_MOST; i++) {
            x += Number(xs[i]);
            y += Number(ys[i]);
            z += Number(zs[i]);
            if (!Number.isFinite(x + y + z)) return;
            const p = {x: x / 100, y: y / 100, z: z / 100};
            if (last && i < xs.length - 1 && Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) < WAY_STEP) continue;
            out.push((last = p));
        }
    };
    follow(raw.track);
    // (The animal an order was aimed at, drawn standing where the room found it: `plan.ts` targetDrawn.)
    const aimed = (raw.target && typeof raw.target === "object" ? raw.target : {}) as {x?: unknown; z?: unknown};
    if (out.length && typeof aimed.x === "number" && typeof aimed.z === "number" && Number.isFinite(aimed.x + aimed.z)) out.push({x: aimed.x, y: out[0].y, z: aimed.z});
    for (const c of Array.isArray(raw.cast) ? raw.cast : []) follow((c as {track?: unknown} | null)?.track);
    return out;
}
