/**
 * Lane SEAT: the trees an animal drawn near is held up in keep their full level (`ark-scene/tree-detail.ts`): the
 * level a perch's limb is on. A woodpecker drawn 50 m off was held a metre over its beech's lod2 crown, an apostlebird
 * 15 m over the forest floor beside its oak's lod2. PERF-WEB's review: the levels are sorted again only when the trees
 * held animals are in change, not whenever one moves; and above the tier's cap, the nearest the camera. The visual
 * check: only while the camera is near enough for the perch to show (`TREE_DETAIL_WITHIN`), not from the island's view;
 * and a tree is drawn at another level only when the level its distance gives it has nothing under the held animal
 * (`perchLevelsAt`, `levelHolding`): the house-and-fields shot's lod1 tree held its animal's perch, and went to lod0.
 */
import assert from "node:assert/strict";
import test from "node:test";
import attachData from "@/ark-scene/tree-attach.json";
import perchData from "@/ark-scene/tree-perch-levels.json";
import {assetAttachRows} from "@/ark-scene/tree-assets";
import {holdTreeDetail, LEVEL_BITS, levelHolding, nearestTrees, perchLevelsAt, treeDetailHeld, releaseTreeDetail, resetTreeDetail, setTreeDetailResolver, TreeCells, TREE_DETAIL_EVERY, TREE_DETAIL_WITHIN, treeDetailMost, treeDetailTrees, treeDetailVersion, treeHoldsPoint} from "@/ark-scene/tree-detail";

const beech = {x: -9.13, y: 5.46, z: -31.96, radius: 9.6, height: 22.3};
const oak = {x: 14, y: 6, z: -12, radius: 7, height: 18};

test("a tree holds a point up in its crown, not one at its foot, past its crown or over its top", () => {
    // (The woodpecker of PR #160's CI: 3.9 m from the trunk, 12 m up.)
    assert.ok(treeHoldsPoint(beech, -5.93, 17.46, -34.23));
    assert.ok(!treeHoldsPoint(beech, -8.5, 5.6, -31.5), "one on the ground at its foot");
    assert.ok(!treeHoldsPoint(beech, 5, 17, -31.96), "one past its crown");
    assert.ok(!treeHoldsPoint(beech, -9, 30, -32), "one over its top");
});

test("a hold is resolved to its tree; the version changes only when the trees held change", () => {
    resetTreeDetail();
    let lookups = 0;
    setTreeDetailResolver((x, y, z) => {
        lookups++;
        return [beech, oak].filter((tree) => treeHoldsPoint(tree, x, y, z));
    });
    const bird = {};
    const v0 = treeDetailVersion();
    holdTreeDetail(bird, -5.93, 17.46, -34.23, 100);
    assert.notEqual(treeDetailVersion(), v0, "a new hold in a tree");
    assert.deepEqual(treeDetailTrees(), [beech]);
    // (Hopping about its crown, metres at a time: the same tree, nothing sorted again; and looked at again at most
    // every TREE_DETAIL_EVERY frames.)
    const v1 = treeDetailVersion();
    const before = lookups;
    for (let f = 101; f < 101 + 60; f++) holdTreeDetail(bird, -5.93 + (f % 2 ? 2 : -2), 17.46, -34.23, f);
    assert.equal(treeDetailVersion(), v1, "moves within its tree never re-sort");
    assert.ok(lookups - before <= Math.ceil(60 / TREE_DETAIL_EVERY), `looked up ${lookups - before} times in 60 frames`);
    // (Over to the oak: sorted again once.)
    holdTreeDetail(bird, 16, 15, -12, 200);
    assert.equal(treeDetailVersion(), v1 + 1);
    assert.deepEqual(treeDetailTrees(), [oak]);
    // (A hold on a rock's top, in no tree: no version change for it.)
    const rockBird = {};
    const v2 = treeDetailVersion();
    holdTreeDetail(rockBird, 60, 3, 60, 200);
    assert.equal(treeDetailVersion(), v2);
    releaseTreeDetail(200 + 241);
    assert.equal(treeDetailTrees().length, 0, "let go once not renewed");
    assert.equal(treeDetailVersion(), v2 + 1, "letting go of the oak's hold re-sorts once; the rock's none");
    // (A new scene's count starting again lets every hold go.)
    holdTreeDetail(bird, -5.93, 17.46, -34.23, 500);
    releaseTreeDetail(3);
    assert.equal(treeDetailTrees().length, 0);
    resetTreeDetail();
});

test("holds made before the trees are built are resolved once they are", () => {
    resetTreeDetail();
    const bird = {};
    holdTreeDetail(bird, -5.93, 17.46, -34.23, 10);
    assert.equal(treeDetailTrees().length, 0);
    const v = treeDetailVersion();
    setTreeDetailResolver((x, y, z) => [beech].filter((tree) => treeHoldsPoint(tree, x, y, z)));
    assert.deepEqual(treeDetailTrees(), [beech]);
    assert.equal(treeDetailVersion(), v + 1);
    resetTreeDetail();
});

