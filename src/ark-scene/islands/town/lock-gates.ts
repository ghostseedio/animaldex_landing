/**
 * The lock where the canal meets the harbour (lane GC): a pair of timber mitre gates at each end of the chamber, their
 * balance beams out over the towpath, a walkway on each gate. A pair whose leaves or beams would stand on a street is not
 * drawn (the owner, 2026-12-02: the lower pair lay across the quay, its beams past both kerbs): the quay carries on over
 * the lock's tail on a culvert, the upper pair holds the canal.
 *
 * One model for the page and the server (lane SURFACES, coordinator 70's canal item, 12-05: "lock walkways standable in
 * practice and live"): `render/scenery.ts` draws each leaf and its walkway from `lockGateLeaves`, and the server's town
 * (`ark-control/islands.ts` townMasonry) stands each leaf as a solid from under the water to the walkway's top: a body on
 * its feet crosses the canal on it, a swimmer never through it.
 */
import {bridgeAt, overCulvert} from "@/ark-scene/islands/town/canal-bridges";
import {polylineNearest, type Pt} from "@/ark-scene/islands/town/geom";
import {CANAL, CANAL_LEVEL, CANAL_WIDTH, TOWN_LEVEL, type TownPlan} from "@/ark-scene/islands/town/plan";

export type LockGatePair = {end: -1 | 1; cx: number; cz: number; dir: Pt; nx: number; nz: number};

/** The lock's gate pairs as drawn: each pair's middle, the canal's direction there and across it; on a street: none. */
export function lockGatePairs(plan: TownPlan): LockGatePair[] {
    const box = plan.lock;
    const dir = polylineNearest(CANAL, box.x, box.z).dir;
    const nx = -dir.z;
    const nz = dir.x;
    const out: LockGatePair[] = [];
    for (const end of [-1, 1] as const) {
        // (On the canal's own line, wall to wall: the lock's box is 0.35 m off it, and the gates were drawn off it, a gap
        // at one wall and the other leaf in the wall. Lane SURFACES, 12-05.)
        const {point} = polylineNearest(CANAL, box.x + dir.x * end * 3, box.z + dir.z * end * 3);
        const cx = point.x;
        const cz = point.z;
        if (!lockPairOnStreet(cx, cz, nx, nz)) out.push({end, cx, cz, dir, nx, nz});
    }
    return out;
}

/** The balance beams' outer tips reach this far from the canal's line (m): the wall's face, 2.3 m to the beam's middle, half its 4.6 m, and its cap. */
export const LOCK_BEAM_REACH = CANAL_WIDTH / 2 - 0.15 + 2.3 + 2.3 + 0.25;

/** Whether a lock gate pair at (cx, cz) (across the canal along (nx, nz)) has a leaf or a balance beam on a street or a bridge. */
export function lockPairOnStreet(cx: number, cz: number, nx: number, nz: number): boolean {
    for (const k of [-LOCK_BEAM_REACH, -CANAL_WIDTH / 2, 0, CANAL_WIDTH / 2, LOCK_BEAM_REACH]) {
        const x = cx + nx * k;
        const z = cz + nz * k;
        if (overCulvert(x, z, 0.4) || bridgeAt(x, z)) return true;
    }
    return false;
}

/** A leaf's timber: 0.32 m thick, from `LEAF_FOOT` up to `LEAF_TOP`; its walkway on top 0.5 m wide and 8 cm thick. */
export const LEAF_THICK = 0.32;
export const LEAF_FOOT = CANAL_LEVEL - 1.4;
export const LEAF_HEIGHT = TOWN_LEVEL - CANAL_LEVEL + 1.55;
export const LEAF_TOP = LEAF_FOOT + LEAF_HEIGHT;
export const WALKWAY_WIDTH = 0.5;
export const WALKWAY_THICK = 0.08;
/** The walkway's top (m): what a body on its feet stands on, crossing the lock. */
export const WALKWAY_TOP = LEAF_TOP + WALKWAY_THICK;

export type LockGateLeaf = {pair: LockGatePair; side: -1 | 1; hx: number; hz: number; mx: number; mz: number};

/** Each leaf as drawn: from its hinge at the wall (h) to the mitre in the middle (m), angled a little upstream. */
export function lockGateLeaves(plan: TownPlan): LockGateLeaf[] {
    const out: LockGateLeaf[] = [];
    for (const pair of lockGatePairs(plan)) {
        const {end, cx, cz, dir, nx, nz} = pair;
        for (const side of [-1, 1] as const) {
            out.push({
                pair,
                side,
                hx: cx + nx * side * (CANAL_WIDTH / 2 - 0.15),
                hz: cz + nz * side * (CANAL_WIDTH / 2 - 0.15),
                mx: cx - dir.x * end * 0.6,
                mz: cz - dir.z * end * 0.6
            });
        }
    }
    return out;
}
