/**
 * The pen a steered animal is kept in during practice (the owner, 2026-12-01: "i'm still getting this error when trying
 * to navigate the horse too"): the one it is drawn inside. A kept animal (the zoo's, a farm's) binds, in this order, to
 * - the pen whose polygon holds the point it is drawn at (`CentredTerrain.penAt`, else its cell's pen);
 * - else the nearest cell of a pen within `NEAR_PEN_M` (drawn on its fence, by a barn's wall, on a building's margin);
 * - else its stored enclosure's (`Terrain.penOf`: `voyage_animals.enclosure`).
 * Bound, it may go anywhere in that pen and nowhere outside it (`rules.ts` cellAllows: only another pen's cells are
 * refused, never its own). A kept animal with no pen at all is left unbound (no farm land anywhere near must not freeze
 * it). A home's garden binds no one (pets roam the town), and the wild island has no pens. Pure; no DOM.
 */

import {CELL_SIZE, penKind, type Terrain} from "@/ark-control/terrain";
import type {AnimalFacts} from "@/ark-control/rules";
import type {ArkArea} from "@/ark-scene/types";

/** How far (m) round its drawn point the nearest pen cell is looked for, when the point itself is in none. */
export const NEAR_PEN_M = 4;

export type HomePen = {pen: number | null; how: "drawn" | "near" | "stored" | "none"};

/** A pen that keeps its residents in: a zoo plot's or a farm's land (not a home's garden). */
const keeps = (pen: number) => {
    const kind = penKind(pen);
    return kind === "zoo" || kind === "farm";
};

export function homePen(terrain: Terrain, animal: {area: ArkArea | null; enclosure?: string | null}, x: number, z: number): HomePen {
    if (animal.area !== "zoo" && animal.area !== "farm") return {pen: null, how: "none"};
    const at = (terrain as {penAt?: (x: number, z: number) => number}).penAt;
    const here = at ? at.call(terrain, x, z) : terrain.cell(x, z)?.pen ?? 0;
    if (keeps(here)) return {pen: here, how: "drawn"};
    let best: {pen: number; d: number} | null = null;
    const n = Math.ceil(NEAR_PEN_M / CELL_SIZE);
    for (let i = -n; i <= n; i++) {
        for (let j = -n; j <= n; j++) {
            const px = x + i * CELL_SIZE;
            const pz = z + j * CELL_SIZE;
            const d = Math.hypot(i, j) * CELL_SIZE;
            if (d > NEAR_PEN_M || (best && d >= best.d)) continue;
            const pen = terrain.cell(px, pz)?.pen ?? 0;
            if (keeps(pen)) best = {pen, d};
        }
    }
    if (best) return {pen: best.pen, how: "near"};
    const stored = animal.enclosure ? terrain.penOf?.(animal.enclosure) ?? null : null;
    if (stored !== null && keeps(stored)) return {pen: stored, how: "stored"};
    return {pen: null, how: "none"};
}

/**
 * Its facts for the rules, bound to that pen: a zoo plot's as its enclosure (`pen-<n>` unless its stored key is that
 * pen's), a farm's as its farm. Unbound, a kept animal's area is dropped so no farm land anywhere is no wall everywhere.
 */
export function boundFacts(facts: AnimalFacts, terrain: Terrain, home: HomePen, enclosure: string | null | undefined): AnimalFacts {
    if (home.pen === null) return facts.area === "zoo" || facts.area === "farm" ? {...facts, area: null, enclosure: null, pen: null} : facts;
    const kind = penKind(home.pen);
    const key = enclosure && terrain.penOf?.(enclosure) === home.pen ? enclosure : `pen-${home.pen}`;
    if (kind === "zoo") return {...facts, enclosure: key, pen: home.pen};
    // (A farm animal on its farm's land; a zoo animal drawn on farm land (the children's farm's own is a zoo plot) is
    // held there as in an enclosure.)
    return facts.area === "farm" ? {...facts, enclosure: null, pen: home.pen} : {...facts, enclosure: key, pen: home.pen};
}
