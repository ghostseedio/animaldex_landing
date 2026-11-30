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
 * asset trees' own lookup), and those trees are drawn at a level that has the perch (`asset-trees.ts`), the nearest the
 * camera first, as many as the tier allows (`treeDetailMost`). Nothing else changes: the same trees, the same places, only their level
 * of detail while a held animal is drawn on them.
 *
 * (PERF-WEB's review, 2026-11-28: the trees are sorted again only when a hold's trees change, not whenever a held animal
 * moves: a hold that moves is looked at again at most every `TREE_DETAIL_EVERY` frames, and its trees compared.)
 *
 * (The visual check, 2026-11-30: from the island's home view, 190 m off, five crowns were drawn at lod0 instead of their
 * lighter levels, 3% of the picture. A perched bird in a walk clip along its limb is a mover, and a mover is drawn near
 * from as far as 260 m so that it walks on its legs. At that distance its perch cannot be seen. A hold now keeps its tree
 * at full detail only while the camera is within `TREE_DETAIL_WITHIN` of the animal: the distance at which a still animal
 * is drawn near.)
 *
 * (The visual check again, 2026-11-30: the house-and-fields shot's big tree, 12 m off on the medium tier, went from its
 * lod1 to lod0 for an animal held in it, 17.6% of the picture, though lod1 held its perch. A tree is now drawn at
 * another level than its distance gives it only when that level has nothing under the held animal, and then at the
 * lightest level that has: `perchLevelsAt`, `levelHolding`, from `tree-perch-levels.json`. Every tree changed this way
 * is one whose animal would otherwise float over it.)
 */
import perchData from "@/ark-scene/tree-perch-levels.json";

type Held = {x: number; y: number; z: number; frame: number; at: number; trees: readonly object[]};
/** A tree as the lookups read it: its foot, its crown's radius and its height (world frame, scaled). */
type Tree = {x: number; y: number; z: number; radius: number; height: number};

const NONE: readonly object[] = [];
const held = new Map<object, Held>();
let resolver: ((x: number, y: number, z: number) => readonly object[]) | null = null;
let version = 0;
let chosen: object[] | null = null;

/** The most trees kept at full detail this way at once on the high tier (each a lod0 instance: 4,000 to 9,500 triangles). */
export const TREE_DETAIL_MOST = 24;
/** A held animal that has moved on is looked at again at most this often (the seat pass's frames). */
export const TREE_DETAIL_EVERY = 15;
/**
 * A hold keeps its tree at full detail only while the camera is this near the animal (m). This is the farthest a still
 * animal up in a tree is drawn near (`index.ts`): NEAR_DISTANCE 25 m, plus 20 m for a bird whose rig flies, plus the
 * 2.5 m hysteresis. Past that, only movers are drawn near (their rigs reach 260 m), and a perch's limb cannot be seen.
 */
export const TREE_DETAIL_WITHIN = 50;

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

/**
 * The trees held animals are up in now, each once. With the camera: only those of animals within `within` of it
 * (`TREE_DETAIL_WITHIN`).
 */
export function treeDetailTrees(camera: {x: number; y: number; z: number} | null = null, within = TREE_DETAIL_WITHIN): readonly object[] {
    if (camera) {
        const set = new Set<object>();
        const most = within * within;
        held.forEach((h) => {
            if (h.trees.length && (h.x - camera.x) ** 2 + (h.y - camera.y) ** 2 + (h.z - camera.z) ** 2 <= most) h.trees.forEach((tree) => set.add(tree));
        });
        return Array.from(set);
    }
    if (!chosen) {
        const set = new Set<object>();
        held.forEach((h) => h.trees.forEach((tree) => set.add(tree)));
        chosen = Array.from(set);
    }
    return chosen;
}

/** The holds within `within` of the camera: where each held animal is, and the trees it is up in. */
export function treeDetailHeld(camera: {x: number; y: number; z: number}, within = TREE_DETAIL_WITHIN): ReadonlyArray<{x: number; y: number; z: number; trees: readonly object[]}> {
    const out: Array<{x: number; y: number; z: number; trees: readonly object[]}> = [];
    const most = within * within;
    held.forEach((h) => {
        if (h.trees.length && (h.x - camera.x) ** 2 + (h.y - camera.y) ** 2 + (h.z - camera.z) ** 2 <= most) out.push(h);
    });
    return out;
}

/** The levels as bits: 1 lod0, 2 lod1, 4 lod2 (a card holds no point). */
export const LEVEL_BITS = {lod0: 1, lod1: 2, lod2: 4, card: 0} as const;
const ALL_LEVELS = 7;
/** The attach point kinds whose levels are known (`scripts/ark-tree-perch-levels.mjs`: a ray down onto each level). */
const TESTED = new Set(["branch", "limb", "leaf"]);
const PERCH = (perchData as unknown as {assets: Record<string, string>}).assets;

