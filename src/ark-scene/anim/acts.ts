/**
 * C34-ANIM: solo moves a rig has no clip for (switch `ark_anim_acts`), played as a body attitude on the frame.
 *
 *   strike  a wind-up (it gathers, low) and a lunge (forward and down, or up on its hind legs for a style that rears),
 *           then it recovers; the shape is the species' fight style (`species.ts`)
 *   crouch  low and level, the head down and forward: a stalk, a freeze before a pounce, hiding
 *   bow     the play bow: the chest down, the rear up (canids; any quadruped asking to play)
 *   rear    up on its hind legs, the head high: a display, a look over the grass
 *   stoop   a bird's dive: the body pitched nose-down by its descent (the flight driver keeps the wings)
 *
 * Asked for by a narrator (`animCues.acts`), or filled in for the engine's own act: an act whose state is `strike`,
 * `swipe` or `peck` on a rig with no `strike` clip; `stalk`, `crouch` or `freeze` with no `stalk` clip.
 */

import type {SoloKind} from "@/ark-scene/anim/cues";
import type {AnimSpecies} from "@/ark-scene/anim/species";

/** The body attitude (same units as a pair's: radians, body lengths; `drop` is a share of the leg's height). */
export type SoloPose = {lean: number; fwd: number; rear: number; headDown: number; drop: number; pitch: number};

const ZERO: SoloPose = {lean: 0, fwd: 0, rear: 0, headDown: 0, drop: 0, pitch: 0};
const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

/** How long a move lasts when the asker doesn't say (s): a strike is quick at any size, a little slower when big. */
export function soloSeconds(kind: SoloKind, lengthM: number): number {
    const k = Math.min(Math.max(lengthM, 0.05), 6) ** 0.2;
    return kind === "strike" ? 0.9 * k : kind === "bow" ? 1.6 * k : kind === "rear" ? 2.2 * k : 1e9;
}

/** The engine's act state as a solo move this rig needs filled in, or null (its own clip plays it, or none needed). */
export function soloForAct(state: string | null | undefined, clips: ReadonlySet<string>): SoloKind | null {
    if (!state) return null;
    if ((state === "strike" || state === "swipe" || state === "peck") && !clips.has("strike")) return "strike";
    if ((state === "stalk" || state === "crouch" || state === "freeze") && !clips.has("stalk")) return "crouch";
    return null;
}

/** The attitude `u` seconds into a move of `seconds`. */
export function soloPose(kind: SoloKind, u: number, seconds: number, sp: AnimSpecies, descent = 0): SoloPose {
    if (u < 0 || u > seconds) return ZERO;
    const env = ease(u / 0.25) * ease((seconds - u) / 0.3);
    switch (kind) {
        case "strike": {
            const k = u / seconds;
            const wind = ease(k / 0.3) * (1 - ease((k - 0.3) / 0.12));
            const hit = ease((k - 0.28) / 0.14) * (1 - ease((k - 0.55) / 0.45));
            if (sp.fight === "rear") return {...ZERO, drop: 0.12 * wind, lean: 0.1 * wind, rear: sp.rear * 0.55 * hit, fwd: -0.04 * wind + 0.16 * hit, headDown: 0.15 * hit};
            if (sp.fight === "peck") return {...ZERO, rear: 0.2 * wind, fwd: 0.12 * hit, headDown: 0.6 * hit, lean: 0.25 * hit};
            return {...ZERO, drop: 0.15 * wind, lean: 0.08 * wind + 0.12 * hit, fwd: -0.05 * wind + 0.2 * hit, headDown: 0.1 * wind + (sp.fight === "butt" ? 0.45 : 0.2) * hit};
        }
        case "crouch":
            return {...ZERO, drop: 0.2 * env, lean: 0.1 * env, headDown: 0.12 * env};
        case "bow":
            return {...ZERO, lean: 0.38 * env, drop: 0.05 * env, headDown: -0.15 * env};
        case "rear":
            return {...ZERO, rear: sp.rear * 0.85 * env, headDown: -0.25 * env};
        case "stoop":
            return {...ZERO, pitch: -Math.min(Math.max(descent - 0.25, 0) * 1.1, 1.25) * env};
    }
}
