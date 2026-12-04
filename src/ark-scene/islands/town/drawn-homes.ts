/**
 * The garden rooms and raised garden ponds the page draws, for its walkers (lane SURFACES, coordinator 70 for the owner,
 * 2026-12-04: "invisible back-garden walls: colliders only where a fence/wall/hedge is drawn"). A household's garden room
 * and pond are drawn only when it keeps pets in them (`render/pet-homes.ts` buildPetHomes, from the town's placements,
 * which the page alone has), and they were solid at every household's site: 244 invisible walls in the back gardens,
 * the town's cats and dogs among them. On world v3 the island has none (`ark-control/islands.ts`, `sampler.ts`'s
 * raster); the page adds the ones it draws to its walkers' solids, in the town's own frame, as they change. The server
 * has none, so it is never stricter than the page.
 */

import type {SolidIndex} from "@/ark-control/solids";
import {solidsFromColliders, type ColliderLike} from "@/ark-control/solids";
import type {Box} from "@/ark-scene/islands/town/geom";
import {gardenRoomSolid, GARDEN_ROOM} from "@/ark-scene/islands/town/solids";
import {solidCollider} from "@/ark-scene/islands/town/colliders";

let target: SolidIndex | null = null;
let boxes: readonly Box[] = [];

/** The drawn ones' solids, as the island's would be (`colliders.ts`: `town:garden-room:drawn:<k>`). */
function solidsOf(list: readonly Box[]) {
    return solidsFromColliders(list.map((b, k) => solidCollider(gardenRoomSolid(b, `${GARDEN_ROOM}drawn:${k}`), 0, 0)) as unknown as ColliderLike[]);
}

/** The page's live town walkers' solids (`control/mover.ts` ControlWorld.open, world v3): they get the drawn ones. */
export function attachDrawnHomes(index: SolidIndex | null): void {
    target = index;
    target?.setHomes(solidsOf(boxes));
}

/** The garden rooms and ponds the page draws now (`islands/scene.ts`, as `buildPetHomes` draws them), in the town's frame. */
export function setDrawnHomes(list: readonly Box[]): void {
    boxes = list.slice();
    target?.setHomes(solidsOf(boxes));
}
