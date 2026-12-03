/**
 * The server's logging (lane SURFACES): the stands' trees from the world's own lists (`forest-stand-trees.ts`, what the
 * page's `ForestTrees` fells), the record's switch-on day and the Ark day at a moment, the island's ground: the same
 * `ForestNow` the page's scene hands its terrain (`ForestScene.walkers`), so `forest.ts` changes both terrains alike.
 * (The server has no perches: a tree the page keeps standing for an animal sleeping in it is felled here, and only its
 * trunk is missing from the checks, never a solid the page lacks.)
 */

import {loggingsAround, type StandTable} from "@/ark-scene/positions/forestry";
import {forestStandTrees} from "@/ark-scene/forestry/forest-stand-trees";
import {forestPieces, ForestPieces, type GroundAt} from "@/ark-scene/forestry/forest-pieces";
import type {ForestNow} from "@/ark-control/forest";

/** The logging at a moment (epoch ms), or null before the switch-on day. */
export function forestAt(table: StandTable, fromDay: number, dayAt: (nowMs: number) => number, ground: GroundAt): (nowMs: number) => ForestNow | null {
    const pieces = new ForestPieces();
    return (nowMs) => {
        const day = dayAt(nowMs);
        if (!(day >= fromDay)) return null;
        const loggings = loggingsAround(table, fromDay, day);
        const trees = forestStandTrees(table);
        return {loggings, trees, day, ground, pieces: forestPieces(loggings, trees, day, ground, pieces)};
    };
}
