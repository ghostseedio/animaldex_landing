/**
 * The mount's heavy, pure work done before it, in workers (runtime lane, docs/ark/runtime.md §7): the decor, the
 * forest fill and the grass for the device's tier (the scenery worker, ~20 KB), and a big Ark's places (the places
 * worker, only from `PLACES_IN_WORKER_FROM` animals: it carries the species data). The same seeded functions run in
 * the workers, so the results are identical (deep-equal tests: src/lib/ark-prebuild.test.ts); they are handed to
 * the modules' prime hooks (`primeDecor`, `primePlaces`) and `mountArk` finds them done. Without workers (or if one
 * fails) nothing of its part is primed and the mount computes it itself, as before.
 *
 *   await prepareArk({snapshot, workerUrl, placesWorkerUrl});   // then mountArk(el, {snapshot, ...})
 */

import {primeDecor} from "@/ark-scene/decor";
import {noHamlet, noHamletFor, setNoHamlet} from "@/ark-scene/no-hamlet";
import {arkTwoIslands} from "@/lib/ark-islands";
import {placeAnimals, primePlaces, primePlacesFor, type Placement} from "@/ark-scene/placement";
import {primeZoneCapacities} from "@/ark-scene/map/capacity";
import {primeReefGrowth} from "@/ark-scene/reef";
import {primeFloorPlacements} from "@/ark-scene/floor-assets";
import {primeMountainRocks} from "@/ark-scene/rock-layout";
import {primeSavannaMounds} from "@/ark-scene/mounds";
import {primeRockPlacements} from "@/ark-scene/rock-assets";
import {primeTreePlacements} from "@/ark-scene/tree-pick";
import {primeWheatStands} from "@/ark-scene/near-detail";
import {primeWildScenery} from "@/ark-scene/islands/wild/scenery";
import type {ArkZone} from "@/ark-scene/types";
import {arkWildWorld, arkWorld, sampleGround} from "@/ark-scene/world";
import {arkCodeUrl} from "@/ark-scene/code-version";
import {expectScheduleSamplerPoints, primeScheduleSamplerPoints, type ScheduleSamplerPoints} from "@/ark-scene/world-sampler";
import {expectNavCells, primeNavCells, type NavCells} from "@/ark-scene/behaviour-nav";
import {prewarmWorld, type ArkPrewarm} from "@/ark-scene/runtime/prewarm";
import {loadArkWorldData, reportArkWorldData} from "@/ark-scene/runtime/world-data";

/**
 * A prebuild worker's URL for the world in use (docs/ark/wild-island.md §Integration): a v2 world's worker is told so in
 * its URL (`?world=v2`), which `world.ts` reads as it loads, before any of the worker's modules build from the world.
 * Every worker URL also carries the code's version (`code-version.ts`: `?v=`), so a browser never keeps an old worker
 * beside a new scene, and the CDN may keep a versioned one for good.
 */
export function forWorld(url: string): string {
    const versioned = arkCodeUrl(url);
    const world = arkWildWorld() ? `${versioned}${versioned.includes("?") ? "&" : "?"}world=${arkWorld()}` : versioned;
    // (WORLD-TOWN: and the town's layout, so a worker never places animals in another town than the page's.)
    const town = townLayoutQuery();
    return town ? `${world}${world.includes("?") ? "&" : "?"}${town}` : world;
}
import {townLayoutQuery} from "@/ark-scene/islands/town/layout";
import {setGroundWorkerUrl} from "@/ark-scene/islands/wild/render/ground-stream";
import {setNavGroundWorkerUrl} from "@/ark-scene/nav-ground";
import {tierFor, type QualityTier} from "@/ark-scene/post";
import {GRASS_BUILD} from "@/ark-scene/runtime/budgets";
import {computeScenery, packGrass, primeGroundIfAble, unpackGrass, type ArkSceneryPart, type ArkSceneryPrebuild} from "@/ark-scene/runtime/prebuild-scenery";
import {ARK_ZONES, type ArkAnimal, type ArkSnapshot} from "@/ark-scene/types";
import {alignArkPatch, arkPatchView, setArkPatch, unpatched, validArkPatch, type ArkPatch} from "@/ark-scene/world-patch";
import {JUNGLE_REACH, primeWildJungle, wildJungleReady} from "@/ark-scene/islands/wild/jungle";
import {WILD_GRID} from "@/ark-scene/islands/wild/frame";

