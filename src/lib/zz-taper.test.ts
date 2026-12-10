import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {drawnTrunks} from "@/ark-scene/collide/colliders";
const q = (xs: number[], p: number) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
test("taper", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 21);
    const trees = (t as any).trees;
    const t0 = performance.now();
    const trunks = drawnTrunks();
    console.log("trunks", trunks.size, "in", (performance.now() - t0).toFixed(0), "ms");
    const res: number[] = []; let inside = 0, insideAbove = 0, n = 0, noTrunk = 0; const depth: number[] = [];
    const byTag: Record<string, number> = {};
    for (const p of trees.list) {
        const T = trunks.get(p.host); if (!T) { noTrunk++; continue; }
        const h = p.y - T.y;
        const ax = T.x + T.lx * h, az = T.z + T.lz * h, r = T.r0 + T.taper * h;
        const d = Math.hypot(p.x - ax, p.z - az);
        if (p.tag === "bark") { res.push(d - r); continue; }
        n++;
        if (h >= 0 && h <= T.height && d < r - 0.02) { inside++; byTag[p.tag] = (byTag[p.tag] ?? 0) + 1; depth.push(r - d); }
    }
    console.log(`bark places: d − r(y) median ${(q(res, 0.5) * 100).toFixed(1)} cm p5 ${(q(res, 0.05) * 100).toFixed(1)} p95 ${(q(res, 0.95) * 100).toFixed(1)} cm (n ${res.length}); no trunk ${noTrunk}`);
    console.log(`limb/leaf places inside the drawn trunk: ${inside}/${n} ${JSON.stringify(byTag)}; depth in median ${(q(depth, 0.5) * 100).toFixed(1)} p95 ${(q(depth, 0.95) * 100).toFixed(1)} cm`);
    const T = trunks.get("decor812700002")!; console.log("decor812700002", JSON.stringify(T));
    for (const p of trees.list.filter((p: any) => p.host === "decor812700002" && p.tag !== "leaf")) { const h = p.y - T.y; console.log(p.id, p.tag, p.y.toFixed(2), "d", Math.hypot(p.x - (T.x + T.lx * h), p.z - (T.z + T.lz * h)).toFixed(2), "r", (T.r0 + T.taper * h).toFixed(2)); }
});
