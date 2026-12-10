import {townAreas} from "@/ark-scene/islands/town/areas";
import {eaveNestAt} from "@/ark-scene/islands/town/eave-draw";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {EAVE_HOLE, eaveEntrance, eaveNestSize, nestProfile, nestRadius} from "@/ark-scene/props/nest-kinds";
import {townPlan} from "@/ark-scene/islands/town/plan";
const profile = nestProfile({model_slug: "eurasian-tree-sparrow", name: "x", zone: "farm_garden"} as never);
const radius = nestRadius(profile, 0.14); const {depth, tall} = eaveNestSize(profile, radius);
const plan = townPlan(); const bad = new Map<string, number>(); let n = 0;
for (const s of townAreas().spots) {
  if (s.where !== "eave") continue;
  const b = plan.buildings.find((x) => x.id === s.place)!; const solid = buildingSolid(b);
  const nest = eaveNestAt(s.x, s.y, s.z, depth, tall, radius)!; const hole = eaveEntrance(nest, depth, tall, radius);
  const top = hole.y + hole.width * (hole.box ? EAVE_HOLE.hole : EAVE_HOLE.slot);
  const hs: number[] = [];
  for (const out of [-0.03, -0.01, 0.01, 0.03]) for (const a of [-0.4, 0, 0.4]) {
    const x = hole.x + hole.nx * out + hole.nz * a * hole.width, z = hole.z + hole.nz * out - hole.nx * a * hole.width;
    for (const h of surfacesAt(solid, x, z)) if (h > hole.y - 0.3 && h < top + 0.3) hs.push(+(h - hole.y).toFixed(3));
  }
  const kind = b.id.replace(/-\d+$/, "");
  const crossed = hs.some((h) => h > 0.003 && h < top - hole.y - 0.003);
  if (crossed) { bad.set(kind, (bad.get(kind) ?? 0) + 1); if ((bad.get(kind) ?? 0) === 1) console.log(b.id, "under", nest.under, "slot h", (top - hole.y).toFixed(3), "surfaces rel lip", [...new Set(hs)].sort((a, b) => a - b).join(" ")); }
  n++;
}
console.log(n, Object.fromEntries(bad));
