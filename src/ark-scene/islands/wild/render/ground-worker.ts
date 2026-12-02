/**
 * WORLD-LAYOUT streaming (a): the ground worker. A tile's arrays at a stride, built from the wild ground's own rule for
 * that block (`wildGroundBlock`, to the bit the whole island's) and cut as the tiles cut them (`tileArrays`), off the
 * main thread. Built as `public/ark/ark-ground-worker.js` (scripts/build-ark-bundle.mjs); its URL carries the world
 * (`prebuild.ts` forWorld), which `world.ts` reads as it loads. The page lets it go when idle (`ground-stream.ts`).
 */

import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {wildGroundBlock, type GroundRange} from "@/ark-scene/islands/wild/render/ground";
import {tileArrays} from "@/ark-scene/streaming/ground-tiles";

type Ask = {id: number; range: GroundRange; stride: number; noHamlet?: boolean};
const scope = self as unknown as {onmessage: ((event: MessageEvent<Ask>) => void) | null; postMessage: (data: unknown, transfer?: Transferable[]) => void};

scope.onmessage = (event) => {
    const {id, range, stride} = event.data;
    setNoHamlet(event.data.noHamlet === true);
    const block = wildGroundBlock(range);
    const arrays = tileArrays(block, {col0: 0, col1: range.col1 - range.col0, row0: 0, row1: range.row1 - range.row0}, stride);
    scope.postMessage({id, arrays}, [arrays.index.buffer, ...arrays.attributes.map((attribute) => attribute.array.buffer)]);
};
