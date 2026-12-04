/**
 * The termite mounds the page raises for the termites aboard, for its walkers (lane SURFACES, coordinator 70 for the
 * owner, 2026-12-04: "do the termites-aboard mounds page-only, like the garden rooms"). The savanna's old mounds are the
 * island's (`collide/rock-surfaces.ts` drawnMoundPlaces); these are drawn only while termites are aboard, each kind its
 * own (`mounds.ts` raisedMounds, `props/homes.ts`), which the page knows from what it draws: the page adds them to its
 * walkers' drawn rocks (`RockSurfaces.setExtra`, slot `mounds`) as they change, each as drawn (its form's mesh, the matrix
 * `moundMatrix` sets). The server has none, so it is never stricter than the page. World v3 (the island's rocks are v3's).
 */

import {Matrix4} from "three";
import type {RockPlace, RockShape, RockSurfaces} from "@/ark-control/rock-surfaces";
import type {Mound} from "@/ark-scene/mounds";
import {drawnRockShape} from "@/ark-scene/collide/rock-surfaces";
import {moundMatrix} from "@/ark-scene/props/mound-batch";

/** A raised mound's place id (`mound-raised:<k>`, its index in what is drawn). */
export const RAISED_MOUND = "mound-raised:";

let target: RockSurfaces | null = null;
let drawn: readonly Mound[] = [];
const shapes = new Map<string, RockShape>();

function apply(): void {
    if (!target) return;
    const m = new Matrix4();
    const places: RockPlace[] = [];
    drawn.forEach((mound, k) => {
        const shape = `mound:${mound.form}:${mound.variant}`;
        if (!shapes.has(shape)) {
            const made = drawnRockShape(shape);
            if (!made) return;
            shapes.set(shape, made);
        }
        places.push({id: `${RAISED_MOUND}${k}`, shape, m: Array.from(moundMatrix(mound, m).elements)});
    });
    target.setExtra(places, shapes, "mounds");
}

/** The page's live wild walkers' drawn rocks (`control/mover.ts` ControlWorld.open, world v3): they get the drawn ones. */
export function attachDrawnMounds(rocks: RockSurfaces | null): void {
    target = rocks;
    apply();
}

/** The raised mounds the page draws now (`props/index.ts`, as `buildHomes` draws them). */
export function setDrawnMounds(list: readonly Mound[]): void {
    drawn = list.slice();
    apply();
}
