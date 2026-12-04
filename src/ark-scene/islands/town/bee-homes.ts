/**
 * BEE HOMES in the town (the owner, 12-05: "do bees have hives?"), pure in the plan, in the town's own frame: where
 * each honey bee kind's colony lives and the flowers its foragers work (`bee-colonies.ts` has the homes' forms, the
 * trips and the sources).
 * - western honey bees: an apiary of four Langstroth hives along the back strip of the allotments, two in each gap
 *   between the sheds, their entrances to the beds (allotment holders keep bees; the beans and the flower beds feed them);
 * - giant honey bees: one open comb hung under the highest branch of the town's tallest tree;
 * - Asian honey bees: a cavity in a garden tree's trunk, at climbing height;
 * - stingless bees: a hollow in a tree in the wood, its entrance drawn out into a resin tube.
 * Flowers: the flower beds (`solids.ts` townFlowerBeds: the park's round beds, the beds by the doors, the zoo's planters)
 * and the allotments' beds, nearest the home first, those within the kind's flight range (honey bees forage over
 * kilometres, Seeley 1995; here the nearest beds within 250 m, so the trips are seen).
 */
import type {BeeHome} from "@/ark-scene/bee-colonies";
import {allotmentShedsOf, townAllotmentBeds} from "@/ark-scene/islands/town/allotments";
import {centroid, inBox, inPoly, local} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {townTileHeight} from "@/ark-scene/islands/town/drawn-ground";
import type {TownPlan} from "@/ark-scene/islands/town/plan";
import {townFlowerBeds} from "@/ark-scene/islands/town/solids";
import {townTreePerches, townTrees, type TownTree} from "@/ark-scene/islands/town/trees";

const ground = (x: number, z: number) => Math.max(townHeight(x, z), townTileHeight(x, z));

/** A Langstroth hive as drawn (`render/bee-homes.ts`): its stand, the boxes, the entrance's height over the ground. */
export const HIVE = {w: 0.5, d: 0.52, stand: 0.36, boxes: 2, box: 0.25, roof: 0.08, entrance: 0.39};

/** An apiary hive (town frame): its foot, its turn (its front, the entrance, faces +z turned by `rot`). */
export type TownHive = {x: number; y: number; z: number; rot: number};

/** The town's homes, in its frame, with what the renderer draws: the hives, the giant comb, the hollows. */
export type TownBeeHomes = {homes: BeeHome[]; hives: TownHive[]};

const memo = new WeakMap<TownPlan, TownBeeHomes>();

/** The flowers nearest a point (each bed's middle, its flowers' height), at most `n`, within `reach` m. */
function flowersNear(plan: TownPlan, x: number, z: number, n: number, reach: number): Array<{x: number; y: number; z: number}> {
    const beds: Array<{x: number; y: number; z: number; d: number}> = [];
    for (const bed of townFlowerBeds(plan)) {
        const d = Math.hypot(bed.box.x - x, bed.box.z - z);
        beds.push({x: bed.box.x, y: ground(bed.box.x, bed.box.z) + (bed.kind === "planter" ? 0.75 : 0.4), z: bed.box.z, d});
    }
    // (The allotments' beans are in flower all summer: a forager's beds too, but not the dug ones.)
    for (const bed of townAllotmentBeds(plan)) {
        if (bed.crop !== "beans" && bed.crop !== "potatoes") continue;
        beds.push({x: bed.box.x, y: bed.top + (bed.crop === "beans" ? 1.2 : 0.45), z: bed.box.z, d: Math.hypot(bed.box.x - x, bed.box.z - z)});
    }
    beds.sort((a, b) => a.d - b.d);
    const near = beds.filter((b) => b.d <= reach).slice(0, n);
    return (near.length ? near : beds.slice(0, Math.min(n, 3))).map(({x, y, z}) => ({x, y, z}));
}

/**
 * The flowering shrubs and trees round a home (within 40 m, the shrubs first: a shrub's crown top, a tree's lowest
 * leaves): a colony's near forage (stingless bees work the wood's flowering trees and understorey, Heard 2016), the
 * beds after them.
 */
