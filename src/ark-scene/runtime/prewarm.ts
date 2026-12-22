/**
 * PERF audit 12-04 (coordinator 70, phones' time to the first picture): the world's pure, cached work the mount and the
 * frames after it would do, done on the page's main thread while it only waits for the places worker
 * (`prebuild.ts` prepareArk, once the scenery worker's answer is in). On a mid Android phone the main thread waited
 * idle 17 s there, then built the jungle's trees in the mount (4 s) and the behaviour world a few milliseconds a frame
 * after the first frame (the animals unseen meanwhile: 23 s). Each is a module's own cached build of the same inputs
 * (the scenery primed from the worker, the world and islands mode set), so whatever is done here the mount finds
 * done, and whatever is not it does as before: the same points, trees and world to the bit.
 *
 * In order: the attach points (their own sliced build, `prepareAttachPoints`), the jungle's trees (`wildJungle`, one
 * task), the behaviour world's sampler (`worldSamplerBuild`, sliced). The walk grid is not: its heights come from the
 * nav worker the mount starts (`nav-ground.ts`). Stops between slices once `stop()` says so.
 */

import {prepareAttachPoints} from "@/ark-scene/sampler";
import {wildJungle} from "@/ark-scene/islands/wild/jungle";
import {scheduleSamplerPointsPending, worldSamplerBuild} from "@/ark-scene/world-sampler";

/** A slice of the prewarm (ms): the loader stays drawn between them; nothing else waits on the main thread. */
export const PREWARM_SLICE_MS = 40;

export type ArkPrewarm = {done: Array<"attach" | "jungle" | "sampler">; ms: number};

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function prewarmWorld(stop: () => boolean): Promise<ArkPrewarm> {
    const started = performance.now();
    const done: ArkPrewarm["done"] = [];
    const finish = (): ArkPrewarm => {
        const result = {done, ms: Math.round(performance.now() - started)};
        try {
            performance.mark("ark:prewarm", {detail: result});
        } catch {
            // (No User Timing detail here.)
        }
        return result;
    };
    if (stop()) return finish();
    // (PERF 12-05: the places worker's points for the sampler on their way, `prebuild.ts`: built with them, not before.
    // ARK-SLOW 12-20: and the jungle with them, which the attach points' first slice reads: waited for first.)
    while (scheduleSamplerPointsPending()) {
        if (stop()) return finish();
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
    if (stop()) return finish();
    await prepareAttachPoints(PREWARM_SLICE_MS);
    done.push("attach");
    if (stop()) return finish();
    wildJungle();
    done.push("jungle");
    const build = worldSamplerBuild();
    for (;;) {
        if (stop()) return finish();
        await nextTask();
        if (stop()) return finish();
        if (build.step(PREWARM_SLICE_MS)) break;
    }
    done.push("sampler");
    return finish();
}
