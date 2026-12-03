/**
 * WORLD-ART's jungle kit (2026-12-02): the planting recipe the seeding and the scene read, the planter's purity (any
 * tile, any order, the same plants: tiles agree at their seams), the lianas ARBOREAL's swingers travel by (each end a
 * hold the jungle already lists, within ARBOREAL's rules), and none of it on v2.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {setArkWorld} from "@/ark-scene/world";

test("the jungle's recipe: emergents over a closed canopy, palms only under it, no conifer, almost no grass", async () => {
    const {BAND_RECIPES, JUNGLE_PLANT_KINDS} = await import("@/ark-scene/islands/wild/art/jungle-recipe");
    const jungle = BAND_RECIPES.jungle!;
    assert.ok(jungle.trees.emergent.picks.every((p) => p.asset.startsWith("kapok")));
    assert.ok(jungle.trees.canopy.perHa > 10 * jungle.trees.emergent.perHa);
    assert.ok(jungle.trees.canopy.picks.every((p) => !p.asset.startsWith("palm")));
    assert.ok(jungle.trees.understorey.perHa < jungle.trees.canopy.perHa / 4);
    for (const layer of [jungle.trees.emergent, jungle.trees.canopy, jungle.trees.understorey]) {
        assert.ok(Math.abs(layer.picks.reduce((s, p) => s + p.share, 0) - 1) < 1e-9);
        assert.ok(layer.picks.every((p) => !jungle.trees.never.includes(p.asset)));
    }
    assert.ok(jungle.trees.never.some((n) => n.startsWith("pine")));
    assert.ok(jungle.floor.grass <= 0.1);
    for (const kind of JUNGLE_PLANT_KINDS) assert.ok(jungle.plants[kind], kind);
});

test("the planter is pure: a rectangle's plants are its tiles' plants, whatever the split or order", async () => {
    const {plantsIn, PLANT_CELL} = await import("@/ark-scene/islands/wild/art/jungle-recipe");
    // A made-up band map (jungle west of x = 30, nothing east) and open ground everywhere but a disc.
    const bandAt = (x: number) => (x < 30 ? ("jungle" as const) : null);
    const open = (x: number, z: number) => Math.hypot(x - 10, z - 10) > 3;
    const key = (p: {kind: string; x: number; z: number; scale: number}) => `${p.kind}:${p.x.toFixed(6)}:${p.z.toFixed(6)}:${p.scale.toFixed(6)}`;
    const whole = plantsIn(0, 0, 64, 64, bandAt, open).map(key).sort();
    const tiles: string[] = [];
    for (const [x0, z0] of [[32, 32], [0, 32], [32, 0], [0, 0]]) tiles.push(...plantsIn(x0, z0, x0 + 32, z0 + 32, bandAt, open).map(key));
    assert.deepEqual(tiles.sort(), whole);
    assert.ok(whole.length > 100);
    // Nothing outside the band, nothing on the closed disc; the grid is whole cells.
    const plants = plantsIn(0, 0, 64, 64, bandAt, open);
    assert.ok(plants.every((p) => p.x < 30 + 2 * PLANT_CELL && open(p.x, p.z)));
    assert.ok(plants.some((p) => p.kind === "alocasia") && plants.some((p) => p.kind === "fern"));
});

test("v3: every liana ends on holds the jungle lists, and keeps ARBOREAL's rules", async () => {
    setArkWorld("v3");
    const {jungleHolds, jungleTrees} = await import("@/ark-scene/islands/wild/jungle");
    const {lianaLinks, treeHolds, vineCurtains, LIANA_RULES} = await import("@/ark-scene/islands/wild/art/lianas");
    const trees = jungleTrees();
    // A tree's holds as the lianas read them are jungleHolds()'s for that tree.
    const all = jungleHolds();
    for (const j of [0, 5, Math.floor(trees.length / 3), trees.length - 1]) {
        assert.deepEqual(treeHolds(j).map((h) => h.id), all.filter((h) => h.host === treeHolds(j)[0]?.host).map((h) => h.id));
    }
    const ids = new Set(all.map((h) => h.id));
    const links = lianaLinks();
    assert.ok(links.length > 50, `${links.length} lianas`);
    const seen = new Set<string>();
    for (const l of links) {
        assert.ok(!seen.has(l.id), l.id);
        seen.add(l.id);
        assert.ok(ids.has(l.fromId) && ids.has(l.toId), l.id);
        assert.equal(l.from.holdId, l.fromId);
        assert.notEqual(l.from.treeId, l.to.treeId);
        assert.ok(l.span >= LIANA_RULES.minSpan && l.span <= LIANA_RULES.maxSpan, `${l.id} span ${l.span}`);
        const run = Math.hypot(l.to.x - l.from.x, l.to.z - l.from.z);
        assert.ok((Math.atan2(Math.abs(l.to.y - l.from.y), run) * 180) / Math.PI <= LIANA_RULES.maxSlopeDeg + 1e-9);
        assert.ok(l.sag <= LIANA_RULES.maxSagShare * l.span && l.girth >= LIANA_RULES.minGirth);
        const a = l.points[0];
        const b = l.points[l.points.length - 1];
        assert.ok(Math.hypot(a.x - l.from.x, a.y - l.from.y, a.z - l.from.z) < 1e-9 && Math.hypot(b.x - l.to.x, b.y - l.to.y, b.z - l.to.z) < 1e-9);
        for (let k = 1; k < l.points.length; k++) {
            const p = l.points[k - 1];
            const q = l.points[k];
            assert.ok(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) <= 0.5 + 1e-9);
        }
    }
    assert.ok(vineCurtains().length > 100);
});

test("v2: no lianas, no hanging vines", async () => {
    setArkWorld("v2");
    const {lianaLinks, vineCurtains} = await import("@/ark-scene/islands/wild/art/lianas");
    assert.equal(lianaLinks().length, 0);
    assert.equal(vineCurtains().length, 0);
    setArkWorld("v3");
});

test("v3: every broadleaf tree wears a crown, kapoks an umbrella over the rest; the fillers keep out of the gaps", async () => {
    setArkWorld("v3");
    const {jungleTrees, wildJungle} = await import("@/ark-scene/islands/wild/jungle");
    const {jungleCrowns, jungleFillers, jungleFeet} = await import("@/ark-scene/islands/wild/art/canopy-kit");
    const broadleaf = jungleTrees().filter((t) => t.kind !== "palm");
    const crowns = jungleCrowns();
    assert.equal(crowns.length, broadleaf.length);
    assert.equal(crowns.filter((c) => c.umbrella).length, broadleaf.filter((t) => (t.asset ?? "").startsWith("kapok")).length);
    const fillers = jungleFillers();
    // (Fillers close only what the crowns leave open. WORLD-ART 2c (2ced94b2) wrote "> 100" against the old, sparser
    // jungle; WORLD-LAYOUT's 67781bf5 (tall, layered: kapoks 30 m+, canopy crowns 18–25 m, cover 87 %) merged in 081e7b94
    // and the grown band (31274bef) put crowns over 98 % of it, so 31 fillers close the rest. The rule is the closed
    // roof, checked below, not a count: some holes are filled, and nothing stands in a crown's shade.)
    assert.ok(fillers.length > 10, `${fillers.length} fillers`);
    const gaps = wildJungle().gaps;
    const underCrown = (x: number, z: number) => crowns.some((c) => Math.hypot(x - c.x, z - c.z) < c.rx * 0.85 + 1.5);
    for (const f of fillers) {
        assert.ok(f.y - f.foot >= 10 && f.y - f.foot <= 14);
        for (const g of gaps) assert.ok(Math.hypot(f.x - g.x, f.z - g.z) >= g.r + 4);
        assert.ok(!underCrown(f.x, f.z), `a filler at ${f.x.toFixed(1)}, ${f.z.toFixed(1)} under a crown`);
    }
    // The roof is closed: of the jungle band's ground (a 4 m lattice) off the gaps and water, 99 % lies under a crown or a
    // filler (99.2 % measured; the crowns alone 98 %, so the fillers count).
    const {sampleWildGround} = await import("@/ark-scene/islands/wild/ground");
    const {habitatBandOf} = await import("@/ark-scene/islands/wild/habitat");
    const trees = jungleTrees();
    const x0 = Math.min(...trees.map((t) => t.x));
    const x1 = Math.max(...trees.map((t) => t.x));
    const z0 = Math.min(...trees.map((t) => t.z));
    const z1 = Math.max(...trees.map((t) => t.z));
    let eligible = 0;
    let closed = 0;
    for (let x = x0; x <= x1; x += 4) {
        for (let z = z0; z <= z1; z += 4) {
            const ground = sampleWildGround(x, z);
            if (habitatBandOf(ground, x, z) !== "jungle" || ground.height < 0.6 || ground.fresh > 0.2 || ground.riverHit.d < ground.riverHit.width + 3) continue;
            if (gaps.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + 4)) continue;
            eligible++;
            if (underCrown(x, z) || fillers.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + 1.5)) closed++;
        }
    }
    assert.ok(eligible > 2000, `${eligible} lattice points in the jungle`);
    assert.ok(closed / eligible >= 0.99, `the roof closed over ${((100 * closed) / eligible).toFixed(1)} % of the jungle`);
    assert.ok(jungleFeet().filter((f) => f.buttress).length > 50);
});
