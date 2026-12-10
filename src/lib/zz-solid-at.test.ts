import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
const OPEN = launchEnclosures();
test("solids", async () => {
  const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
  const live = new LazyTerrain(source, 1 << 21);
  const [x, z] = (process.env.AT ?? "6,104.6").split(",").map(Number);
  const near = live.solids?.touching(x, z, 2.7, {radius: 0.5, height: 0.5}) ?? [];
  for (const o of near) console.log(JSON.stringify(o).slice(0, 300));
  const c = live.cell(x, z); console.log("cell", JSON.stringify(c));
});
