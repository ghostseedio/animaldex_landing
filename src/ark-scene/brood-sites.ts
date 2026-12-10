/**
 * BROODS: where a bird's nest is drawn (AnimalDex docs/ark/broods.md 7; coordinator 2026-11-27: "American Robins nest in
 * trees and shrubs"). The record copies a parent's home slot onto its brood, and a small bird's home is the perch it
 * keeps (a rock's top, a fence post, a branch), which is not where its kind builds. A kind that nests up off the ground
 * (`props/nest-kinds.ts`: a fork low in a tree's crown, the crown's top, a twig tip, a hole in a trunk, a ledge, the eaves)
 * has its nest drawn where it would build, within reach of the parent's home:
 *
 *   1. the pair's own nest as the props already draw it in season (`props/homes.ts`): the brood's eggs go in it;
 *   2. for a cup in a fork or at a twig's tip (a robin, a thrush, a finch): the nearest limb of a tree 1.4 to 7 m up
 *      that holds it, on the limb's top and open to the sky (the attach lane's `open`: not buried in the wood by the
 *      trunk or in the crown, where it would be drawn inside the tree), else the nearest shrub, in the top of its crown;
 *   3. for any other raised kind, a site found the way the props find one (`props/nest-sites.ts` `nestSpots`: the
 *      highest leaf of a crown for a crow's or a heron's platform, a tree hollow or a bark point for a hole, the
 *      sampler's ledges, a house's eaves);
 *   4. else nothing: no nest of such a kind is drawn on the open ground.
 *
 * A kind that nests on the ground or the water keeps its home as its place (`live-broods.ts`). Loaded with the brood
 * layer, only for a brood read that says `on: true`. Deterministic: the same sites for every viewer.
 *
 * On the town (2026-11-30, the first live brood: a collared dove's nest in the town's farm garden was looked for among
 * the wild island's limbs and shrubs, 470 m off across the strait, and nothing was drawn): the same rules on the town's
 * own scenery (`townNestSite`). Its trees' limbs, crowns, hollows and bark (the same asset trees, the zoo's too), its
 * shrubs, its houses' eaves, its ledges, towers and belfry, the zoo dome's snags and ledges. A kept bird's nest (a zoo
 * aviary's, a farm's) is inside its own keep box, as its goals are (`inKeep`), never outside the net. The town has no
 * earth bank to dig into: a bank nester's brood there draws nothing.
 */

import type {ArkBrood} from "@/lib/ark-broods";
import type {ArkZone} from "@/ark-scene/types";
import type {Placement} from "@/ark-scene/placement";
import {worldDecor} from "@/ark-scene/decor";
import {allAttachPoints} from "@/ark-scene/sampler";
import {heightAt} from "@/ark-scene/world";
import {eaveCavity, eaveEntrance, eaveNestSize, nestProfile, nestRadius, type EaveEntrance, type NestSite} from "@/ark-scene/props/nest-kinds";
import {eaveNestNear, ledgeNestOn} from "@/ark-scene/islands/town/eave-draw";
import {nestSites} from "@/ark-scene/props/nest-growth";
import {nestSpots} from "@/ark-scene/props/nest-sites";
import {inKeep, type KeepBox} from "@/ark-scene/collide/resolve";
import type {AttachPoint as PlacePoint, AttachTag} from "@/ark-scene/world-sampler";
import {assetAttachRows} from "@/ark-scene/tree-assets";
import {townTrees, townZooTrees, type TownTree} from "@/ark-scene/islands/town/trees";
import {zooLayout} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";

/** How far from the parent's home its nest may be (m): a songbird's territory is a few tens of metres across. */
export const BROOD_NEST_REACH = 60;
/** A decor shrub's height at scale 1 (m): `vegetation.ts` shrub(), blobs to about 1.1 m. */
const SHRUB_HEIGHT = 1.1;
/** How much of the sky a limb must see (the attach lane's `open`, 0..1) for a nest on it to be drawn in the open, not inside the tree. */
const LIMB_OPEN = 0.75;

const RAISED: ReadonlySet<NestSite> = new Set<NestSite>(["tree_fork", "tree_top", "branch_tip", "trunk_hole", "eaves", "barn", "cliff_ledge", "bank"]);
const SHRUB_OK: ReadonlySet<NestSite> = new Set<NestSite>(["tree_fork", "branch_tip"]);

