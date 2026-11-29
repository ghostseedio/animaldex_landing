/**
 * Lane SEAT: the trees an animal drawn near is held up in keep their full level (`ark-scene/tree-detail.ts`): the
 * level a perch's limb is on. A woodpecker drawn 50 m off was held a metre over its beech's lod2 crown, an apostlebird
 * 15 m over the forest floor beside its oak's lod2. PERF-WEB's review: the levels are sorted again only when the trees
 * held animals are in change, not whenever one moves; and above the tier's cap, the nearest the camera.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {holdTreeDetail, releaseTreeDetail, resetTreeDetail, setTreeDetailResolver, TREE_DETAIL_EVERY, treeDetailMost, treeDetailTrees, treeDetailVersion, treeHoldsPoint} from "@/ark-scene/tree-detail";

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
