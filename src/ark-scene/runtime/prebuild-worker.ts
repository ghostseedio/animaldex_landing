/**
 * The prebuild's scenery worker (runtime/prebuild.ts): the decor, the forest fill and the grass, off the main thread.
 * Built as `public/ark/ark-prebuild-worker.js` (scripts/build-ark-bundle.mjs). With the ground (terrain.ts) it carries
 * the part of three.js the terrain module needs.
 */

import {computeScenery, groundBuffers, type ArkSceneryPart} from "@/ark-scene/runtime/prebuild-scenery";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {setArkPatch, type ArkPatch} from "@/ark-scene/world-patch";

const scope = self as unknown as {onmessage: ((event: MessageEvent<{grass: number; tier?: "high" | "medium" | "low"; noHamlet?: boolean; patch?: ArkPatch | null; part?: ArkSceneryPart}>) => void) | null; postMessage: (data: unknown, transfer?: Transferable[]) => void};

scope.onmessage = (event) => {
    // Islands mode (`no-hamlet.ts`): the page's switch, so the worker builds the same world as the mount.
    setNoHamlet(event.data.noHamlet === true);
    // REPLAY-FAST (`world-patch.ts`): the replay page's patch, the scenery built in it alone (none: the whole island).
    setArkPatch(event.data.patch ?? null);
    // (And, with it, one part of the answer: the page shares it out to three of these workers at once.)
    const result = computeScenery(event.data.grass, event.data.tier, event.data.part);
    scope.postMessage(result, [result.grass.numbers.buffer, result.grass.zones.buffer, ...groundBuffers(result.ground)]);
};
