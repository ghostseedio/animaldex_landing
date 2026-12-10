// Probe (never commit): drawn boulders near a point with a face standing over the ground there.
import "@/lib/ark-world-v3-first";
import {drawnRockPlaces} from "@/ark-scene/collide/rock-surfaces";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
(async () => {
    const t: any = new LazyTerrain(await openIsland("wild", {code: "probe"}), 1 << 22);
    const px = Number(process.argv[2]), pz = Number(process.argv[3]);
    const rows = drawnRockPlaces().map((p) => ({id: p.id, shape: p.shape, x: p.m[12], y: p.m[13], z: p.m[14]})).filter((r) => Math.hypot(r.x - px, r.z - pz) < 30);
    const out = rows.map((r) => {
        const top = t.rocks?.top(r.x, r.z, r.y + 50)?.y ?? null;
        const g = Math.min(...[[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].map(([dx, dz]) => t.height(r.x + dx, r.z + dz)));
        return {...r, top, stands: top === null ? 0 : top - g, d: Math.hypot(r.x - px, r.z - pz)};
    }).filter((r) => r.stands > 1).sort((a, b) => a.d - b.d);
    for (const r of out.slice(0, 8)) console.log(r.id, r.shape, r.x.toFixed(1), r.z.toFixed(1), "top", r.top?.toFixed(2), "stands", r.stands.toFixed(2), "d", r.d.toFixed(1));
})();
