/**
 * Lane ARBOREAL: the canopy range's data for the shared positions code (positions/canopy-range.ts), generated here from
 * the scene's own drawn trees and copied byte-for-byte to AnimalDex supabase/functions/_shared/ark-positions/:
 *
 *   positions/canopy-graph.json  per world ("v2" today, the islands mode's wild island; "v3" when WORLD-WILD's jungle
 *                                lands): every drawn tree (trunk foot, radius, crown top, ground under it), its holds
 *                                (limb tops and perches, hang points under limbs with the hand's point on drawn wood,
 *                                trunk faces; at most a few of each a tree, spread round it) and, per tree, the trees a
 *                                straight walk on open ground reaches (the scene's walk grid, clear of other trunks).
 *   positions/canopy-ways.json   each mode's numbers (gaps, speeds, glide ratio, which holds; each with its source) and
 *                                every tree-living kind's [mode, share up in the trees, prehensile tail] from
 *                                canopy-moves.json `range` (each row's quotes are there).
 *
 *   npx tsx scripts/ark-canopy-graph.mts [v2|v3]
 *   (v2, the default: canopy-graph.json; v3: canopy-graph-v3.json, the grown wild island's jungle with WORLD-ART's
 *   lianas as `lianas` [[hold, hold, sag]]: a swinger swings along the vine, the rest go across it as a bridge.)
 */
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const WORLD = process.argv[2] === "v3" ? "v3" : "v2";
const {setArkWorld} = await import("@/ark-scene/world");
setArkWorld(WORLD);
const {lianaLinks} = await import("@/ark-scene/islands/wild/art/lianas");
const lianas = WORLD === "v3" ? lianaLinks() : [];
/** The holds a liana ends on: always kept (never spread away). */
const lianaEnds = new Set(lianas.flatMap((l) => [l.fromId, l.toId]));
const {allAttachPoints} = await import("@/ark-scene/sampler");
const {jungleHolds, jungleTrees} = await import("@/ark-scene/islands/wild/jungle");
const {placedTrunk, treeHostOf} = await import("@/ark-scene/tree-climb");
const {woodHold} = await import("@/ark-scene/canopy-scene");
const {heightAt} = await import("@/ark-scene/world");
const {scheduleWorld} = await import("@/ark-scene/behaviour-schedule");
const {sceneSampler} = await import("@/ark-scene/world-sampler");
type AttachPoint = import("@/ark-scene/sampler").AttachPoint;

const world = scheduleWorld(sceneSampler());
const r2 = (v: number) => Math.round(v * 100) / 100;
const CROWN = new Set(["limb", "branch", "canopy_perch"]);
const HANG = new Set(["canopy_hang"]);
const TRUNK = new Set(["bark", "canopy_climb"]);

