/**
 * Lane SURFACES (coordinator 70 for the owner, 12-04): a wild zebra walked 0.62 m into a slumped termite mound. The
 * mound's circle was its site's foot, smaller than the mound as drawn (its skirt, a spire's buttresses), and the wild
 * walkers' paths are planned round the circles (`behaviour-nav.ts`). Now each circle is the mound's drawn body's reach
 * over a shin's height above the ground (`collide/mound-reach.ts`, all but its scattered clods), and a wild walker's way
 * past one keeps out of it.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {Matrix4, Vector3} from "three";
import {worldSampler} from "@/ark-scene/world-sampler";
import {scheduleWorld} from "@/ark-scene/behaviour-schedule";
import {savannaMounds} from "@/ark-scene/mounds";
import {moundMesh} from "@/ark-scene/mound-shapes";
import {moundMatrix} from "@/ark-scene/props/mound-batch";
import {MOUND_REACH_SHARE, MOUND_SHIN} from "@/ark-scene/collide/mound-reach";
import {drawnGround} from "@/ark-scene/rock-assets";

test("a mound's circle covers it as drawn, and a wild walker's way across goes round it", () => {
    const world = scheduleWorld(worldSampler());
    const nav = world.nav;
    const solid = nav.colliders!;
    assert.ok(solid);
    const mounds = savannaMounds();
    const m4 = new Matrix4();
    const v = new Vector3();
    let routed = 0;
    let outside = 0;
    let samples = 0;
    mounds.forEach((m, k) => {
        const c = solid.list.find((q) => q.id === `mound:${k}`);
        assert.ok(c && c.shape === "circle", `mound ${k}'s circle`);
        // Its body as drawn (all but the scattered clods) over a shin's height lies inside the circle.
        const p = moundMesh(m.form, m.variant, 1).positions;
        moundMatrix(m, m4);
        let standing = 0;
        let inside = 0;
        for (let i = 0; i < p.length; i += 3) {
            v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m4);
            if (v.y <= drawnGround(v.x, v.z) + MOUND_SHIN) continue;
            standing++;
            if (Math.hypot(v.x - m.x, v.z - m.z) <= c.r + 1e-6) inside++;
        }
        assert.ok(inside >= standing * MOUND_REACH_SHARE - 1, `mound ${k} (${m.form}): ${inside}/${standing} inside its circle`);
        // A way straight across it, west to east: planned round it.
        const a = {x: m.x - c.r - 2.5, z: m.z};
        const b = {x: m.x + c.r + 2.5, z: m.z};
        if (!nav.fits(a.x, a.z, 0.3) || !nav.fits(b.x, b.z, 0.3)) return;
        const path = nav.path(a, b, "walk", 0.5, 900, undefined, 0.3);
        if (path.length < 2) return;
        routed++;
        for (let i = 1; i < path.length; i++) {
            const d = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
            for (let s = 0; s <= Math.ceil(d / 0.1); s++) {
                const f = d ? s / Math.ceil(d / 0.1) : 0;
                const x = path[i - 1].x + (path[i].x - path[i - 1].x) * f;
                const z = path[i - 1].z + (path[i].z - path[i - 1].z) * f;
                samples++;
                if (Math.hypot(x - m.x, z - m.z) >= c.r - 0.05) outside++;
            }
        }
    });
    assert.ok(routed >= mounds.length / 2, `${routed} of ${mounds.length} routed`);
    assert.equal(outside, samples, `every step of the ways outside the mounds: ${outside}/${samples}`);
});
