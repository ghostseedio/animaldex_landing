/**
 * The prebuild's places worker (runtime/prebuild.ts): a big Ark's places (`placeAnimals`), off the main thread. It
 * carries the placement's species data and three.js (~1.1 MB), so it is only asked for when the Ark is big
 * (`PLACES_IN_WORKER_FROM` animals). Built as `public/ark/ark-prebuild-places-worker.js`.
 *
 * PERF 12-05: before its first job it primes the world's builds from the build's world data (`world-data.ts`), when
 * they are this world's, code's and engine's; and asked `{produceWorldData: version}` (the image's build,
 * `scripts/ark-world-data.mjs`) it answers with that file's text, worked out here.
 */

import type {ArkAnimal} from "@/ark-scene/types";
import {placeAnimals} from "@/ark-scene/placement";
import {zoneCapacities} from "@/ark-scene/map/capacity";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {arkWorldDataEncode, loadArkWorldData, produceArkWorldData} from "@/ark-scene/runtime/world-data";

type Job = {animals: ArkAnimal[]; noHamlet?: boolean; placesOnly?: boolean; produceWorldData?: string};

const scope = self as unknown as {onmessage: ((event: MessageEvent<Job>) => void) | null; postMessage: (data: unknown) => void; location: {href: string}};

/** The world data's priming, once per islands mode (a kept worker answers several reads). */
const worldData = new Map<boolean, ReturnType<typeof loadArkWorldData>>();

scope.onmessage = async (event) => {
    // Islands mode (`no-hamlet.ts`): the page's switch, so the places are the mount's.
    const islands = event.data.noHamlet === true;
    setNoHamlet(islands);
    if (typeof event.data.produceWorldData === "string") {
        const started = Date.now();
        const text = arkWorldDataEncode(produceArkWorldData(event.data.produceWorldData));
        scope.postMessage({worldData: text, ms: Date.now() - started});
        return;
    }
    let primed = worldData.get(islands);
    if (!primed) worldData.set(islands, (primed = loadArkWorldData(scope.location.href)));
    const data = await primed;
    const started = Date.now();
    const places = Array.from(placeAnimals(event.data.animals).entries());
    // Rule E's per-zone capacities (map/capacity.ts): a pure table, 1.3 s of the phone profile's mount at the backfill.
    // (Not for a new read's places, `prepareReadPlaces`: the mount's are primed already. The worker may be kept for
    // the next read, so its sampler is built once.)
    const capacities = event.data.placesOnly ? [] : Array.from(zoneCapacities().entries());
    scope.postMessage({places, capacities, ms: Date.now() - started, worldData: {primed: data.primed, skipped: data.skipped, ms: data.ms}});
};