const points = [...allAttachPoints(), ...(jungleTrees().length ? (jungleHolds() as unknown as AttachPoint[]) : [])].filter((p) => CROWN.has(p.tag) || HANG.has(p.tag) || TRUNK.has(p.tag));
// Per tree: its points, its trunk.
const byTree = new Map<string, AttachPoint[]>();
for (const p of points) {
    const host = treeHostOf(p.id);
    if (!host) continue;
    byTree.set(host, [...(byTree.get(host) ?? []), p]);
}
type Tree = {host: string; x: number; z: number; r: number; top: number; foot: number; holds: number[][]; ids: string[]};
const trees: Tree[] = [];
/** At most `most` of these, spread: the highest first, then each the furthest (in 3D) from those already kept. */
function spread(list: AttachPoint[], most: number): AttachPoint[] {
    const must = list.filter((p) => lianaEnds.has(p.id));
    if (must.length) return [...must, ...spread(list.filter((p) => !lianaEnds.has(p.id)), Math.max(0, most - must.length))].sort((a, b) => a.id.localeCompare(b.id));
    if (list.length <= most) return [...list].sort((a, b) => a.id.localeCompare(b.id));
    const sorted = [...list].sort((a, b) => b.position.y - a.position.y || a.id.localeCompare(b.id));
    const kept = [sorted[0]];
    while (kept.length < most) {
        let best: AttachPoint | null = null;
        let bd = -1;
        for (const p of sorted) {
            if (kept.includes(p)) continue;
            const d = Math.min(...kept.map((k) => Math.hypot(p.position.x - k.position.x, p.position.y - k.position.y, p.position.z - k.position.z)));
            if (d > bd) {
                bd = d;
                best = p;
            }
        }
        if (!best) break;
        kept.push(best);
    }
    return kept;
}
for (const host of [...byTree.keys()].sort((a, b) => a.localeCompare(b, "en", {numeric: true}))) {
    const list = byTree.get(host)!;
    const withAsset = list.find((p) => p.asset && p.wind);
    const trunk = withAsset ? placedTrunk(withAsset.asset!, withAsset.wind!) : null;
    // (A tree whose trunk is not known here: its bark points' middle, a slim trunk.)
    const bark = list.filter((p) => TRUNK.has(p.tag));
    const cx = trunk ? trunk.x : bark.length ? bark.reduce((s, p) => s + p.position.x, 0) / bark.length : list.reduce((s, p) => s + p.position.x, 0) / list.length;
    const cz = trunk ? trunk.z : bark.length ? bark.reduce((s, p) => s + p.position.z, 0) / bark.length : list.reduce((s, p) => s + p.position.z, 0) / list.length;
    const foot = heightAt(cx, cz);
    const top = Math.max(trunk ? trunk.y + trunk.height : 0, ...list.map((p) => p.position.y));
    const tree: Tree = {host, x: cx, z: cz, r: trunk ? trunk.r0 : 0.25, top, foot, holds: [], ids: []};
    const add = (p: AttachPoint, flags: number, wood: {x: number; y: number; z: number} | null) => {
        tree.holds.push([p.position.x, p.position.y, p.position.z, flags, ...(wood ? [wood.x, wood.y, wood.z] : [])].map((v, i) => (i === 3 ? v : r2(v))));
        tree.ids.push(p.id);
    };
    for (const p of spread(list.filter((p) => CROWN.has(p.tag)), 10)) add(p, 8, null);
    for (const p of spread(list.filter((p) => HANG.has(p.tag)), 8)) {
        const w = woodHold(p);
        add(p, w ? 3 : 1, w);
    }
    // (Trunk faces: three metres and more up, the highest and two more down the trunk.)
    for (const p of spread(bark.filter((p) => p.position.y > foot + 2.5), 4)) add(p, 4, null);
    if (tree.holds.length) trees.push(tree);
}
// The walks on the ground between trees' feet (within 16 m of each other): the scene's own walk grid's path (nav.path,
// the schedule's), from a walkable spot by one foot to one by the other, kept where it is no longer than 1.6 times the
// straight line and 4 m; simplified to its turns, in cm. ground[i] = [[j, walk index], ...]; walks[w] = [x, z, ...]
// from the lower-numbered tree's foot to the other's.
const ground: number[][][] = trees.map(() => []);
const walks: number[][] = [];
const near = (t: Tree, toward: Tree) => {
    const l = Math.hypot(toward.x - t.x, toward.z - t.z) || 1;
    const p = {x: t.x + ((toward.x - t.x) / l) * (t.r + 0.4), z: t.z + ((toward.z - t.z) / l) * (t.r + 0.4)};
    return world.nav.walkable(p.x, p.z) ? p : world.nav.nearest(p.x, p.z, "walk", 0.5, 3);
};
let tried = 0;
for (let i = 0; i < trees.length; i++) {
    for (let j = i + 1; j < trees.length; j++) {
        const a = trees[i];
        const b = trees[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d > 16 || d < 1) continue;
        const fa = near(a, b);
        const fb = near(b, a);
        if (!fa || !fb || Math.hypot(fa.x - a.x, fa.z - a.z) > a.r + 2 || Math.hypot(fb.x - b.x, fb.z - b.z) > b.r + 2) continue;
        tried++;
        const path = world.nav.path(fa, fb, "walk", 0.5, 600);
        if (!path.length) continue;
        const pts = [fa, ...path, fb];
        let length = 0;
        for (let k = 1; k < pts.length; k++) length += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
        if (length > 1.6 * d + 4) continue;
        // (Its turns only: a point kept where the way bends by more than 10 degrees.)
        const kept = [pts[0]];
        for (let k = 1; k < pts.length - 1; k++) {
            const p0 = kept[kept.length - 1];
            const a1 = Math.atan2(pts[k].z - p0.z, pts[k].x - p0.x);
            const a2 = Math.atan2(pts[k + 1].z - pts[k].z, pts[k + 1].x - pts[k].x);
            const turn = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)));
            if (turn > 0.17) kept.push(pts[k]);
        }
        kept.push(pts[pts.length - 1]);
        ground[i].push([j, walks.length]);
        ground[j].push([i, walks.length]);
        walks.push(kept.flatMap((p) => [r2(p.x), r2(p.z)]));
    }
}
const holds: number[][] = [];
const ids: string[] = [];
trees.forEach((t, i) => {
    for (let k = 0; k < t.holds.length; k++) {
        holds.push([i, ...t.holds[k]]);
        ids.push(t.ids[k]);
    }
});
// WORLD-ART's lianas (v3): [hold, hold, sag (m)], both ends among the holds kept above.
const holdOf = new Map(ids.map((id, i) => [id, i]));
const lianaRows: number[][] = [];
for (const l of lianas) {
    const a = holdOf.get(l.fromId);
    const b = holdOf.get(l.toId);
    if (a === undefined || b === undefined || holds[a][0] === holds[b][0]) continue;
    lianaRows.push([a, b, r2(l.sag)]);
}
if (WORLD === "v3") console.log(`lianas: ${lianaRows.length} of ${lianas.length} as links`);
const graph = {
    about: "Lane ARBOREAL: the canopy range's trees and holds per world (positions/canopy-range.ts CanopyWorld). Generated by the web's scripts/ark-canopy-graph.mts from the scene's drawn trees (tree-attach.json on the lod0 surface, the jungle's holds, the hand's point on drawn wood from canopy-wood.json); byte-identical in AnimalDex supabase/functions/_shared/ark-positions/. trees: [x, z, trunk radius, crown top y, ground y]; holds: [tree, x, y, z, flags (1 hang point, 2 hand on drawn wood, 4 trunk face, 8 limb top or perch), wx, wy, wz (the hand's point, flag 2)]; ground: per tree [[the tree a walk on the ground reaches, its walk]]; walks: each walk's turns [x, z, ...] (the scene's walk grid's path) from the lower-numbered tree's foot to the other's; ids: each hold's attach point id in the scene (the scene's own, for its surface normal). Never edit by hand.",
    v: 1,
    worlds: {
        [WORLD]: {trees: trees.map((t) => [r2(t.x), r2(t.z), r2(t.r), r2(t.top), r2(t.foot)]), holds, ground, walks, ids, ...(WORLD === "v3" ? {lianas: lianaRows} : {})}
    }
};
writeFileSync(path.join(root, WORLD === "v3" ? "src/ark-scene/positions/canopy-graph-v3.json" : "src/ark-scene/positions/canopy-graph.json"), JSON.stringify(graph) + "\n");