/** `cavity`: an eave nest inside the building (`props/nest-kinds.ts` eaveCavity): its entrance, the world frame. */
export type BroodNestSite = {x: number; y: number; z: number; props: boolean; hidden: boolean; cavity?: EaveEntrance};

/** The town island as the brood sites need it (the scene's `ArkIslandScene`, world frame). */
export type BroodTown = {
    /** Its local frame's origin in the world. */
    origin: {x: number; z: number};
    contains: (x: number, z: number) => boolean;
    heightAt: (x: number, z: number) => number;
    /** The zoo's open enclosures (their trees stand only while they are open). */
    zooOpen: () => readonly string[];
    /** Its places of a tag within reach (its sampler, `islands/town/sampler.ts`): eaves, ledges, the belfry, the dome. */
    points: (tag: AttachTag, near: {x: number; z: number; r: number}) => readonly PlacePoint[];
    /** A kept animal's keep box (its pen, its enclosure); null: free. */
    keep: (id: string) => KeepBox | null;
};

/** Whether a bird kind builds up off the ground (its nest is not at its home's foot). Pure. */
export function nestsRaised(brood: Pick<ArkBrood, "model_slug" | "name" | "zone">): boolean {
    return RAISED.has(nestProfile({model_slug: brood.model_slug, name: brood.name, zone: brood.zone as ArkZone}).site);
}

/**
 * A bird brood's nest site: where its kind builds within reach of `home` (the parent's home), null where it builds up
 * off the ground and nothing in reach will take it, undefined where it nests on the ground or the water. `drawn`: the
 * bird's drawn length (m), for the nest's size. `placeOf`: the scene's placements (the sitter's own).
 */
export function broodNestSite(brood: Pick<ArkBrood, "model_slug" | "name" | "zone" | "kind" | "species_profile_id" | "parents" | "carer">, home: {x: number; z: number}, drawn: number, placeOf: (id: string) => Placement | null, town: BroodTown | null = null): BroodNestSite | null | undefined {
    const zone = brood.zone as ArkZone;
    const profile = nestProfile({model_slug: brood.model_slug, name: brood.name, zone});
    if (!RAISED.has(profile.site)) return undefined;
    // (A hole's, a burrow's and a barn's clutch is inside, out of sight.)
    const hidden = profile.form === "hole" || profile.form === "burrow" || profile.form === "barn";
    if (town?.contains(home.x, home.z)) return townNestSite(brood, profile.site, home, nestRadius(profile, Math.max(drawn, 0.05)), hidden, profile.form === "ball" ? "ball" : profile.closed ? "closed" : "open", town, eaveCavity(profile, brood.model_slug));
    const within = (p: {x: number; z: number}) => Math.hypot(p.x - home.x, p.z - home.z) <= BROOD_NEST_REACH;
    const kind = brood.kind || brood.species_profile_id;
    const own = nestSites().find((site) => site.speciesId === kind && site.sitter !== null && brood.parents.includes(site.sitter) && within(site.position));
    if (own) return {x: own.position.x, y: own.position.y, z: own.position.z, props: true, hidden};
    const radius = nestRadius(profile, Math.max(drawn, 0.05));
    if (SHRUB_OK.has(profile.site)) {
        // A limb that holds the cup, on its top, open to the sky, 1.4 to 7 m up; the nearest.
        let best: {x: number; y: number; z: number} | null = null;
        let near = BROOD_NEST_REACH;
        for (const point of allAttachPoints()) {
            if (point.tag !== "branch" || !((point.open ?? 0) >= LIMB_OPEN) || point.normal.y < 0.75 || point.size[1] < radius * 0.8) continue;
            const d = Math.hypot(point.position.x - home.x, point.position.z - home.z);
            if (d >= near) continue;
            const up = point.position.y - heightAt(point.position.x, point.position.z);
            if (up < 1.4 || up > 7) continue;
            near = d;
            best = {x: point.position.x, y: point.position.y - radius * 0.08, z: point.position.z};
        }
        if (best) return {...best, props: false, hidden: false};
        // Else a shrub's crown, near its top (a shrub is drawn about 1.1 m tall at scale 1).
        for (const item of worldDecor()) {
            if (item.kind !== "shrub" || !(item.scale > 0.3)) continue;
            const d = Math.hypot(item.x - home.x, item.z - home.z);
            if (d < near) {
                near = d;
                best = {x: item.x, y: item.y + SHRUB_HEIGHT * item.scale * 0.8, z: item.z};
            }
        }
        return best ? {...best, props: false, hidden: false} : null;
    }
    const sitter = brood.carer ?? brood.parents[0] ?? null;
    const spot = nestSpots({key: `${kind}|${zone}`, speciesId: kind, slug: brood.model_slug, name: brood.name, zone, profile, sitter, eggs: 0, chicks: 0, season: 1}, radius, placeOf, new Set())[0];
    if (spot && within(spot)) return {x: spot.x, y: spot.y, z: spot.z, props: false, hidden};
    return null;
}

