/**
 * Which kinds jump ledge to ledge (lane SURFACES, resume14 item 2.6: `ledge-jump.ts`), on its own so `species.ts` reads
 * it without importing the mover. Pure.
 */

import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {LEAP_COOLDOWN_S, LEDGE_COOLDOWN_S} from "@/ark-control/meters";

/** Goats and ibex by name (their genera's common names). */
const GOAT = /(^|-)(goat|ibex|markhor|chamois|tahr|goral|serow)$/;
/** The wild sheep among them: the ones that live on cliffs (their roost). */
const SHEEP = /(^|-)sheep$/;

const cache = new Map<string, boolean>();
/** Whether its kind jumps ledge to ledge. */
export function ledgeJumper(slug: string): boolean {
    let hit = cache.get(slug);
    if (hit === undefined) {
        hit = GOAT.test(slug) || (SHEEP.test(slug) && behaviourProfile(slug).roost === "cliff");
        cache.set(slug, hit);
    }
    return hit;
}

/** How long after a jump lands the next may start (s), page and server alike: a ledge jumper's shorter (`meters.ts`). */
export function leapCooldownOf(slug: string): number {
    return ledgeJumper(slug) ? LEDGE_COOLDOWN_S : LEAP_COOLDOWN_S;
}
