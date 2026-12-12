// node --test scripts/lib/camera-director.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {createDirector, directorRing, offView} from "./camera-director.mjs";

const base = {target: {x: 0, y: 0, z: 0}, distance: 4, polar: 1.2, azimuth: 0};

test("ring: cost-ordered, no plan view, polar clamped", () => {
    const r = directorRing();
    assert.ok(r.length > 50);
    for (let k = 1; k < r.length; k++) assert.ok(r[k].cost >= r[k - 1].cost);
    assert.ok(!r.some((o) => o.daz === 0 && o.dpol === 0 && o.ds === 1));
    assert.equal(offView({...base, polar: 0.4}, {daz: 0, dpol: -0.45, ds: 1}).polar, 0.3);
});

test("a wall on the plan's view at frame 0: cut to the first clear view at once", async () => {
    const d = createDirector();
    // (blocked when the azimuth is within 0.5 rad of the plan's)
    const test = async (views) => views.map((v) => ({blocked: Math.abs(v.azimuth) < 0.5, what: "wall"}));
    const v = await d.frame(0, base, test);
    assert.ok(Math.abs(v.azimuth) >= 0.5);
    assert.deepEqual(d.cuts, []);  // (frame 0 is a start, not a cut)
});

test("hidden mid-shot: cuts only after two hidden tests, then back to the plan once it is clear twice", async () => {
    const d = createDirector({every: 3, back: 45});
    let wall = false;
    const test = async (views) => views.map((v) => ({blocked: wall && Math.abs(v.azimuth) < 0.5, what: "wall"}));
    for (let i = 0; i < 30; i++) await d.frame(i, base, test);
    assert.deepEqual(d.cuts, []);
    wall = true;
    await d.frame(30, base, test);
    assert.deepEqual(d.cuts, []);  // (one hidden test: no cut yet)
    const v = await d.frame(33, base, test);
    assert.deepEqual(d.cuts, [33]);
    assert.ok(Math.abs(v.azimuth) >= 0.5);
    wall = false;
    for (let i = 34; i <= 90; i++) await d.frame(i, base, test);
    assert.equal(d.cuts.length, 2);
    assert.equal(d.label(), "");
});

test("nothing clear anywhere: holds the view, no cut", async () => {
    const d = createDirector();
    const v = await d.frame(0, base, async (views) => views.map(() => ({blocked: true})));
    assert.equal(v.azimuth, 0);
    assert.deepEqual(d.cuts, []);
});

test("a flickering obstruction: cuts held at least `hold` frames apart", async () => {
    const d = createDirector({hold: 30});
    // (whatever view is in use is hidden for 6 frames every 18: trunks passing)
    let i = 0;
    const flick = async (views) => views.map((v, k) => ({blocked: k === 0 && i % 18 < 6, what: "trunk"}));
    for (i = 0; i < 300; i++) await d.frame(i, base, flick);
    for (let k = 1; k < d.cuts.length; k++) assert.ok(d.cuts[k] - d.cuts[k - 1] >= 30, `cuts ${d.cuts}`);
});