/** A town tree's attach rows, placed as the tree is (`islands/town/trees.ts` townTreePerches), in the world frame. */
type TreeRow = {x: number; y: number; z: number; ny: number; size: number; open: number; tree: number};

function treeRows(trees: readonly TownTree[], origin: {x: number; z: number}, tag: string): TreeRow[] {
    const out: TreeRow[] = [];
    trees.forEach((tree, k) => {
        if (tree.low) return;
        const c = Math.cos(tree.rotation);
        const s = Math.sin(tree.rotation);
        for (const row of assetAttachRows(tree.asset)) {
            // (The normal's y, how far a point faces up, is the same whichever way the tree is turned about y.)
            const [rowTag, px, py, pz, , ny, , , , , , s1, , , , , open] = row as unknown as [string, ...number[]];
            if (rowTag !== tag) continue;
            const x = (px * c + pz * s) * tree.scale;
            const z = (-px * s + pz * c) * tree.scale;
            out.push({x: tree.x + x + origin.x, y: tree.y + py * tree.scale, z: tree.z + z + origin.z, ny, size: s1 * tree.scale, open, tree: k});
        }
    });
    return out;
}

/**
 * A raised nest's site on the town: the wild island's rules (`broodNestSite`, `nestSpots`) on the town's own scenery.
 * Within reach of the parent's home, inside a kept parent's keep box; the nearest that holds it; null where nothing on
 * the town will take its kind (a bank's burrow; any kind with nothing in reach).
 */
