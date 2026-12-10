// Probe (never commit): every planned town eave as a tree sparrow's brood would use it: the nest vs the young, before
// (the nest on the planned eave's own wall face at the plan's line; the young on the drawn roof's edge, `drawnEave`) and
// after (both at `eaveNestAt`). Crossing: a drawn surface of the building through the nest or the young's body.
import {townAreas} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {drawnEave, eaveNestAt} from "@/ark-scene/islands/town/eave-draw";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {toLocal, local} from "@/ark-scene/islands/town/geom";
import {eaveNestSize, nestProfile, nestRadius} from "@/ark-scene/props/nest-kinds";
const plan = townPlan();
const solids = new Map<string, number[]>();
const solidOf = (id: string) => { let s = solids.get(id); if (!s) { s = buildingSolid(plan.buildings.find((b) => b.id === id)!); solids.set(id, s); } return s; };
const profile = nestProfile({model_slug: "eurasian-tree-sparrow", name: "Eurasian Tree Sparrow", zone: "urban_wildlife"});
const radius = nestRadius(profile, 0.14);
const {depth, tall} = eaveNestSize(profile, radius);
const ring = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
const crosses = (solid: number[], x: number, z: number, lo: number, hi: number, r = 1) => ring.some(([dx, dz]) => surfacesAt(solid, x + dx * r, z + dz * r).some((h) => h > lo && h < hi));
const tally = {spots: 0, before: {split: 0, nestCross: 0, youngCross: 0}, after: {split: 0, nestCross: 0, youngCross: 0, gap: 0}};
const rows: string[] = [];
for (const s of townAreas().spots) {
    if (s.where !== "eave") continue;
    tally.spots++;
    const b = plan.buildings.find((it) => it.id === s.place)!;
    const solid = solidOf(s.place);
    // Before: the nest on the spot's own wall face (areas.ts: face at d/2 + WALL_SKIN, y = eaves line - EAVE_BELOW), top 2.5 cm under the line.
    const at = toLocal(b.at, s.x, s.z);
    const side = at.z < 0 ? -1 : 1;
    const q = local(b.at, 0, side * (b.at.d / 2 + 0.012 + depth));
    const wallY = s.wall!.y;
    const oldNest = {x: q.x, y: wallY + 0.4 - 0.025 - tall, z: q.z};
    const perch = drawnEave(s.x, s.y, s.z) ?? {x: s.x, y: s.y, z: s.z};
    const bSplit = Math.abs(perch.y - oldNest.y) > 0.3 || Math.hypot(perch.x - oldNest.x, perch.z - oldNest.z) > 0.5;
    const bNest = crosses(solid, oldNest.x, oldNest.z, oldNest.y + 0.005, oldNest.y + tall - 0.005);
    const bYoung = crosses(solid, perch.x, perch.z, perch.y + 0.005, perch.y + 0.08, 0.7);
    if (bSplit) tally.before.split++;
    if (bNest) tally.before.nestCross++;
    if (bYoung) tally.before.youngCross++;
    // After: one place.
    const nest = eaveNestAt(s.x, s.y, s.z, depth, tall, radius)!;
    const young = {x: nest.x, y: nest.y + 0.02, z: nest.z};
    const aSplit = Math.abs(young.y - nest.y) > 0.3 || Math.hypot(young.x - nest.x, young.z - nest.z) > 0.5;
    const aNest = crosses(solid, nest.x, nest.z, nest.y + 0.005, nest.y + tall - 0.005);
    const aYoung = crosses(solid, young.x, young.z, young.y + 0.005, young.y + 0.08, 0.7);
    if (aSplit) tally.after.split++;
    if (aNest) tally.after.nestCross++;
    if (aYoung) tally.after.youngCross++;
    if (!nest.under) tally.after.gap++;
    if ((aNest || aYoung) && rows.length < 10) rows.push(`${s.place} (${b.kind}/${b.roof}) under ${nest.under} nest y ${nest.y.toFixed(2)} eaves ${(s.wall!.y + 0.4).toFixed(2)}${aNest ? " NEST-X" : ""}${aYoung ? " YOUNG-X" : ""}`);
}
console.log(rows.join("\n"));
console.log(JSON.stringify(tally));
