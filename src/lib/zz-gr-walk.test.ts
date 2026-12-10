import "@/lib/ark-world-v3-first";
import test from "node:test";
import {writeFileSync} from "node:fs";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {homeSiteFootprints} from "@/ark-scene/islands/town/tanks";
import {townHouseholds} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
test("walk", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = (await import("@/ark-scene/islands/town/areas")).launchEnclosures();
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 22);
    const world = ControlWorld.of({town: {terrain: t}} as never);
    const sites = homeSiteFootprints(townHouseholds(), townPlan());
    const out: any[] = []; let n = 0; let passed = 0, tried = 0;
    const seen = new Set<string>(); const uniq = sites.filter((q) => { const k = `${q.x.toFixed(2)},${q.z.toFixed(2)}`; if (seen.has(k)) return false; seen.add(k); return q.w > 2; });
    console.log("distinct", uniq.length);
    for (const b of uniq.slice(0, 60)) {
        // Walk along the box's local x, from 1.5 m outside one end to past the other.
        const c = Math.cos(b.rot), s = Math.sin(b.rot); const L = b.w / 2 + 1.5;
        const x0 = b.x - L * c, z0 = b.z - L * s;
        const cell = t.cell(x0, z0); if (!cell || cell.flags & 2 || cell.depth > 0) continue;
        let m: ControlMover; let clock = 0;
        try { m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug: "domestic-cat", zone: cell.zone, area: null} as never, {x: x0, z: z0, yaw: Math.atan2(c, s)} as never, {selfCheck: false, now: () => clock}); } catch { continue; }
        const path: number[][] = [[x0, z0]]; let p: any = {x: x0, z: z0};
        for (let i = 0; i < 60 * 15; i++) { clock += 1000 / 60; p = m.step({...NO_INPUT, dirX: c, dirZ: s, amount: 0.8}, 1 / 60); if (i % 6 === 0) path.push([p.x, p.z]); }
        const hit = t.solids.touching(p.x, p.z, p.y, {radius: 0.15, height: 0.3}).map((q: any) => q.id); const cl = t.cell(p.x + c * 0.3, p.z + s * 0.3); 
        tried++; const along = (p.x - b.x) * c + (p.z - b.z) * s; if (along > b.w / 2) passed++;
        out.push({box: b, path});
    }
    console.log(`cats walked across ${tried} garden-room sites: ${passed} got through`);
    writeFileSync(process.env.OUT!, JSON.stringify(out));
});
