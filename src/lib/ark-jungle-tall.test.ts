/**
 * WORLD-LAYOUT, v3's jungle band (the coordinator, 2026-12-02, from WORLD-ART's recipe `art/jungle-recipe.ts`): tall, the
 * way real rainforest is (kapok emergents 30 m and more, the canopy's crowns 18–25 m, a sub-canopy under them), the
 * recipe's kinds only (no conifer, birch, oak, beech or willow), palms small and under the crowns, almost no grass, the
 * floor's logs mossy, and holds high enough for lianas 12–25 m up.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {sampleGround, setArkWorld} from "@/ark-scene/world";

test("v3: the jungle band grows tall, in layers, from the recipe's kinds only", async () => {
    setArkWorld("v3");
    const {habitatBandOf} = await import("@/ark-scene/islands/wild/habitat");
    const {jungleTrees, jungleStranglers} = await import("@/ark-scene/islands/wild/jungle");
    const {worldDecor, forestFill} = await import("@/ark-scene/decor");
    const {floorPlacements} = await import("@/ark-scene/floor-assets");
    const {treeHolds} = await import("@/ark-scene/islands/wild/art/lianas");
    const {BAND_RECIPES} = await import("@/ark-scene/islands/wild/art/jungle-recipe");
    const manifest = (await import("@/ark-scene/assets-manifest.json")).default as unknown as {assets: Record<string, {height: number}>};
    const inBand = (x: number, z: number) => habitatBandOf(sampleGround(x, z) as never, x, z) === "jungle";
    let ha = 0;
    for (let x = -320; x < 0; x += 4) for (let z = -120; z < 320; z += 4) if (inBand(x + 2, z + 2)) ha += 16 / 10000;
    assert.ok(ha > 2, `band ${ha} ha`);

    type Tree = {x: number; z: number; y: number; asset?: string; scale: number; kind: string};
    const all = ([...worldDecor(), ...forestFill(), ...jungleTrees()] as Tree[]).filter((t) => t.asset && manifest.assets[t.asset] && inBand(t.x, t.z));
    const height = (t: Tree) => manifest.assets[t.asset!].height * t.scale;
    const recipe = BAND_RECIPES.jungle!;
    // The recipe's kinds only.
    const allowed = new Set([...recipe.trees.emergent.picks, ...recipe.trees.canopy.picks, ...recipe.trees.understorey.picks].map((p) => p.asset));
    const strays = all.filter((t) => !allowed.has(t.asset!) && !t.asset!.startsWith("palm-"));
    assert.deepEqual(Array.from(new Set(strays.map((t) => t.asset))), []);
    // Kapok emergents 30 m and more, about the recipe's count a hectare.
    const kapoks = all.filter((t) => t.asset!.startsWith("kapok-") && height(t) >= 30);
    assert.ok(kapoks.length / ha >= 8, `${(kapoks.length / ha).toFixed(1)} kapoks of 30 m+ a hectare`);
    // A canopy 18–25 m, and a sub-canopy under it.
    const canopy = all.filter((t) => !t.asset!.startsWith("kapok-") && height(t) >= 18 && height(t) <= 25.5);
    const sub = all.filter((t) => !t.asset!.startsWith("palm-") && height(t) >= 9 && height(t) < 18);
    assert.ok(canopy.length / ha >= 30, `canopy ${(canopy.length / ha).toFixed(1)}/ha`);
    assert.ok(sub.length / ha >= 50, `sub-canopy ${(sub.length / ha).toFixed(1)}/ha`);
    // Palms small (the understorey), about the recipe's count.
    const palms = all.filter((t) => t.asset!.startsWith("palm-"));
    assert.ok(palms.every((t) => height(t) < 8), "a palm as tall as the canopy");
    assert.ok(Math.abs(palms.length / ha - recipe.trees.understorey.perHa) < 15, `palms ${(palms.length / ha).toFixed(1)}/ha`);
    // Holds 12–25 m up on a good share of the jungle's own trees (lianas' ends, ARBOREAL's canopy links).
    const trees = jungleTrees();
    const high = trees.filter((t, j) => treeHolds(j).some((h) => h.position.y - t.y >= 12 && h.position.y - t.y <= 25)).length;
    assert.ok(high >= 150, `${high} jungle trees with a hold 12–25 m up`);
    // Stranglers on the recipe's share of the big trees.
    const big = trees.filter((t) => t.kind === "rainforest" && height(t as Tree) >= 18).length;
    assert.ok(Math.abs(jungleStranglers().length / big - recipe.stranglerShare) < 0.06);
    // The floor: almost no grass, the logs mossy.
    const floor = floorPlacements().filter((p) => inBand(p.x, p.z));
    const grass = floor.filter((p) => p.id.startsWith("grass-")).length;
    assert.ok(grass / ha < 10, `${(grass / ha).toFixed(1)} grass clumps a hectare`);
    const logs = floor.filter((p) => p.id.startsWith("log-"));
    assert.ok(logs.filter((p) => !p.id.startsWith("log-mossy")).length <= 2 && logs.length / ha > 6 && logs.length / ha < 20, `${logs.length} logs`);
});
