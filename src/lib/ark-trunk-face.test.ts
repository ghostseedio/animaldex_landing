import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import type {Collider} from "@/ark-scene/collide/colliders";
import {worldColliders} from "@/ark-scene/collide/index";
import {trunkAxisAt, trunkFace, trunkGap} from "@/ark-scene/control/trunk-face";

/**
 * A steered climber on a trunk is drawn on the bark as the trunk is drawn, leaning and tapering (coordinator 70 for the
 * owner, 2026-12-05: "squirrels and every climber crawl down trunks PARALLEL TO THE FLOOR; orient along the trunk, belly
 * to the bark, the trunk's axis including its lean"). The scene read the trunk at its foot, upright: on the v3 wild
 * island's 1,757 drawn trunks (513 leaning over 3 degrees), a squirrel-sized body on the bark (its middle 0.11 m out)
 * was past its reach of that stand-in at 3,204 of 178,880 places up them (drawn level), and stood upright beside a
 * leaning trunk at 14,176. Now: 0 missed, its body along the axis.
 */

type Circle = Extract<Collider, {shape: "circle"}>;
const REACH = Math.max(0.45 * 0.5, 0.1) + 0.2;
/** A body's middle out from the bark (m): a squirrel's half-width and the descent's gap (`crown-descent.ts` barkAt). */
const OUT = 0.08 + 0.03;

function leaning(lx: number, lz: number, taper = -0.02): Circle {
    return {shape: "circle", kind: "trunk", id: "trunk:t", cx: 10, cz: -4, r: 0.35, reach: 2, y0: 2, y1: 16, gap: 0, cone: {y: 2.2, lx, lz, taper}} as Circle;
}

const onBark = (c: Circle, y: number, a: number) => {
    const t = trunkAxisAt(c, y);
    return {x: t.x + Math.cos(a) * (t.r + OUT), z: t.z + Math.sin(a) * (t.r + OUT)};
};

test("on a leaning trunk the bark is found at the body's height, the body along the leaning axis, its belly to the bark", () => {
    const c = leaning(0.14, -0.06);
    const y = 8;
    const t = trunkAxisAt(c, y);
    for (let k = 0; k < 8; k++) {
        const p = onBark(c, y, (k / 8) * Math.PI * 2);
        assert.ok(Math.abs(trunkGap(c, p.x, y, p.z) - OUT) < 1e-9, "its gap to the bark is its own");
        const down = trunkFace(c, p.x, y, p.z, true)!;
        // Along the trunk, head down; the normal square to it, out from the axis.
        assert.ok(down.tx * t.ax + down.ty * t.ay + down.tz * t.az < -0.9999, "down the axis");
        assert.ok(Math.abs(down.nx * t.ax + down.ny * t.ay + down.nz * t.az) < 1e-9, "the normal square to the axis");
        assert.ok(down.nx * (p.x - t.x) + down.nz * (p.z - t.z) > 0, "out from the axis, toward the body");
        // On the bark at its height, a skin out.
        assert.ok(Math.abs(Math.hypot(down.x - t.x, down.z - t.z) - (t.r + 0.01)) < 1e-9, "on the bark");
        const up = trunkFace(c, p.x, y, p.z, false)!;
        assert.ok(up.ty > 0.98, "up the axis, near upright");
    }
    // (The foot's upright stand-in: past the reach on the side it leans to, so the body was drawn level.)
    const far = onBark(c, y, Math.atan2(-0.06, 0.14));
    assert.ok(Math.hypot(far.x - c.cx, far.z - c.cz) - c.r > REACH, "the foot's reading misses it");
});

test("an upright trunk with no drawn cone: the old frame (upright, the foot's radius)", () => {
    const c = {shape: "circle", kind: "trunk", id: "trunk:u", cx: 0, cz: 0, r: 0.3, reach: 0.3, y0: 0, y1: 8, gap: 0} as Circle;
    const f = trunkFace(c, 0.4, 3, 0, true)!;
    assert.deepEqual([f.x, f.nx, f.ny, f.nz, f.tx, f.ty, f.tz].map((v) => +v.toFixed(6)), [0.31, 1, 0, 0, 0, -1, 0]);
    assert.equal(trunkFace(c, 0, 3, 0, true), null, "on the axis itself: no side");
});

test("every drawn wild trunk: a squirrel on its bark anywhere up it is within reach of the bark as drawn", () => {
    const trunks = worldColliders().list.filter((c): c is Circle => c.kind === "trunk" && c.shape === "circle");
    assert.ok(trunks.length > 1000, `${trunks.length} trunks`);
    let poses = 0;
    let missed = 0;
    for (const c of trunks) {
        for (let h = 1; h <= Math.min(c.y1 - c.y0, 10); h += 1) {
            for (let k = 0; k < 4; k++) {
                const y = c.y0 + h;
                const p = onBark(c, y, (k / 4) * Math.PI * 2 + 0.3);
                poses++;
                if (trunkGap(c, p.x, y, p.z) > REACH) missed++;
            }
        }
    }
    assert.equal(missed, 0, `${missed} of ${poses} places up a trunk past the bark's reach`);
});
