import {TownHumans} from "@/ark-scene/humans/town-humans";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {polylineWithin, polylineNearest} from "@/ark-scene/islands/town/geom";
const plan = townPlan(); const roads = plan.streets.filter((s) => ["high", "road", "lane", "track"].includes(s.kind));
const humans = new TownHumans({origin: {x: 0, z: 0}}); humans.setRoster(Array.from({length: 112}, (_, i) => ({id: `fixture-human-${String(i).padStart(3, "0")}`})));
for (const h of [12.98, 12.99, 13.0, 13.005, 13.01]) for (const p of humans.frame(((20411 - 4) * 24 + h) * 3600 * 1000, null, 6)) if (Math.hypot(p.x + 85, p.z - 26) < 8) { const r = roads.filter((s) => polylineWithin(s.line, p.x, p.z, s.width / 2)); console.log(h, p.id, p.what, p.pose, p.x.toFixed(2), p.z.toFixed(2), r.map((s) => s.id + " " + polylineNearest(s.line, p.x, p.z).distance.toFixed(2)).join(",")); }
