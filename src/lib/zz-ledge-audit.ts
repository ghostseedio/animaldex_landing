// Probe (never commit): town ledge, tower and belfry nest sites (`brood-sites.ts` cliff_ledge / barn / trunk_hole) vs the
// building's drawn solid: a surface through the nest, or the nest off any surface (in mid-air).
import {townWorldOrigin} from "@/ark-scene/islands";
import {launchEnclosures, townAreas} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
import {nestProfile} from "@/ark-scene/props/nest-kinds";
import {ledgeNestOn} from "@/ark-scene/islands/town/eave-draw";
const O = townWorldOrigin();
const S = townWorldSampler(launchEnclosures(), O);
const spots = townAreas().spots;
const plan = townPlan();
console.log("rock dove site", nestProfile({model_slug: "rock-dove", name: "Rock Dove", zone: "urban_wildlife"}).site, "kestrel", nestProfile({model_slug: "common-kestrel", name: "Common Kestrel", zone: "urban_wildlife"}).site);
const r = 0.15, tall = 0.16;
let n = 0, cross = 0, air = 0;
for (const tag of ["cliff_ledge", "tree_hollow"] as const) for (const p of S.attachPoints(tag)) {
    const i = Number(p.id.split(":")[2]);
    const spot = spots[i];
    const b = spot && plan.buildings.find((it) => it.id === spot.place);
    if (!b) { console.log("no building", p.id); continue; }
    n++;
    const solid = buildingSolid(b);
    const x = p.x - O.x, z = p.z - O.z;
    const on = process.env.AFTER ? ledgeNestOn(i, x, p.y, z, tall, r) : null;
    const y = on ? on.y : p.y;
    const pts = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]];
    const c = pts.some(([dx, dz]) => surfacesAt(solid, x + dx, z + dz).some((h) => h > y + 0.01 && h < y + tall));
    const under = surfacesAt(solid, x, z).some((h) => Math.abs(h - y) < 0.05);
    if (c) cross++;
    if (!under) air++;
    if (process.env.AFTER && !on) { console.log(p.id, "dropped"); n--; continue; }
    if (c || !under) console.log(p.id, b.id, b.kind, "y", y.toFixed(2), c ? "CROSS" : "", under ? "" : "OFF-SURFACE", surfacesAt(solid, x, z).map((h) => h.toFixed(2)).join(" "));
}
console.log({n, cross, offSurface: air});
