/**
 * NIGHT-5 (2026-12-23, /ark's long frames while the view moves): a wedged body's ring search (`collide/resolve.ts`
 * pushOut) works out once what it could meet, then measures each place against that alone (`clearRound`). The same answer
 * to the bit as asking `deepest` at every place, on crowded fields and on the world's own set (its flared trunks too),
 * with and without a pen, on the ground and with something it stands on; and far less work.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {setNoHamlet} from "@/ark-scene/no-hamlet";
import {setArkWorld} from "@/ark-scene/world";
import {ColliderSet, colliderSetFor, type Collider} from "@/ark-scene/collide/colliders";
import {bodyClear, inKeep, intoKeep, keepBoxOf, keepGrow, pushOut, type KeepBox, type ResolveBody, type ResolvePose} from "@/ark-scene/collide/resolve";

function seeded(seed: number) {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function crowded(random: () => number, n: number, span: number): Collider[] {
    const out: Collider[] = [];
    for (let i = 0; i < n; i++) {
        const cx = (random() * 2 - 1) * span;
        const cz = (random() * 2 - 1) * span;
        const kind = random();
        const base = {y0: random() * 0.5, y1: 1 + random() * 3, cx, cz, gap: random() < 0.2 ? 0.16 : 0, ...(random() < 0.1 ? {soft: true} : {})};
        const a = random() * 6.28;
        if (kind < 0.4) {
            const half = 0.5 + random() * 4;
            out.push({...base, shape: "segment", kind: "fence", id: `f${i}`, reach: half + 0.05, ax: cx - Math.cos(a) * half, az: cz - Math.sin(a) * half, bx: cx + Math.cos(a) * half, bz: cz + Math.sin(a) * half, r: 0.05});
        } else if (kind < 0.7) {
            const r = 0.1 + random() * 2;
            out.push({...base, shape: "circle", kind: random() < 0.5 ? "trunk" : "rock", id: `r${i}`, reach: r, r});
        } else {
            const hx = 0.5 + random() * 3;
            const hz = 0.5 + random() * 3;
            out.push({...base, shape: "box", kind: "building", id: `b${i}`, reach: Math.hypot(hx, hz), cos: Math.cos(a), sin: Math.sin(a), hx0: -hx, hx1: hx, hz0: -hz, hz1: hz});
        }
    }
    return out;
}

/** The ring search as it was: `deepest` (through `bodyClear`) asked at every place. Only called on one the steps left stuck. */
function ringBefore(set: ColliderSet, body: ResolveBody, pose: ResolvePose, keep: KeepBox | null): {x: number; z: number} | null {
    const {x: sx, z: sz} = keep ? intoKeep(keep, pose.x, pose.z) : pose;
    const step = Math.max(body.radius * 0.5, 0.05);
    const most = Math.max(3, 2 * body.half + body.radius + 1);
    for (let ring = 1; ring * step <= most; ring++) {
        const d = ring * step;
        const n = Math.max(8, Math.ceil((Math.PI * 2 * d) / step));
        for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            const px = sx + Math.sin(a) * d;
            const pz = sz + Math.cos(a) * d;
            if (keep && !inKeep(keep, px, pz)) continue;
            if (bodyClear(set, body, pose, px, pz)) return {x: px, z: pz};
        }
    }
    return null;
}

