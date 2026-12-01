/**
 * WORLD-LAYOUT streaming (a): the wild ground's tiles by view (`streaming/ground-tiles.ts` GroundStream), their levels
 * built in the ground worker (`ground-worker.ts`). The worker is made when a tile is first asked for and let go after
 * `IDLE_SECONDS` with nothing asked (its own heap goes with it); with no worker (none built, `next dev` without
 * `npm run build:ark`, or one that failed) a tile is built here on the main thread, the same arrays.
 */

import {noHamlet} from "@/ark-scene/no-hamlet";
import {wildGroundBlock} from "@/ark-scene/islands/wild/render/ground";
import {tileArrays, type GroundStream, type TileArrays, type TileRange} from "@/ark-scene/streaming/ground-tiles";

/** The worker is let go after this long (s) with nothing asked of it. */
const IDLE_SECONDS = 20;

/**
 * Per tier: tiles within `detail` (m) of where the camera looks (or is heading) in full, at most `maxFull` of them. The
 * low tier's 200 m: the phone's view past it is under the haze's first half (its render distance 440, haze from 308).
 */
export const GROUND_DETAIL: Record<"high" | "medium" | "low", {detail: number; maxFull: number}> = {
    high: {detail: 400, maxFull: 140},
    medium: {detail: 280, maxFull: 80},
    low: {detail: 200, maxFull: 48}
};
/** The whole ground's arrays are let go this long (s) after the first frame (the opening's tiles are cut from them). */
export const HOLD_WHOLE_SECONDS = 20;

let workerUrl: string | null = null;
/** The ground worker's URL (`prebuild.ts` prepareArk: beside the prebuild worker, with the world in it); null: none. */
export function setGroundWorkerUrl(url: string | null): void {
    workerUrl = url;
}

/** A tile's arrays built here (no worker): the worker's own two steps. */
function buildHere(range: TileRange, stride: number): TileArrays {
    return tileArrays(wildGroundBlock(range), {col0: 0, col1: range.col1 - range.col0, row0: 0, row1: range.row1 - range.row0}, stride);
}

export function wildGroundStream(tier: "high" | "medium" | "low"): GroundStream {
    let worker: Worker | null = null;
    let failed = false;
    let next = 1;
    let idle: ReturnType<typeof setTimeout> | null = null;
    const waiting = new Map<number, (arrays: TileArrays | null) => void>();
    const letGo = () => {
        worker?.terminate();
        worker = null;
        waiting.forEach((resolve) => resolve(null));
        waiting.clear();
    };
    const make = (): Worker | null => {
        if (worker) return worker;
        if (failed || !workerUrl || typeof Worker === "undefined") return null;
        try {
            const made = new Worker(workerUrl);
            made.onmessage = (event: MessageEvent<{id: number; arrays: TileArrays}>) => {
                const resolve = waiting.get(event.data.id);
                waiting.delete(event.data.id);
                resolve?.(event.data.arrays);
            };
            made.onerror = () => {
                failed = true;
                letGo();
            };
            worker = made;
        } catch {
            failed = true;
        }
        return worker;
    };
    const build = (range: TileRange, stride: number): Promise<TileArrays | null> => {
        if (idle) clearTimeout(idle);
        idle = setTimeout(() => {
            if (!waiting.size) letGo();
        }, IDLE_SECONDS * 1000);
        const to = make();
        if (!to) return Promise.resolve(buildHere(range, stride));
        return new Promise((resolve) => {
            const id = next++;
            waiting.set(id, resolve);
            to.postMessage({id, range, stride, noHamlet: noHamlet()});
        });
    };
    return {...GROUND_DETAIL[tier], holdWholeSeconds: HOLD_WHOLE_SECONDS, build};
}
