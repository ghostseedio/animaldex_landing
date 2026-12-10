import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {canalBridges} from "@/ark-scene/islands/town/canal-bridges";
const OPEN = launchEnclosures();
test("cell", async () => {
  const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
  const live = new LazyTerrain(source, 1 << 21);
  for (const b of canalBridges()) {
    const row: string[] = [];
    for (const u of [-b.band - 3, -b.band - 0.5, -b.band + 0.5, 0, b.band - 0.5, b.band + 0.5, b.band + 3]) {
      const x = b.x - b.dz * u, z = b.z + b.dx * u; const c = live.cell(x, z)!; const sp = standingCell(live, x, z, "paddle"); const sg = standingCell(live, x, z, "ground", 5);
      row.push(`u${u.toFixed(1)}: h${c.height.toFixed(2)} d${c.depth.toFixed(2)} deck${c.deck?.toFixed(2)} floor${c.floor.toFixed(2)} fl${c.flags} paddleG${sp.ground.toFixed(2)} groundG${sg.ground.toFixed(2)}`);
    }
    console.log(b.street, "\n   " + row.join("\n   "));
  }
});
