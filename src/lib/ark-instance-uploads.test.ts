/**
 * Lane perf-ark-frame (2026-12-18): a species mesh's instance attributes are sent for the drawn instances only
 * (`streaming/bounds.ts` uploadDrawn, `index.ts` updateInstances), not their whole capacity every frame (~1 MB a frame).
 * The GPU's copy of every drawn instance must be what a whole upload left: checked here against three r170's upload
 * (a newer version sends the waiting ranges, or the whole array when none wait, then clears them), over random frames
 * of counts, writes inside and past the count, writers that flag the whole attribute themselves (`setVary`,
 * `setPlanar`, `beginPlanarFrame`'s clearing past this frame's count) and frames the mesh is held back from drawing.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {InstancedBufferAttribute} from "three";
import {uploadDrawn} from "@/ark-scene/streaming/bounds";

/** What WebGLAttributes keeps for an attribute: its buffer's contents and the version they are of. */
type Gpu = {data: Float32Array; version: number};

/** three r170's `WebGLAttributes.update` for an attribute drawn this frame (a new buffer the first time: the whole array). */
function draw(attribute: InstancedBufferAttribute, gpu: Gpu | null): Gpu {
    const array = attribute.array as Float32Array;
    if (!gpu) {
        // (createBuffer: bufferData of the whole array; ranges waiting are left as they are, as r170 does.)
        return {data: array.slice(), version: attribute.version};
    }
    if (gpu.version < attribute.version) {
        if (attribute.updateRanges.length === 0) gpu.data.set(array);
        else {
            for (const range of attribute.updateRanges) gpu.data.set(array.subarray(range.start, range.start + range.count), range.start);
            attribute.clearUpdateRanges();
        }
        gpu.version = attribute.version;
    }
    return gpu;
}

/** A deterministic random stream. */
function random(seed: number) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
        return s / 2 ** 32;
    };
}

test("drawn-only uploads leave every drawn instance on the GPU as the whole upload did", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const rand = random(seed);
        const capacity = 4 + Math.floor(rand() * 60);
        const itemSize = [2, 4, 16][Math.floor(rand() * 3)];
        // The same writes to both: `whole` flagged as the scene did before, `drawn` as it does now.
        const whole = new InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize);
        const drawn = new InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize);
        let gpuWhole: Gpu | null = null;
        let gpuDrawn: Gpu | null = null;
        let bytesWhole = 0;
        let bytesDrawn = 0;
        // Some attributes are flagged every drawn frame by the scene (matrix, arkInstance, ...); others only by their
        // own writers (arkVary, arkPlane): both kinds.
        const flaggedEveryFrame = rand() < 0.5;
        for (let frame = 0; frame < 600; frame++) {
            const count = rand() < 0.15 ? 0 : Math.floor(rand() * (capacity + 1));
            const write = (slot: number, value: number) => {
                for (let k = 0; k < itemSize; k++) {
                    (whole.array as Float32Array)[slot * itemSize + k] = value + k;
                    (drawn.array as Float32Array)[slot * itemSize + k] = value + k;
                }
            };
            // This frame's instances, some of them only (an attribute its writer skips: a plane under the threshold).
            let wrote = false;
            for (let slot = 0; slot < count; slot++) {
                if (flaggedEveryFrame || rand() < 0.4) {
                    write(slot, frame * 1000 + slot);
                    wrote = true;
                }
            }
            // A writer that clears past this frame's count and flags the whole attribute (`beginPlanarFrame`).
            if (rand() < 0.2) {
                const upTo = Math.floor(rand() * (capacity + 1));
                for (let slot = 0; slot < upTo; slot++) write(slot, 0);
                if (upTo) wrote = true;
            }
            if (wrote && !flaggedEveryFrame) {
                whole.needsUpdate = true;
                drawn.needsUpdate = true;
            }
            if (count) {
                if (flaggedEveryFrame) whole.needsUpdate = true;
                uploadDrawn(drawn, count);
            }
            // Drawn when it has instances and is not held back for its shader this frame.
            const held = rand() < 0.1;
            if (count && !held) {
                const versionWhole = gpuWhole?.version ?? -1;
                const versionDrawn = gpuDrawn?.version ?? -1;
                const rangesDrawn = drawn.updateRanges.map((r) => ({...r}));
                gpuWhole = draw(whole, gpuWhole);
                gpuDrawn = draw(drawn, gpuDrawn);
                if (gpuWhole.version !== versionWhole) bytesWhole += capacity * itemSize * 4;
                if (gpuDrawn.version !== versionDrawn) bytesDrawn += versionDrawn < 0 ? capacity * itemSize * 4 : rangesDrawn.reduce((s, r) => s + r.count * 4, 0) || capacity * itemSize * 4;
                const n = count * itemSize;
                assert.deepEqual(Array.from(gpuDrawn.data.subarray(0, n)), Array.from(gpuWhole.data.subarray(0, n)), `seed ${seed} frame ${frame}: the drawn instances differ`);
                assert.deepEqual(Array.from(gpuDrawn.data.subarray(0, n)), Array.from((drawn.array as Float32Array).subarray(0, n)), `seed ${seed} frame ${frame}: the GPU holds the array`);
            }
            assert.ok(drawn.updateRanges.length <= 4, "the waiting ranges never pile up");
        }
        if (flaggedEveryFrame) assert.ok(bytesDrawn < bytesWhole, `seed ${seed}: fewer bytes (${bytesDrawn} < ${bytesWhole})`);
    }
});

test("a range never runs past the array, however many instances are asked for", () => {
    const attribute = new InstancedBufferAttribute(new Float32Array(8 * 4), 4);
    uploadDrawn(attribute, 50);
    assert.deepEqual(attribute.updateRanges, [{start: 0, count: 32}]);
    uploadDrawn(attribute, 3);
    assert.deepEqual(attribute.updateRanges, [{start: 0, count: 32}], "a waiting range from 0 widened, never narrowed");
    assert.equal(attribute.version, 2, "flagged each time");
    const none = new InstancedBufferAttribute(new Float32Array(8 * 3), 3);
    uploadDrawn(none, 0);
    assert.deepEqual(none.updateRanges, [], "none drawn: no range (WebGL reads an empty one as 'to the end')");
    assert.equal(none.version, 0, "and nothing flagged");
});
