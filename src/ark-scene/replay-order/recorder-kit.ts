/**
 * Order replays, lane R2: `@/ark-control/order-recorder` as the replay page's bundle sees it (scripts/build-ark-bundle.mjs
 * resolves that import here for `ark-replay.js` only). The recorder module pulls in the order scripts and the species
 * tables (~1.5 MB minified); the scene's bundle already holds them, so the page takes the real functions from the
 * scene's `replayKit()` (`kit.ts`) once it has loaded (`setReplayKit`). Before that, nothing here is called: the words
 * replay reads the file's beats only. Tests and the server use the real module.
 */

import type {ArkReplayKit} from "@/ark-scene/replay-order/kit";
import type {ReplayPose} from "@/ark-control/order-recorder";

let kit: ArkReplayKit | null = null;

export function setReplayKit(k: ArkReplayKit): void {
    kit = k;
}

export function replayPoseAt(poses: readonly ReplayPose[], ms: number): ReplayPose | null {
    if (!kit) throw new Error("the scene's replay kit is not loaded");
    return kit.replayPoseAt(poses, ms);
}
