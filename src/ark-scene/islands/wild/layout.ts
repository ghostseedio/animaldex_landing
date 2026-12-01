/**
 * WORLD-LAYOUT (docs/ark/world-layout/PLAN.md §3.1): which layout the wild island's generator draws, `v2` (the island live
 * since 2026-11-12, 10 × 10 chunks) or `v3` (12 × 12 chunks, the volcano on the spine, real biomes). `world.ts`
 * setArkWorld sets it with the world (`v3` ⇒ `v3`, anything else ⇒ `v2`), before it reassigns its own bindings.
 *
 * No imports, on the global object (as `world.ts`'s switch): every generator module reads the one flag, whatever loads
 * first, and a module that keeps a value derived from the layout at load (a constant, a cache) registers with
 * `onWildLayout` and re-derives it. With nothing set it is `v2`, and every v2 value is the one it was before this file
 * existed (`src/lib/ark-world-v2-identical.test.ts`).
 */

export type WildLayoutId = "v2" | "v3";

type LayoutSwitch = {layout: WildLayoutId; listeners: Array<(layout: WildLayoutId) => void>};
const KEY = "__arkWildLayout";
const state: LayoutSwitch = (((globalThis as Record<string, unknown>)[KEY] as LayoutSwitch | undefined) ??= {layout: "v2", listeners: []});

/** The layout in use. */
export function wildLayout(): WildLayoutId {
    return state.layout;
}

/** True on v3. */
export function wildV3(): boolean {
    return state.layout === "v3";
}

/** Run `listener` now and whenever the layout changes. */
export function onWildLayout(listener: (layout: WildLayoutId) => void): void {
    state.listeners.push(listener);
    listener(state.layout);
}

/** Choose the layout (`world.ts` setArkWorld does, with the world). */
export function setWildLayout(layout: WildLayoutId): void {
    if (state.layout === layout) return;
    state.layout = layout;
    for (const listener of state.listeners) listener(layout);
}