function shrubsNear(trees: readonly TownTree[], x: number, z: number, n: number, own?: string): Array<{x: number; y: number; z: number}> {
    const d = (t: TownTree) => Math.hypot(t.x - x, t.z - z);
    return trees
        .filter((t) => t.id !== own && d(t) < 40 && d(t) > 3)
        .sort((a, b) => Number(b.low) - Number(a.low) || d(a) - d(b) || a.id.localeCompare(b.id))
        .slice(0, n)
        .map((t) => (t.low ? {x: t.x, y: t.y + Math.max(t.height * 0.85, 0.5), z: t.z} : {x: t.x, y: t.y + Math.max(t.crownBase, 1.5), z: t.z}));
}

/** The trees inside a green of these kinds (the plan's own polygons), tallest first. */
function treesIn(plan: TownPlan, kinds: readonly string[], trees: readonly TownTree[]): TownTree[] {
    const polys = plan.greens.filter((g) => kinds.includes(g.kind)).map((g) => g.poly);
    return trees.filter((t) => !t.low && polys.some((p) => inPoly(p, t.x, t.z))).sort((a, b) => b.height - a.height || a.id.localeCompare(b.id));
}

/** A tree in a house's back garden (the parcels' `back` boxes), the most open-crowned first. */
function gardenTrees(plan: TownPlan, trees: readonly TownTree[]): TownTree[] {
    const backs = plan.parcels.filter((p) => (p.kind === "house" || p.kind === "terrace_home") && p.back).map((p) => p.back!);
    return trees.filter((t) => !t.low && backs.some((b) => inBox(b, t.x, t.z, -0.5))).sort((a, b) => b.height - a.height || a.id.localeCompare(b.id));
}

/** A trunk entrance (the drawn bark at about 1.4 m), facing out of the trunk level. */
function barkEntrance(tree: TownTree): (BeeHome["entrances"][number]) | null {
    const bark = townTreePerches(tree).find((p) => p.tag === "bark");
    if (!bark) return null;
    let nx = bark.nx;
    let nz = bark.nz;
    const n = Math.hypot(nx, nz);
    if (n < 0.2) {
        nx = bark.x - tree.x;
        nz = bark.z - tree.z;
    }
    const m = Math.hypot(nx, nz) || 1;
    return {x: bark.x, y: bark.y, z: bark.z, nx: nx / m, nz: nz / m};
}

