import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {lfPlaces, lfSurfaces} from "@/lib/zz-lfplaces";
test("land", async () => {
  const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
  const truth = await lfSurfaces();
  let n = 0;
  for (const p of lfPlaces()) {
    const cx = p.m[12], cz = p.m[14];
    for (let k = 0; k < 24 && n < 10; k++) {
      const a = k * 2.4, d = (k / 24) * 0.45 * p.r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const top = truth.top(x, z);
      if (!top) continue;
      const st = standingCell(server, x, z, "ground", top.y + 0.3);
      if (Math.abs(st.ground - top.y) < 0.05) continue;
      n++;
      const mine = server.rocks!.top(x, z);
      console.log(p.id, "truth", top.y.toFixed(2), top.id, "landed", st.ground.toFixed(2), "server top", mine?.y.toFixed(2), mine?.id, "g", server.height(x, z).toFixed(2), "depth", st.cell?.depth, "has", server.rocks!.has(p.id));
    }
  }
});
