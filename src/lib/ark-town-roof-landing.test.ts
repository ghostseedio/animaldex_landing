import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell, type CellSource} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {cellAllows} from "@/ark-control/rules";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {RoofIndex, roofMeshesOf} from "@/ark-control/roofs";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townPlan, type Building} from "@/ark-scene/islands/town/plan";
import {buildingSolid} from "@/ark-scene/islands/town/roof-perch";

/**
 * A bird lands on any drawn roof at the drawn height (lane SURFACES, the owner 2026-12-03: "some roofs, like angled
 * ones, have bad collision; a pigeon can't land on them, or on the slope it's in mid air, like where 2 sloped roofs
 * meet. Check all roofs properly"). Every town building's roof, every shape (gable, hip, lean-to, flat; slopes, ridges,
 * hips, valleys, eaves, chimneys and towers), against the very triangles the town draws (`roof-perch.ts` buildingSolid):
 * the walkers' terrain (`roofs.ts` RoofIndex, `terrain.ts` withRoof and standingCell) stands a landed pigeon on them, on
 * the server and in practice alike. Before: 10.2 % of 321,808 roof points refused a landing (36 % of the eaves'
 * overhang, 43 % of the rims), and a landed bird stood up to 22 cm off a slope and 21 cm off a valley.
 */

const OPEN = launchEnclosures();
let server: LazyTerrain;
let source: CellSource;
const plan = townPlan().buildings;
const solids = new Map<string, number[]>();
const pigeon = abilitiesOf("domestic-pigeon");
const facts = {id: "a", slug: "domestic-pigeon", zone: "farm_garden" as const, area: null, enclosure: null};

before(async () => {
    source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    server = new LazyTerrain(source, 1 << 21);
});

const solidOf = (b: Building) => {
    let s = solids.get(b.id);
    if (!s) solids.set(b.id, (s = buildingSolid(b)));
    return s;
};

/** The highest drawn surface over a point (any building's; not an upright face), float64 from the drawing itself. */
function drawnTop(x: number, z: number): number | null {
    let best: number | null = null;
    for (const b of plan) {
        if (Math.hypot(b.at.x - x, b.at.z - z) > Math.hypot(b.at.w, b.at.d) / 2 + 3) continue;
        const p = solidOf(b);
        for (let i = 0; i + 8 < p.length; i += 9) {
            const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
            if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue;
            const ux = bx - ax, uy = p[i + 4] - p[i + 1], uz = bz - az, vx = cx - ax, vy = p[i + 7] - p[i + 1], vz = cz - az;
            const ny = uz * vx - ux * vz;
            if (Math.abs(ny) < 0.1 * Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx)) continue;
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
            const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
            const w = 1 - u - v;
            if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
            const y = u * p[i + 1] + v * p[i + 4] + w * p[i + 7];
            if (best === null || y > best) best = y;
        }
    }
    return best;
}

/** Points over each building's footprint and overhang (0.5 m apart, off the drawing's own lines), on a roof. */
function roofPoints(b: Building, step = 0.5): Array<{x: number; z: number; y: number}> {
    const out: Array<{x: number; z: number; y: number}> = [];
    const {x: bx, z: bz, w, d, rot} = b.at;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let lx = -w / 2 - 0.9 + 0.0371; lx <= w / 2 + 0.9; lx += step) {
        for (let lz = -d / 2 - 0.9 + 0.0613; lz <= d / 2 + 0.9; lz += step) {
            const x = bx + lx * c - lz * s;
            const z = bz + lx * s + lz * c;
            const y = drawnTop(x, z);
            if (y !== null && y >= server.height(x, z) + 1) out.push({x, z, y});
        }
    }
    return out;
}

test("every drawn roof point takes a landed pigeon at its drawn height (slopes, ridges, hips, valleys, eaves, chimneys)", () => {
    let points = 0;
    let refused = 0;
    let off = 0;
    const kinds = new Set<string>();
    for (const b of plan) {
        for (const p of roofPoints(b)) {
            points++;
            kinds.add(b.roof);
            const st = standingCell(server, p.x, p.z, "ground", p.y);
            const ok = Boolean(st.cell?.onRoof) && cellAllows(pigeon, facts, "ground", st.cell, p.y, st.ground).ok;
            if (!ok) refused++;
            else if (Math.abs(st.ground - p.y) > 0.005) off++;
        }
    }
    assert.ok(points > 70_000, `roof points: ${points}`);
    assert.deepEqual(Array.from(kinds).sort(), ["flat", "gable", "hip", "lean", "none"]);
    // (A handful on a rim's knife edge, where the drawing's float64 and the stored float32 differ by a hair.)
    assert.ok(refused <= points * 2e-4, `refused a landing: ${refused} of ${points}`);
    assert.ok(off <= points * 2e-4, `stood off the drawn roof by more than 5 mm: ${off} of ${points}`);
});

