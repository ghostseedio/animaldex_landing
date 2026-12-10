import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {CentredTerrain, practiceTownPens} from "@/ark-practice/terrain";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
const OPEN = launchEnclosures();
test("pave", async () => {
  const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
  const live = new LazyTerrain(source, 1 << 21);
  const centre = {x: 686.4, z: -284.3};
  const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
  const practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, OPEN, centre));
  for (let x = 2.6; x <= 4.4; x += 0.1) {
    const z = 114.24 - (x - 3.03) * 0.066;
    const l = standingCell(live, x, z, "ground"); const p = standingCell(practice, x + centre.x, z + centre.z, "ground");
    const lc = live.cell(x, z)!, pc = practice.cell(x + centre.x, z + centre.z)!;
    console.log(x.toFixed(2), "live", l.ground.toFixed(3), lc.flags, lc.height.toFixed(2), (lc as any).floor?.toFixed?.(2), "| prac", p.ground.toFixed(3), pc.flags, pc.height.toFixed(2), (pc as any).floor?.toFixed?.(2));
  }
});
test("fine", async () => {
  const {stepLimits} = await import("@/ark-control/rules");
  const {abilitiesOf} = await import("@/ark-control/species");
  const {wireUnit} = await import("@/ark-control/movement");
  console.log("limits", JSON.stringify(stepLimits(abilitiesOf("red-fox"), "grassland")), "unit", wireUnit({island: "town"} as any));
  const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
  const live = new LazyTerrain(source, 1 << 21);
  const centre = {x: 686.4, z: -284.3};
  const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
  const practice = new CentredTerrain("town", source.half, sampler, centre, await practiceTownPens(sampler, OPEN, centre));
  const out: string[] = [];
  for (let x = 3.0; x <= 3.12; x += 0.01) {
    const z = 114.24;
    out.push(`${x.toFixed(2)} ${live.height(x, z).toFixed(3)}/${practice.height(x + centre.x, z + centre.z).toFixed(3)}`);
  }
  console.log(out.join("  "));
});
