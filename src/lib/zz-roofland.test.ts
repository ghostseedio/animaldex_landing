// Probe (never commit): a pigeon told to land 3 m over a drawn roof point (from the roofs probe's dump): where it ends.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
test("roof landings", async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const OPEN = launchEnclosures();
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const src: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t = new LazyTerrain(src, 1 << 22);
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const plan = townPlan().buildings; const solid = new Map<string, number[]>();
    const drawnTop = (x: number, z: number) => { let best: number | null = null; for (const b of plan) { if (Math.hypot(b.at.x - x, b.at.z - z) > Math.hypot(b.at.w, b.at.d) / 2 + 3) continue; let p = solid.get(b.id); if (!p) solid.set(b.id, (p = buildingSolid(b)));
        for (let i = 0; i + 8 < p.length; i += 9) { const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
            const ux = bx - ax, uy = p[i + 4] - p[i + 1], uz = bz - az, vx = cx - ax, vy = p[i + 7] - p[i + 1], vz = cz - az; const ny = uz * vx - ux * vz; if (Math.abs(ny) < 0.1 * Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx)) continue;
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v; if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
            const y = u * p[i + 1] + v * p[i + 4] + w * p[i + 7]; if (best === null || y > best) best = y; } } return best; };
    const pts = JSON.parse(readFileSync(process.env.PTS!, "utf8")) as any[];
    const per = Number(process.env.PER ?? 60);
    const byKind = new Map<string, any[]>();
    for (const p of pts) { const k = p.kind; const l = byKind.get(k) ?? []; byKind.set(k, l); l.push(p); }
    const a = abilitiesOf("domestic-pigeon" as never);
    const facts = {id: "a", slug: "domestic-pigeon", zone: "farm_garden", area: null, enclosure: null} as never;
    console.log("kind | tried | outcome | p95 |feet - drawn| cm | max cm | validator corrections");
    for (const [kind, list] of byKind) {
        let landed = 0, tried = 0, rejects = 0, off = 0, under = 0, midair = 0, inWalls = 0; const gaps: number[] = [];
        const step = Math.max(1, Math.floor(list.length / per));
        for (let k = 0; k < list.length && tried < per; k += step) {
            const p = list[k]; tried++;
            const c = {a, facts, terrain: t as never, sig: null, smooth: true} as never;
            let s = startMover({x: p.x, y: p.y + 3, z: p.z, yaw: 0, mode: "air"} as never, c);
            const m = newMotion({x: p.x, y: p.y + 3, z: p.z, yaw: 0, pitch: 0, roll: 0, mode: "air", clip: "flap", speed: 0} as never, 1_000_000);
            for (let i = 1; i <= 480; i++) {
                s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, c);
                if (i % 6) continue;
                const now = 1_000_000 + Math.round((i / 60) * 1000);
                const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0} as never, now, c);
                if (v.kind === "reject") { rejects++; s = {...s, x: m.last.x, y: m.last.y, z: m.last.z, mode: m.last.mode, speed: 0}; }
            }
            const top = drawnTop(s.x, s.z);
            const ground = t.height(s.x, s.z);
            if (top === null || top < ground + 1) { off++; continue; }
            if (String(s.mode) === "ground" && Math.abs(s.y - top) < 0.5) { landed++; gaps.push(Math.abs(s.y - top)); }
            else { const inside = plan.some((b) => { const c = Math.cos(b.at.rot), sn = Math.sin(b.at.rot); const dx = s.x - b.at.x, dz = s.z - b.at.z; return Math.abs(dx * c + dz * sn) < b.at.w / 2 - 0.05 && Math.abs(-dx * sn + dz * c) < b.at.d / 2 - 0.05; });
                if (String(s.mode) === "ground" && s.y < top - 0.5) { if (inside) inWalls++; else under++; } else midair++;
                if (process.env.WHY) console.log("  miss", kind, p.b, "start", p.x.toFixed(2), p.z.toFixed(2), p.y.toFixed(2), "end", s.mode, s.x.toFixed(2), s.z.toFixed(2), s.y.toFixed(2), "top", top.toFixed(2), "ground", ground.toFixed(2)); }
        }
        console.log(`${kind} | ${tried} | over a roof at the end ${tried - off}: on it ${landed}, mid-air ${midair}, under an overhang outside the walls ${under}, inside the walls ${inWalls} | ${(100 * q(gaps, 0.95)).toFixed(1)} | ${(100 * q(gaps, 1)).toFixed(1)} | ${rejects}`);
    }
});
