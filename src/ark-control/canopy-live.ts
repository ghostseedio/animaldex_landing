/**
 * PC-FEEL item 6 (the owner, 2026-12-02: "monkeys automatically swing trees when using arrow keys"), live: a steered
 * tree-dweller's canopy range (lane ARBOREAL, `positions/canopy-range.ts`), built the same way by the page and by
 * ark-control, so the server's check (`validate.ts` crossVerdict, `ValidateContext.range`) knows the very crossings the
 * page makes. Its home is the session's start (the server's `control-ok` sends it as `rangeAt`), not the scene's schedule
 * home, which the server does not have: the same graph, the same kind, the same body length and the same point make the
 * same range on both sides.
 *
 * Pure: the graph and the ways come in as data (the page's lazy import, the server's bundled JSON).
 */

import {canopyKindOf} from "@/ark-scene/canopy-travel";
import {canopyRange, type CanopyMode, type CanopyRange, type CanopyWorld} from "@/ark-scene/positions/canopy-range";

export type CanopyWays = {modes: Record<string, CanopyMode & {radius: number}>; species: Record<string, [string, number, number]>};
export type CanopyRangeSource = {world: CanopyWorld; ways: CanopyWays};

/** Its kind's way through the trees (canopy-ways.json; else its own canopy move's), or null: not a tree-dweller. */
export function liveCanopyWay(ways: CanopyWays, slug: string): {name: string; mode: CanopyMode & {radius: number}; share: number} | null {
    const row = ways.species[slug];
    if (row) return ways.modes[row[0]] ? {name: row[0], mode: ways.modes[row[0]], share: row[1]} : null;
    const kind = canopyKindOf(slug, null);
    if (!kind) return null;
    const name = kind.mode === "brachiate" && kind.slow ? "clamber" : kind.mode;
    return ways.modes[name] ? {name, mode: ways.modes[name], share: 0.85} : null;
}

/** Its range round `home` (island frame), or null (not a tree-dweller, no second tree it can reach from there). */
export function liveCanopyRange(source: CanopyRangeSource, slug: string, length: number, home: {x: number; z: number}): CanopyRange | null {
    const way = liveCanopyWay(source.ways, slug);
    if (!way) return null;
    return canopyRange(source.world, way.mode, way.name, way.share, length, home, way.mode.radius);
}

/**
 * The server's ranges, one per session (built at its first pose, kept till it ends). `on` false (ARK_CANOPY_RANGE=0,
 * the kill switch): none, and a crossing's poses get the usual climb checks.
 */
export function sessionRanges(source: CanopyRangeSource | null, on: boolean): ((s: {id: string; slug: string; a: {D: number}; rangeAt?: {x: number; z: number} | null}) => CanopyRange | null) | null {
    if (!source || !on) return null;
    const built = new Map<string, CanopyRange | null>();
    return (s) => {
        if (!s.rangeAt) return null;
        let r = built.get(s.id);
        if (r === undefined) {
            r = liveCanopyRange(source, s.slug, s.a.D, s.rangeAt);
            built.set(s.id, r);
            // (Sessions end; the map never outgrows the sessions this process has had in a while.)
            if (built.size > 512) built.delete(built.keys().next().value as string);
        }
        return r;
    };
}
