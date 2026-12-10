import {townPlan} from "@/ark-scene/islands/town/plan";
import {polylineNearest} from "@/ark-scene/islands/town/geom";
const plan = townPlan();
for (const [id, x, z] of [["park_road", 50.5, 99.7], ["east_road", 119.4, -50.9]] as const) { const s = plan.streets.find((q) => q.id === id)!; const n = polylineNearest(s.line, x, z); console.log(id, JSON.stringify(n), "ends", JSON.stringify(s.line[0]), JSON.stringify(s.line[s.line.length - 1]));
  for (const o of plan.streets) { const m = polylineNearest(o.line, x, z); if (m.distance < o.width / 2 + o.pavement + 0.5) console.log("  on", o.id, o.kind, "d", m.distance.toFixed(2), "w/2", o.width / 2, "pav", o.pavement); } }