/**
 * REPLAY-FAST: the order replay page's world (`world-patch.ts`): the wild island built in a square round its animals
 * alone, and the animals' places its file's own first poses (each a puppet on its recorded poses from its first frame),
 * so neither the places worker nor the behaviour's sampler worker is asked for.
 */
export type ArkReplayPatch = {
    square: ArkPatch;
    /** What the replay's frame can show (its animals' ground and the follow camera's reach round it), inside `square`. */
    view?: ArkPatch;
    places: Array<{id: string; x: number; z: number; yaw: number}>;
    /**
     * Scenery workers the replay page started as soon as it knew the world (`url` as `forWorld` makes it), so their
     * code is loaded and their world built while the page loads the scene's: taken for the patch's three parts when the
     * URL is this page's, else let go.
     */
    workers?: {url: string; list: Worker[]};
};

export {packGrass, unpackGrass};

/** From this many animals the places go to a worker: every Ark (the map's sampler is then never built in the mount). */
export const PLACES_IN_WORKER_FROM = 0;
/** PERF 12-05: the longest the page's schedule world waits for the worker's sampler points (then it builds them itself). */
const SCHEDULE_POINTS_WAIT_MS = 30_000;

export type ArkPrebuild = ArkSceneryPrebuild & {places: Array<[string, Placement]> | null; capacities?: Array<[ArkZone, number]> | null};
export type ArkPrebuildInput = {grass: number; animals: ArkAnimal[] | null; tier?: QualityTier};

/** The tier the scene will pick (the same rule as `mountArk`: a pinned `__arkQuality`, else the device's). */
export function arkStartTier(): QualityTier {
    const asked = (globalThis as {__arkQuality?: string}).__arkQuality;
    return asked === "high" || asked === "medium" || asked === "low" ? asked : tierFor();
}

/** All of it at once (the tests; what the two workers do between them). */
export function computeArkPrebuild(input: ArkPrebuildInput): ArkPrebuild {
    const scenery = computeScenery(input.grass, input.tier);
    return {...scenery, places: input.animals ? Array.from(placeAnimals(input.animals).entries()) : null};
}

/** Hand a prebuild to the modules (the mount then uses it). `animals` must be the very array the mount is given. */
export function applyArkPrebuild(data: Partial<ArkPrebuild>, animals: ArkAnimal[] | null): void {
    if (data.decor && data.fill && data.grass) primeDecor({decor: data.decor, fill: data.fill, grass: {count: data.grass.count, tufts: unpackGrass(data.grass)}});
    primeGroundIfAble(data.ground);
    if (data.reef) primeReefGrowth(data.reef);
    if (data.floor) primeFloorPlacements(data.floor);
    if (data.wheat) primeWheatStands(data.wheat);
    // The bigger wild island (P3): its mountain's rocks and its savanna's mounds, laid in the worker.
    if (data.mountain) primeMountainRocks(data.mountain);
    if (data.mounds) primeSavannaMounds(data.mounds);
    if (data.decor && data.rocks) primeRockPlacements(data.decor, data.rocks);
    if (data.decor && data.fill && data.trees) {
        primeTreePlacements(data.decor, data.trees.decor);
        primeTreePlacements(data.fill, data.trees.fill);
    }
    // (P7: the generator's scenery, which the map's sampler reads on the main thread.)
    if (data.wild) primeWildScenery(data.wild);
    if (animals && data.places) primePlaces(animals, new Map(data.places));
    if (data.capacities) primeZoneCapacities(data.capacities);
}

