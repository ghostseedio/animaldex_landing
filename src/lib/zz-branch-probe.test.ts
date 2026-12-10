import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {PracticeRoom} from "@/ark-practice/room";
import {canopyPointsOf} from "@/ark-practice/canopy-points";
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
test("branches", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 20);
    const canopy = process.env.OFF ? null : (x: number, z: number, r: number) => canopyPointsOf(source.sampler as never, x, z, r);
    const trunks = (source.solids as any[]).filter((s) => s.kind === "trunk" && s.shape === "circle" && s.y1 - t.height(s.x, s.z) > 4);
    let seed = 11; const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    // Birds onto branch tops.
    for (const slug of ["house-sparrow", "european-robin", "common-wood-pigeon"]) {
        const a = abilitiesOf(slug); if (!a.canFly) { console.log("no", slug); continue; }
        let runs = 0, perched = 0, onTarget = 0; const off: number[] = [];
        for (let k = 0; k < 400 && runs < 30; k++) {
            const tr = trunks[Math.floor(rand() * trunks.length)];
            const pts = canopyPointsOf(source.sampler as never, tr.x, tr.z, 4).filter((p) => p.tag === "branch" && p.ny > 0.6);
            if (!pts.length) continue;
            const p = pts[Math.floor(rand() * pts.length)];
            runs++;
            const th = rand() * Math.PI * 2;
            const room = new PracticeRoom({animal: {id: "b", slug, zone: t.cell(p.x, p.z)!.zone, area: null}, start: {x: p.x + Math.sin(th) * 1.5, z: p.z + Math.cos(th) * 1.5, y: p.y + 1.2, yaw: th + Math.PI}, terrain: t, now: 0, colliders: null, canopy} as never);
            let now = 0; let f = room.step(NO_INPUT, 1 / 60, now);
            for (let i = 0; i < 60 * 8; i++) {
                const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz) || 1;
                f = room.step({...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: d > 0.05 ? Math.min(1, d) : 0, flap: true, vertical: d < 0.4 ? -1 : (p.y + 0.6 - f.y), land: d < 0.4}, 1 / 60, (now += 1000 / 60));
                if (f.surface && f.mode === "climb") break;
            }
            if (!(f.surface && f.mode === "climb") && process.env.WHY) { const c = t.cell(p.x, p.z)!; console.log(`  miss ${slug}: branch y ${(p.y - t.height(p.x,p.z)).toFixed(2)} m up, bird at ${(f.y - p.y).toFixed(2)} over it, ${Math.hypot(f.x-p.x,f.z-p.z).toFixed(2)} across, cell floor ${((c.floor ?? -99) - t.height(p.x,p.z)).toFixed(2)} canopy ${(c.canopy! - t.height(p.x,p.z)).toFixed(2)} mode ${f.mode} blocked ${(room as any).mover.blocked} solids ${JSON.stringify(t.solids!.near(f.x, f.z, 1).filter((o: any) => o.y1 > f.y - 1 && o.y0 < f.y + 1).map((o: any) => o.kind + ':' + o.id.slice(0, 30) + ' y0 ' + (o.y0 - p.y).toFixed(1) + ' y1 ' + (o.y1 - p.y).toFixed(1) + ' d ' + (require('@/ark-control/solids').solidDistance(o, f.x, f.z)).toFixed(2)))}`); }
            if (f.surface && f.mode === "climb") {
                perched++;
                // Feet off the drawn place it perched on: the nearest drawn branch/leaf place's surface.
                const near = canopyPointsOf(source.sampler as never, f.x, f.z, 0.5);
                let d = Infinity; for (const c of near) { const n = Math.hypot(c.nx, c.ny, c.nz) || 1; const along = ((f.x - c.x) * c.nx + (f.y - c.y) * c.ny + (f.z - c.z) * c.nz) / n; const lat = Math.sqrt(Math.max(0, (f.x - c.x) ** 2 + (f.y - c.y) ** 2 + (f.z - c.z) ** 2 - along * along)); if (lat <= c.r + 1e-3) d = Math.min(d, Math.abs(along)); }
                off.push(d);
                if (Math.hypot(f.x - p.x, f.z - p.z) < 0.4) onTarget++;
            }
        }
        console.log(`${slug}: ${runs} descents onto a drawn branch top, perched ${perched} (on the aimed branch ${onTarget}); feet off the drawn place median ${(q(off, 0.5) * 100).toFixed(1)} cm p95 ${(q(off, 0.95) * 100).toFixed(1)} cm`);
    }
    // Climbers: up a trunk into the crown, onto a branch, along it.
    for (const slug of ["red-squirrel", "pine-marten"]) {
        const a = abilitiesOf(slug);
        let runs = 0, took = 0, along = 0, fell = 0; const heights: number[] = [];
        for (let k = 0; k < 400 && runs < 25; k++) {
            const tr = trunks[Math.floor(rand() * trunks.length)];
            const th = rand() * Math.PI * 2;
            const sx = tr.x + Math.sin(th) * (tr.r + a.radius + 0.03), sz = tr.z + Math.cos(th) * (tr.r + a.radius + 0.03);
            const room = new PracticeRoom({animal: {id: "c", slug, zone: t.cell(sx, sz)!.zone, area: null}, start: {x: sx, z: sz, yaw: th + Math.PI}, terrain: t, now: 0, colliders: null, canopy} as never);
            let now = 0; let f = room.step(NO_INPUT, 1 / 60, now);
            f = room.step({...NO_INPUT, climb: true}, 1 / 60, (now += 1000 / 60));
            if (f.mode !== "climb") continue;
            runs++;
            const g = t.height(sx, sz);
            let got = false;
            for (let i = 0; i < 60 * 40; i++) {
                f = room.step({...NO_INPUT, dirX: -Math.sin(th), dirZ: -Math.cos(th), amount: 1, vertical: 1}, 1 / 60, (now += 1000 / 60));
                if ((room as any).canopy) { got = true; break; }
            }
            if (!got) continue;
            took++; heights.push(f.y - g);
            const startXZ = {x: f.x, z: f.z};
            let held = true;
            for (let i = 0; i < 60 * 4; i++) { f = room.step({...NO_INPUT, dirX: Math.sin(th), dirZ: Math.cos(th), amount: 1}, 1 / 60, (now += 1000 / 60)); if (!(room as any).canopy) { held = false; break; } }
            if (!held) fell++; else if (Math.hypot(f.x - startXZ.x, f.z - startXZ.z) > 0.2) along++;
        }
        console.log(`${slug}: ${runs} trunk climbs, took a branch ${took} (at ${q(heights, 0.5).toFixed(1)} m median), then walked out along it ${along}, let go/fell ${fell}`);
    }
});