// The ways.
const moves = JSON.parse(readFileSync(path.join(root, "src/ark-scene/canopy-moves.json"), "utf8")) as {range: Record<string, [string, number, number, string, string]>};
const modes = {
    brachiate: {style: "swing", gap: 8, gapMin: 4.5, gapPerLength: 7.5, speed: 4.5, climb: 0.8, glideRatio: 0, glideMax: 0, walk: 1, holds: 3, radius: 25, source: "gibbons cross gaps of up to 8 m and more between trees in ricochetal brachiation, letting go and flying (the lar gibbon's own text); sustained travel 3-4.5 m/s, bursts to 8+ (Bertram & Chang 2001, Michilsens et al. 2009); the siamang about 7 m at its size"},
    clamber: {style: "swing", gap: 2.5, gapMin: 1.6, gapPerLength: 1.6, speed: 0.8, climb: 0.5, glideRatio: 0, glideMax: 0, walk: 0.8, holds: 3, radius: 15, source: "orangutans clamber slowly, arm over arm, swaying a trunk over to the next tree rather than leaping (Thorpe & Crompton 2006)"},
    leap: {style: "leap", gap: 10, gapMin: 4, gapPerLength: 12, speed: 6, climb: 1, glideRatio: 0, glideMax: 0, walk: 1.2, holds: 8, radius: 22, source: "colobines, sakis and titis leap 4-10 m between crowns, usually downward, the drop giving the distance (Fleagle 1976; Walker 2005; Gebo & Chapman 1995)"},
    cling: {style: "cling", gap: 10, gapMin: 4, gapPerLength: 12, speed: 7, climb: 0.6, glideRatio: 0, glideMax: 0, walk: 0.8, holds: 4, radius: 22, source: "sifakas push off a trunk with both legs, turn in the air and land clinging upright to the next trunk, leaps of up to about 10 m (Demes et al. 1999)"},
    run: {style: "run", gap: 5, gapMin: 2.5, gapPerLength: 7, speed: 2.4, climb: 1.2, glideRatio: 0, glideMax: 0, walk: 1.4, holds: 8, radius: 18, source: "lemurids, macaques, capuchins, squirrels and martens run along the limbs and bound across gaps of 2-5 m, several body lengths (Fleagle 1999; Essner 2002 for tree squirrels)"},
    glide: {style: "glide", gap: 2, gapMin: 1.5, gapPerLength: 3, speed: 7, climb: 0.8, glideRatio: 2, glideMax: 50, walk: 0.6, holds: 12, radius: 40, source: "climbs high, launches and glides down to a lower trunk, landing upright on it: glide ratio about 2:1 for sugar gliders and southern flying squirrels, to 3:1 for giant flying squirrels and colugos (Jackson 2000; Bishop 2006; Byrnes et al. 2011); the sugar glider's own text: glides of about 50 m"},
    slow: {style: "slow", gap: 1, gapMin: 0.6, gapPerLength: 1.2, speed: 0.15, climb: 0.12, glideRatio: 0, glideMax: 0, walk: 0.1, holds: 8, radius: 10, source: "sloths, lorises, chameleons and cuscuses climb slowly (about 0.1-0.3 m/s) and cross only where crowns touch, never leaping"}
};
const species = Object.fromEntries(Object.entries(moves.range).map(([slug, row]) => [slug, [row[0], row[1], row[2]]]));
const ways = {
    about: "Lane ARBOREAL: each canopy mode's numbers (positions/canopy-range.ts CanopyMode; gaps in m, speeds in m/s, holds a bitmask of canopy-graph.json's flags; each with its source) and every tree-living kind's way (slug -> [mode, share of waking time up in the trees, 1 when a prehensile tail grips]), from the web's canopy-moves.json `range` (each row's quotes there). Generated by scripts/ark-canopy-graph.mts; byte-identical in AnimalDex supabase/functions/_shared/ark-positions/.",
    v: 1,
    modes,
    species
};
writeFileSync(path.join(root, "src/ark-scene/positions/canopy-ways.json"), JSON.stringify(ways, null, 1) + "\n");
console.log(JSON.stringify({trees: trees.length, holds: holds.length, groundTried: tried, groundLinks: walks.length, walkPoints: walks.reduce((s, w) => s + w.length / 2, 0), species: Object.keys(species).length, flags: holds.reduce((c: Record<number, number>, h) => ((c[h[4]] = (c[h[4]] ?? 0) + 1), c), {})}));
