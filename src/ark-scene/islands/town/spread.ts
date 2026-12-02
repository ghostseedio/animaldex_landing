/**
 * WORLD-TOWN (v3, the owner's +50 %, 2026-12-02): the town authored in a spread frame. Every place in the v3 town (a
 * street's line, a block, a field, a lobe of the coast, the middle of a building or an enclosure) is its authored place
 * times `TOWN_SPREAD` (√1.5, so the land is half as big again); what is built there keeps its size (a house, a plot,
 * a street's width, the dome). The generators then lay their rows out in the bigger blocks, so the room between things
 * grows, and each enforces its own minimum (`plan.ts`). Today's town (v2) is `TOWN_SPREAD` 1: every helper returns
 * its input's numbers unchanged (x × 1 is x), so v2 stays byte for byte.
 *
 * Pure numbers: imports only the switch and the geometry's types.
 */

import {TOWN_V3} from "@/ark-scene/islands/town/layout";
import type {Box, Poly, Pt} from "@/ark-scene/islands/town/geom";

/** The v3 town's spread: lengths between places × this (areas × 1.5). */
export const TOWN_SPREAD = TOWN_V3 ? Math.sqrt(1.5) : 1;

/** A coordinate (or a distance between places) in the spread frame. */
export function S(v: number): number {
    return v * TOWN_SPREAD;
}

/** A place. */
export function spreadPt(p: Pt): Pt {
    return {x: p.x * TOWN_SPREAD, z: p.z * TOWN_SPREAD};
}

/** A line or an outline (a street, a field, a lobe's ground). */
export function spreadPoly(poly: Poly): Poly {
    return TOWN_V3 ? poly.map(spreadPt) : poly;
}

/** Ground (a block, a field, a paddock): its middle and its size spread, its turn kept. */
export function spreadArea(b: Box): Box {
    return TOWN_V3 ? {x: b.x * TOWN_SPREAD, z: b.z * TOWN_SPREAD, w: b.w * TOWN_SPREAD, d: b.d * TOWN_SPREAD, rot: b.rot} : b;
}

/** A thing built (a building, a plot, a kiosk): its middle spread, its size and turn kept. */
export function spreadThing(b: Box): Box {
    return TOWN_V3 ? {...b, x: b.x * TOWN_SPREAD, z: b.z * TOWN_SPREAD} : b;
}

/** An object with a middle (`x`, `z`) and other fields (a pond, a lobe, a rock): its middle spread, the rest kept. */
export function spreadAt<T extends {x: number; z: number}>(o: T): T {
    return TOWN_V3 ? {...o, x: o.x * TOWN_SPREAD, z: o.z * TOWN_SPREAD} : o;
}

/** A lobe of the coast (a superellipse's middle and radii): all spread (its ground grows with the town's). */
export function spreadLobe<T extends {x: number; z: number; a: number; b: number}>(o: T): T {
    return TOWN_V3 ? {...o, x: o.x * TOWN_SPREAD, z: o.z * TOWN_SPREAD, a: o.a * TOWN_SPREAD, b: o.b * TOWN_SPREAD} : o;
}
