/**
 * PC-FEEL item 6 (the owner, 2026-12-02: "birds can automatically land on branches or something when player presses f
 * near a branch, if no branch then just floor as normal"), live. F (`input.land`) in the air with a branch in reach: the
 * bird flies to just over the nearest branch top it can stand on and comes down onto it there, where lane SURFACES'
 * `takeHold` perches it (its glide onto the wood, `control/mover.ts`). Input only: the perch itself is SURFACES'. No
 * branch: F lands it as before (a roof, a rock, the ground).
 *
 * Pure: the island's tree places (`trees.ts`, the same in the page's source and the server's atlas) and the mover's
 * state, so a test runs what the page runs.
 */

import type {ControlInput, MoverState} from "@/ark-control/movement";
import type {TreePlace} from "@/ark-control/trees";

/** How far round it looks for a branch when F is pressed (m). */
export const PERCH_LOOK_M = 6;
/** The highest a branch may be over it (m): it rises a little to one, never climbs to the crown. */
export const PERCH_ABOVE_M = 1.5;
/** A branch at least this high over the ground (m): lower, it lands on the ground. */
export const PERCH_OFF_GROUND_M = 0.6;

export type PerchTarget = {id: string; x: number; y: number; z: number; r: number};

/**
 * The branch F would land it on from here, or null: wood facing up (not bark, not a leaf unless it is insect-sized),
 * thick enough for its feet (a sparrow on a twig, a heron on a limb), within `PERCH_LOOK_M`, no more than
 * `PERCH_ABOVE_M` over it, `PERCH_OFF_GROUND_M` off the ground; the nearest (height counts a little less).
 */
export function perchTarget(places: readonly (Omit<TreePlace, "tag"> & {tag?: TreePlace["tag"]})[], at: {x: number; y: number; z: number}, D: number, ground: (x: number, z: number) => number): PerchTarget | null {
    const size = Math.max(D, 0.01);
    let best: (typeof places)[number] | null = null;
    let bd = Infinity;
    for (const p of places) {
        if (p.tag === "bark" || (p.blade && size >= 0.06) || p.ny < 0.55 || p.y > at.y + PERCH_ABOVE_M || p.y - ground(p.x, p.z) < PERCH_OFF_GROUND_M) continue;
        if (!p.blade && p.r < Math.min(size * 0.06, 0.2)) continue;
        const d = Math.hypot(p.x - at.x, (p.y - at.y) * 0.6, p.z - at.z);
        if (d < bd && Math.hypot(p.x - at.x, p.z - at.z) <= PERCH_LOOK_M) {
            bd = d;
            best = p;
        }
    }
    return best ? {id: best.id, x: best.x, y: best.y, z: best.z, r: best.r} : null;
}

/**
 * The steering toward a branch while F is held: fly level to just over it (slowing as it comes), and once over it
 * (within `reach` across, at most 1 m above), come down onto it (`land`), where `takeHold` catches it. A take-off or a
 * climb called by the player wins: the input as given.
 */
export function perchSteer(s: Pick<MoverState, "x" | "y" | "z" | "mode">, input: ControlInput, to: PerchTarget, reach: number): ControlInput {
    if (s.mode !== "air" || input.takeoff || input.vertical > 0.3) return input;
    const hd = Math.hypot(to.x - s.x, to.z - s.z);
    const above = s.y - to.y;
    if (hd <= reach + to.r && above >= 0 && above <= 0.9) return {...input, land: true, dirX: 0, dirZ: 0, amount: 0, flap: false, dive: false};
    const dy = to.y + 0.35 - s.y;
    return {...input, land: false, dirX: (to.x - s.x) / (hd || 1), dirZ: (to.z - s.z) / (hd || 1), amount: hd < 0.05 ? 0 : Math.min(1, 0.12 + hd / 4), vertical: Math.max(-1, Math.min(1, dy / 1.2)), flap: dy > 0.1, dive: false};
}

/**
 * PC-FEEL (the owner, 12-03: "if a bird has nowhere near to land and the user presses F, it sometimes spins in circles"):
 * a branch it has turned this far toward (rad) without getting down onto it is given up, and it lands below instead.
 * A big bird's turning circle (a macaw's, an eagle's) is wider than the half metre over the branch it lets go at, so it
 * flew past, turned back and past again: three and more turns, then on in the air (the 6 s aim spent). The straight
 * approaches that do take a branch turn at most about 210 degrees.
 */
export const PERCH_GIVE_UP_TURN = 1.5 * Math.PI;

/**
 * What F's landing finds under it: ground (or a roof, a rock) to come down on; water it settles on (a swimmer); water it
 * can't; or dry ground a swimmer that never stands on land (a grebe, a loon: `stands` false) can't (PC-FEEL, the owner
 * 2026-12-04: a grebe asked to land over the bank glided down to it and hung there, forward doing nothing).
 */
export function landBelow(canSwim: boolean, cell: {depth: number} | null, stands = true): "land" | "settle" | "water" | "dry" {
    if (!stands && canSwim && !(cell && cell.depth > 0)) return "dry";
    if (!cell || cell.depth <= 0.3) return "land";
    return canSwim ? "settle" : "water";
}

/** The HUD's word for a landing F can't make here (it flies straight on, level, on its wing beats). */
export const NO_LANDING_WATER = "Water below: nowhere to land";
/** The HUD's word over land for a bird that lands only on water (it flies straight on, level). */
export const NO_LANDING_DRY = "Land below: it lands only on water";

/**
 * A held landing's input (F with no branch in reach, or a branch given up): straight down onto what is below, along the
 * way it is going, at most 2.5 m/s and slower near it (`vertical` against its sink of 0.6 of its flight speed).
 */
export function landingInput(input: ControlInput, above: number, fly: number): ControlInput {
    const sink = Math.max(fly * 0.6, 0.5);
    const want = Math.min(Math.max(0.4, above * 0.8), 2.5);
    // (At least 0.21: under 0.2 the mover takes it for no ask and only glides down, 0.9 m/s for a macaw.)
    // (`land` only in its last 0.35 m: asked higher, the live mover sets it down from up to 1.2 m in one frame.)
    return {...input, land: above <= 0.35, climb: false, flap: false, dive: false, takeoff: false, vertical: -Math.min(1, Math.max(want / sink, 0.21))};
}
