/**
 * The contact guard (lane CONTACT, 2026-12-01; the owner: "1000x better collision detection", "i'm able to go into a rock
 * and its water bathing area walls"). The collisions (`collide/layer.ts`) resolve each animal's shared pose, the
 * schedule's, against the world's solid things. Everything the scene does to a pose after that was never checked: an
 * act (a meal's approach, a courtship walk, a contest), the reactive layer's flinch, the Powers' shift, keepApart's
 * push, a recipe scene, a bird's own moves. The census found a wildebeest and an eland walked by an act wholly into the
 * safari's rock pile, forty and seventy samples running.
 *
 * So, last of all, a grounded animal's drawn pose is walked from where it was drawn last frame to where the layers now
 * have it, as far as its body gets before something solid, sliding along what stops it (`clipMove`, the collisions'
 * own). It catches up with where the layers have it at most its own pace past their move each frame (held at a rock's
 * face while an act walks on through it, it follows round, never jumps). Only a move into something is stopped:
 * one in something already (a pet indoors in its house's box, a cat up on its wall, a body the collisions are easing
 * out) is theirs, and follows the layers. Water is not solid to (a raised pool's rim and its water are one collider; swimmers and waders are the walk grid's). A move longer than
 * `GUARD_REACH` in a frame is a hand-over (a re-layout, an island crossing): the guard starts afresh there.
 *
 * Pure: the scene keeps one `GuardState` per drawn animal (`index.ts` contactGuard).
 */

import {ColliderSet} from "@/ark-scene/collide/colliders";
import {bodyClear, clipMove, type KeepBox, type ResolveBody, type ResolvePose} from "@/ark-scene/collide/resolve";

/** Where the guard drew it last frame, where the layers had it then, and that frame. */
export type GuardState = {x: number; z: number; tx: number; tz: number; frame: number; /** The side it goes round an obstacle on (1, -1; 0: none yet). */ side?: number};

/** A move longer than this in one frame (m) is a hand-over, not walked: the guard starts afresh. */
export const GUARD_REACH = 3;

const solidSets = new WeakMap<ColliderSet, ColliderSet>();

/** The set without its waters (a raised pool is one collider, rim and water: swimmers and waders go in). */
export function guardColliders(set: ColliderSet): ColliderSet {
    let out = solidSets.get(set);
    if (!out) {
        const list = set.list.filter((c) => c.kind !== "pond");
        out = list.length === set.list.length ? set : new ColliderSet(list, `${set.version}:guard`, [...set.gates]);
        solidSets.set(set, out);
    }
    return out;
}

/**
 * One frame. `pose`: where the layers have it now (its x, z the target). `pace`: the fastest it moves (m/s), for how fast
 * it catches up. Returns where to draw it and the state to keep.
 */
export function guardStep(set: ColliderSet, body: ResolveBody, pose: ResolvePose, state: GuardState | null, frame: number, dt: number, pace: number, keep?: KeepBox | null): {x: number; z: number; state: GuardState; clipped: boolean} {
    const tx = pose.x;
    const tz = pose.z;
    const keepOf = keep ?? null;
    let x = tx;
    let z = tz;
    let turned = state?.side ?? 0;
    const fresh = !state || state.frame !== frame - 1 || Math.hypot(tx - state.tx, tz - state.tz) > GUARD_REACH;
    if (fresh) {
        // (Afresh: where the layers have it. One laid out in something is the collisions' to place: a pet indoors in its
        // house's box, a cat up on its wall.)
    } else {
        const from = {x: state!.x, z: state!.z};
        const gap = Math.hypot(tx - from.x, tz - from.z);
        // At most its own pace past the layers' own move this frame (they moved it; it follows at a walk past that).
        const moved = Math.hypot(tx - state!.tx, tz - state!.tz);
        const most = moved + Math.max(pace, 0.5) * Math.max(dt, 0) + 0.002;
        const k = gap <= most ? 1 : most / gap;
        const to = {x: from.x + (tx - from.x) * k, z: from.z + (tz - from.z) * k};
        if (!bodyClear(set, body, pose, from.x, from.z)) {
            // In something already (indoors, on a wall, eased by the collisions): only a move into something is the
            // guard's; this one follows the layers, at its pace.
            x = to.x;
            z = to.z;
        } else if (gap > 1e-4) {
            const want = Math.hypot(to.x - from.x, to.z - from.z);
            const direct = clipMove(set, body, from, to, pose, true, keepOf);
            const got = Math.hypot(direct.x - from.x, direct.z - from.z);
            const going = state!.side ?? 0;
            x = direct.x;
            z = direct.z;
            // Free (or not going round anything and getting most of the way): the straight way, sliding along a face.
            if (got >= want * 0.9) turned = 0;
            else if (going === 0 && got >= want * 0.5) turned = 0;
            else {
                // Stopped (head-on, or round a face whose slide leads back): round it on the side it took (wall
                // following: no dithering between the two sides), the first way that gets on; else the best of them.
                const ux = (to.x - from.x) / want;
                const uz = (to.z - from.z) / want;
                const side = going || 1;
                let best = got;
                let found = false;
                for (const turn of [side * 0.8, side * 1.4, side * 1.9, -side * 0.8, -side * 1.4]) {
                    const c = Math.cos(turn);
                    const sn = Math.sin(turn);
                    const r = clipMove(set, body, from, {x: from.x + (ux * c - uz * sn) * want, z: from.z + (ux * sn + uz * c) * want}, pose, true, keepOf);
                    const g = Math.hypot(r.x - from.x, r.z - from.z);
                    if (g > want * 0.3 || g > best + 1e-4) {
                        if (g <= best + 1e-4 && found) continue;
                        best = g;
                        x = r.x;
                        z = r.z;
                        turned = Math.sign(turn);
                        found = true;
                        if (g > want * 0.3) break;
                    }
                }
            }
        } else {
            x = from.x;
            z = from.z;
        }
        // CROWD (2026-12-01, the farm's donkey "glitching", "moving backwards around it, or sideways"): the layers'
        // pose standing still where its body cannot stand (the chosen donkey pushed against the pen's trough), it was
        // walked along the face past the nearest place and back by the way round, 0.2 to 1 m a frame for as long as it
        // stood. With the pose still, a move is taken only if it gets nearer the pose; else it stays where it is. (A
        // pose on the move is followed round as before: the way round an obstacle may first lead away from it.)
        if (moved <= Math.max(pace, 0.5) * Math.max(dt, 0) * 0.25 && Math.hypot(tx - x, tz - z) > gap - 1e-4 && !(x === to.x && z === to.z)) {
            x = from.x;
            z = from.z;
            turned = state!.side ?? 0;
        }
    }
    const kept = state ?? {x: 0, z: 0, tx: 0, tz: 0, frame: 0};
    kept.x = x;
    kept.z = z;
    kept.tx = tx;
    kept.tz = tz;
    kept.frame = frame;
    // (Back with the layers: the side is forgotten.)
    kept.side = Math.abs(x - tx) > 1e-4 || Math.abs(z - tz) > 1e-4 ? turned : 0;
    return {x, z, state: kept, clipped: Math.abs(x - tx) > 1e-4 || Math.abs(z - tz) > 1e-4};
}
