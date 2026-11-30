/**
 * Import first in a test of world v2's islands (player control's wild island, lane PC-LIVE-TERRAIN): it chooses v2
 * before the world module first loads (`world.ts` reads `globalThis.__ARK_WORLD__` as it loads), so nothing samples
 * today's island first. Each test file runs in its own process, so the choice stays in that file.
 */
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = "v2";

export const ARK_CONTROL_WORLD = "v2";
