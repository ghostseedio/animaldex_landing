/**
 * PERF audit 12-04 (`collide/colliders.ts`): `near` keeps each collider once by a stamp (it was `out.includes`), and a
 * sweep's clearance asks the cells again only when its point's cells change. The same lists, in the same order, and the
 * same sweeps to the bit as before, on crowded fields (a town's fences, walls and posts) and on the world's own set.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {bodyMeets, colliderDistance, ColliderSet, colliderSetFor, spansCollider, type Collider} from "@/ark-scene/collide/colliders";

const CELL = 4;
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

/** The set as it was: its cells, `near` keeping each once with `includes`, `clearance` and `sweep` over it. */
function before(list: readonly Collider[]) {
    const cells = new Map<number, Collider[]>();
    for (const c of list) {
        for (let i = Math.floor((c.cx - c.reach) / CELL); i <= Math.floor((c.cx + c.reach) / CELL); i++) {
            for (let j = Math.floor((c.cz - c.reach) / CELL); j <= Math.floor((c.cz + c.reach) / CELL); j++) {
                const at = cells.get(key(i, j));
                if (at) at.push(c);
                else cells.set(key(i, j), [c]);
            }
        }
    }
    const near = (x: number, z: number, r: number): Collider[] => {
        const out: Collider[] = [];
        const i0 = Math.floor((x - r) / CELL);
        const i1 = Math.floor((x + r) / CELL);
        const j0 = Math.floor((z - r) / CELL);
        const j1 = Math.floor((z + r) / CELL);
        if (i0 === i1 && j0 === j1) {
            for (const c of cells.get(key(i0, j0)) ?? []) out.push(c);
            return out;
        }
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const c of cells.get(key(i, j)) ?? []) if (!out.includes(c)) out.push(c);
        return out;
    };
    const clearance = (x: number, z: number, radius: number, cap: number) => {
        let best = cap;
        for (const c of near(x, z, cap)) {
            if (!bodyMeets(c, radius) || !spansCollider(c, -Infinity, Infinity)) continue;
            const d = colliderDistance(c, x, z);
            if (d < best) best = d;
        }
        return best;
    };
    const sweep = (ax: number, az: number, bx: number, bz: number, radius: number, slack = 0.01) => {
        const length = Math.hypot(bx - ax, bz - az);
        const need = radius - slack;
        let s = 0;
        for (let guard = 0; guard < 4000; guard++) {
            const t = length > 0 ? s / length : 1;
            const free = clearance(ax + (bx - ax) * t, az + (bz - az) * t, radius, radius + 2) - need;
            if (free < 0) return Math.max(t, 0);
            if (s >= length) return 1;
            s = Math.min(s + Math.max(free, 0.02), length);
        }
        return 1;
    };
    return {near, sweep};
}

function seeded(seed: number) {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function crowded(random: () => number, n: number): Collider[] {
    const out: Collider[] = [];
    for (let i = 0; i < n; i++) {
        const cx = (random() * 2 - 1) * 40;
        const cz = (random() * 2 - 1) * 40;
        const kind = random();
        if (kind < 0.4) {
            const a = random() * 6.28;
            const half = 0.5 + random() * 4;
            out.push({shape: "segment", kind: "fence", id: `f${i}`, y0: 0, y1: 1, cx, cz, reach: half + 0.05, gap: random() < 0.3 ? 0.06 : 0, ax: cx - Math.cos(a) * half, az: cz - Math.sin(a) * half, bx: cx + Math.cos(a) * half, bz: cz + Math.sin(a) * half, r: 0.05});
        } else if (kind < 0.7) {
            const r = 0.1 + random() * 2;
            out.push({shape: "circle", kind: "rock", id: `r${i}`, y0: 0, y1: 2, cx, cz, reach: r, gap: 0, r});
        } else {
            const a = random() * 6.28;
            const hx = 0.5 + random() * 3;
            const hz = 0.5 + random() * 3;
            out.push({shape: "box", kind: "building", id: `b${i}`, y0: 0, y1: 4, cx, cz, reach: Math.hypot(hx, hz), gap: 0, cos: Math.cos(a), sin: Math.sin(a), hx0: -hx, hx1: hx, hz0: -hz, hz1: hz});
        }
    }
    return out;
}

test("near: the same colliders in the same order as with includes, crowded and sparse, one cell and many", () => {
    const random = seeded(1204);
    for (const n of [5, 120, 900]) {
        const list = crowded(random, n);
        const set = new ColliderSet(list, "t");
        const old = before(list);
        for (let q = 0; q < 1500; q++) {
            const x = (random() * 2 - 1) * 50;
            const z = (random() * 2 - 1) * 50;
            const r = random() < 0.3 ? random() * 0.5 : random() * 14;
            assert.deepEqual(set.near(x, z, r).map((c) => c.id), old.near(x, z, r).map((c) => c.id), `n ${n}, query ${q}`);
        }
    }
});

test("sweep: every run's answer the same to the bit as before, crowded fields and the world's own set", () => {
    const random = seeded(412);
    const fields: Array<{list: readonly Collider[]; set: ColliderSet; span: number}> = [];
    for (const n of [60, 700]) {
        const list = crowded(random, n);
        fields.push({list, set: new ColliderSet(list, "t"), span: 45});
    }
    const world = colliderSetFor(null);
    fields.push({list: world.list, set: world, span: 300});
    for (const {list, set, span} of fields) {
        const old = before(list);
        let blocked = 0;
        for (let q = 0; q < 1200; q++) {
            const ax = (random() * 2 - 1) * span;
            const az = (random() * 2 - 1) * span;
            const length = random() < 0.5 ? random() * 6 : random() * 40;
            const a = random() * 6.28;
            const bx = ax + Math.cos(a) * length;
            const bz = az + Math.sin(a) * length;
            const radius = [0.02, 0.05, 0.2, 0.6][q % 4];
            const t = set.sweep(ax, az, bx, bz, radius);
            assert.equal(t, old.sweep(ax, az, bx, bz, radius), `run ${q} of a field of ${list.length}`);
            // (Interleaved with other asks of the set, as the nav and the collisions ask it between a search's runs.)
            if (q % 3 === 0) set.blocked(bx, bz, radius);
            if (t < 1) blocked++;
        }
        assert.ok(blocked > (set === world ? 15 : 100), `${blocked} runs blocked: the test proves something`);
    }
});
