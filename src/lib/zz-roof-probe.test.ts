import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, roofTopOf, standingCell} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
const q = (xs: number[], p: number) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
test("roofs", async () => {
    const source = await openIsland("town", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 21);
    const climbTop = (source.sampler as unknown as {climbTop: (x: number, z: number) => number | null}).climbTop;
    const by: Record<string, number[]> = {ridge: [], mid: [], eaves: []};
    let none = 0, n = 0;
    for (const b of townPlan().buildings) {
        if (b.roof !== "gable" && b.roof !== "hip") continue;
        const {x, z, w, d, rot} = b.at;
        const c = Math.cos(rot), s = Math.sin(rot);
        // Across the short side (the ridge runs along the long one): from the middle out to the eave.
        const alongX = w >= d;
        const half = (alongX ? d : w) / 2;
        for (const [name, f] of [["ridge", 0], ["mid", 0.5], ["eaves", 0.9]] as const) {
            for (const sgn of [-1, 1]) {
                for (const lpos of [-0.25, 0, 0.25]) {
                    const lx = alongX ? lpos * w : sgn * f * half;
                    const lz = alongX ? sgn * f * half : lpos * d;
                    // (Box frame as `geom.ts` inBox: local = rotate by rot.)
                    const px = x + lx * c - lz * s, pz = z + lx * s + lz * c;
                    const drawn = climbTop(px, pz);
                    const cell = t.cell(px, pz);
                    if (drawn === null || !cell) continue;
                    n++;
                    const roof = roofTopOf(t, cell);
                    if (roof === null) { none++; continue; }
                    const st = standingCell(t, px, pz, "ground", roof);
                    by[name].push(Math.abs(st.ground - drawn));
                }
            }
        }
    }
    console.log("points", n, "no roof to stand on", none);
    // A sparrow told to land over each pitched roof's mid-slope, facing up it.
    const a = abilitiesOf("house-sparrow");
    const feet: number[] = [], pitchErr: number[] = [];
    let tried = 0, landed = 0;
    for (const b of townPlan().buildings) {
        if (b.roof !== "gable" && b.roof !== "hip") continue;
        const {x, z, w, d, rot} = b.at;
        const c = Math.cos(rot), s = Math.sin(rot);
        const alongX = w >= d;
        const half = (alongX ? d : w) / 2;
        const lx = alongX ? 0.1 * w : 0.5 * half, lz = alongX ? 0.5 * half : 0.1 * d;
        const px = x + lx * c - lz * s, pz = z + lx * s + lz * c;
        const drawn = climbTop(px, pz);
        if (drawn === null) continue;
        tried++;
        // Facing up the slope (toward the ridge: the box's middle line).
        const mx = x + (alongX ? lx : 0) * c - (alongX ? 0 : lz) * s, mz = z + (alongX ? lx : 0) * s + (alongX ? 0 : lz) * c;
        const yaw = Math.atan2(mx - px, mz - pz);
        const ctx = {a, facts: {id: "00000000-0000-4000-8000-00000000b001", slug: "house-sparrow", zone: "farm_garden" as const, area: null, enclosure: null}, terrain: t, sig: null};
        let st = startMover({x: px, y: drawn + 0.6, z: pz, yaw, mode: "air"} as never, ctx);
        for (let i = 0; i < 90; i++) st = stepMover(st, {...NO_INPUT, land: i === 0, vertical: -1}, 1 / 60, ctx);
        if (st.mode !== "ground") continue;
        landed++;
        const top = climbTop(st.x, st.z);
        if (top === null) continue;
        feet.push(Math.abs(st.y - top));
        const e = 0.1, fx = Math.sin(st.yaw) * e, fz = Math.cos(st.yaw) * e;
        const up = climbTop(st.x + fx, st.z + fz), dn = climbTop(st.x - fx, st.z - fz);
        if (up !== null && dn !== null) pitchErr.push(Math.abs(Math.atan2(up - dn, 2 * e) - st.pitch) * 180 / Math.PI);
    }
    console.log("sparrow landings", landed, "of", tried, "feet |y - drawn| median", Math.round(q(feet, 0.5) * 100), "cm p95", Math.round(q(feet, 0.95) * 100), "cm; pitch error median", q(pitchErr, 0.5)?.toFixed(1), "deg p95", q(pitchErr, 0.95)?.toFixed(1));
    for (const [k, v] of Object.entries(by)) console.log(k, "n", v.length, "median", Math.round(q(v, 0.5) * 100), "cm p95", Math.round(q(v, 0.95) * 100), "cm");
});
