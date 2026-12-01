/**
 * Imported first by a test that measures WORLD-LAYOUT's v3 wild island (docs/ark/world-layout/PLAN.md): asks `world.ts`
 * for v3 before any module samples the world (`askedWorld`), the way `ARK_WORLD=v3` does for a script.
 */
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = "v3";
export {};
