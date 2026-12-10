import {townAreas} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {eaveNestAt} from "@/ark-scene/islands/town/eave-draw";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {eaveNestSize, nestProfile, nestRadius} from "@/ark-scene/props/nest-kinds";
const plan = townPlan();
const s = townAreas().spots.find((p) => p.where === "eave" && p.place === "smallholding-0-barn")!;
const b = plan.buildings.find((it) => it.id === s.place)!;
const solid = buildingSolid(b);
const profile = nestProfile({model_slug: "eurasian-tree-sparrow", name: "x", zone: "urban_wildlife"});
const radius = nestRadius(profile, 0.14);
const {depth, tall} = eaveNestSize(profile, radius);
const nest = eaveNestAt(s.x, s.y, s.z, depth, tall, radius)!;
console.log({radius, depth, tall, nest, eaves: s.wall!.y + 0.4});
for (const out of [-0.1, -0.05, -0.03, 0, 0.03, 0.06, 0.1, 0.2]) {
    const x = nest.x + nest.nx * out, z = nest.z + nest.nz * out;
    console.log(out, surfacesAt(solid, x, z).map((h) => h.toFixed(3)).join(" "));
}
const yy = nest.y + 0.02;
for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = nest.x + dx * radius * 0.7, z = nest.z + dz * radius * 0.7;
    console.log("young ring", dx, dz, surfacesAt(solid, x, z).filter((h) => h > yy - 0.3 && h < yy + 0.4).map((h) => (h - yy).toFixed(3)).join(" "));
}
