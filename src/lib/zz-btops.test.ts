// Probe (never commit): town building colliders' top as the walkers read it vs the drawn roof, per building type.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {solidDistance} from "@/ark-control/solids";
test("btops", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = (await import("@/ark-scene/islands/town/areas")).launchEnclosures();
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 21);
    t.cell(0, 0);
    const solids = t.solids; const roofs = t.roofs;
    console.log("roofs", Boolean(roofs), "topAt", Boolean(solids?.topAt), "solids", solids?.list.length);
    const by: Record<string, {n: number; off: number; none: number; gaps: number[]}> = {};
    for (const s of solids.list) {
        if (s.kind !== "building" || s.shape !== "box" || /:part:/.test(s.id)) continue;
        const type = s.id.replace(/^town:/, "").replace(/[-_]?\d+$/, "").replace(/-\d+.*$/, "");
        const e = (by[type] ??= {n: 0, off: 0, none: 0, gaps: []});
        const r = Math.hypot(Math.max(-s.hx0, s.hx1), Math.max(-s.hz0, s.hz1));
        for (let x = s.x - r; x <= s.x + r; x += 0.5) for (let z = s.z - r; z <= s.z + r; z += 0.5) {
            if (solidDistance(s, x, z) >= 0) continue;
            e.n++;
            const top = solids.topAt ? solids.topAt(s, x, z) : s.y1;
            const drawn = roofs?.top(x, z) ?? null;
            if (drawn === null) { e.none++; continue; }
            const g = top - drawn; e.gaps.push(Math.abs(g)); if (Math.abs(g) > 0.1) e.off++;
        }
    }
    for (const [k, e] of Object.entries(by).sort((a, b) => b[1].n - a[1].n)) { e.gaps.sort((a, b) => a - b); console.log(`${k}: pts ${e.n} noDrawnRoof ${e.none} off>10cm ${e.off} p95 ${(e.gaps[Math.floor(e.gaps.length * 0.95)] ?? NaN).toFixed(2)} max ${(e.gaps.at(-1) ?? NaN).toFixed(2)}`); }
});
