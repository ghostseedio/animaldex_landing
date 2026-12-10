import {townStreetPosts} from "@/ark-scene/islands/town/render/scenery";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {polylineNearest} from "@/ark-scene/islands/town/geom";
const plan = townPlan(); const posts = townStreetPosts(plan);
const roads = plan.streets.filter((s) => ["high", "road", "lane", "track"].includes(s.kind));
const inR = posts.filter((p) => roads.some((s) => polylineNearest(s.line, p.x, p.z).distance < s.width / 2 + Math.min(p.r, 0.3) - 0.05));
console.log("posts in a carriageway", inR.length, inR.slice(0, 10).map((p) => `${p.kind}@${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(" "));
for (const p of inR.filter((p) => true)) { const n = roads.map((s) => ({s, d: polylineNearest(s.line, p.x, p.z).distance})).filter((o) => o.d < o.s.width / 2 + Math.min(p.r, 0.3) - 0.05); console.log(p.kind, p.x.toFixed(1), p.z.toFixed(1), n.map((o) => `${o.s.id}(${o.s.kind}) w/2=${(o.s.width / 2).toFixed(2)} d=${o.d.toFixed(2)}`).join(" ")); }
