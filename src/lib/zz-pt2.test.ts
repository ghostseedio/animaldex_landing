import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
test("pt", async () => {
  const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
  const [x, z] = [-332.71, -39.05];
  const g = server.height(x, z);
  console.log("g", g, "rocks top", JSON.stringify(server.rocks!.top(x, z)), "stand", JSON.stringify(standingCell(server, x, z, "ground", 2.25)));
  for (const s of server.solids!.near(x, z, 0.5)) console.log(s.kind, s.id, s.y0, s.y1, s.gap);
});