/**
 * The levels of an asset tree holding the attach point nearest a point (asset space, its own metres), of those within
 * `reach`: the perch a held animal is on. None near: every level (nothing to keep it up on, so no reason to change it).
 */
export function perchLevelsAt(asset: string, rows: ReadonlyArray<readonly [string, number, number, number, ...unknown[]]>, x: number, y: number, z: number, reach: number): number {
    const masks = PERCH[asset];
    if (!masks) return ALL_LEVELS;
    let best = reach * reach;
    let found = -1;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!TESTED.has(row[0])) continue;
        const d = (row[1] - x) ** 2 + (row[2] - y) ** 2 + (row[3] - z) ** 2;
        if (d <= best) {
            best = d;
            found = i;
        }
    }
    return found < 0 ? ALL_LEVELS : Number(masks[found] ?? ALL_LEVELS) || ALL_LEVELS;
}

const LEVEL_ORDER = ["lod0", "lod1", "lod2", "card"] as const;

/**
 * The level to draw a tree at: the one its distance gives it (`natural`) when that level holds every held animal's
 * point (`levels`, as bits), else the lightest level finer than it that does (lod0 holds them all).
 */
export function levelHolding(levels: number, natural: (typeof LEVEL_ORDER)[number]): (typeof LEVEL_ORDER)[number] {
    let at = LEVEL_ORDER.indexOf(natural);
    if (LEVEL_BITS[natural] & levels) return natural;
    while (--at > 0) if (LEVEL_BITS[LEVEL_ORDER[at]] & levels) return LEVEL_ORDER[at];
    return "lod0";
}

/** Of `trees`, the `most` nearest the camera (all of them, in their own order, when there are no more than that). */
export function nearestTrees<T extends {x: number; y: number; z: number}>(trees: readonly T[], camera: {x: number; y: number; z: number}, most: number): readonly T[] {
    if (trees.length <= most) return trees;
    const away = (tree: T) => (tree.x - camera.x) ** 2 + (tree.y - camera.y) ** 2 + (tree.z - camera.z) ** 2;
    return trees
        .map((tree) => ({tree, d: away(tree)}))
        .sort((a, b) => a.d - b.d)
        .slice(0, Math.max(most, 0))
        .map((it) => it.tree);
}

const cellKey = (i: number, k: number) => (i + 4096) * 8192 + (k + 4096);

/**
 * Trees by squares of the ground, to find the trees whose crowns hold a point (`treeHoldsPoint`) without reading every
 * tree. Each square is at least as wide as the widest crown plus the half metre `treeHoldsPoint` allows, so every tree
 * that can hold a point stands in the point's square or one of the eight round it. (Squares are numbered within 4,096 of
 * the origin either way: 65 km at 16 m.)
 */
export class TreeCells<T extends Tree> {
    readonly cell: number;
    private readonly cells = new Map<number, T[]>();

    constructor(trees: readonly T[], least = 16) {
        let widest = 0;
        for (const tree of trees) widest = Math.max(widest, tree.radius + 0.5);
        this.cell = Math.max(least, Math.ceil(widest));
        for (const tree of trees) {
            const key = cellKey(Math.floor(tree.x / this.cell), Math.floor(tree.z / this.cell));
            const list = this.cells.get(key);
            if (list) list.push(tree);
            else this.cells.set(key, [tree]);
        }
    }

    /** The trees whose crowns hold the point, from its square and the eight round it. */
    holding(x: number, y: number, z: number): readonly T[] {
        let out: T[] | null = null;
        const i = Math.floor(x / this.cell);
        const k = Math.floor(z / this.cell);
        for (let di = -1; di <= 1; di++)
            for (let dk = -1; dk <= 1; dk++) {
                const list = this.cells.get(cellKey(i + di, k + dk));
                if (!list) continue;
                for (const tree of list) if (treeHoldsPoint(tree, x, y, z)) (out ??= []).push(tree);
            }
        return out ?? (NONE as readonly T[]);
    }
}

/** Changes whenever the trees held animals are in change: the levels are sorted again then. */
export function treeDetailVersion(): number {
    return version;
}

/**
 * Whether a tree (its foot, its crown's radius and its height, world frame, scaled) holds a point up in it: over half a
 * metre above its foot (the trunk's foot is on every level) and inside its crown's cylinder.
 */
export function treeHoldsPoint(tree: Tree, x: number, y: number, z: number): boolean {
    if (y < tree.y + 0.5 || y > tree.y + tree.height + 0.5) return false;
    return Math.hypot(x - tree.x, z - tree.z) <= tree.radius + 0.5;
}

/** Tests: everything let go, no lookup. */
export function resetTreeDetail(): void {
    held.clear();
    resolver = null;
    changed();
}
