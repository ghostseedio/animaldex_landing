/**
 * WORLD-TOWN (stage 4): imported first by a test that checks the town's new layout, so `islands/town/layout.ts` reads
 * `v3` as it loads (each test file runs in its own process).
 */
(globalThis as unknown as {__ARK_TOWN_LAYOUT__?: string}).__ARK_TOWN_LAYOUT__ = "v3";
export {};
