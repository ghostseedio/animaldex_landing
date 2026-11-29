/**
 * Lane SEAT (2026-11-27): the trees an animal drawn near is held on, drawn at full detail.
 *
 * A perch on a tree is one of the tree's attach points, and those are on its full-detail level, lod0 (`tree-assets.ts`
 * TREE_CLOSE: "the level its attach points are on"). The library's trees hand over to their lighter levels by the
 * camera's distance alone (`asset-trees.ts` update: on the medium tier a beech is lod0 only within 15 m or so), and the
 * lighter levels have not got the full tree's limbs: a downy woodpecker asleep on its beech's limb, drawn as a rig 20 m
 * off, was held a metre over the lod2 crown under it, on nothing (the seat audit, PR #160's CI), and the seat pass may
 * not move a held animal more than half a metre to anything else (ARK-VANISH).
 *
 * So the seat pass tells this module where each animal drawn near and held on a surface is (`holdTreeDetail`, each time
 * it seats it), each point is resolved to the trees whose crowns hold it when it is held (`setTreeDetailResolver`: the
 * asset trees' own lookup), and those trees keep their full level (`asset-trees.ts`), the nearest the camera first, as
 * many as the tier allows (`treeDetailMost`). Nothing else changes: the same trees, the same places, only their level
 * of detail while a held animal is drawn on them.
 *
 * (PERF-WEB's review, 2026-11-28: the trees are sorted again only when a hold's trees change, not whenever a held animal
 * moves: a hold that moves is looked at again at most every `TREE_DETAIL_EVERY` frames, and its trees compared.)
 */

type Held = {x: number; y: number; z: number; frame: number; at: number; trees: readonly object[]};

const NONE: readonly object[] = [];
const held = new Map<object, Held>();
let resolver: ((x: number, y: number, z: number) => readonly object[]) | null = null;
let version = 0;
let chosen: object[] | null = null;

/** The most trees kept at full detail this way at once on the high tier (each a lod0 instance: 4,000 to 9,500 triangles). */
export const TREE_DETAIL_MOST = 24;
/** A held animal that has moved on is looked at again at most this often (the seat pass's frames). */
export const TREE_DETAIL_EVERY = 15;

/** The most trees kept at full detail on a tier, by its trees' reach (1 high, 0.45 medium, 0.3 low). */
export function treeDetailMost(reach: number): number {
    return reach >= 1 ? TREE_DETAIL_MOST : reach >= 0.45 ? 16 : 8;
}

function changed(): void {
    version++;
    chosen = null;
}

function same(a: readonly object[], b: readonly object[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

/** The lookup from a point to the trees whose crowns hold it (null: none, the trees not built). Holds are resolved again. */
export function setTreeDetailResolver(lookup: ((x: number, y: number, z: number) => readonly object[]) | null): void {
    resolver = lookup;
    held.forEach((h) => {
        const trees = lookup ? lookup(h.x, h.y, h.z) : NONE;
        if (!same(trees, h.trees)) {
            h.trees = trees;
            changed();
        }
    });
}

/** Lets go of the lookup if it is still this one (its trees disposed). */
export function clearTreeDetailResolver(lookup: (x: number, y: number, z: number) => readonly object[]): void {
    if (resolver === lookup) setTreeDetailResolver(null);
}

/** An animal (`key`, its holder) drawn held at (x, y, z) this frame (`frame`: the seat pass's own count). */
export function holdTreeDetail(key: object, x: number, y: number, z: number, frame: number): void {
    const h = held.get(key);
    if (!h) {
        const trees = resolver ? resolver(x, y, z) : NONE;
        held.set(key, {x, y, z, frame, at: frame, trees});
        if (trees.length) changed();
        return;
    }
    h.frame = frame;
    // (Moved along its limb a little, or looked at a moment ago: the same trees. Moved on further: its trees again, and
    // the levels sorted again only if they are other trees.)
    if (frame - h.at < TREE_DETAIL_EVERY || Math.hypot(x - h.x, y - h.y, z - h.z) <= 0.5) return;
    h.x = x;
    h.y = y;
    h.z = z;
    h.at = frame;
    const trees = resolver ? resolver(x, y, z) : NONE;
    if (!same(trees, h.trees)) {
        h.trees = trees;
        changed();
    }
}

/**
 * At a frame's start: those not held for `keep` frames are let go (off their perch, no longer drawn near). The seat
 * pass works a calm animal out every half second or so, longer when its budget is short: four seconds covers that.
 */
export function releaseTreeDetail(frame: number, keep = 240): void {
    held.forEach((h, key) => {
        if (frame - h.frame > keep || frame < h.frame) {
            held.delete(key);
            if (h.trees.length) changed();
        }
    });
}

/** The trees held animals are up in now, each once. */
export function treeDetailTrees(): readonly object[] {
    if (!chosen) {
        const set = new Set<object>();
        held.forEach((h) => h.trees.forEach((tree) => set.add(tree)));
        chosen = Array.from(set);
    }
    return chosen;
}

/** Changes whenever the trees held animals are in change: the levels are sorted again then. */
export function treeDetailVersion(): number {
    return version;
}

/**
 * Whether a tree (its foot, its crown's radius and its height, world frame, scaled) holds a point up in it: over half a
 * metre above its foot (the trunk's foot is on every level) and inside its crown's cylinder.
 */
export function treeHoldsPoint(tree: {x: number; y: number; z: number; radius: number; height: number}, x: number, y: number, z: number): boolean {
    if (y < tree.y + 0.5 || y > tree.y + tree.height + 0.5) return false;
    return Math.hypot(x - tree.x, z - tree.z) <= tree.radius + 0.5;
}

/** Tests: everything let go, no lookup. */
export function resetTreeDetail(): void {
    held.clear();
    resolver = null;
    changed();
}
