/**
 * PERF 12-04: the wild island's walk grid's heights (`behaviour-nav.ts` navCellTasks: each 2 m cell's ground height and
 * water depth), and since round 3 the town's, worked out in a worker (`runtime/nav-ground-worker.ts`, built as `public/ark/ark-nav-worker.js`), by the
 * same task on the same ground (`world-sampler.ts` wildNavGround). About 0.6 s of the main thread at a mid laptop's
 * start (CPU x2).
 *
 * The page never waits for it: the grid's rows built before the answer comes are worked out on the page as before, and
 * the rest are copied from it, only once 64 cells across it worked out on the page are the same to the bit (else it
 * is never used). Without the worker (tests, `next dev` before `npm run build:ark`) nothing changes.
 */

import {onHamletSwitch, noHamlet} from "@/ark-scene/no-hamlet";
import {onArkWorld} from "@/ark-scene/world";

/** A ground the walk grid reads: its square, its height and its water depth. */
export type NavGroundSource = {half: number; centre: {x: number; z: number}; heightAt: (x: number, z: number) => number; waterDepth: (x: number, z: number) => number};
/**
 * The wild island's grid, and the town's at its origin (PERF 12-04 r3: the town's water, `islands/town/drawn-ground.ts`
 * waterCell, answers a cell's first ask as stored (float32) as it does every later one, so the worker's cells and the
 * page's are the same whichever point asked first).
 */
export type NavGroundJob = {kind: "wild"} | {kind: "town"; origin: {x: number; z: number}};
export type NavGroundAnswer = {key: string; size: number; height: Float32Array; depth: Float32Array};

/** Which grid a sampler's cells are: its square's half and middle. */
export function navGroundKey(half: number, centre: {x: number; z: number} | undefined): string {
    return `${half}@${centre?.x ?? 0},${centre?.z ?? 0}`;
}

const answers = new Map<string, NavGroundAnswer>();
let workerUrl: string | null = null;
/** The grids asked for this mount (the town's is asked when it joins, after the wild island's). */
const asked = new Set<string>();
onHamletSwitch(() => answers.clear());
onArkWorld(() => answers.clear());

/** The worker's address (`runtime/prebuild.ts` prepareArk), or null: none. */
export function setNavGroundWorkerUrl(url: string | null): void {
    workerUrl = url;
}

/** Asks a worker for these grids' heights, each once per mount; each answer is kept for the grid's build to take. */
export function requestNavGround(asking: NavGroundJob[]): void {
    const jobs = asking.filter((job) => !asked.has(job.kind));
    if (!workerUrl || typeof Worker === "undefined" || !jobs.length) return;
    for (const job of jobs) asked.add(job.kind);
    let worker: Worker;
    try {
        worker = new Worker(workerUrl);
    } catch {
        return;
    }
    const hamlet = noHamlet();
    const timer = setTimeout(() => worker.terminate(), 60_000);
    // (Each grid's answer as soon as it is worked out, the wild island's first; the worker is done after the last.)
    worker.onmessage = (event: MessageEvent<{answers?: NavGroundAnswer[]; done?: boolean}>) => {
        if (event.data.done) {
            clearTimeout(timer);
            worker.terminate();
        }
        // (A switch since the ask: another world's ground, never kept.)
        if (noHamlet() !== hamlet) return;
        for (const answer of event.data.answers ?? []) answers.set(answer.key, answer);
    };
    worker.onerror = () => {
        clearTimeout(timer);
        worker.terminate();
    };
    worker.postMessage({jobs, noHamlet: hamlet});
}

/** An answer kept as the worker's is (the tests: the same answer worked out in-process). */
export function primeNavGround(answer: NavGroundAnswer): void {
    answers.set(answer.key, answer);
}

/** A new mount may ask again (`mountArk`). */
export function resetNavGround(): void {
    asked.clear();
    answers.clear();
}

/**
 * For a grid's heights task: the worker's answer for this grid once it is in and checked (`check(i, j)`: the page's own
 * height and depth of a cell, as stored), else null. Checked once; an answer that differs anywhere checked is dropped.
 */
export function takeNavGround(key: string, size: number, check: (i: number, j: number) => [number, number]): NavGroundAnswer | null {
    const answer = answers.get(key);
    if (!answer) return null;
    answers.delete(key);
    if (answer.size !== size) return null;
    for (let s = 0; s < 64; s++) {
        // (Spread over the square: a cell in each of an 8 x 8 grid of blocks, off its corner.)
        const i = Math.min(size - 1, Math.floor(((s % 8) + 0.37) * (size / 8)));
        const j = Math.min(size - 1, Math.floor((Math.floor(s / 8) + 0.61) * (size / 8)));
        const [h, d] = check(i, j);
        const k = j * size + i;
        if (!Object.is(answer.height[k], h) || !Object.is(answer.depth[k], d)) return null;
    }
    return answer;
}