test("each tier keeps at most its own number of trees at full detail", () => {
    assert.equal(treeDetailMost(1), 24);
    assert.equal(treeDetailMost(0.45), 16);
    assert.equal(treeDetailMost(0.3), 8);
});

test("a hold keeps its tree at full detail only while the camera is near enough to see the perch", () => {
    resetTreeDetail();
    setTreeDetailResolver((x, y, z) => [beech, oak].filter((tree) => treeHoldsPoint(tree, x, y, z)));
    holdTreeDetail({}, -5.93, 17.46, -34.23, 10);
    holdTreeDetail({}, 16, 15, -12, 10);
    // (Beside the beech's bird, 40 m from the oak's: both. From the island's home view, 190 m off: neither.)
    assert.deepEqual(treeDetailTrees({x: -5.93, y: 20, z: -40}), [beech, oak]);
    assert.deepEqual(treeDetailTrees({x: -5.93, y: 20, z: -40}, 30), [beech]);
    assert.deepEqual(treeDetailTrees({x: 0, y: 150, z: 120}), []);
    assert.ok(TREE_DETAIL_WITHIN >= 47.5, "as far as a still animal up in a tree is drawn near");
    // (With no camera, every tree held: the version's own list.)
    assert.deepEqual(treeDetailTrees(), [beech, oak]);
    resetTreeDetail();
});

test("the squares find the same trees as reading every tree, on both sides of the origin and on the squares' edges", () => {
    const r = ((seed: number) => () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    })(11);
    const trees = Array.from({length: 400}, () => ({x: (r() - 0.5) * 400, y: (r() - 0.5) * 20, z: (r() - 0.5) * 400, radius: 0.5 + r() * 14, height: 3 + r() * 30}));
    // (One wider than the least square: the squares widen to it.)
    trees.push({x: -48, y: 0, z: 48, radius: 21.3, height: 25});
    const cells = new TreeCells(trees, 16);
    assert.equal(cells.cell, Math.ceil(21.3 + 0.5));
    const brute = (x: number, y: number, z: number) => trees.filter((tree) => treeHoldsPoint(tree, x, y, z));
    const points: Array<[number, number, number]> = [];
    for (let i = 0; i < 3000; i++) points.push([(r() - 0.5) * 440, (r() - 0.5) * 20 + r() * 15, (r() - 0.5) * 440]);
    // (On the squares' edges and corners, and at the origin, either side.)
    for (const e of [-3, -2, -1, 0, 1, 2, 3]) for (const f of [-2, 0, 2]) points.push([e * cells.cell, 8, f * cells.cell], [e * cells.cell - 1e-9, 8, f * cells.cell + 1e-9], [f * cells.cell, 5, e * cells.cell]);
    // (Points just inside and just outside a crown's edge, where the square boundary falls between.)
    for (const tree of trees.slice(0, 60)) {
        points.push([tree.x + tree.radius + 0.49, tree.y + 1, tree.z], [tree.x - tree.radius - 0.51, tree.y + 1, tree.z], [tree.x, tree.y + 1, tree.z - tree.radius - 0.49]);
    }
    let held = 0;
    for (const [x, y, z] of points) {
        const want = brute(x, y, z);
        const got = cells.holding(x, y, z);
        held += want.length;
        assert.deepEqual(new Set(got), new Set(want), `at ${x}, ${y}, ${z}`);
        assert.equal(got.length, want.length);
    }
    assert.ok(held > 300, `${held} holds checked`);
});

test("above the tier's cap, the trees nearest the camera are kept", () => {
    const camera = {x: 0, y: 10, z: 0};
    const trees = [40, 5, 22, 13, 31, 2, 18, 9].map((d, i) => ({x: d, y: 0, z: i % 2 ? -1 : 1, radius: 5, height: 20, d}));
    assert.deepEqual(nearestTrees(trees, camera, 3).map((t) => t.d), [2, 5, 9]);
    assert.deepEqual(nearestTrees(trees, camera, 8), trees, "at or under the cap: all, untouched");
    assert.equal(nearestTrees(trees, camera, 0).length, 0);
    // (The low tier's cap from the island over: the eight nearest of twenty.)
    const many = Array.from({length: 20}, (_, i) => ({x: 0, y: 0, z: 100 - i * 5, radius: 4, height: 15}));
    assert.deepEqual(nearestTrees(many, {x: 0, y: 0, z: -10}, treeDetailMost(0.3)).map((t) => t.z), [5, 10, 15, 20, 25, 30, 35, 40]);
});