export type ArkPrepared = {where: "worker" | "skipped"; ms: number; workerMs?: number; places?: "worker" | "main"; error?: string; prewarm?: Promise<ArkPrewarm>; worldData?: {primed: string[]; skipped?: string; ms: number}};

/**
 * One worker's answer (null on any failure or timeout). `keep`: asked with the worker once it has answered; true: it is
 * not terminated (the caller keeps it).
 */
function ask<T>(make: () => Worker, message: unknown, timeoutMs: number, keep?: (worker: Worker) => boolean, side?: ScheduleReceiver): Promise<{data: T | null; error?: string}> {
    return new Promise((resolve) => {
        let worker: Worker | null = null;
        const finish = (data: T | null, error?: string) => {
            if (!(data !== null && worker && keep?.(worker))) worker?.terminate();
            // (The schedule world's messages come first; once the answer is in or failed, whatever of them is missing is the page's own.)
            side?.stop(data === null ? (error ?? "no answer") : undefined);
            resolve({data, error});
        };
        try {
            worker = make();
        } catch (error) {
            return finish(null, String(error));
        }
        const timer = setTimeout(() => finish(null, "timeout"), timeoutMs);
        worker.onmessage = (event: MessageEvent<T>) => {
            if (side?.take(event.data)) return;
            clearTimeout(timer);
            finish(event.data);
        };
        worker.onerror = (event) => {
            clearTimeout(timer);
            finish(null, String(event.message ?? "worker error"));
        };
        worker.postMessage(message);
    });
}

/** The schedule world's messages as they come from a worker (`scheduleReceiver`): `take` is true for one of them. */
type ScheduleReceiver = {take: (data: unknown) => boolean; stop: (why?: string) => void};

/**
 * PERF 12-05: the wild schedule world from the places worker: the behaviour sampler's points, then the walk grid's cells
 * (`world-sampler.ts`, `behaviour-nav.ts`), each primed as it comes. Until each comes (or `waitMs` passes, or the worker
 * fails) the page's builds wait for it rather than make it; after, they make whatever was not primed, as before.
 * (ARK-SLOW 12-20: from the places worker itself, before its places, `withSchedule`; no second instance.)
 */
function scheduleReceiver(waitMs: number, onDone?: () => void): ScheduleReceiver {
    expectScheduleSamplerPoints(true);
    expectNavCells(true);
    const detail: Record<string, unknown> = {};
    let finished = false;
    const done = (why?: string) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        expectScheduleSamplerPoints(false);
        expectNavCells(false);
        if (why) detail.error = why;
        try {
            performance.mark("ark:schedule-world", {detail});
        } catch {
            // (No User Timing detail here.)
        }
        onDone?.();
    };
    const timer = setTimeout(() => done("timeout"), waitMs);
    return {
        take: (raw) => {
            const data = raw as {scheduleSamplerPoints?: ScheduleSamplerPoints | null; navCells?: NavCells | null; jungle?: Parameters<typeof primeWildJungle>[0]; ms?: number; error?: string} | null;
            if (!data || typeof data !== "object") return false;
            if ("scheduleSamplerPoints" in data) {
                if (finished) return true;
                // (The worker's jungle, unless the page has one already: the world data's, or its own.)
                if (data.jungle && !wildJungleReady()) {
                    primeWildJungle(data.jungle);
                    detail.jungle = "primed";
                }
                detail.points = primeScheduleSamplerPoints(data.scheduleSamplerPoints);
                detail.pointsMs = data.ms ?? null;
                expectScheduleSamplerPoints(false);
                // (Not primed, the cells are still the page's own: they are for the sampler's version, checked when taken.)
                if (data.error || !data.scheduleSamplerPoints) done(data.error ?? "no points");
                return true;
            }
            if ("navCells" in data) {
                if (finished) return true;
                detail.cells = primeNavCells(data.navCells);
                detail.cellsMs = data.ms ?? null;
                done(data.error ?? undefined);
                return true;
            }
            return false;
        },
        stop: (why) => done(why ?? (finished ? undefined : "answered first"))
    };
}


