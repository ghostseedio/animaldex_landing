import "@/lib/ark-world-v3-first";
import {ruralPropPlaces} from "@/ark-scene/islands/town/render/rural-edges";
import {RURAL_PENS} from "@/ark-scene/islands/town/rural";
const p = ruralPropPlaces(RURAL_PENS);
const d = (q: any) => Math.hypot(q.x + 164.5, q.z + 290.8).toFixed(1);
console.log("jumps", p.jumps.map((q) => [q.x.toFixed(1), q.z.toFixed(1), d(q)]), "feeders", p.feeders.map(d));
console.log(RURAL_PENS.filter((q) => Math.hypot(q.at.x + 164.5, q.at.z + 290.8) < 40).map((q) => [q.id, q.at.x.toFixed(1), q.at.z.toFixed(1), q.at.w, q.at.d]));
