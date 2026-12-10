// Probe (never commit): the wild's biggest drawn boulders (rock places), their middle, size and the ground there.
import "@/lib/ark-world-v3-first";
import {drawnRockPlaces} from "@/ark-scene/collide/rock-surfaces";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
(async () => {
    const t: any = new LazyTerrain(await openIsland("wild", {code: "probe"}), 1 << 22);
    const rows = drawnRockPlaces().filter((p) => p.id.startsWith("rock") || !p.id.includes(":")).map((p) => {
        const e = p.m; const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]);
        return {id: p.id, shape: p.shape, x: e[12], y: e[13], z: e[14], sx, sy};
    }).sort((a, b) => b.sy - a.sy);
    console.log(drawnRockPlaces().length, drawnRockPlaces().slice(0, 3).map((p) => p.id + " " + p.shape));
    for (const r of rows.slice(0, 12)) {
        const top = t.rocks?.top(r.x, r.z, r.y + 50);
        console.log(r.id, r.shape, r.x.toFixed(1), r.y.toFixed(2), r.z.toFixed(1), "scale", r.sx.toFixed(2), r.sy.toFixed(2), "top", top?.y?.toFixed(2));
    }
})();