test("a wedged body's way out is the same to the bit as asking everything at every place", () => {
    const random = seeded(1223);
    // (The live world: v3, its wild island without the hamlet.)
    setArkWorld("v3");
    setNoHamlet(true);
    const world = colliderSetFor(null);
    const fields: Array<{set: ColliderSet; at: () => {x: number; z: number; y: number}}> = [];
    for (const n of [150, 500]) fields.push({set: new ColliderSet(crowded(random, n, 20), "t"), at: () => ({x: (random() * 2 - 1) * 22, z: (random() * 2 - 1) * 22, y: random() * 1.5})});
    // (The world's own: beside its solid things, where bodies are wedged.)
    fields.push({set: world, at: () => {
        const c = world.list[Math.floor(random() * world.list.length)];
        return {x: c.cx + (random() * 2 - 1) * (c.reach + 0.5), z: c.cz + (random() * 2 - 1) * (c.reach + 0.5), y: c.y0 + 0.2};
    }});
    // (And beside its flared trunks alone, whose foot is measured another way.)
    const flared = world.list.filter((c) => c.shape === "circle" && c.cone?.flare);
    assert.ok(flared.length > 10);
    fields.push({set: world, at: () => {
        const c = flared[Math.floor(random() * flared.length)];
        return {x: c.cx + (random() * 2 - 1) * c.reach, z: c.cz + (random() * 2 - 1) * c.reach, y: c.y0 + 0.2};
    }});
    let searched = 0;
    let none = 0;
    for (const {set, at} of fields) {
        for (let q = 0; q < 500; q++) {
            const p = at();
            const radius = [0.05, 0.2, 0.45, 0.9][q % 4];
            const body: ResolveBody = {id: `b${q}`, radius, half: q % 3 === 0 ? 0 : radius * (1 + random() * 2.5), height: 0.2 + random() * 1.5};
            const near = set.near(p.x, p.z, 0.5);
            const attached = q % 5 === 0 && near.length ? [{x: near[0].cx, z: near[0].cz, r: 0.15, host: "none"}] : null;
            const pose: ResolvePose = {x: p.x, y: p.y, z: p.z, yaw: random() * 6.28, aloft: false, attached};
            const keep = q % 4 === 1 ? keepBoxOf({x: p.x + random() - 0.5, z: p.z + random() - 0.5, w: 3 + random() * 6, d: 3 + random() * 6, rot: random() * 3}, 0.6) : null;
            const got = pushOut(set, body, pose, keep);
            // Where the steps alone (or the pen's give) found the way out, no search ran.
            const old = ringBefore(set, body, pose, keep);
            const stuck = !bodyClear(set, body, pose, got.x, got.z);
            if (stuck) {
                assert.equal(old, null, `query ${q}: left stuck only where the search as it was finds nothing`);
                none++;
                continue;
            }
            const start = keep ? intoKeep(keep, pose.x, pose.z) : pose;
            const step = Math.max(radius * 0.5, 0.05);
            const ring = Math.hypot(got.x - start.x, got.z - start.z) / step;
            // The search's own answers lie on its rings: each must be the old search's.
            if (old && Math.abs(ring - Math.round(ring)) < 1e-9 && Math.round(ring) >= 1) {
                assert.deepEqual({x: got.x, z: got.z}, old, `query ${q}`);
                searched++;
            } else if (keep) assert.ok(inKeep(keep, got.x, got.z, keepGrow(keep, body, pose.yaw)), `query ${q}: inside its pen's give`);
        }
    }
    assert.ok(searched > 100, `${searched} searches compared: the test proves something`);
    assert.ok(none > 5, `${none} left where they were, as before`);
});

test("a wedged body's search asks the set for what is near it once, not at every place", () => {
    // A long body in a tight yard of posts: hundreds of places tried.
    const posts: Collider[] = [];
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) posts.push({shape: "circle", kind: "post", id: `p${i},${j}`, cx: i * 0.6, cz: j * 0.6, r: 0.1, reach: 0.1, y0: 0, y1: 2, gap: 0});
    const set = new ColliderSet(posts, "yard");
    let asked = 0;
    const near = set.near.bind(set);
    set.near = (...args) => {
        asked++;
        return near(...args);
    };
    pushOut(set, {id: "cow", radius: 0.4, half: 0.9, height: 1.4}, {x: 0.1, y: 0, z: 0.1, yaw: 0.7, aloft: false});
    assert.ok(asked < 100, `${asked} looks (it was over a thousand)`);
});