/**
 * Do the mount's heavy work in workers, then prime the modules. `workerUrl` / `placesWorkerUrl`: the built workers,
 * by default the site's `/ark/ark-prebuild-worker.js` and `/ark/ark-prebuild-places-worker.js` (scripts/build-ark-bundle.mjs,
 * run by `npm run build`'s prebuild; the same files the apps' embed loads). Missing (`next dev` without
 * `npm run build:ark`): the worker fails and the mount computes as before. Resolves (never rejects).
 */
export async function prepareArk(options: {snapshot?: ArkSnapshot | null; workerUrl?: string; placesWorkerUrl?: string; timeoutMs?: number; prewarm?: boolean; patch?: ArkReplayPatch | null} = {}): Promise<ArkPrepared> {
    const started = performance.now();
    // Islands mode (`no-hamlet.ts`, decision 148): the wild island without its hamlet when the read has two islands
    // (T3's `arkTwoIslands`). Set here first, so what is primed is the world `mountArk` (which sets the same) builds.
    const wild = noHamletFor(arkTwoIslands(options.snapshot));
    setNoHamlet(wild);
    // REPLAY-FAST: the replay page's patch, set before anything is built from the ground (only that page passes one).
    const asked = options.patch ? validArkPatch(options.patch.square) : null;
    let patch = asked && arkWildWorld() ? alignArkPatch(asked, WILD_GRID.size) : null;
    if (patch) setArkPatch(patch, options.patch?.view ?? null);
    if (typeof Worker === "undefined") return {where: "skipped", ms: 0, error: "no workers"};
    // WORLD-LAYOUT streaming (a): the ground worker beside the scenery's (the v3 ground's tiles by view).
    setGroundWorkerUrl(forWorld((options.workerUrl ?? "/ark/ark-prebuild-worker.js").replace(/ark-prebuild-worker\.js/, "ark-ground-worker.js")));
    // PERF 12-04: and the walk grids' heights worker, asked by the mount (`nav-ground.ts`).
    setNavGroundWorkerUrl(forWorld((options.workerUrl ?? "/ark/ark-prebuild-worker.js").replace(/ark-prebuild-worker\.js/, "ark-nav-worker.js")));
    const animals = options.snapshot?.animals ?? null;
    const timeout = options.timeoutMs ?? 60_000;
    // PERF 12-05: the world's builds as data (`world-data.ts`), fetched while the workers start; primed before the prewarm
    // (whatever it holds the mount then finds built). Never fails: without it everything is built as before.
    const worldData = loadArkWorldData(forWorld(options.workerUrl ?? "/ark/ark-prebuild-worker.js"));
    // REPLAY-FAST: a patch with no jungle near it has none (`jungle.ts` primeWildJungle); one with jungle near it the
    // world data's whole jungle, as the live Ark draws it, or, where this page has no world data (another engine's math),
    // no patch at all: the whole island, as before (its jungle is made from the whole island's scenery).
    if (patch) {
        if (!patchNearJungle(arkPatchView() ?? patch)) primeWildJungle({trees: [], gaps: []});
        else if (!(await worldData).primed.includes("jungle")) {
            patch = null;
            setArkPatch(null);
        }
    }
    const sceneryUrl = forWorld(options.workerUrl ?? "/ark/ark-prebuild-worker.js");
    // (REPLAY-FAST: the replay page's own, started early, when they are of this URL and the patch stands.)
    const early = options.patch?.workers;
    const pool = early && patch && sameScript(early.url, sceneryUrl) ? early.list.slice() : [];
    if (early) for (const worker of early.list) if (!pool.includes(worker)) worker.terminate();
    const sceneryJob = (part?: ArkSceneryPart) => ask<ArkSceneryPrebuild>(() => pool.shift() ?? new Worker(sceneryUrl), {grass: GRASS_BUILD[arkStartTier()], tier: arkStartTier(), noHamlet: wild, ...(patch ? {patch} : {}), ...(part ? {part} : {})}, timeout);
    // REPLAY-FAST: the patch's scenery in three workers at once (the ground; the grass; the rest), put together here.
    const scenery = patch ? sceneryInParts(sceneryJob) : sceneryJob();
    if (patch && animals) primeReplayPlaces(animals, options.patch!.places);
    const big = Boolean(animals && animals.length >= PLACES_IN_WORKER_FROM) && !patch;
    // (PERF 12-18, B1: the places worker, its map built by now, is kept as the read worker, `keepReadWorker`: the broods'
    // nests and the next read are placed in it at once, not in a new one that builds the map again first.)
    const placesUrl = forWorld(options.placesWorkerUrl ?? "/ark/ark-prebuild-places-worker.js");
    // PERF 12-05: the wild schedule world's sampler points (`world-sampler.ts`), so the page's build of that world (the
    // prewarm's, then the mount's) makes none of them; then its walk grid's cells. ARK-SLOW 12-20: from the places worker
    // itself, before its places (`withSchedule`), so the world is built once, not once there and again in a second instance.
    const places = big
        ? ask<{places: Array<[string, Placement]>; capacities?: Array<[ArkZone, number]>}>(() => new Worker(placesUrl), {animals, noHamlet: wild, cacheWorldData: true, withSchedule: true}, timeout, (worker) => keepReadWorker(placesUrl, worker), scheduleReceiver(Math.min(timeout, SCHEDULE_POINTS_WAIT_MS)))
        : Promise.resolve({data: null as {places: Array<[string, Placement]>; capacities?: Array<[ArkZone, number]>} | null, error: undefined});
    // PERF audit 12-04 (`prewarm.ts`, the archipelago's mount): the scenery primed as soon as its worker answers, and the
    // world's cached builds done on the main thread while it waits for the places (on a phone the longer of the two).
    let placesIn = false;
    let primedScenery = false;
    let prewarm: Promise<ArkPrewarm> | undefined;
    const sceneryIn = options.prewarm
        ? Promise.all([scenery, worldData]).then(([answer]) => {
              if (!answer.data || placesIn) return answer;
              try {
                  applyArkPrebuild(answer.data, null);
                  primedScenery = true;
              } catch {
                  // (Primed with the places below, as before; its error reported there.)
                  return answer;
              }
              prewarm = prewarmWorld(() => placesIn);
              return answer;
          })
        : scenery;
    const [a, b, primedWorld] = await Promise.all([sceneryIn, places.finally(() => (placesIn = true)), worldData]);
    placesIn = true;
    try {
        // (What the world data primed, on the page and in the places worker: the golden page's and the probes' timing.)
        performance.mark("ark:world-data", {detail: {page: primedWorld, worker: (b.data as {worldData?: unknown} | null)?.worldData ?? null}});
    } catch {
        // (No User Timing detail here.)
    }
    // (Which engines' files the visitors need: a count once a session, `reportArkWorldData`.)
    reportArkWorldData(primedWorld);
    try {
        applyArkPrebuild({...(a.data && !primedScenery ? a.data : {}), places: b.data?.places ?? null, capacities: b.data?.capacities ?? null}, animals);
    } catch (error) {
        return {where: "skipped", ms: Math.round(performance.now() - started), error: String(error)};
    }
    return {
        where: a.data ? "worker" : "skipped",
        ms: Math.round(performance.now() - started),
        workerMs: a.data?.ms,
        places: big && b.data ? "worker" : "main",
        error: a.error ?? b.error,
        worldData: primedWorld,
        ...(prewarm ? {prewarm} : {})
    };
}

