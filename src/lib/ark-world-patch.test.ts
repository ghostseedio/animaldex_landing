import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import test from "node:test";
import {alignArkPatch, arkPatch, arkPatchAround, arkPatchSet, arkPatchView, outsideArkPatch, setArkPatch, unpatched, validArkPatch} from "@/ark-scene/world-patch";

/**
 * REPLAY-FAST (the order replay page's patch, `src/ark-scene/world-patch.ts`): only that page sets one, and inside it
 * the scenery is the whole island's (the live Ark's) item for item: the trees, shrubs and rocks (the reserves' ranges
 * chosen over the whole island), the forest floor, the grass a tier draws (its prefix of the whole list), the mounds.
 */

test("world patch: none by default, a square only when valid, lifted by `unpatched` and put back", () => {
    assert.equal(arkPatch(), null, "no page but the replay's sets one");
    assert.equal(outsideArkPatch(1e6, 1e6), false);
    assert.equal(validArkPatch({x0: 0, z0: 0, x1: 0.5, z1: 10}), null, "an empty square is none");
    assert.equal(validArkPatch({x0: 0, z0: 0, x1: Number.NaN, z1: 10}), null);
    setArkPatch({x0: -10, z0: -20, x1: 10, z1: 20});
    try {
        assert.equal(outsideArkPatch(0, 0), false);
        assert.equal(outsideArkPatch(11, 0), true);
        assert.equal(outsideArkPatch(0, -21), true);
        assert.deepEqual(arkPatchView(), arkPatch(), "no view given: the whole patch");
        assert.equal(unpatched(() => arkPatch()), null, "lifted while a whole-island choice is made");
        assert.deepEqual(unpatched(() => arkPatchSet()), {x0: -10, z0: -20, x1: 10, z1: 20}, "but still set (the grid's tiles)");
        assert.deepEqual(arkPatch(), {x0: -10, z0: -20, x1: 10, z1: 20}, "and put back after it");
        assert.throws(() => unpatched(() => {
            throw new Error("x");
        }));
        assert.ok(arkPatch(), "put back after a throw too");
    } finally {
        setArkPatch(null);
    }
    assert.equal(arkPatch(), null);
    assert.equal(arkPatchView(), null);
    setArkPatch({x0: -100, z0: -100, x1: 100, z1: 100}, {x0: -5, z0: -5, x1: 5, z1: 5});
    assert.deepEqual(arkPatchView(), {x0: -5, z0: -5, x1: 5, z1: 5}, "what the frame can show");
    setArkPatch(null, {x0: -5, z0: -5, x1: 5, z1: 5});
    assert.equal(arkPatchView(), null, "no view without a patch");
});

test("world patch: round the replay's animals, grown out to whole scenery chunks", () => {
    assert.equal(arkPatchAround([], 60), null);
    assert.deepEqual(arkPatchAround([{x: 0, z: 0}, {x: 10, z: -5}], 60), {x0: -60, z0: -65, x1: 70, z1: 60});
    const size = 52.8;
    const aligned = alignArkPatch({x0: -60, z0: -65, x1: 70, z1: 60}, size);
    assert.deepEqual(aligned, {x0: -2 * size, z0: -2 * size, x1: 2 * size, z1: 2 * size});
    for (const v of [aligned.x0, aligned.z0, aligned.x1, aligned.z1]) assert.ok(Math.abs(v / size - Math.round(v / size)) < 1e-9, "on a chunk's edge");
});

test("world patch: inside it (less 20 m) the scenery is the whole island's, item for item (grassland, jungle)", {timeout: 600_000}, () => {
    const zones = ["grassland", "rainforest"];
    const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "scripts/ark-world-patch-dump.mts", ...args], {encoding: "utf8", maxBuffer: 1 << 28})) as Record<string, {lists: Record<string, string[]>}>;
    const whole = run("whole", zones.join(","));
    for (const zone of zones) {
        const patch = run("patch", zone)[zone];
        let items = 0;
        for (const [name, list] of Object.entries(whole[zone].lists)) {
            assert.deepEqual(patch.lists[name], list, `${zone}: ${name} inside the patch`);
            items += list.length;
        }
        assert.ok(items > 500, `${zone}: a real comparison (${items} items)`);
    }
});
