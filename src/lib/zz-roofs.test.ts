// Probe (never commit): every town building's drawn roof vs what the control stands a landed bird on.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell, CELL} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {cellAllows} from "@/ark-control/rules";
import {abilitiesOf} from "@/ark-control/species";
const STEP = Number(process.env.STEP ?? 0.25);
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
test("roofs", async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const OPEN = launchEnclosures();
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const src: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const server = new LazyTerrain(src, 1 << 22);
    let t: any = server; let cx = 0, cz = 0;
    if (process.env.PRACTICE) {
        const {CentredTerrain, practiceTownPens} = await import("@/ark-practice/terrain");
        const {drawnSolidTerrain} = await import("@/ark-practice/room");
        const centre = {x: 686.4, z: -284.3}; cx = centre.x; cz = centre.z;
        const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
        const pens: any = await practiceTownPens(sampler, OPEN, centre);
        const base = new CentredTerrain("town", src.half, sampler, centre, pens);
        t = pens.colliders ? drawnSolidTerrain(base as never, pens.colliders) : base;
    }
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const pigeon = abilitiesOf("domestic-pigeon" as never) as any;
    const rows: Record<string, {gap: number[]; refused: number; n: number; bld: Set<string>; worst: any}> = {};
    const add = (k: string, ok: boolean, g: number, at: any) => { const r = (rows[k] ??= {gap: [], refused: 0, n: 0, bld: new Set(), worst: null}); r.n++; if (!ok) { r.refused++; r.bld.add(at.b); } else { r.gap.push(Math.abs(g)); if (!r.worst || Math.abs(g) > Math.abs(r.worst.g)) r.worst = {...at, g}; } };
    const only = process.env.ONLY;
    const dump: any[] = [];
    const solids = new Map<string, number[]>(); for (const b of townPlan().buildings) solids.set(b.id, buildingSolid(b));
    const triOf = (pos: number[]) => { const out: number[][] = []; for (let i = 0; i + 8 < pos.length; i += 9) {
            const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2];
            const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
            nx /= l; ny /= l; nz /= l; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } if (ny < 0.1) continue;
            out.push([pos[i], pos[i + 1], pos[i + 2], pos[i + 3], pos[i + 4], pos[i + 5], pos[i + 6], pos[i + 7], pos[i + 8], nx, ny, nz]); } return out; };
    const allTris = new Map<string, number[][]>(); for (const [id, pos] of solids) allTris.set(id, triOf(pos));
    const plan = townPlan().buildings;
    for (const b of plan) {
        if (only && !b.id.includes(only)) continue;
        const near = plan.filter((q) => Math.hypot(q.at.x - b.at.x, q.at.z - b.at.z) < Math.hypot(q.at.w, q.at.d) / 2 + Math.hypot(b.at.w, b.at.d) / 2 + 3);
        const tris: number[][] = near.flatMap((q) => allTris.get(q.id)!);
        const top = (x: number, z: number) => {
            let best: {y: number; ny: number} | null = null;
            for (const T of tris) {
                const [ax, ay, az, bx, by, bz, cx, cy, cz] = T;
                if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue;
                const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
                const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
                if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
                const y = u * ay + v * by + w * cy; if (!best || y > best.y) best = {y, ny: T[10]};
            }
            return best;
        };
        const {x: bx0, z: bz0, w, d, rot} = b.at; const c = Math.cos(rot), s = Math.sin(rot);
        for (let lx = -w / 2 - 0.9 + 0.0371; lx <= w / 2 + 0.9; lx += STEP) for (let lz = -d / 2 - 0.9 + 0.0613; lz <= d / 2 + 0.9; lz += STEP) {
            const x = bx0 + lx * c - lz * s, z = bz0 + lx * s + lz * c;
            const dr = top(x, z); if (!dr) continue;
            const ground = server.height(x, z); if (dr.y < ground + 1) continue; // not a roof (a step, a porch)
            // Its kind: flat, slope, ridge/hip (the top higher than both sides), valley (lower), step (a chimney's or tower's side).
            const e = 0.15; const hs: number[] = [];
            for (const [ex, ez] of [[e, 0], [-e, 0], [0, e], [0, -e]]) { const h = top(x + ex, z + ez); hs.push(h ? h.y : -Infinity); }
            const lo = Math.min(...hs), hi = Math.max(...hs);
            let kind = dr.ny > 0.985 ? "flat" : "slope";
            if (hi - dr.y > 0.25 || dr.y - lo > 0.25) kind = "step edge (chimney, tower, wall)";
            else if ((hs[0] < dr.y - 0.005 && hs[1] < dr.y - 0.005) || (hs[2] < dr.y - 0.005 && hs[3] < dr.y - 0.005)) kind = "ridge/hip";
            else if ((hs[0] > dr.y + 0.005 && hs[1] > dr.y + 0.005) || (hs[2] > dr.y + 0.005 && hs[3] > dr.y + 0.005)) kind = "valley";
            const inside = Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2;
            if (!inside && kind !== "step edge (chimney, tower, wall)") kind = "eave overhang";
            // The control: a pigeon landed there at the drawn height.
            const st = standingCell(t as never, x + cx, z + cz, "ground", dr.y);
            const ok = Boolean(st.cell?.onRoof) && Math.abs(st.ground - dr.y) < 1 && cellAllows(pigeon, {enclosure: null, area: null, pen: null} as never, "ground", st.cell as never, dr.y, st.ground).ok;
            const at = {b: b.id, roof: b.roof, x, z, y: dr.y};
            add(`${b.roof} | ${kind}`, ok, st.ground - dr.y, at); add(`ALL | ${kind}`, ok, st.ground - dr.y, at); add("ALL", ok, st.ground - dr.y, at);
            if (process.env.DUMP) dump.push({...at, kind, ok, g: +(st.ground - dr.y).toFixed(3), roofFlag: Boolean((t.cell(x + cx, z + cz)?.flags ?? 0) & CELL.ROOF), rtop: src.roofs.top(x, z), blocked: Boolean((st.cell?.flags ?? 0) & CELL.BLOCKED), onRoof: Boolean(st.cell?.onRoof)});
        }
    }
    console.log("kind | points | refused | refused bldgs | landed |gap| p95 cm | max cm | worst at");
    for (const [k, r] of Object.entries(rows).sort()) console.log(`${k} | ${r.n} | ${r.refused} (${(100 * r.refused / r.n).toFixed(1)}%) | ${r.bld.size} | p95 ${(100 * q(r.gap, 0.95)).toFixed(1)} | max ${(100 * q(r.gap, 1)).toFixed(1)} | ${r.worst ? `${r.worst.b} ${r.worst.x},${r.worst.z}` : ""}`);
    if (process.env.DUMP) (await import("node:fs")).writeFileSync(process.env.DUMP, JSON.stringify(dump));
});
