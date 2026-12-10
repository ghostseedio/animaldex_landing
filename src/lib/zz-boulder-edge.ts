// Probe (never commit): where a boulder's side meets the ground, four ways out from its middle.
import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
(async () => {
    const t: any = new LazyTerrain(await openIsland("wild", {code: "probe"}), 1 << 22);
    const cx = Number(process.argv[2]), cz = Number(process.argv[3]), base = Number(process.argv[4]);
    for (const [dx, dz, name] of [[1, 0, "+x"], [-1, 0, "-x"], [0, 1, "+z"], [0, -1, "-z"]] as const) {
        let edge = null;
        for (let d = 0; d < 8; d += 0.05) {
            const x = cx + dx * d, z = cz + dz * d;
            const top = t.rocks?.top(x, z, base + 50);
            if (!top || top.y < base + 0.6) { edge = {d: +d.toFixed(2), x: +x.toFixed(2), z: +z.toFixed(2), ground: t.height(x, z)}; break; }
        }
        console.log(name, JSON.stringify(edge));
    }
})();