function townNestSite(brood: Pick<ArkBrood, "parents" | "carer">, site: NestSite, home: {x: number; z: number}, radius: number, hidden: boolean, form: "ball" | "closed" | "open", town: BroodTown, cavity = false): BroodNestSite | null {
    const sitter = brood.carer ?? brood.parents[0] ?? null;
    const keep = sitter ? town.keep(sitter) : null;
    const reach = {x: home.x, z: home.z, r: BROOD_NEST_REACH};
    const away = (p: {x: number; z: number}) => Math.hypot(p.x - home.x, p.z - home.z);
    const ok = (p: {x: number; z: number}) => away(p) <= BROOD_NEST_REACH && (!keep || inKeep(keep, p.x, p.z));
    const up = (p: {x: number; y: number; z: number}) => p.y - town.heightAt(p.x, p.z);
    const nearest = <T extends {x: number; z: number}>(list: readonly T[]): T | null => {
        let best: T | null = null;
        for (const p of list) if (ok(p) && (!best || away(p) < away(best))) best = p;
        return best;
    };
    const fromId = (p: PlacePoint, part: string) => p.id.includes(part);
    const plan = townPlan();
    const open = town.zooOpen();
    const trees = [...townTrees(plan), ...(open.length ? townZooTrees(zooLayout(open, plan), plan) : [])].filter((t) => Math.hypot(t.x + town.origin.x - home.x, t.z + town.origin.z - home.z) <= BROOD_NEST_REACH + 20);
    const at = (p: {x: number; y: number; z: number}, h = hidden): BroodNestSite => ({x: p.x, y: p.y, z: p.z, props: false, hidden: h});
    // (A building's ledge, tower top or belfry: on its drawn surface (`eave-draw.ts` ledgeNestOn, lane SURFACES 12-04:
    // the plan's heights stood 21 of their 28 nests off it); null where nothing drawn holds one.)
    const seat = (p: PlacePoint): {x: number; y: number; z: number} | null => {
        const part = /^town:(ledge|tall|belfry):(\d+):/.exec(p.id);
        if (!part) return p;
        const o = town.origin;
        const on = ledgeNestOn(Number(part[2]), p.x - o.x, p.y, p.z - o.z, radius * 1.08, radius);
        return on ? {x: on.x + o.x, y: on.y, z: on.z + o.z} : null;
    };
    const seated = (list: readonly PlacePoint[]) => list.map(seat).filter((p): p is {x: number; y: number; z: number} => p !== null);
    switch (site) {
        case "tree_fork":
        case "branch_tip": {
            // A limb that holds the cup, on its top, open to the sky, 1.4 to 7 m up (as on the wild island); the zoo dome's
            // snags (bare: open); else a shrub's crown near its top.
            const limbs = treeRows(trees, town.origin, "branch").filter((p) => p.open >= LIMB_OPEN && p.ny >= 0.75 && p.size >= radius * 0.8 && up(p) >= 1.4 && up(p) <= 7);
            const snags = town.points("branch", reach).filter((p) => fromId(p, ":dome:") && p.ny >= 0.75 && p.size[1] >= radius * 0.8 && up(p) >= 1.4 && up(p) <= 7);
            const limb = nearest([...limbs, ...snags]);
            if (limb) return at({x: limb.x, y: limb.y - radius * 0.08, z: limb.z}, false);
            const shrub = nearest(trees.filter((t) => t.low).map((t) => ({x: t.x + town.origin.x, y: t.y + t.height * 0.8, z: t.z + town.origin.z})));
            return shrub ? at(shrub, false) : null;
        }
        case "tree_top": {
            // On top of a crown: each tree's highest leaf facing up and seeing the sky; the nearest tree's.
            const tops = new Map<number, TreeRow>();
            for (const p of treeRows(trees, town.origin, "leaf")) {
                if (p.ny < 0.6 || p.open < 0.3) continue;
                const top = tops.get(p.tree);
                if (!top || p.y > top.y) tops.set(p.tree, p);
            }
            const top = nearest(Array.from(tops.values()));
            return top ? at({x: top.x, y: top.y - radius * 0.3, z: top.z}) : null;
        }
        case "trunk_hole": {
            // A hollow the tree draws, the belfry's; else a sideways bark point more than a metre up.
            const hollows = [...treeRows(trees, town.origin, "tree_hollow"), ...seated(town.points("tree_hollow", reach).filter((p) => fromId(p, ":belfry:")))];
            const hollow = nearest(hollows) ?? nearest(treeRows(trees, town.origin, "bark").filter((p) => Math.abs(p.ny) < 0.35 && up(p) > 1.0));
            return hollow ? at(hollow) : null;
        }
        case "cliff_ledge": {
            // A building's ledge, a tower's top, the belfry, on its drawn surface (`eave-draw.ts` ledgeNestOn: the plan's
            // heights stood 21 of 28 such nests off it, lane SURFACES 12-04), none where nothing drawn holds it; the zoo
            // dome's cliff ledges.
            const ledges = [...town.points("cliff_ledge", reach), ...town.points("rock_top", reach).filter((p) => fromId(p, ":dome:"))].filter((p) => p.size[1] >= radius * 0.8);
            const ledge = nearest(seated(ledges));
            return ledge ? at(ledge) : null;
        }
        case "eaves": {
            // Under the nearest eave as drawn, its back to the wall and its top just under the soffit; the same place its
            // young are drawn in (`islands/town/eave-draw.ts` eaveNestNear, lane SURFACES 12-04: the nest had hung
            // halfway down a gable house's bare end wall, its young up on the roof's edge).
            const {depth, tall} = eaveNestSize({form: form === "ball" ? "ball" : "cup", closed: form === "closed"}, radius);
            const o = town.origin;
            const nest = eaveNestNear(home.x - o.x, home.z - o.z, BROOD_NEST_REACH, depth, tall, radius, (p) => ok({x: p.x + o.x, z: p.z + o.z}));
            if (!nest) return null;
            // (A sparrow's, a wagtail's, a swift's: inside, through a slot under the soffit or a box's hole (coordinator 70,
            // 12-05: drawn as a bare disc on the wall, "real ones are inside a cavity").)
            const hole = cavity ? eaveEntrance(nest, depth, tall, radius) : null;
            return {...at({x: nest.x + o.x, y: nest.y, z: nest.z + o.z}), ...(hole ? {cavity: {...hole, x: hole.x + o.x, z: hole.z + o.z}} : {})};
        }
        case "barn": {
            // A barn owl's: the church's belfry (as they nest in towers), its clutch inside.
            const belfry = nearest(seated([...town.points("tree_hollow", reach), ...town.points("cliff_ledge", reach)].filter((p) => fromId(p, ":belfry:"))));
            return belfry ? at(belfry, true) : null;
        }
        default:
            // (`bank`: the town's banks are its canal's walls and its ponds' margins; no earth bank a burrow is dug in.)
            return null;
    }
}
