import "@/lib/ark-world-v3-first";
import test from "node:test";
test("audit", async () => {
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {buildZooScenery} = await import("@/ark-scene/islands/town/render/scenery");
    const {townTileHeight} = await import("@/ark-scene/islands/town/drawn-ground");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const open = launchEnclosures();
    const layout = zooLayout(open);
    const zoo = buildZooScenery(layout);
    // Upward triangles low over the tile ground (< 0.8 m), binned in 2 m cells.
    const bins = new Map<string, number[]>();
    const add = (p: ArrayLike<number>, tag: number) => {
        for (let i = 0; i < p.length; i += 9) {
            const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2];
            const vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
            const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const l = Math.hypot(nx, ny, nz);
            if (!l || Math.abs(ny) / l < 0.9) continue;
            const cx = (p[i] + p[i + 3] + p[i + 6]) / 3, cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3, y = (p[i + 1] + p[i + 4] + p[i + 7]) / 3;
            if (y - townTileHeight(cx, cz) > 0.8) continue;
            const x0 = Math.min(p[i], p[i + 3], p[i + 6]), x1 = Math.max(p[i], p[i + 3], p[i + 6]), z0 = Math.min(p[i + 2], p[i + 5], p[i + 8]), z1 = Math.max(p[i + 2], p[i + 5], p[i + 8]);
            for (let bx = Math.floor(x0 / 2); bx <= Math.floor(x1 / 2); bx++) for (let bz = Math.floor(z0 / 2); bz <= Math.floor(z1 / 2); bz++) {
                const k = `${bx},${bz}`; let a = bins.get(k); if (!a) bins.set(k, (a = []));
                a.push(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], p[i + 6], p[i + 7], p[i + 8], tag);
            }
        }
    };
    zoo.chunks.forEach((c: any) => { add(c.solid.pos, 1); add(c.decal.pos, 2); });
    if (zoo.cover) add((zoo.cover as any).pos, 3);
    const drawnAt = (x: number, z: number) => {
        let best = townTileHeight(x, z), tag = 0;
        for (const t of bins.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) ?? []) void t;
        const a = bins.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) ?? [];
        for (let i = 0; i < a.length; i += 10) {
            const ax = a[i], ay = a[i + 1], az = a[i + 2], bx = a[i + 3], by = a[i + 4], bz = a[i + 5], cx = a[i + 6], cy = a[i + 7], cz = a[i + 8];
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(d) < 1e-9) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
            if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
            const y = u * ay + v * by + w * cy;
            if (y > best) { best = y; tag = a[i + 9]; }
        }
        return {y: best, tag};
    };
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"});
    const t = new LazyTerrain(source, 1 << 21);
    const rows: string[] = [];
    for (const e of layout.enclosures) {
        if (e.shared) continue;
        const s = e.slot.at;
        let n = 0, sunk = 0, worst = 0, worstAt = "", hover = 0, tagCount = [0, 0, 0, 0];
        for (let u = -s.w / 2 + 0.8; u <= s.w / 2 - 0.8; u += 0.7) for (let v = -s.d / 2 + 0.8; v <= s.d / 2 - 0.8; v += 0.7) {
            const p = local(s, u, v);
            const d = drawnAt(p.x, p.z);
            const g = t.height(p.x, p.z);
            const diff = d.y - g;
            n++;
            if (diff > 0.05) { sunk++; tagCount[d.tag]++; }
            if (diff < -0.05) hover++;
            if (Math.abs(diff) > Math.abs(worst)) { worst = diff; worstAt = `${p.x.toFixed(1)},${p.z.toFixed(1)} tag${d.tag}`; }
        }
        rows.push(`${e.id.padEnd(26)} ${e.type.padEnd(20)} n${n} sunk>5cm ${sunk} (solid ${tagCount[1]} decal ${tagCount[2]} cover ${tagCount[3]} tile ${tagCount[0]}) hover ${hover} worst ${worst.toFixed(2)} @ ${worstAt}`);
    }
    console.log("\n" + rows.join("\n"));
});
