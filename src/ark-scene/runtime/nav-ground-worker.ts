/**
 * PERF 12-04: the walk grid's heights worker (`nav-ground.ts`): the wild island's and (round 3) the town's 2 m cells'
 * ground height and water depth, by the walk grid's own heights task (`behaviour-nav.ts` navCellTasks) on the same
 * ground the page's sampler reads. Built as `public/ark/ark-nav-worker.js` (scripts/build-ark-bundle.mjs); its URL carries the world and
 * the town's layout (`prebuild.ts` forWorld), which the modules read as they load.
 */

import {navCellTasks} from "@/ark-scene/behaviour-nav";
import {SlicedBuild} from "@/ark-scene/behaviour-build";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {navGroundKey, type NavGroundAnswer, type NavGroundJob, type NavGroundSource} from "@/ark-scene/nav-ground";
import {wildNavGround, type ArkWorldSampler} from "@/ark-scene/world-sampler";
import {townNavGround} from "@/ark-scene/islands/town/sampler";

const scope = self as unknown as {onmessage: ((event: MessageEvent<{jobs: NavGroundJob[]; noHamlet?: boolean}>) => void) | null; postMessage: (data: unknown, transfer?: Transferable[]) => void};

/** The heights task alone, on the ground given (the same code as the page's grid build). */
function computeNavGround(source: NavGroundSource): NavGroundAnswer {
    const sampler = {version: "nav-ground", half: source.half, centre: source.centre, heightAt: source.heightAt, waterDepth: source.waterDepth} as unknown as ArkWorldSampler;
    const job = navCellTasks(sampler, false);
    new SlicedBuild(job.tasks.slice(0, 1), () => true).run();
    return {key: navGroundKey(source.half, source.centre), size: job.cells.size, height: job.cells.height, depth: job.cells.depth};
}

scope.onmessage = (event) => {
    setNoHamlet(event.data.noHamlet === true);
    // (Each answer sent as soon as it is worked out: the wild island's grid is built first, the town's after it.)
    for (const job of event.data.jobs) {
        const source = job.kind === "wild" ? wildNavGround() : townNavGround(job.origin);
        if (!source) continue;
        const answer = computeNavGround(source);
        scope.postMessage({answers: [answer]}, [answer.height.buffer as ArrayBuffer, answer.depth.buffer as ArrayBuffer]);
    }
    scope.postMessage({done: true});
};
