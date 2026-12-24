/**
 * Which drawn scenery folds away from a small animal's close-up (`index.ts` foldClose), by its drawn set's kind: the
 * soft plants. Never rocks, trees or lily pads: the animal may be on one.
 */

/** How far past the animal (m, from the camera) a plant still counts. */
export const CLOSE_SCENERY_SPARE_M = 0.4;

export function closeUpFolds(kind: string): boolean {
    return /reed|grass|shrub|flower|leaf|plant|fern|broadleaf|kelp|sedge|bush|asset-floor/i.test(kind) && !/rock|tree|lily|palm|log|fish|human/i.test(kind);
}
