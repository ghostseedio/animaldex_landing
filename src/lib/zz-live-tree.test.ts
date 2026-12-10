import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
test("live trees", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 20);
    console.log("trees in source", (source as any).trees?.list.length ?? 0);
    const world = ControlWorld.of({wild: {terrain: t}});
    let clock = 0;
    const trunks = (source.solids as any[]).filter((s) => s.kind === "trunk" && s.shape === "circle" && s.y1 - t.height(s.x, s.z) > 4);
    let seed = 5; const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const slug of ["house-sparrow", "common-wood-pigeon"]) {
        let runs = 0, perched = 0, hopped = 0, off = 0; let corr = 0;
        for (let k = 0; k < 400 && runs < 25; k++) {
            const tr = trunks[Math.floor(rand() * trunks.length)];
            const pts = t.trees!.near(tr.x, tr.z, 4).filter((p) => p.tag === "branch" && p.ny > 0.6);
            if (!pts.length) continue;
            const p = pts[Math.floor(rand() * pts.length)];
            runs++;
            const th = rand() * Math.PI * 2;
            const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000b1", slug, zone: t.cell(p.x, p.z)!.zone, area: null}, {x: p.x + Math.sin(th) * 1.5, z: p.z + Math.cos(th) * 1.5, y: p.y + 1.2, yaw: th + Math.PI, mode: "air"}, {selfCheck: true, now: () => clock});
            let pose = m.pose();
            for (let i = 0; i < 60 * 8 && pose.mode !== "climb"; i++) { clock += 1000 / 60; const dx = p.x - pose.x, dz = p.z - pose.z, d = Math.hypot(dx, dz) || 1; pose = m.step({...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: d > 0.05 ? Math.min(1, d) : 0, flap: true, vertical: d < 0.4 ? -1 : (p.y + 0.6 - pose.y), land: d < 0.4}, 1 / 60); }
            if (pose.mode !== "climb") continue;
            perched++;
            const at = {x: pose.x, z: pose.z};
            for (let i = 0; i < 120; i++) { clock += 1000 / 60; pose = m.step({...NO_INPUT, dirX: Math.sin(th), dirZ: Math.cos(th), amount: 1}, 1 / 60); }
            if (pose.mode === "climb" && Math.hypot(pose.x - at.x, pose.z - at.z) > 0.05) hopped++;
            for (let i = 0; i < 60; i++) { clock += 1000 / 60; pose = m.step({...NO_INPUT, takeoff: i === 0, flap: true, vertical: 1}, 1 / 60); }
            if (pose.mode === "air") off++;
            corr += (m as any).corrections ?? 0;
        }
        console.log(`LIVE ${slug}: ${runs} descents onto a branch top, perched ${perched}, hopped along ${hopped}, took off ${off}; self-check corrections ${corr}`);
    }
    for (const slug of ["red-squirrel", "domestic-cat"]) {
        const a = abilitiesOf(slug);
        let runs = 0, took = 0, along = 0, fell = 0, corr = 0; const h: number[] = [];
        for (let k = 0; k < 400 && runs < 20; k++) {
            const tr = trunks[Math.floor(rand() * trunks.length)];
            const th = rand() * Math.PI * 2;
            const sx = tr.x + Math.sin(th) * (tr.r + a.radius + 0.03), sz = tr.z + Math.cos(th) * (tr.r + a.radius + 0.03);
            if (!t.cell(sx, sz)) continue;
            let m: ControlMover; try { m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000c1", slug, zone: t.cell(sx, sz)!.zone, area: null}, {x: sx, z: sz, yaw: th + Math.PI}, {selfCheck: true, now: () => clock}); } catch { continue; }
            let pose = m.step({...NO_INPUT, climb: true}, 1 / 60);
            if (pose.mode !== "climb") continue;
            runs++;
            let got = false;
            for (let i = 0; i < 60 * 40; i++) { clock += 1000 / 60; pose = m.step({...NO_INPUT, dirX: -Math.sin(th), dirZ: -Math.cos(th), amount: 1, vertical: 1}, 1 / 60); if ((m as any).canopy) { got = true; break; } }
            if (!got) continue;
            took++; h.push(pose.y - t.height(sx, sz));
            const at = {x: pose.x, z: pose.z};
            for (let i = 0; i < 60 * 4; i++) { clock += 1000 / 60; pose = m.step({...NO_INPUT, dirX: Math.sin(th), dirZ: Math.cos(th), amount: 1}, 1 / 60); }
            if (!(m as any).canopy) fell++; else if (Math.hypot(pose.x - at.x, pose.z - at.z) > 0.2) along++;
            corr += (m as any).corrections ?? 0;
        }
        console.log(`LIVE ${slug}: ${runs} trunk climbs, took a branch ${took} (${q(h, 0.5).toFixed(1)} m up), walked out along it ${along}, fell ${fell}; self-check corrections ${corr}`);
    }
});
