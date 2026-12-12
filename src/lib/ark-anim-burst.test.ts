// C34-ANIM round 4: the burst layer (dust at a trip, feathers at a stoop's strike) is seeded and replays the same.
import assert from "node:assert/strict";
import test from "node:test";

import {DUST_LIFE, FEATHER_LIFE, dustGrains, featherAt, grainAt, strikeFeathers, type Burst} from "../ark-scene/anim/burst";

const burst = (kind: Burst["kind"], seed: number, extra: Partial<Burst> = {}): Burst => ({kind, x: 10, y: 2, z: -4, size: 0.4, amount: 1, dx: 1, dz: 0, seed, at: 0, ...extra});

test("burst: the same seed gives the same grains and feathers; another seed differs", () => {
    assert.deepEqual(dustGrains(burst("dust", 3)), dustGrains(burst("dust", 3)));
    assert.notDeepEqual(dustGrains(burst("dust", 3)), dustGrains(burst("dust", 4)));
    assert.deepEqual(JSON.stringify(strikeFeathers(burst("feathers", 9))), JSON.stringify(strikeFeathers(burst("feathers", 9))));
    assert.ok(dustGrains(burst("dust", 3, {amount: 0.3})).length < dustGrains(burst("dust", 3)).length);
});

test("burst: dust starts near its point and is gone after its life", () => {
    const o = {x: 0, y: 0, z: 0, size: 0, alpha: 0};
    for (const g of dustGrains(burst("dust", 5))) {
        if (grainAt(g, g.delay, o)) assert.ok(Math.hypot(o.x - 10, o.z + 4) < 2, "a grain starts by the point");
        assert.equal(grainAt(g, DUST_LIFE + 5, o), false);
    }
});

test("burst: feathers thrown out, then fall, and are gone after their life", () => {
    const o = {x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, alpha: 0};
    const fs = strikeFeathers(burst("feathers", 9));
    assert.ok(fs.length > 0);
    let fell = 0;
    for (const f of fs) {
        assert.ok(featherAt(f, f.delay + 0.05, o));
        const early = o.y;
        if (featherAt(f, f.delay + Math.min(f.life - 0.1, 3), o) && o.y < early) fell++;
        assert.equal(featherAt(f, FEATHER_LIFE + 5, o), false);
    }
    assert.ok(fell > fs.length * 0.8, `most feathers fall (${fell}/${fs.length})`);
});
