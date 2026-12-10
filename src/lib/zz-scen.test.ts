import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {buildScenery} from "@/ark-scene/islands/town/render/scenery";
test("scen", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = (await import("@/ark-scene/islands/town/areas")).launchEnclosures();
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 22);
    const sc: any = buildScenery();
    // Bucket the solid triangles (2 m).
    const B = 2; const buckets = new Map<string, number[][]>();
    let tri = 0;
    sc.chunks.forEach((c: any) => { const p = c.solid.pos; for (let i = 0; i + 8 < p.length; i += 9) { tri++; const xs = [p[i], p[i + 3], p[i + 6]], zs = [p[i + 2], p[i + 5], p[i + 8]]; for (let a = Math.floor(Math.min(...xs) / B); a <= Math.floor(Math.max(...xs) / B); a++) for (let b = Math.floor(Math.min(...zs) / B); b <= Math.floor(Math.max(...zs) / B); b++) { const k = `${a},${b}`; let l = buckets.get(k); if (!l) buckets.set(k, (l = [])); l.push([p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], p[i + 6], p[i + 7], p[i + 8]]); } } });
    console.log("solid tris", tri, Object.keys(sc.chunks.values().next().value));
    const topAt = (x: number, z: number) => { let best = -Infinity; for (const q of buckets.get(`${Math.floor(x / B)},${Math.floor(z / B)}`) ?? []) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = q; const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue; const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v; if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue; best = Math.max(best, u * ay + v * by + w * cy); } return best; };
    if (process.env.PT) { const [px, pz] = process.env.PT.split(",").map(Number); let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let n = 0;
        // the connected blob of solid triangles round the point: triangles within 3 m whose top is over the walkers' ground + 0.3
        for (const [k, list] of buckets) for (const q of list) { const cx = (q[0] + q[3] + q[6]) / 3, cz = (q[2] + q[5] + q[8]) / 3; if (Math.hypot(cx - px, cz - pz) > 3) continue; n++; for (let v = 0; v < 9; v += 3) { lo = lo.map((m, i) => Math.min(m, q[v + i])); hi = hi.map((m, i) => Math.max(m, q[v + i])); } }
        for (const q of t.solids.near(px, pz, 4)) console.log("near solid", q.id, q.shape, q.x?.toFixed(2), q.z?.toFixed(2), q.y0.toFixed(2), q.y1.toFixed(2));
        for (let x = px - 3; x <= px + 3; x += 0.5) { let row = ""; for (let z = pz - 3; z <= pz + 3; z += 0.5) { const top = topAt(x, z); const g = t.height(x, z); const sol = (t.solids.touching(x, z, g, {radius: 0.05, height: 1.5}) as any[]).length > 0; row += !Number.isFinite(top) || top <= g + 0.05 ? "." : sol ? "S" : "#"; } console.log(x.toFixed(1).padStart(6), row); }
        console.log(`PT ${px},${pz}: ${n} tris; bounds x ${lo[0].toFixed(2)}..${hi[0].toFixed(2)} y ${lo[1].toFixed(2)}..${hi[1].toFixed(2)} z ${lo[2].toFixed(2)}..${hi[2].toFixed(2)}; ground ${t.height(px, pz).toFixed(2)}`); return; }
    if (process.env.XS) { const [z0, xa, xb] = process.env.XS.split(",").map(Number); for (let x = xa; x <= xb; x += 0.5) { const cell = t.cell(x, z0); console.log(`x ${x.toFixed(1)} ground ${t.height(x, z0).toFixed(2)} drawnTop ${topAt(x, z0).toFixed(2)} depth ${cell?.depth?.toFixed(2)} flags ${cell?.flags} deck ${cell?.deck}`); } return; }
    const d = JSON.parse(readFileSync("/Users/lennybeadle/AnimalDex-work/surfaces/probe/sweep/town-dec4-sweep.json", "utf8"));
    const cases = d.cases.filter((c: any) => c.what === "drawn-no-collider" && c.label.includes("chunk-batches"));
    let real = 0, onIt = 0, under = 0, pts = 0; const reals: string[] = [];
    for (const c of cases) {
        const X = c.x - 898, Z = c.z + 372; let r = 0, o = 0, u = 0, n = 0, worst = 0;
        for (let dx = -4; dx <= 4; dx += 0.5) for (let dz = -4; dz <= 4; dz += 0.5) {
            const x = X + dx, z = Z + dz; const top = topAt(x, z); if (!Number.isFinite(top)) continue;
            const cell = t.cell(x, z); if (!cell) continue;
            const g = cell.flags & 128 && cell.deck !== undefined ? Math.max(t.height(x, z), cell.deck) : t.height(x, z);
            n++;
            if (top <= g + 0.05) { u++; continue; }       // drawn at or under the walkers' ground
            const solid = (t.solids.touching(x, z, g, {radius: 0.05, height: Math.min(top - g, 2)}) as any[]).length > 0 || (cell.flags & 2);
            if (solid) { o++; continue; }
            if (cell.depth > 0) { o++; continue; }          // water: a wall face beside a swimmer is the water's edge
            r++; worst = Math.max(worst, top - g);
        }
        pts += n; real += r; onIt += o; under += u;
        if (r) reals.push(`${c.x},${c.z} (${X.toFixed(1)},${Z.toFixed(1)}) area ${c.area}: real ${r * 0.25} m2, worst ${worst.toFixed(2)} m over the walkers' ground`);
    }
    console.log(`cases ${cases.length}; points with drawn solid ${pts}: at/under walkers' ground ${under}, solid/blocked/water ${onIt}, REAL gaps ${real} (${real * 0.25} m2)`);
    console.log(reals.join("\n"));
});
