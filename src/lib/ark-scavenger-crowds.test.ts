/**
 * SCAVENGER CROWDS (AnimalDex `scavenger_crowds`, app DECISIONS 650; ANIMATIONS for coordinator 70): a carrion meal's
 * `encounter.crowd` (how many feed at the carcass with it) is read strictly, and each in the crowd feeds on its own side
 * of the carcass, facing it, at the carcass's edge.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {decodeArkMealEncounter} from "@/lib/ark-life";
import {carrionVisit, GOLDEN_ANGLE} from "@/ark-scene/carcass";

const base = {predator: {x: 30, z: 0}, prey: {x: 0, z: 0, r: 1}};

test("the record's crowd: 2 to 12, an integer; anything else is no crowd", () => {
    assert.equal(decodeArkMealEncounter({...base, crowd: 5})?.crowd, 5);
    for (const bad of [1, 13, 2.5, "3", null, -2]) assert.equal(decodeArkMealEncounter({...base, crowd: bad})?.crowd, undefined, String(bad));
    assert.equal(decodeArkMealEncounter(base)?.crowd, undefined);
});

test("a crowd round the carcass: each at its edge facing it, no two on one side; the first (or one alone) on the side it came in on", () => {
    const visit = (place?: number) => carrionVisit({id: "v", flies: true, length: 0.7, walk: 1, from: {x: 30, z: 0, base: 0}, spot: {x: 0, z: 0, base: 0}, carcassLength: 1.6, feedSeconds: 60, ground: () => 0, place});
    const alone = visit();
    assert.deepEqual(visit(1).at, alone.at, "place 1 is as alone");
    assert.ok(alone.at.x > 0, "on the side it came in on");
    const stop = 1.6 * 0.5 + 0.7 * 0.45;
    const sides: number[] = [];
    for (let place = 1; place <= 12; place++) {
        const v = visit(place);
        assert.ok(Math.abs(Math.hypot(v.at.x, v.at.z) - stop) < 1e-9, `place ${place} at the edge`);
        // (Facing the carcass: its heading from where it feeds points at the spot.)
        assert.ok(Math.abs(Math.sin(v.at.yaw) * stop + v.at.x) < 1e-9 && Math.abs(Math.cos(v.at.yaw) * stop + v.at.z) < 1e-9, `place ${place} faces it`);
        sides.push(Math.atan2(v.at.x, v.at.z));
    }
    for (let i = 0; i < sides.length; i++) {
        for (let j = 0; j < i; j++) {
            const gap = Math.abs(Math.atan2(Math.sin(sides[i] - sides[j]), Math.cos(sides[i] - sides[j])));
            assert.ok(gap > 0.15, `places ${j + 1} and ${i + 1}: ${gap.toFixed(3)} rad apart`);
        }
    }
    assert.ok(GOLDEN_ANGLE > 2.39 && GOLDEN_ANGLE < 2.4);
});
