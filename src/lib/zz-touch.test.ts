// Probe (never commit): how often steered animals touch each surface kind, live, wandering (ISLAND=wild|town).
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {openIsland, islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
const ISLAND = (process.env.ISLAND ?? "wild") as "wild" | "town";
test("touches", async () => {
    let source: any;
    if (ISLAND === "wild") source = await openIsland("wild", {code: "probe"});
    else { const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = process.env.OPEN === "none" ? [] : (await import("@/ark-scene/islands/town/areas")).launchEnclosures(); source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"}); }
    const t = new LazyTerrain(source, 1 << 21);
    const world = ControlWorld.of({[ISLAND]: {terrain: t}} as never);
    let seed = 7; const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const half = (source.half ?? 300) * 0.8;
    const counts: Record<string, number> = {}; let steps = 0;
    const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
    let n = 0;
    for (const slug of (process.env.SLUGS ?? "red-fox,red-deer,wild-boar,domestic-cat,red-squirrel").split(",")) {
        const a = abilitiesOf(slug as never) as any;
        for (let w = 0; w < Number(process.env.WALKERS ?? 12); w++) {
            let x = 0, z = 0, ok = false;
            for (let k = 0; k < 400 && !ok; k++) { x = (rand() * 2 - 1) * half; z = (rand() * 2 - 1) * half; const c = t.cell(x, z); ok = Boolean(c && c.depth <= 0 && !(c.flags & 2) && !c.pen); }
            if (!ok) continue;
            let clock = 0; let yaw = rand() * 6.28;
            let m: ControlMover; try { m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug, zone: t.cell(x, z)!.zone, area: null} as never, {x, z, yaw} as never, {selfCheck: false, now: () => clock}); } catch { continue; }
            for (let i = 0; i < 60 * Number(process.env.SECS ?? 30); i++) {
                if (i % 120 === 0) yaw = rand() * 6.28;
                clock += 1000 / 60;
                const p: any = m.step({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 0.8}, 1 / 60);
                steps++;
                const cell = t.cell(p.x, p.z);
                if (p.mode === "ground" || p.mode === "wade") {
                    const st = standingCell(t as never, p.x, p.z, "ground", p.y);
                    if (st.cell?.onRock) bump("rock top"); else if (st.cell?.onRoof) bump("roof"); else bump("ground");
                    const e = 0.5; const s = Math.max(Math.abs(t.height(p.x + e, p.z) - t.height(p.x - e, p.z)), Math.abs(t.height(p.x, p.z + e) - t.height(p.x, p.z - e))) / (2 * e);
                    if (s > Math.tan((20 * Math.PI) / 180)) bump("slope >20deg");
                } else bump(`mode ${p.mode}`);
                if (p.mode === "climb") { const near = t.trees?.near(p.x, p.z, 0.4) ?? []; const tag = near.find((q: any) => Math.abs(q.y - p.y) < 0.5)?.tag; bump(tag ? `climb on ${tag}` : "climb on trunk/face"); }
                const kinds = new Set<string>();
                for (const s of t.solids?.touching(p.x, p.z, p.y, {radius: a.radius + 0.03, height: Math.max(a.height, 0.05)}) ?? []) kinds.add(s.kind === "building" && /fence|rail|wall|hedge/.test(s.id) ? "wall/fence" : /garden-room/.test(s.id) ? "garden-room" : s.kind);
                for (const k of kinds) bump(`touch ${k}`);
                if (cell && cell.depth > 0) bump("water");
            }
        }
    }
    console.log(`${ISLAND}: steps ${steps}`);
    for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${(100 * v / steps).toFixed(2)}%`);
});
