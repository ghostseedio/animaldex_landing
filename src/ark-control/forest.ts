/**
 * Logging on the walkers' terrain (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "forest stumps, buttress
 * stumps and branches on the ground: solid as drawn"). The record's forestry (`voyage_config.forestry`, on since day 303)
 * fells a stand of the wild island about once a real day (`positions/forestry.ts`); the scene draws it (`forestry/`):
 * the felled tree goes, a stump (a buttressed emergent's keeps its fins) and the log, its limbs and the stacked pile lie
 * on the ground, and a sapling grows back in the tree's place. The terrain was built from the trees as they stand: a
 * felled tree's trunk, its branches' holds and perches stood on in the air where it was, a sapling's at its grown size,
 * and the stumps, logs and limbs were nothing, walked through.
 *
 * Here, the same pieces at the same moment (`forest-pieces.ts`, the matrices the renderer draws) are the walkers' drawn
 * surfaces (`rock-surfaces.ts` setExtra: stood on, walked round, climbed as drawn); a felled tree's trunk and places are
 * left out (`solids.ts`, `trees.ts` setForest); a sapling's are its own scaled as drawn (about its foot, as
 * `forest-trees.ts` draws it); and where they changed, the cells' baked climb is not believed (`terrain.ts` cellAtPoint).
 * One model for the page (practice and live: `control/mover.ts`) and the server (`room.ts`'s `forestry`).
 */

import type {BufferGeometry} from "three";
import {inStand, type Logging} from "@/ark-scene/positions/forestry";
import {saplingScale, treeFate} from "@/ark-scene/forestry/forest-state";
import {ForestPieces, forestPieces, type GroundAt, type PieceList, type StandTree} from "@/ark-scene/forestry/forest-pieces";
import {buttressGeometry, stumpGeometry} from "@/ark-scene/forestry/forest-render";
import {limbGeometry, logGeometry} from "@/ark-scene/forestry/forest-logs";
import type {RockPlace, RockShape, RockSurfaces} from "@/ark-control/rock-surfaces";
import type {Solid, SolidIndex} from "@/ark-control/solids";
import type {TreeIndex, TreePlace} from "@/ark-control/trees";

/** A stand's tree as the renderer has it, and where it is drawn from (its matrix's origin: a sapling grows about it). */
export type ForestTree = StandTree & {root?: {x: number; y: number; z: number}};

/** The parts of a terrain logging changes (an `Atlas`'s, a `LazyTerrain`'s). */
export type ForestTerrain = {readonly solids?: SolidIndex | null; readonly trees?: TreeIndex | null; readonly rocks?: RockSurfaces | null};

/** The pieces that are solid, by their shape's name (the leaves and the sawdust are not). */
const SOLID_PIECES: ReadonlyArray<[keyof Pick<ForestPieces, "stumps" | "buttresses" | "logs" | "limbs" | "pile">, string]> = [
    ["stumps", "forest:stump"],
    ["buttresses", "forest:buttress"],
    ["logs", "forest:log"],
    ["limbs", "forest:limb"],
    ["pile", "forest:log"]
];

let shapes: Map<string, RockShape> | null = null;
/** The pieces' shapes, the renderer's own geometries. */
export function forestShapes(): ReadonlyMap<string, RockShape> {
    if (shapes) return shapes;
    const of = (g: BufferGeometry): RockShape => {
        const index = g.getIndex()!.array;
        const out = {positions: Float32Array.from(g.getAttribute("position").array as Float32Array), index: index instanceof Uint32Array ? Uint32Array.from(index) : Uint16Array.from(index)};
        g.dispose();
        return out;
    };
    shapes = new Map([
        ["forest:stump", of(stumpGeometry())],
        ["forest:buttress", of(buttressGeometry())],
        ["forest:log", of(logGeometry())],
        ["forest:limb", of(limbGeometry())]
    ]);
    return shapes;
}

/** How much a sapling grows (share of the grown tree) before its trunk and places are placed again. */
const SAPLING_STEP = 0.002;
/** Past a changed tree's farthest place, the cells whose baked climb reached it (their 1 m middles, `CLIMB_REACH` 0.9). */
const DISC_MARGIN = 1.7;

type Resolved = {host: string; trunk: Solid | null; places: TreePlace[]; reach: number};

/**
 * The terrain's logging, kept up to date: `update` with the stands in play, the trees the renderer fells in them, the Ark
 * day and the ground; it changes the terrain only when what is drawn changed (a tree down, a log hauled, a sapling grown
 * a little), and returns whether it did.
 */
export class ForestSurfaces {
    private key = "";
    private readonly own = new ForestPieces();
    /** Each tree's host, trunk and places as built (by its foot), found once with nothing left out. */
    private readonly resolved = new Map<string, Resolved | null>();
    private readonly placesScratch: TreePlace[] = [];

    constructor(private readonly terrain: ForestTerrain) {}

    /** Logging off: the terrain as built. */
    clear(): void {
        if (!this.key) return;
        this.key = "";
        this.terrain.solids?.setForest(null, null);
        this.terrain.trees?.setForest(null, null, []);
        this.terrain.rocks?.setExtra([], forestShapes());
    }