/** The town's bee homes (see the top). Memoised per plan. */
export function townBeeHomes(plan: TownPlan): TownBeeHomes {
    const hit = memo.get(plan);
    if (hit) return hit;
    const homes: BeeHome[] = [];
    const hives: TownHive[] = [];
    const trees = townTrees(plan);
    const taken = new Set<string>();

    // Western honey bees: the allotments' apiary.
    const plot = plan.greens.find((g) => g.kind === "allotments");
    if (plot) {
        const {area, sheds} = allotmentShedsOf(plot);
        const entrances: BeeHome["entrances"] = [];
        // Two in each gap between the sheds, along the back strip, fronts to the beds (+z in the area's frame).
        const gapXs: number[] = [];
        for (let k = 0; k < sheds.length - 1; k++) {
            const a = -area.w / 2 + 2 + k * (area.w / 3);
            const b = a + area.w / 3;
            const mid = (a + b) / 2;
            gapXs.push(mid - 0.45, mid + 0.45);
        }
        // (`local`'s +z in the area's frame, in the town's.)
        const o = local(area, 0, 0);
        const f = local(area, 0, 1);
        const nx = f.x - o.x;
        const nz = f.z - o.z;
        const rot = Math.atan2(nx, nz);
        for (const lx of gapXs) {
            const p = local(area, lx, -area.d / 2 + 1.2);
            const y = ground(p.x, p.z);
            hives.push({x: p.x, y, z: p.z, rot});
            entrances.push({x: p.x + nx * (HIVE.d / 2 + 0.02), y: y + HIVE.entrance, z: p.z + nz * (HIVE.d / 2 + 0.02), nx, nz});
        }
        const c = centroid(plot.poly);
        homes.push({slug: "western-honey-bee", form: "hives", island: "town", entrances, flowers: flowersNear(plan, c.x, c.z, 8, 250)});
    }

    // Giant honey bees: one open comb hung in the open under the crown of the tallest park or wood tree (else any): under
    // its lowest leaves, out from the trunk on its highest branch's side (A. dorsata hangs its comb under a stout limb,
    // in the open below the leaves, where it is seen from afar: Oldroyd & Wongsiri 2006).
    const tall = [...treesIn(plan, ["park", "wood", "churchyard"], trees), ...trees.filter((t) => !t.low).sort((a, b) => b.height - a.height)];
    for (const tree of tall) {
        if (tree.crownBase < 4.5) continue;
        const branch = townTreePerches(tree).filter((p) => p.tag === "branch").sort((a, b) => b.y - a.y)[0];
        let nx = branch ? branch.x - tree.x : 1;
        let nz = branch ? branch.z - tree.z : 0;
        const m = Math.hypot(nx, nz);
        if (m < 0.05) continue;
        nx /= m;
        nz /= m;
        taken.add(tree.id);
        // (Its top along the limb, a metre and a bit out from the bark, a hand under the lowest leaves; its face across.)
        const out = tree.trunk + 1.2;
        const comb = {x: tree.x + nx * out, y: tree.y + tree.crownBase - 0.15, z: tree.z + nz * out, half: 0.55, drop: 0.75, nx: -nz, nz: nx};
        const face = {x: comb.x + comb.nx * 0.06, y: comb.y - comb.drop * 0.5, z: comb.z + comb.nz * 0.06, nx: comb.nx, nz: comb.nz};
        homes.push({slug: "giant-honey-bee", form: "open_comb", island: "town", entrances: [face], flowers: flowersNear(plan, tree.x, tree.z, 8, 250), comb});
        break;
    }

    // Asian honey bees: a cavity in a garden tree (else a park tree).
    for (const tree of [...gardenTrees(plan, trees), ...treesIn(plan, ["park", "green"], trees)]) {
        if (taken.has(tree.id)) continue;
        const door = barkEntrance(tree);
        if (!door) continue;
        taken.add(tree.id);
        homes.push({slug: "asian-honey-bee", form: "cavity", island: "town", entrances: [door], flowers: [...shrubsNear(trees, tree.x, tree.z, 3, tree.id), ...flowersNear(plan, tree.x, tree.z, 6, 250)]});
        break;
    }

    // Stingless bees: a hollow in a tree in the wood, the resin tube out from it.
    for (const tree of [...treesIn(plan, ["wood"], trees), ...treesIn(plan, ["park", "wild_corner"], trees)]) {
        if (taken.has(tree.id)) continue;
        const door = barkEntrance(tree);
        if (!door) continue;
        taken.add(tree.id);
        // (The tube's mouth a few centimetres out from the bark: where the bees go in and out.)
        const tube = {...door, x: door.x + door.nx * 0.1, z: door.z + door.nz * 0.1};
        homes.push({slug: "australian-stingless-bee", form: "resin_hollow", island: "town", entrances: [tube], flowers: [...shrubsNear(trees, tree.x, tree.z, 5, tree.id), ...flowersNear(plan, tree.x, tree.z, 3, 250)]});
        break;
    }

    const out = {homes, hives};
    memo.set(plan, out);
    return out;
}

/** The homes moved into the world (the town's origin). */
export function worldBeeHomes(homes: readonly BeeHome[], origin: {x: number; z: number}): BeeHome[] {
    const at = <T extends {x: number; z: number}>(p: T): T => ({...p, x: p.x + origin.x, z: p.z + origin.z});
    return homes.map((h) => ({...h, entrances: h.entrances.map(at), flowers: h.flowers.map(at), comb: h.comb ? at(h.comb) : undefined}));
}
