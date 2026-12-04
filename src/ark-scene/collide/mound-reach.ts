/**
 * How far a termite mound reaches from its middle as drawn (lane SURFACES, coordinator 70 for the owner, 12-04: a wild
 * zebra walked 0.62 m into a slumped mound). A mound's site `foot` is the circle it stands in, but its mesh spreads
 * past it: a slumped mound's skirt reaches 1.4 to 1.7 times it at a body's shin height, an old spire's buttresses up to
 * 2.2 times. The wild walkers' paths are planned round the colliders (`behaviour-nav.ts`), so a mound's circle is its
 * drawn body's reach: how far out its mesh stands over `MOUND_SHIN` above the drawn ground there (a skirt lower than
 * that is walked over, as the steered walkers stand on it, `collide/rock-surfaces.ts` drawnMoundPlaces, which replaces
 * the circle for them), all but the farthest 2 % (`MOUND_REACH_SHARE`): a slumped mound's loose clods and a spire's
 * outlying rubble lie scattered past its body, and a circle round them would close the ground between them. Pure, from
 * the drawn mesh and ground.
 */

import {Matrix4, Vector3} from "three";
import {moundMesh} from "@/ark-scene/mound-shapes";
import type {Mound} from "@/ark-scene/mounds";
import {moundMatrix} from "@/ark-scene/props/mound-batch";
import {drawnGround} from "@/ark-scene/rock-assets";

/** The height over its base (m) under which a mound's skirt is walked over. */
export const MOUND_SHIN = 0.3;
/** The share of its standing mesh a mound's circle takes in (the rest: clods and rubble scattered past its body). */
export const MOUND_REACH_SHARE = 0.98;

const m4 = new Matrix4();
const v = new Vector3();

/** Its drawn body's reach (m, horizontal, from its middle): `MOUND_REACH_SHARE` of its mesh over `above` the ground; at least its site's foot. */
export function drawnMoundReach(mound: Mound, above = MOUND_SHIN): number {
    const positions = moundMesh(mound.form, mound.variant, 1).positions;
    moundMatrix(mound, m4);
    const reach: number[] = [];
    for (let i = 0; i < positions.length; i += 3) {
        v.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(m4);
        if (v.y > drawnGround(v.x, v.z) + above) reach.push(Math.hypot(v.x - mound.x, v.z - mound.z));
    }
    if (!reach.length) return mound.foot;
    reach.sort((a, b) => a - b);
    return Math.max(mound.foot, reach[Math.min(reach.length - 1, Math.floor(reach.length * MOUND_REACH_SHARE))]);
}
