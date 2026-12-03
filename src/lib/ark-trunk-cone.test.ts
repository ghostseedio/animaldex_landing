/**
 * Lane SURFACES (coordinator 70, 2026-12-03, "the tapered trunk collider"): a tree's trunk collider is its trunk as
 * drawn, its axis from its foot, its lean and its taper (`tree-climb.ts` placedTrunk), on the page (`collide/colliders.ts`)
 * and on the server (`ark-control/solids.ts`), one shape for both: a body meets it where its own height span reaches it.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {colliderAt, colliderDistance, ColliderSet, type CircleCollider} from "@/ark-scene/collide/colliders";
import {SolidIndex, solidDistance, solidsFromColliders, type ColliderLike} from "@/ark-control/solids";
import {townColliderList} from "@/ark-scene/islands/town/colliders";
import {townTrees} from "@/ark-scene/islands/town/trees";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {placedTrunk} from "@/ark-scene/tree-climb";

// A trunk 0.3 m across its foot at y 1, leaning 0.2 m a metre toward +x, thinning 3 cm a metre.
const trunk: CircleCollider = {shape: "circle", kind: "trunk", id: "trunk:t", cx: 0, cz: 0, r: 0.3, reach: 2, y0: 0.8, y1: 7, gap: 0, cone: {y: 1, lx: 0.2, lz: 0, taper: -0.03}};

test("a leaning, tapering trunk is met where a body's height span reaches it, the same on the page and the server", () => {
    const [solid] = solidsFromColliders([trunk as unknown as ColliderLike]);
    assert.deepEqual(solid.shape === "circle" && solid.cone, trunk.cone);
    // At its foot (no span): the foot's circle.
    assert.ok(Math.abs(colliderDistance(trunk, 1, 0) - 0.7) < 1e-9);
    // A body 2 m tall standing at x 1: the trunk leans toward it, 0.4 m over at 2 m up, 0.24 m round there.
    const span = {lo: 1, hi: 3};
    const page = colliderDistance(trunk, 1, 0, span);
    const server = solidDistance(solid, 1, 0, 1, 2);
    assert.ok(Math.abs(page - (1 - 0.4 - 0.24)) < 2e-3, `page ${page}`);
    assert.ok(Math.abs(server - page) < 2e-3, `server ${server} vs page ${page}`);
    // On the far side it leans away: the foot is nearest.
    assert.ok(Math.abs(colliderDistance(trunk, -1, 0, span) - 0.7) < 2e-3);
    // The index finds it out where it leans, and its slice at a height is the drawn one.
    assert.ok(new SolidIndex([solid]).hit(0.8, 0, 1, {radius: 0.2, height: 2}));
    assert.ok(new ColliderSet([trunk], "t").blocked(0.8, 0, 0.2, -Infinity, Infinity, span));
    const at = colliderAt(trunk, 3) as CircleCollider;
    assert.ok(Math.abs(at.cx - 0.4) < 1e-9 && Math.abs(at.r - 0.24) < 1e-9);
});

test("the town's street trees' colliders are their drawn trunks", () => {
    const plan = townPlan();
    const list = townColliderList([], {x: 0, z: 0}).filter((c) => c.kind === "trunk") as CircleCollider[];
    let n = 0;
    for (const t of townTrees(plan)) {
        if (t.low) continue;
        const drawn = placedTrunk(t.asset, {root: {x: t.x, y: t.y, z: t.z}, rotation: t.rotation, scale: t.scale});
        if (!drawn) continue;
        const c = list.find((k) => k.cone && Math.hypot(k.cx - drawn.x, k.cz - drawn.z) < 1e-6);
        assert.ok(c, `${t.id}: a collider at its drawn trunk's foot`);
        for (const h of [0.2, 1, 2]) {
            const a = (h * 2.4) % (Math.PI * 2);
            const r = drawn.r0 + drawn.taper * h;
            const bark = {x: drawn.x + drawn.lx * h + Math.cos(a) * r, z: drawn.z + drawn.lz * h + Math.sin(a) * r};
            const d = colliderDistance(c, bark.x, bark.z, {lo: drawn.y + h, hi: drawn.y + h + 0.01});
            assert.ok(Math.abs(d) < 0.02, `${t.id}: the bark ${h} m up is ${(d * 100).toFixed(1)} cm off the collider`);
        }
        n++;
    }
    assert.ok(n > 100, `${n} street trees`);
});