/**
 * REPLAY-FAST: the patch's scenery from three workers, each one part (`prebuild-scenery.ts` ArkSceneryPart), as the one
 * worker's answer; without the grass or the rest none (the modules then build it on the page, as without workers),
 * without the ground's arrays the page samples the ground itself.
 */
async function sceneryInParts(job: (part: ArkSceneryPart) => Promise<{data: ArkSceneryPrebuild | null; error?: string}>): Promise<{data: ArkSceneryPrebuild | null; error?: string}> {
    const [ground, grass, rest] = await Promise.all([job("ground"), job("grass"), job("rest")]);
    if (!rest.data || !grass.data) return {data: null, error: rest.error ?? grass.error ?? "no answer"};
    return {data: {...rest.data, grass: grass.data.grass, ground: ground.data?.ground ?? null, ms: Math.max(rest.data.ms, ground.data?.ms ?? 0, grass.data.ms)}, error: ground.error};
}

/**
 * REPLAY-FAST: rainforest (the jungle's ground) within a jungle tree's reach of what the replay's frame can show
 * (`jungle.ts` JUNGLE_REACH; the real ground, 8 m apart, unpatched past the patch's edge).
 */
function patchNearJungle(view: ArkPatch): boolean {
    const R = JUNGLE_REACH;
    return unpatched(() => {
        for (let z = view.z0 - R; z <= view.z1 + R; z += 8) {
            for (let x = view.x0 - R; x <= view.x1 + R; x += 8) if ((sampleGround(x, z).weights.rainforest ?? 0) > 0.2) return true;
        }
        return false;
    });
}

