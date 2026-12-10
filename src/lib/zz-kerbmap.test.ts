import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
const OPEN = launchEnclosures();
test("map", async () => {
  const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
  const live = new LazyTerrain(source, 1 << 21);
  const X0 = Number(process.env.X0 ?? -2), Z0 = Number(process.env.Z0 ?? 104), S = Number(process.env.S ?? 0.5);
  for (let z = Z0 + 20 * S; z >= Z0 - 1e-9; z -= S) {
    let row = z.toFixed(1).padStart(6) + " ";
    for (let x = X0; x <= X0 + 20 * S + 1e-9; x += S) row += live.height(x, z).toFixed(2).padStart(5);
    console.log(row);
  }
});
