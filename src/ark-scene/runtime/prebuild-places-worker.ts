/**
 * The prebuild's places worker (runtime/prebuild.ts): a big Ark's places (`placeAnimals`), off the main thread. It
 * carries the placement's species data and three.js (~1.1 MB), so it is only asked for when the Ark is big
 * (`PLACES_IN_WORKER_FROM` animals). Built as `public/ark/ark-prebuild-places-worker.js`.
 *
 * PERF 12-05: before its first job it primes the world's builds from the build's world data (`world-data.ts`), when
 * they are this world's, code's and engine's; and asked `{produceWorldData: version}` (the image's build,
 * `scripts/ark-world-data.mjs`) it answers with that file's text, worked out here. Asked `{scheduleSampler: true}`
 * (a second instance, beside the places'), the behaviour sampler's points.
 */

import type {ArkAnimal} from "@/ark-scene/types";
import {placeAnimals} from "@/ark-scene/placement";
import {zoneCapacities} from "@/ark-scene/map/capacity";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {arkScheduleCacheGet, arkScheduleCachePut, arkWorldDataCachePut, arkWorldDataEncode, arkWorldDataFile, arkWorldDataVersion, loadArkWorldData, produceArkWorldData, type ArkScheduleWorld} from "@/ark-scene/runtime/world-data";
import {scheduleSamplerPoints, worldSampler, type ScheduleSamplerPoints} from "@/ark-scene/world-sampler";
import {navCellsNow, navGridBuild, primeNavCells, type NavCells} from "@/ark-scene/behaviour-nav";
import {wildJungle} from "@/ark-scene/islands/wild/jungle";
import {arkWildWorld} from "@/ark-scene/world";

/**
 * `withSchedule` (ARK-SLOW 12-20): the schedule world first, in this same worker, then the places. Before, a second
 * instance (`scheduleSampler`) built the behaviour sampler and its walk grid for the page while this one built the very
 * same world again for placement's walk mask (with no world data file: every Apple Silicon, Android and iOS visitor):
 * two whole builds at once, a phone's cores shared with the page. Now it is built once: the points, then the cells, then
 * the places, placement asking the grid already made from those cells.
 */
type Job = {animals: ArkAnimal[]; noHamlet?: boolean; placesOnly?: boolean; produceWorldData?: string; scheduleSampler?: boolean; withSchedule?: boolean; cacheWorldData?: boolean};

const scope = self as unknown as {onmessage: ((event: MessageEvent<Job>) => void) | null; postMessage: (data: unknown) => void; location: {href: string}};

/** The world data's priming, once per islands mode (a kept worker answers several reads). */
const worldData = new Map<boolean, ReturnType<typeof loadArkWorldData>>();

/** The walk grid's cells to the page, their arrays moved. */
function postCells(cells: NavCells, ms: number): void {
    const moved = [cells.walk.buffer, cells.steep.buffer, cells.depth.buffer, cells.height.buffer, ...(cells.clear ? [cells.clear.buffer] : [])];
    (scope.postMessage as (data: unknown, transfer: Transferable[]) => void)({navCells: cells, ms}, moved);
}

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
    const version = arkWorldDataVersion(new URL(scope.location.href).search);
    // NIGHT-5: last visit's schedule world, kept on the device (`world-data.ts`). Only with the walk grid's answers primed
    // (else placement needs this worker's own sampler, which building it here gives).
    const kept = event.data.withSchedule === true && data.primed.includes("walkMask") ? await arkScheduleCacheGet(version).catch(() => null) : null;
    let made: ArkScheduleWorld | null = null;
    if (kept) {
        const {points, cells} = kept;
        scope.postMessage({scheduleSamplerPoints: points, ms: 0, kept: true, worldData: {primed: data.primed, skipped: data.skipped}, ...(arkWildWorld() ? {jungle: wildJungle()} : {})});
        postCells(cells, 0);
    } else if (event.data.scheduleSampler === true || event.data.withSchedule === true) {
        // PERF 12-05: a second instance asked beside the places one for the behaviour sampler's points alone
        // (`world-sampler.ts` scheduleSamplerPoints), for the page's schedule world, which then makes none of them.
        // Then the wild walk grid's cells for that sampler (`behaviour-nav.ts` navCellsNow): a second message, its arrays moved.
        const alone = event.data.scheduleSampler === true;
        let began = Date.now();
        let points: ScheduleSamplerPoints | null = null;
        try {
            points = scheduleSamplerPoints();
            // (ARK-SLOW: and the jungle the sampler was just built from, for the page's own builds: same engine, same
            // numbers, as the world data file's; ~1.5 s of an M3's main thread, several of a phone's, in one piece.)
            scope.postMessage({scheduleSamplerPoints: points, ms: Date.now() - began, worldData: {primed: data.primed, skipped: data.skipped}, ...(alone || !arkWildWorld() ? {} : {jungle: wildJungle()})});
        } catch (error) {
            scope.postMessage({scheduleSamplerPoints: null, error: String(error), ms: Date.now() - began});
            points = null;
        }
        if (points) {
            began = Date.now();
            try {
                const sampler = worldSampler();
                const cells = navCellsNow(sampler);
                // (With the places to come: the grid placement asks is made here from a copy of these very cells, as the
                // page makes its own from them, `navGridBuild`; the originals are moved to the page.)
                if (!alone) {
                    made = {points, cells: structuredClone(cells)};
                    primeNavCells(made.cells);
                    navGridBuild(sampler).run();
                }
                postCells(cells, Date.now() - began);
            } catch (error) {
                scope.postMessage({navCells: null, error: String(error), ms: Date.now() - began});
            }
        }
        if (alone) return;
    }
    const started = Date.now();
    const places = Array.from(placeAnimals(event.data.animals).entries());
    // Rule E's per-zone capacities (map/capacity.ts): a pure table, 1.3 s of the phone profile's mount at the backfill.
    // (Not for a new read's places, `prepareReadPlaces`: the mount's are primed already. The worker may be kept for
    // the next read, so its sampler is built once.)
    const capacities = event.data.placesOnly ? [] : Array.from(zoneCapacities().entries());
    scope.postMessage({places, capacities, ms: Date.now() - started, worldData: {primed: data.primed, skipped: data.skipped, ms: data.ms}});
    // PERF 12-18: where this engine has no file, keep the builds this job has just made (the same modules, warm) on the
    // device for the next visit: `world-data.ts` (the cache). After the answer, so the mount never waits for it.
    if (event.data.cacheWorldData === true && data.primed.length === 0 && arkWorldDataFile() !== null) {
        if (version) {
            try {
                await arkWorldDataCachePut(version, arkWorldDataEncode(produceArkWorldData(version)));
            } catch {
                // (Not kept: the next visit builds as before.)
            }
        }
    }
    // (And the schedule world just made, whether or not this engine has a file. A read only, after this: the grid keeps the arrays.)
    if (event.data.cacheWorldData === true && made) await arkScheduleCachePut(version, made).catch(() => undefined);
};