/**
 * REPLAY-FAST: the replay's animals where its file has them first (each a puppet on its recorded poses from its first
 * frame); one the file does not place stands at the first one's place. Every zone's capacity is past the replay's few
 * animals, so all are drawn (`map/capacity.ts`, else built from the map's whole sampler on the page).
 */
function primeReplayPlaces(animals: ArkAnimal[], places: ArkReplayPatch["places"]): void {
    if (!places.length) return;
    const out = new Map<string, Placement>();
    for (const animal of animals) {
        const p = places.find((q) => q.id === animal.id) ?? places[0];
        const ground = sampleGround(p.x, p.z).height;
        out.set(animal.id, {x: p.x, z: p.z, ground, yaw: p.yaw, water: ground < 0});
    }
    primePlaces(animals, out);
    primeZoneCapacities(ARK_ZONES.map((zone) => [zone, Math.max(64, animals.length)]));
}

/**
 * A replay's departed animals (`handle.prepareReplay`): placed in the places worker and handed to `placeAnimals`
 * for that very list (same ids, same order), so `play` does not build the map's sampler on the main thread.
 */
export async function prepareGhostPlaces(animals: ArkAnimal[], placesWorkerUrl = "/ark/ark-prebuild-places-worker.js"): Promise<boolean> {
    if (typeof Worker === "undefined" || !animals.length) return false;
    const answer = await ask<{places: Array<[string, Placement]>}>(() => new Worker(forWorld(placesWorkerUrl)), {animals, noHamlet: noHamlet()}, 30_000);
    if (!answer.data) return false;
    primePlacesFor(animals, new Map(answer.data.places));
    return true;
}

/** The places worker kept for a page's new reads (its map's sampler built once), when it is let go, and its jobs in turn. */
type ReadWorker = {url: string; worker: Worker; idle: ReturnType<typeof setTimeout> | null; queue: Promise<unknown>};
let readWorker: ReadWorker | null = null;
/** A kept worker idle this long (ms) is let go (its heap: the map's sampler and the species data). */
const READ_WORKER_KEEP_MS = 60_000;