test("tree-perch-levels.json is for this tree-attach.json: one entry per attach point, lod0 holding every one", () => {
    const attach = attachData as unknown as {source: string; assets: Record<string, unknown[]>};
    const perch = perchData as unknown as {source: string; assets: Record<string, string>};
    assert.equal(perch.source, attach.source, "the attach points changed: run node scripts/ark-tree-perch-levels.mjs");
    for (const [id, masks] of Object.entries(perch.assets)) {
        assert.equal(masks.length, attach.assets[id]?.length, id);
        assert.match(masks, /^[1357]+$/, id);
    }
});

test("a level is kept when it holds every held perch, else the lightest finer level that does", () => {
    // (lod1 holds it: a lod1 tree is not touched, a lod2 or a card tree goes to lod1, not lod0.)
    const inLod1 = LEVEL_BITS.lod0 | LEVEL_BITS.lod1;
    assert.equal(levelHolding(inLod1, "lod1"), "lod1");
    assert.equal(levelHolding(inLod1, "lod2"), "lod1");
    assert.equal(levelHolding(inLod1, "card"), "lod1");
    assert.equal(levelHolding(inLod1, "lod0"), "lod0");
    // (Only lod0 has it: lod0.)
    assert.equal(levelHolding(LEVEL_BITS.lod0, "lod1"), "lod0");
    assert.equal(levelHolding(LEVEL_BITS.lod0, "lod2"), "lod0");
    // (lod0 and lod2, not lod1: lod2 keeps lod2; a card goes to lod2.)
    const inLod2 = LEVEL_BITS.lod0 | LEVEL_BITS.lod2;
    assert.equal(levelHolding(inLod2, "lod2"), "lod2");
    assert.equal(levelHolding(inLod2, "card"), "lod2");
    assert.equal(levelHolding(inLod2, "lod1"), "lod0");
    // (Every level has it: only a card, which has no limbs, changes.)
    assert.equal(levelHolding(7, "lod1"), "lod1");
    assert.equal(levelHolding(7, "lod2"), "lod2");
    assert.equal(levelHolding(7, "card"), "lod2");
});

test("a held perch's levels are those of the tree's attach point nearest it, of those within reach", () => {
    const perch = (perchData as unknown as {assets: Record<string, string>}).assets;
    let checked = 0;
    for (const [id, masks] of Object.entries(perch)) {
        const rows = assetAttachRows(id);
        for (let i = 0; i < rows.length; i += 7) {
            const row = rows[i];
            // (On the point, and 2 cm off it: the point's own levels.)
            assert.equal(perchLevelsAt(id, rows, row[1], row[2], row[3], 1), Number(masks[i]), `${id} #${i}`);
            // (Beside it: the nearest point's, by reading every point; a bark point and a branch point may touch.)
            const [bx, by, bz] = [row[1] + 0.02, row[2] + 0.01, row[3]];
            let nearest = 0;
            rows.forEach((r, k) => {
                if ((r[1] - bx) ** 2 + (r[2] - by) ** 2 + (r[3] - bz) ** 2 < (rows[nearest][1] - bx) ** 2 + (rows[nearest][2] - by) ** 2 + (rows[nearest][3] - bz) ** 2) nearest = k;
            });
            assert.equal(perchLevelsAt(id, rows, bx, by, bz, 1), Number(masks[nearest]), `${id} #${i} beside`);
            checked++;
        }
        // (Nothing within reach, or a tree the table has not got: every level, so nothing is changed for it.)
        assert.equal(perchLevelsAt(id, rows, 1000, 1000, 1000, 1), 7);
    }
    assert.equal(perchLevelsAt("no-such-tree", [], 0, 0, 0, 1), 7);
    assert.ok(checked > 200, `${checked} points`);
    // (The nearest of every kind: the bark a squirrel clings to as well as the branch beside it.)
    const rows: Array<[string, number, number, number]> = [
        ["bark", 0, 2, 0],
        ["branch", 0.3, 2, 0]
    ];
    const id = Object.keys(perch).find((key) => perch[key][0] !== perch[key][1])!;
    assert.ok(id);
    assert.equal(perchLevelsAt(id, rows, 0.05, 2, 0, 1), Number(perch[id][0]));
    assert.equal(perchLevelsAt(id, rows, 0.25, 2, 0, 1), Number(perch[id][1]));
});

test("only the holds within reach of the camera are read, with their points and trees", () => {
    resetTreeDetail();
    setTreeDetailResolver((x, y, z) => [beech, oak].filter((tree) => treeHoldsPoint(tree, x, y, z)));
    holdTreeDetail({}, -5.93, 17.46, -34.23, 1);
    holdTreeDetail({}, 300, 2, 300, 1);
    const near = treeDetailHeld({x: -5, y: 17, z: -20});
    assert.equal(near.length, 1);
    assert.deepEqual(near[0].trees, [beech]);
    assert.equal(near[0].y, 17.46);
    assert.equal(treeDetailHeld({x: 0, y: 150, z: 120}).length, 0);
    resetTreeDetail();
});
