import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {solidsFromColliders, type ColliderLike, type Solid} from "@/ark-control/solids";
import {townDrawnRocks} from "@/ark-scene/islands/town/drawn-rocks";
test("match", async () => {
    const src = await openIsland("town", {code: "probe"});
    const rocks = townDrawnRocks(src.open ?? []);
    const all = solidsFromColliders(((src.sampler as {colliders?: {list: unknown[]}}).colliders?.list ?? []) as ColliderLike[]);
    const kept = new Set(src.solids!.map((s) => s.id));
    const fp = (s: Solid): Array<[number, number]> => {
        if (s.shape === "segment") return [];
        if (s.shape === "circle") return [[s.x, s.z], ...Array.from({length: 8}, (_, k) => [s.x + Math.cos(k * 0.785) * s.r * 0.8, s.z + Math.sin(k * 0.785) * s.r * 0.8] as [number, number])];
        const out: Array<[number, number]> = [];
        for (const u of [-0.8, 0, 0.8]) for (const v of [-0.8, 0, 0.8]) { const lx = (s.hx0 + s.hx1) / 2 + (u * (s.hx1 - s.hx0)) / 2, lz = (s.hz0 + s.hz1) / 2 + (v * (s.hz1 - s.hz0)) / 2; out.push([s.x + lx * s.cos + lz * s.sin, s.z + lz * s.cos - lx * s.sin]); }
        return out;
    };
    const rows: string[] = [];
    for (const s of all) {
        if (s.kind !== "rock" || !kept.has(s.id)) continue;
        const p = fp(s);
        const c = p.filter(([x, z]) => rocks.top(x, z)).length;
        if (!c) continue;
        const top = s.y1;
        const peak = Math.max(...p.map(([x, z]) => rocks.top(x, z)?.y ?? -Infinity));
        rows.push(`${s.id} ${s.shape} cov ${c}/${p.length} top ${top.toFixed(2)} drawn peak ${peak.toFixed(2)} size ${s.shape === "box" ? `${(s.hx1 - s.hx0).toFixed(1)}x${(s.hz1 - s.hz0).toFixed(1)}` : `r${(s as {r: number}).r.toFixed(2)}`}`);
    }
    console.log(rows.length + "\n" + rows.join("\n"));
});
