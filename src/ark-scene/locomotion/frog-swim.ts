/**
 * Frogs and toads swim (lane SURFACES, resume14 item 2.3): every frog and toad (Anura, by family from the stored
 * taxonomy: `land-gaits.json` leap, hop and walk are the Anura's) swims by kicking both hind legs together, the same
 * extension as its jump (Nauwelaerts, Stevens & Aerts 2007, "Similarity of jumping and swimming in frogs", J. Exp. Biol.
 * 210:3009). The behaviour profiles carry the same rule (`scripts/ark-behaviour-profiles.mts`, order Anura; coordinator
 * 70, 2026-12-04), so a wild frog goes into the water too; the ones whose own text says they have no tadpole stage (the
 * desert rain frog, Hamilton's frog, the turtle frog: `ark-profile-text.mts` anuranNoWater) stay on land, steered or
 * wild. The mover's `canSwim` (`ark-control/species.ts`) and the leap in (`ark-control/water-leap.ts`) read it. Pure.
 */

import {behaviourProfile, hasBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {landGait} from "@/ark-scene/locomotion/gaits";

const ANURAN: ReadonlySet<string> = new Set(["leap", "hop", "walk"]);

export function frogSwims(slug: string): boolean {
    const g = landGait(slug);
    if (g === null || !ANURAN.has(g)) return false;
    if (!hasBehaviourProfile(slug)) return true;
    const p = behaviourProfile(slug);
    return p.move === "swim" || p.moves.includes("swim");
}
