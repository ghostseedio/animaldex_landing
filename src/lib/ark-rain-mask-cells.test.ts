/**
 * PERF 12-05 (mid phone, a pinned storm: a ~55 ms task every 2 s): the rain rings' water mask (`weather-fx.ts` buildMask)
 * keeps each cell's ground and own water for its centre, so the tide's steps (the sea's level alone) sample nothing
 * again. The mask is what it was: each cell `waterLevelAt(x, z, sea)` and wet where that stands 3 cm over the ground.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {Fog, type WebGLRenderer} from "three";
import {WeatherFx} from "@/ark-scene/weather-fx";
import {setIslandWater, waterLevelAt} from "@/ark-scene/water-level";
import {heightAt} from "@/ark-scene/world";

test("rain mask: from the kept cells, the same as sampled afresh, as the tide steps and the centre moves", () => {
    const fx = new WeatherFx("low", new Fog(0xffffff, 10, 400), {toneMappingExposure: 1} as WebGLRenderer) as unknown as {
        buildMask: (cx: number, cz: number, input: {seaLevel: number; groundAt?: (x: number, z: number) => number}) => void;
        maskData: Float32Array;
        maskAt: {built: number};
    };
    let samples = 0;
    const ground = (x: number, z: number) => {
        samples++;
        return heightAt(x, z);
    };
    // (Near the shore and a lake: wet and dry cells both; the box and cells as the module has them.)
    const centres: Array<[number, number]> = [[0, 0], [40, -25], [40, -25], [-60, 30]];
    const seas = [0, 0.12, -0.2, 0.31];
    let wetSeen = 0;
    let drySeen = 0;
    for (const [cx, cz] of centres) {
        for (const sea of seas) {
            fx.maskAt.built = -1e9;
            const before = samples;
            fx.buildMask(cx, cz, {seaLevel: sea, groundAt: ground});
            const fresh = samples - before;
            const cells = Math.sqrt(fx.maskData.length / 2);
            const box = fx.maskData;
            const origin = (fx as unknown as {ringMaterial: {uniforms: {maskOrigin: {value: {x: number; y: number}}}}}).ringMaterial.uniforms.maskOrigin.value;
            assert.equal(origin.x, cx);
            assert.equal(origin.y, cz);
            // (The cell size from the module: RING_BOX / MASK_CELLS, read back from where the first and second cells sit.)
            const ringBox = (fx as unknown as {ringMaterial: {uniforms: {boxSize: {value: number}}}}).ringMaterial.uniforms.boxSize.value;
            const cell = ringBox / cells;
            for (let j = 0; j < cells; j++) {
                for (let i = 0; i < cells; i++) {
                    const x = cx - ringBox / 2 + cell / 2 + i * cell;
                    const z = cz - ringBox / 2 + cell / 2 + j * cell;
                    const level = waterLevelAt(x, z, sea);
                    const wet = level - heightAt(x, z) >= 0.03;
                    const k = (j * cells + i) * 2;
                    assert.equal(box[k], wet ? 1 : 0, `wet ${x},${z} sea ${sea}`);
                    assert.equal(box[k + 1], Math.fround(level), `level ${x},${z} sea ${sea}`);
                    if (wet) wetSeen++;
                    else drySeen++;
                }
            }
            // (The ground sampled only for a new centre: never for the sea's level alone.)
            if (sea !== seas[0]) assert.equal(fresh, 0, "a tide step samples nothing");
        }
    }
    assert.ok(wetSeen > 100 && drySeen > 100, `${wetSeen} wet, ${drySeen} dry`);
    // (An island's water come or gone under a still centre: sampled afresh, and its water in the mask.)
    const [cx, cz] = centres[centres.length - 1];
    setIslandWater({level: () => 5, surface: () => 5});
    fx.maskAt.built = -1e9;
    let before = samples;
    fx.buildMask(cx, cz, {seaLevel: seas[0], groundAt: ground});
    assert.ok(samples > before, "a new island water: sampled again");
    assert.equal(fx.maskData[1], 5);
    // (The tide's next step: the mask is built only for a new centre or sea level, as before.)
    setIslandWater(null);
    fx.maskAt.built = -1e9;
    before = samples;
    fx.buildMask(cx, cz, {seaLevel: seas[1], groundAt: ground});
    assert.ok(samples > before, "its water gone: sampled again");
    assert.notEqual(fx.maskData[1], 5);
});
