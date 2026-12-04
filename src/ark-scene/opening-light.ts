/**
 * The opening flight's first view, by the light (lane LOOK brief 4, coordinator 70, 2026-12-04: what a newcomer sees in
 * the first seconds). The flight always ends on the home view (the world's own framing); where it starts from was one
 * fixed corner over the sea. With the sun low (dawn, the golden hour, sunset, the first of dusk) it now starts facing
 * the light: the camera on the far side of the island from the sun, a little to one side of it (the side nearer home,
 * so the arc in is short), lower over the sea, so the first picture is the low sun's path of light on the water and the
 * island lit from behind, and the flight turns from it onto the island. The clock is the real one; with the sun high,
 * or at night, the start is as before.
 */

import {sunAzimuth, sunElevation} from "@/lib/ark-daylight";

/** The start as it was (radians: the camera's azimuth round the target, its polar angle from straight down... up). */
export const OPENING_DEFAULT = {azimuth: -0.95, polar: 0.62};
/** How far to one side of the sun the camera looks (rad), so the sun's glare is not the middle of the picture. */
const SIDE = 0.6;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where the opening starts at this hour, for a home view at `homeAzimuth`. */
export function openingStart(hours: number, homeAzimuth: number): {azimuth: number; polar: number; facingLight: boolean} {
    const elevation = sunElevation(hours);
    if (elevation < -3 || elevation > 20) return {...OPENING_DEFAULT, facingLight: false};
    // The sun's direction round the island (as the light is placed: `lighting.ts`), and the camera opposite it.
    const sun = (sunAzimuth(hours) * Math.PI) / 180;
    const facing = sun + Math.PI;
    const a = wrap(facing + SIDE);
    const b = wrap(facing - SIDE);
    const azimuth = Math.abs(wrap(a - homeAzimuth)) <= Math.abs(wrap(b - homeAzimuth)) ? a : b;
    return {azimuth, polar: 0.9, facingLight: true};
}