test("the atlas's stored roofs read back to the bit; practice's town stands a bird where the server does", async () => {
    const live = source.roofs!;
    const back = new RoofIndex(live.outlines, null, roofMeshesOf(live.stored()));
    const centre = {x: 686.4, z: -284.3};
    const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
    const practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, OPEN, centre));
    let checked = 0;
    for (const b of plan.filter((_, k) => k % 7 === 0)) {
        for (const p of roofPoints(b, 0.9)) {
            assert.equal(back.top(p.x, p.z), live.top(p.x, p.z), `stored at ${p.x},${p.z}`);
            const here = standingCell(server, p.x, p.z, "ground", p.y);
            const there = standingCell(practice, p.x + centre.x, p.z + centre.z, "ground", p.y);
            assert.equal(Boolean(there.cell?.onRoof), Boolean(here.cell?.onRoof), `practice on the roof at ${p.x},${p.z}`);
            if (here.cell?.onRoof) assert.ok(Math.abs(there.ground - here.ground) < 1e-9, `practice's roof at ${p.x},${p.z}: ${there.ground} vs ${here.ground}`);
            checked++;
        }
    }
    assert.ok(checked > 1000, `points checked: ${checked}`);
});

test("a pigeon told to land over a valley and over a hip comes down onto the drawn roof there, never corrected", () => {
    // (A valley: lower than its neighbours across it; a hip or ridge: higher. Found on the drawn roofs themselves.)
    const find = (want: "valley" | "ridge") => {
        for (const b of plan) {
            if (b.roof !== "gable" && b.roof !== "hip") continue;
            for (const p of roofPoints(b, 0.5)) {
                const e = 0.15;
                const hs = [[e, 0], [-e, 0], [0, e], [0, -e]].map(([dx, dz]) => drawnTop(p.x + dx, p.z + dz) ?? -Infinity);
                if (Math.max(...hs) - p.y > 0.2 || p.y - Math.min(...hs) > 0.2) continue;
                const lower = (a: number, b2: number) => a < p.y - 0.005 && b2 < p.y - 0.005;
                const higher = (a: number, b2: number) => a > p.y + 0.005 && b2 > p.y + 0.005;
                const hit = want === "ridge" ? lower(hs[0], hs[1]) || lower(hs[2], hs[3]) : higher(hs[0], hs[1]) || higher(hs[2], hs[3]);
                if (hit) return {...p, b: b.id};
            }
        }
        throw new Error(`no ${want} found`);
    };
    for (const want of ["valley", "ridge"] as const) {
        const p = find(want);
        const c = {a: pigeon, facts, terrain: server, sig: null, smooth: true};
        let s = startMover({x: p.x, y: p.y + 3, z: p.z, yaw: 0, mode: "air"}, c);
        const m = newMotion({x: p.x, y: p.y + 3, z: p.z, yaw: 0, pitch: 0, roll: 0, mode: "air", clip: "flap", speed: 0}, 1_000_000);
        const rejected: string[] = [];
        for (let i = 1; i <= 480; i++) {
            s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, c);
            if (i % 6) continue;
            const now = 1_000_000 + Math.round((i / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
            if (v.kind === "reject") rejected.push(`${v.reason} y ${s.y.toFixed(2)}`);
        }
        const top = drawnTop(s.x, s.z);
        assert.equal(String(s.mode), "ground", `${want} on ${p.b}: landed`);
        assert.ok(top !== null && Math.abs(s.y - top) < 0.005, `${want} on ${p.b}: on the drawn roof (y ${s.y.toFixed(3)}, drawn ${top?.toFixed(3)})`);
        assert.deepEqual(rejected, [], `${want} on ${p.b}: never corrected`);
    }
});
