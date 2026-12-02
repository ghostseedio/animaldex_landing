/**
 * The wild island islands mode shows by default (Part C, P7): the bigger one, live since 2026-11-12. Its own module, with
 * nothing imported, so the page (`archipelago.ts`) and the measure page (`runtime/measure-world.ts`) read the one value
 * before any of the scene's modules load.
 */
export const ARK_LIVE_WILD_ISLAND: "v1" | "v2" = "v2";

/** The wild islands a page can draw: today's (v1), the bigger one (v2), the bigger one on WORLD-LAYOUT's layout (v3). */
export type ArkWildIslandId = "v1" | "v2" | "v3";

/**
 * WORLD-LAYOUT's switch as the snapshot carries it (docs/ark/world-layout/PLAN.md §2.3.3, §3.4): `voyage_config.world_layout`
 * (`v2` | `v3`) and `world_layout_at`, the switch's epoch ms. PROPOSED: not sent yet; absent, the island is v2.
 */
export type ArkWorldLayout = {layout: "v2" | "v3"; at?: number | null} | "v2" | "v3";

/**
 * The wild island a two-island page mounts (stage 1 of PLAN §3.6): `?wild=v1|v2|v3` (review) wins; then the page's own
 * setting when it asks for one (the apps' embed, a recording); then the server's switch, `world_layout` in the snapshot,
 * once its moment has come; else the live default (`ARK_LIVE_WILD_ISLAND`). With the switch off (absent, or `v2`) the
 * answer is exactly what it was before the switch existed.
 */
export function arkWildIslandFor(layout: ArkWorldLayout | null | undefined, setting?: ArkWildIslandId, search?: string, nowMs: number = Date.now()): ArkWildIslandId {
    const url = search !== undefined ? new URLSearchParams(search).get("wild") : null;
    if (url === "v1" || url === "v2" || url === "v3") return url;
    if (setting) return setting;
    const asked = typeof layout === "string" ? {layout, at: null} : layout;
    if (asked?.layout === "v3" && (asked.at == null || nowMs >= asked.at)) return "v3";
    return ARK_LIVE_WILD_ISLAND;
}

/**
 * The switch for both islands, before any of the scene's modules load: the wild island (`arkWildIslandFor`) and the town
 * riding on it (`islands/town/layout.ts` reads `__ARK_TOWN_LAYOUT__` as it loads; `?town=` still overrides there). Only a
 * v3 answer sets anything: with the switch off the page is exactly today's.
 */
export function arkChooseWorlds(layout: ArkWorldLayout | null | undefined, setting?: ArkWildIslandId, search?: string): ArkWildIslandId {
    const wild = arkWildIslandFor(layout, setting, search);
    if (wild === "v3") (globalThis as {__ARK_TOWN_LAYOUT__?: string}).__ARK_TOWN_LAYOUT__ ??= "v3";
    return wild;
}
