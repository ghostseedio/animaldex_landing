/**
 * Frogs and toads swim (lane SURFACES, resume14 item 2.3): every frog and toad (Anura, by family from the stored
 * taxonomy: `land-gaits.json` leap, hop and walk are the Anura's) swims by kicking both hind legs together, the same
 * extension as its jump (Nauwelaerts, Stevens & Aerts 2007, "Similarity of jumping and swimming in frogs", J. Exp. Biol.
 * 210:3009); the behaviour data gives most of them no swim of their own. The mover's `canSwim` (`ark-control/species.ts`)
 * and the leap in (`ark-control/water-leap.ts`) read it. Pure.
 */

import {landGait} from "@/ark-scene/locomotion/gaits";

const ANURAN: ReadonlySet<string> = new Set(["leap", "hop", "walk"]);

export function frogSwims(slug: string): boolean {
    const g = landGait(slug);
    return g !== null && ANURAN.has(g);
}