/**
 * The same worker script (PERF 12-18): the apps' embed starts the mount's workers from `./ark-prebuild-places-worker.js`
 * beside its page, the scene asks for `/ark/ark-prebuild-places-worker.js`: one file, whichever way it is written.
 */
function sameScript(a: string, b: string): boolean {
    if (a === b) return true;
    try {
        const base = (globalThis as {location?: {href?: string}}).location?.href;
        return Boolean(base) && new URL(a, base).href === new URL(b, base).href;
    } catch {
        return false;
    }
}

/** Let a kept worker go once it has been idle `READ_WORKER_KEEP_MS`. */
function idleReadWorker(kept: ReadWorker): void {
    if (kept.idle) clearTimeout(kept.idle);
    kept.idle = setTimeout(() => {
        kept.worker.terminate();
        if (readWorker === kept) readWorker = null;
    }, READ_WORKER_KEEP_MS);
}

/**
 * PERF 12-18 (perf audit 12-17, B1): the mount's places worker, which has built the map and placed the whole Ark, kept as
 * the read worker (unless one is kept already): the broods' nests (`index.ts`, the broods' host `place`) and the next read
 * are placed in it within moments, off the main thread, where the page itself had to build the map's points first (one
 * 3 s task as the nests came in). The same worker code answers, so the places are the same.
 */
function keepReadWorker(url: string, worker: Worker): boolean {
    if (readWorker) return false;
    readWorker = {url, worker, idle: null, queue: Promise.resolve()};
    idleReadWorker(readWorker);
    return true;
}

/**
 * A new read's animals (mobile performance lane: the scene's `update` when the wild animals changed), or the broods'
 * nests (PERF 12-18), placed in a places worker and handed to `placeAnimals` for that very list (same ids, same order),
 * as `prepareGhostPlaces` does for a replay. The worker is kept a minute after its answer, so reads close together (an
 * arrival, then the next) skip building its sampler again; it skips the zone capacities (the mount's). One list at a
 * time: one asked while another is being placed waits for it. Resolves false on any failure (the scene then places them
 * itself, as before).
 */
export function prepareReadPlaces(animals: ArkAnimal[], placesWorkerUrl = "/ark/ark-prebuild-places-worker.js"): Promise<boolean> {
    if (typeof Worker === "undefined" || !animals.length) return Promise.resolve(false);
    const url = forWorld(placesWorkerUrl);
    if (readWorker && !sameScript(readWorker.url, url)) {
        if (readWorker.idle) clearTimeout(readWorker.idle);
        readWorker.worker.terminate();
        readWorker = null;
    }
    if (!readWorker) {
        try {
            readWorker = {url, worker: new Worker(url), idle: null, queue: Promise.resolve()};
        } catch {
            return Promise.resolve(false);
        }
    }
    const kept = readWorker;
    const job = kept.queue.then(() => placeInReadWorker(kept, animals));
    kept.queue = job.catch(() => false);
    return job;
}

async function placeInReadWorker(kept: ReadWorker, animals: ArkAnimal[]): Promise<boolean> {
    // (Let go, or failed, while this one waited its turn: the scene places them itself.)
    if (readWorker !== kept) return false;
    if (kept.idle) clearTimeout(kept.idle);
    kept.idle = null;
    const answer = await new Promise<{places: Array<[string, Placement]>} | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 60_000);
        kept.worker.onmessage = (event: MessageEvent<{places: Array<[string, Placement]>}>) => {
            clearTimeout(timer);
            resolve(event.data);
        };
        kept.worker.onerror = () => {
            clearTimeout(timer);
            resolve(null);
        };
        kept.worker.postMessage({animals, noHamlet: noHamlet(), placesOnly: true});
    });
    if (!answer?.places) {
        kept.worker.terminate();
        if (readWorker === kept) readWorker = null;
        return false;
    }
    idleReadWorker(kept);
    primePlacesFor(animals, new Map(answer.places));
    return true;
}
