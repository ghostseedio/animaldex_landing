/**
 * A male's display on the spot (lane BAKEOFF, coordinator 70, 2026-12-01: "a spontaneous display when a peahen is
 * within about 10 m in the breeding season"). A male of a kind whose own recipes have a mating display (`strut_display`
 * or `court_display`), in its mating season, not busy with anything else, with a female of his kind within
 * `DISPLAY_NEAR_M`: he stops where he is, turns to her and plays his `display` clip (the peacock's train raised and
 * fanned, `bakeoff/peafowl_train.py`) for `DISPLAY_SECONDS`; then he rests from it at least `DISPLAY_REST` seconds. Not
 * every chance is taken (`DISPLAY_CHANCE` a check, a check every `DISPLAY_CHECK` seconds), so a male near a hen all
 * morning displays now and then, not without a break. Pure: the scene gives the bodies, the clock and the season.
 */

import {signatureIds} from "@/ark-control/behaviours";
import type {ActPose} from "@/ark-scene/acts";
import {unit} from "@/lib/ark-clock";

export const DISPLAY_NEAR_M = 10;
export const DISPLAY_SECONDS = 8;
export const DISPLAY_REST = 150;
export const DISPLAY_CHECK = 3;
export const DISPLAY_CHANCE = 0.35;

const DISPLAY_RECIPES = new Set(["strut_display", "court_display"]);
const kinds = new Map<string, boolean>();

/** Its kind has a mating display of its own (its recipes). */
export function displaysOnTheSpot(slug: string): boolean {
    let hit = kinds.get(slug);
    if (hit === undefined) {
        hit = signatureIds(slug).some(({id}) => DISPLAY_RECIPES.has(id));
        kinds.set(slug, hit);
    }
    return hit;
}

export type DisplayBody = {id: string; x: number; z: number; base: number; yaw: number};
export type DisplayRun = {t0: number; toward: string; pose: ActPose};

/**
 * Whether he starts now: the nearest female within `DISPLAY_NEAR_M`, or null. `lastEnd`: when his last display ended.
 * The chance is drawn from his id and the check's index, so every viewer sees the same.
 */
export function displayStart(input: {now: number; male: DisplayBody; females: readonly DisplayBody[]; inSeason: boolean; free: boolean; lastEnd?: number}): DisplayRun | null {
    const {now, male} = input;
    if (!input.inSeason || !input.free) return null;
    if (input.lastEnd !== undefined && now - input.lastEnd < DISPLAY_REST) return null;
    let near: DisplayBody | null = null;
    let best = DISPLAY_NEAR_M;
    for (const f of input.females) {
        const d = Math.hypot(f.x - male.x, f.z - male.z);
        if (f.id !== male.id && d <= best) {
            best = d;
            near = f;
        }
    }
    if (!near) return null;
    const check = Math.floor(now / DISPLAY_CHECK);
    if (unit(male.id, `display#${check}`) >= DISPLAY_CHANCE) return null;
    const yaw = Math.atan2(near.x - male.x, near.z - male.z);
    return {t0: now, toward: near.id, pose: {x: male.x, z: male.z, base: male.base, yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "display", speed: 0, with: near.id}};
}

/** Still displaying at `now` (the act's pose), or null once it is over. */
export function displayPoseAt(run: DisplayRun, now: number): ActPose | null {
    return now >= run.t0 && now - run.t0 < DISPLAY_SECONDS ? run.pose : null;
}