    /**
     * The terrain at `day` (`pieces`: the renderer's, already placed for this moment, else placed here the same way).
     */
    update(loggings: readonly Logging[], trees: readonly ForestTree[], day: number, ground: GroundAt, pieces?: ForestPieces): boolean {
        const placed = pieces ?? forestPieces(loggings, trees, day, ground, this.own);
        const felled: ForestTree[] = [];
        const growing: Array<{t: ForestTree; s: number}> = [];
        for (const t of trees) {
            let g: Logging | null = null;
            for (const l of loggings) if (inStand(l, t.x, t.z)) g = l;
            if (!g) continue;
            const fate = treeFate(g, t.x, t.z, day);
            if (fate.state === "falling" || fate.state === "log" || fate.state === "stump") felled.push(t);
            else if (fate.state === "sapling" && fate.growth < 1) growing.push({t, s: Math.round(saplingScale(fate.growth) / SAPLING_STEP) * SAPLING_STEP});
        }
        let key = felled.map((t) => `${t.x},${t.z}`).join(";") + "|" + growing.map(({t, s}) => `${t.x},${t.z}:${s}`).join(";") + "|";
        for (const [kind] of SOLID_PIECES) key += pieceKey(placed[kind]);
        if (key === this.key) return false;
        this.key = key;
        // (Found with nothing left out: the island's own trunk and places of each tree, once.)
        this.terrain.solids?.setForest(null, null);
        this.terrain.trees?.setForest(null, null, []);
        const out = new Set<string>();
        const hosts = new Set<string>();
        const trunks: Solid[] = [];
        const places: Array<Omit<TreePlace, "id">> = [];
        const discs: Array<{x: number; z: number; r: number}> = [];
        const change = (t: ForestTree, r: Resolved) => {
            hosts.add(r.host);
            if (r.trunk) out.add(r.trunk.id);
            const root = t.root ?? t;
            discs.push({x: root.x, z: root.z, r: r.reach + DISC_MARGIN});
        };
        for (const t of felled) {
            const r = this.resolve(t);
            if (r) change(t, r);
        }
        for (const {t, s} of growing) {
            const r = this.resolve(t);
            if (!r) continue;
            change(t, r);
            const o = t.root ?? t;
            // (Scaled about the tree's own origin, as `forest-trees.ts` draws it.)
            const at = (x: number, y: number, z: number) => ({x: o.x + (x - o.x) * s, y: o.y + (y - o.y) * s, z: o.z + (z - o.z) * s});
            if (r.trunk && r.trunk.shape === "circle") {
                const foot = at(r.trunk.x, r.trunk.y0, r.trunk.z);
                const top = o.y + (r.trunk.y1 - o.y) * s;
                const flare = r.trunk.cone?.flare;
                const cone = r.trunk.cone ? {...r.trunk.cone, y: o.y + (r.trunk.cone.y - o.y) * s, ...(flare ? {flare: {...flare, ...at(flare.x, flare.y, flare.z), k: flare.k * s}} : {})} : undefined;
                trunks.push({...r.trunk, x: foot.x, z: foot.z, y0: foot.y, y1: top, r: r.trunk.r * s, ...(cone ? {cone} : {})});
            }
            for (const p of r.places) {
                const q = at(p.x, p.y, p.z);
                places.push({host: p.host, x: q.x, y: q.y, z: q.z, nx: p.nx, ny: p.ny, nz: p.nz, r: p.r * s, blade: p.blade, tag: p.tag});
            }
        }
        this.terrain.solids?.setForest(out, trunks);
        this.terrain.trees?.setForest(hosts, places, discs);
        // The pieces on the ground, as drawn.
        if (this.terrain.rocks) {
            const rocks: RockPlace[] = [];
            for (const [kind, shape] of SOLID_PIECES) {
                const list = placed[kind];
                for (let i = 0; i < list.n; i++) rocks.push({id: `forest:${kind}:${i}`, shape, m: Array.from(list.m[i].elements)});
            }
            this.terrain.rocks.setExtra(rocks, forestShapes());
        }
        return true;
    }

    /** A tree's host, trunk and places as built (null: none drawn there: its trunk is not the island's). */
    private resolve(t: ForestTree): Resolved | null {
        const k = `${t.x},${t.z}`;
        if (this.resolved.has(k)) return this.resolved.get(k)!;
        let trunk: Solid | null = null;
        let best = Math.max(1, t.trunk * 2);
        const root = t.root ?? t;
        for (const s of this.terrain.solids?.near(root.x, root.z, best) ?? []) {
            if (s.kind !== "trunk" || s.shape !== "circle" || !s.id.startsWith("trunk:")) continue;
            const d = Math.hypot(s.x - root.x, s.z - root.z);
            if (d < best) {
                best = d;
                trunk = s;
            }
        }
        const host = trunk ? trunk.id.slice("trunk:".length) : null;
        let r: Resolved | null = null;
        if (host) {
            const reach = Math.max(t.height * 0.6, 4);
            const mine = (this.terrain.trees?.near(root.x, root.z, reach, this.placesScratch) ?? []).filter((p) => p.host === host).map((p) => ({...p}));
            let far = 0;
            for (const p of mine) far = Math.max(far, Math.hypot(p.x - root.x, p.z - root.z));
            r = {host, trunk, places: mine, reach: far};
        }
        this.resolved.set(k, r);
        return r;
    }
}

/** The scene's logging at this moment (`ForestScene.walkers`): what the page's terrain follows. */
export type ForestNow = {loggings: readonly Logging[]; trees: readonly ForestTree[]; day: number; ground: GroundAt; pieces: ForestPieces};

/** Bring a terrain's logging to the scene's now (null: none: the terrain as built). */
export function syncForest(surfaces: ForestSurfaces, now: ForestNow | null | undefined): void {
    if (!now) surfaces.clear();
    else surfaces.update(now.loggings, now.trees, now.day, now.ground, now.pieces);
}

/** A list's pieces, as text (to see whether they moved). */
function pieceKey(list: PieceList): string {
    let h = 2166136261;
    for (let i = 0; i < list.n; i++) {
        const e = list.m[i].elements;
        for (const k of [0, 1, 2, 5, 12, 13, 14]) h = Math.imul(h ^ Math.round(e[k] * 1000), 16777619);
    }
    return `${list.n}:${h >>> 0};`;
}
