import {TownHumans} from "@/ark-scene/humans/town-humans";
import {townStreetPosts} from "@/ark-scene/islands/town/render/scenery";
import {townPlan} from "@/ark-scene/islands/town/plan";
const trees = townStreetPosts(townPlan()).filter((p) => p.kind === "tree");
const ROSTER = Array.from({length: 112}, (_, i) => ({id: `fixture-human-${String(i).padStart(3, "0")}`}));
const humans = new TownHumans({origin: {x: 0, z: 0}}); humans.setRoster(ROSTER);
const day = 20411; const found: string[] = [];
for (let h = 10; h < 16 && found.length < 8; h += 0.002) {
  const list = humans.frame(((day - 4) * 24 + h) * 3600 * 1000, null, 6).filter((x) => x.what === "pavement");
  for (const p of list) for (const t of trees) { const d = Math.hypot(p.x - t.x, p.z - t.z) - t.r; if (d < 0.45 && d > 0.2 && t.z > 20 && t.z < 40) { found.push(`${h.toFixed(3)} ${p.id} at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} tree ${t.x.toFixed(2)},${t.z.toFixed(2)} r${t.r.toFixed(2)} gap ${d.toFixed(2)}`); h += 0.3; break; } }
}
console.log(found.join("\n"));
