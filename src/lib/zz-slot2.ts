import {townAreas} from "@/ark-scene/islands/town/areas";
import {eaveNestAt} from "@/ark-scene/islands/town/eave-draw";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {eaveEntrance, eaveNestSize, nestProfile, nestRadius} from "@/ark-scene/props/nest-kinds";
import {townPlan} from "@/ark-scene/islands/town/plan";
const profile = nestProfile({model_slug: "eurasian-tree-sparrow", name: "x", zone: "farm_garden"} as never);
const radius = nestRadius(profile, 0.14); const {depth, tall} = eaveNestSize(profile, radius);
const s = townAreas().spots.find((s) => s.where === "eave" && s.place === "rural-shelter-sheep")!;
const b = townPlan().buildings.find((x) => x.id === s.place)!; const solid = buildingSolid(b);
const nest = eaveNestAt(s.x, s.y, s.z, depth, tall, radius)!; const hole = eaveEntrance(nest, depth, tall, radius);
console.log("b", JSON.stringify(b.at), "eaves", b.eaves, "nest", nest, "hole", hole, "r", radius, "depth", depth, "tall", tall);
for (const out of [0, 0.005, 0.01, 0.02, 0.05, 0.09, 0.15]) {
  const row: string[] = [];
  for (const a of [-0.1, -0.06, -0.03, 0, 0.03, 0.06, 0.1]) {
    const x = hole.x + hole.nx * out + hole.nz * a, z = hole.z + hole.nz * out - hole.nx * a;
    row.push(surfacesAt(solid, x, z).filter((h) => h > hole.y - 0.5 && h < hole.y + 0.5).map((h) => (h - hole.y).toFixed(3)).join("/"));
  }
  console.log(out, row.join(" | "));
}
