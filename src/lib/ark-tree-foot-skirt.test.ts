import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4, Quaternion, Vector3} from "three";
import {footSkirt, SKIRT_BAND} from "@/ark-scene/tree-foot-skirt";
import {flareOutline} from "@/ark-control/trunk-flare";

// LOOK 12-06 (coordinator 70, from SURFACES bccdbd5ca): a buttressed tree's drawn foot reaches the ground down a slope
// (the node build's tree port takes its lowest band down to this plane).
const placed = (asset: string, rot: number, k: number, y: number) => {
    const m = new Matrix4().compose(new Vector3(10, y, 20), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rot), new Vector3(k, k, k));
    return {flare: {asset, x: 10, y, z: 20, rot, k}, m};
};
/** The skirt's ground under a model point, in the world (m). */
const skirtAt = (s: number[], m: Matrix4, k: number, lx: number, lz: number) => {
    const w = new Vector3(lx, 0, lz).applyMatrix4(m);
    return {x: w.x, z: w.z, y: m.elements[13] + k * (s[0] * lx + s[1] * lz + s[2])};
};

test("on a slope the skirt's ground follows it (turned and scaled), tucked just under it, everywhere under the foot", () => {
    for (const [asset, rot, k] of [["kapok-a", 0.9, 1], ["emergent-b", 2.4, 1.3], ["mangrove-a", -1.1, 0.8]] as const) {
        const ground = (x: number, z: number) => 5 - 0.45 * (z - 20) + 0.2 * (x - 10);
        const {flare, m} = placed(asset, rot, k, ground(10, 20) - 0.15);
        const s = footSkirt(flare, m.elements, ground)!;
        assert.ok(s, asset);
        assert.ok(Math.abs(s[3] * k - SKIRT_BAND) < 1e-9);
        for (const [lx, lz] of [[0, 0], [3, 0], [0, 3], [-2.5, 1.5], [1.5, -3]]) {
            const at = skirtAt(s, m, k, lx, lz);
            const below = ground(at.x, at.z) - at.y;
            assert.ok(below > 0.02 && below < 0.08, `${asset} (${lx}, ${lz}): ${below}`);
        }
    }
});

test("never above uneven ground anywhere it was sampled; nothing on flat ground", () => {
    const bumpy = (x: number, z: number) => 3 - 0.3 * (x - 10) + 0.35 * Math.sin(x * 1.7) * Math.cos(z * 1.3);
    const {flare, m} = placed("kapok-b", 0.4, 1, bumpy(10, 20) - 0.15);
    const s = footSkirt(flare, m.elements, bumpy)!;
    const inverse = m.clone().invert();
    for (const p of flareOutline(flare)) {
        const local = new Vector3(p.x, m.elements[13], p.z).applyMatrix4(inverse);
        const at = skirtAt(s, m, 1, local.x, local.z);
        assert.ok(at.y <= bumpy(p.x, p.z) + 1e-6, `${at.y} over ${bumpy(p.x, p.z)}`);
    }
    const flat = placed("kapok-a", 0.9, 1, 4.85);
    assert.equal(footSkirt(flat.flare, flat.m.elements, () => 5), null);
    const oak = placed("oak-a", 0, 1, 0);
    assert.equal(footSkirt(oak.flare, oak.m.elements, (x) => -x), null);
});
