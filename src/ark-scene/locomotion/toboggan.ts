/**
 * Penguins toboggan (lane SURFACES, resume14 item 2.4; PC-FEEL resume8 item 4, owner 12-03: "Penguins: belly-tobogganing
 * down snowy or icy slopes when pushed downhill"; item 17: wild ones too). One module for the steered mover (`movement.ts`:
 * its speed and its `slither` label, the server's check through `rules.ts` capFor) and the scene (`index.ts`: lying on
 * its belly, steered or wild). Pure.
 *
 * The figures (Wilson, Culik, Adelung, Coria & Spairani 1991, "To slide or stride: when should Adélie penguins
 * (Pygoscelis adeliae) toboggan?", Can. J. Zool. 69:221-225; free-living Adélies over a 10 m course on snow, slopes 0 to
 * 14°, S in degrees, negative downhill):
 * - "Tobogganing penguins lie on their belly and, with alternating foot movements, push themselves forwards"; "Birds
 *   tobogganing down slopes use their feet to a lesser extent with increasing downhill slope until gradients of about
 *   15°, when the feet may be used as a brake".
 * - Speed (Fig. 1): walking V = 0.53 − 0.008 S, tobogganing V = 0.75 − 0.028 S (m/s): "tobogganing birds travelled
 *   faster than walking birds over the entire range of gradients used". Here the kind's own walk (the mover's, the
 *   scene's) times the tobogganing one over the walking one at that slope: 1.4 on the flat, 1.7 at 10° down.
 * - Foot pushes per 10 m (Fig. 3b): Ns = 21.7 + 1.23 S (none from about 18° down: it slides).
 * - When: "it is energetically more efficient ... to toboggan than walk at all negative slopes"; "Adélie penguins tend
 *   to toboggan on ice or over 'difficult' surfaces such as fresh snow or broken ice". So down a snowy or icy slope
 *   (from `START_DEG` down, held until `STOP_DEG`), pushed along it (the stick, or a wild trip's way): on the ice (the
 *   polar zone, on land) or over the snow line (`snow.ts`).
 *
 * Which kinds: the penguins (Spheniscidae: their profiles' water kind `penguin`, `scripts/ark-behaviour-profiles.mts`).
 */

import {behaviourProfile} from "@/ark-scene/behaviour-profile";

/** Fig. 1: walking and tobogganing speed (m/s) = a + b·S. */
export const WALK_FIT = {a: 0.53, b: -0.008};
export const SLIDE_FIT = {a: 0.75, b: -0.028};
/** Fig. 3b: foot pushes per 10 m tobogganing = a + b·S. */
export const PUSH_FIT = {a: 21.7, b: 1.23};
/** Down at least this (°) along its way it lies down and slides; it gets up again under `STOP_DEG`. */
export const START_DEG = 3;
export const STOP_DEG = 1;
/** The steepest the fits are read at (°: about where it stops pushing, Fig. 3b); steeper reads as this. */
export const STEEPEST_DEG = -18;

/**
 * The snow line (m) the mover reads: `snow.ts` SNOW_LINE_V3.north, the lowest any face of the live (v3) island holds snow
 * at no snow cover. Copied, not imported (the control server's mover stays clear of the scene's world); the
 * `ark-penguin-toboggan` test holds it to `snow.ts`.
 */
export const SNOW_FROM_M = 48;

/** Whether its kind toboggans: a penguin. */
export function tobogganer(slug: string): boolean {
    return behaviourProfile(slug).water === "penguin";
}

/** Snow or ice under it: the ice (polar, on land) or over the snow line. */
export function snowUnder(zone: string, groundM: number): boolean {
    return zone === "polar" || groundM >= SNOW_FROM_M;
}

/** The slope (°, negative downhill) of ground falling `drop` m over `run` m along its way. */
export function slopeDeg(drop: number, run: number): number {
    return (-Math.atan2(drop, Math.max(run, 1e-6)) * 180) / Math.PI;
}

/** Tobogganing over walking at this slope (°): its toboggan's speed is its own walk times this. */
export function tobogganRatio(deg: number): number {
    const s = Math.max(Math.min(deg, 0), STEEPEST_DEG);
    return (SLIDE_FIT.a + SLIDE_FIT.b * s) / (WALK_FIT.a + WALK_FIT.b * s);
}

/** The most its toboggan may be over its walk (at `STEEPEST_DEG`): the server's cap for the `slither` label. */
export const TOBOGGAN_MAX_RATIO = tobogganRatio(STEEPEST_DEG);

/** Foot pushes a metre at this slope (°): its legs' cadence while it slides; 0 where it just slides. */
export function pushesPerMetre(deg: number): number {
    return Math.max(PUSH_FIT.a + PUSH_FIT.b * Math.max(deg, STEEPEST_DEG), 0) / 10;
}

/** Whether it slides at this slope (°), from whether it was: down `START_DEG` lies down, up past `STOP_DEG` gets up. */
export function toboggans(deg: number, sliding: boolean): boolean {
    return sliding ? deg <= -STOP_DEG : deg <= -START_DEG;
}

/**
 * A wild one (the scene, `index.ts` proneNow, item 17): whether it slides where it is now, going `yaw` (rad, its heading
 * as the schedule has it) on a trip: the mover's own rule (`movement.ts` slideSlope), the ground a metre either side along
 * its way, read on the drawn ground. Its speed stays the schedule's: the engine sets every viewer's.
 */
export function tobogganAt(x: number, z: number, yaw: number, was: boolean, heightAt: (x: number, z: number) => number, zoneAt: (x: number, z: number) => string): boolean {
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const deg = slopeDeg(heightAt(x - ux, z - uz) - heightAt(x + ux, z + uz), 2);
    return toboggans(deg, was) && snowUnder(zoneAt(x, z), heightAt(x, z));
}
