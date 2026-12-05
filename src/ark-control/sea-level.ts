/**
 * The sea's surface now (m), for the steered movers (live and practice) and the server.
 *
 * PC-FEEL, the owner via coordinator 70 (2026-12-05): a Wandering Whistling Duck flown out over the sea and landed (F)
 * "sits SUBMERGED; it should float half above the water at its paddle height, as on fresh water". The scene draws the
 * sea rising and falling with the tide (`ark-clock.ts` seaLevelAt, `ARK_SEA`: ±0.35 m at springs; `index.ts` moves the
 * sea's plane to it), while the island's cells hold the sea at its mean, 0 (`terrain.ts` surfaceOf): the duck sat at
 * 0 − its float line (0.23 m of its 0.54 m) whatever the tide, so at a high spring tide 0.58 m of the drawn water was over
 * its base, all of it under. Its lake's surface never moves, so on fresh water it floated as drawn.
 *
 * Now a sea cell's surface is the tide's level (`terrain.ts` surfaceOf): from the world's clock on the server and live
 * (the same tide the scene draws, to a few millimetres over the few seconds between them), and from the scene's own
 * drawn sea in practice (`setSeaLevelSource`), which a page's pinned hour moves too.
 *
 * Pure (no DOM, no three.js): the server reads it too.
 */

import {ARK_SEA, seaLevelAt} from "@/lib/ark-clock";

let source: (() => number) | null = null;
let cachedAt = -Infinity;
let cached = 0;

/** The tide is worked out at most this often (ms): it moves under 0.2 mm a second. */
const RECHECK_MS = 1000;

/** The sea's surface now (m): the source set (practice: the drawn sea), else the tide at the world's clock. */
export function seaLevelNow(): number {
    if (source) return source();
    const now = Date.now();
    if (now - cachedAt >= RECHECK_MS || now < cachedAt) {
        cachedAt = now;
        cached = seaLevelAt(now, ARK_SEA);
    }
    return cached;
}

/** Practice: the sea as the scene draws it now (null: the world's clock again). */
export function setSeaLevelSource(fn: (() => number) | null): void {
    source = fn;
}
