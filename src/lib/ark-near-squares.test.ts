/**
 * PERF audit 12-05: `NearSquares.any` (map/near-squares.ts) answers as the full scan it replaced in the placement's
 * spreads, on a lattice like theirs (2.5 m cells, so points lie exactly a gap apart) and on scattered points, negative
 * coordinates and square edges included.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {NearSquares} from "@/ark-scene/map/near-squares";

test("near squares: the same answers as scanning every point added", () => {
    let seed = 7;
    const next = () => {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        return seed / 4294967296;
    };
    const asked: Array<{x: number; z: number}> = [];
    for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) asked.push({x: i * 2.5, z: j * 2.5});
    for (let k = 0; k < 4000; k++) asked.push({x: (next() - 0.5) * 220, z: (next() - 0.5) * 220});
    for (const gap of [6, 4, 2.5, 0.5]) {
        const squares = new NearSquares<{x: number; z: number}>(6);
        const added: Array<{x: number; z: number}> = [];
        for (const p of asked) {
            const near = (q: {x: number; z: number}) => Math.abs(q.x - p.x) < gap && Math.abs(q.z - p.z) < gap && Math.hypot(q.x - p.x, q.z - p.z) < gap;
            const full = added.some(near);
            assert.equal(squares.any(p.x, p.z, gap, near), full, `gap ${gap} at ${p.x},${p.z}`);
            if (!full) {
                added.push(p);
                squares.add(p);
            }
        }
        assert.ok(added.length > 100);
    }
    assert.throws(() => new NearSquares(4).any(0, 0, 6, () => false));
});
