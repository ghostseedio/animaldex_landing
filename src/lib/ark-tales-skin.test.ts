/**
 * TALKING ANIMALS (lane C34-TALES, round 3): the film-only skin clean-up (`tales-skin.ts`) softens a smeared, banded
 * patch (one strong direction) and leaves an isotropic pattern (a leopard's spots, fur noise) alone.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {flattenSmears} from "@/ark-scene/tales-skin";

const W = 96;

function image(fill: (x: number, y: number) => number): Uint8ClampedArray {
    const px = new Uint8ClampedArray(W * W * 4);
    for (let y = 0; y < W; y++)
        for (let x = 0; x < W; x++) {
            const v = fill(x, y);
            px.set([v, v * 0.8, v * 0.6, 255], (y * W + x) * 4);
        }
    return px;
}

/** The spread of the red channel across the middle of the image (its contrast). */
function spread(px: Uint8ClampedArray): number {
    let lo = 255;
    let hi = 0;
    for (let y = 24; y < 72; y++)
        for (let x = 24; x < 72; x++) {
            const v = px[(y * W + x) * 4];
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
        }
    return hi - lo;
}

test("a banded smear is flattened", () => {
    const px = image((_x, y) => 120 + 70 * Math.sign(Math.sin(y * 0.9)));
    const before = spread(px);
    const touched = flattenSmears(px, W, W);
    assert.ok(touched > 0.5, `most of a banded image is a smear (${touched})`);
    assert.ok(spread(px) < before * 0.35, `bands softened: ${before} -> ${spread(px)}`);
});

test("isotropic spots are left alone", () => {
    const px = image((x, y) => (((x % 16) - 8) ** 2 + ((y % 16) - 8) ** 2 < 20 ? 40 : 190));
    const before = spread(px);
    const touched = flattenSmears(px, W, W);
    assert.ok(touched < 0.15, `spots are not a smear (${touched})`);
    assert.ok(spread(px) > before * 0.8, `spots keep their contrast: ${before} -> ${spread(px)}`);
});

test("alpha is never touched", () => {
    const px = image((_x, y) => 120 + 70 * Math.sign(Math.sin(y * 0.9)));
    for (let i = 3; i < px.length; i += 4) px[i] = 77;
    flattenSmears(px, W, W);
    for (let i = 3; i < px.length; i += 4) assert.equal(px[i], 77);
});
