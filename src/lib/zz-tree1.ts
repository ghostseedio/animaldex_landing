import "@/lib/ark-world-v3-first";
import {townColliderList} from "@/ark-scene/islands/town/colliders";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townTrees} from "@/ark-scene/islands/town/trees";
import {townPlan} from "@/ark-scene/islands/town/plan";
const list = townColliderList(launchEnclosures(), {x: 0, z: 0});
const c: any = list.find((q) => q.id === "town:tree-3687489251");
console.log(c);
const t = townTrees(townPlan()).filter((q) => Math.hypot(q.x - c.cx, q.z - c.cz) < 2);
console.log(t.map((q) => ({asset: q.asset, x: q.x, z: q.z, scale: q.scale, low: q.low})));
const kinds: Record<string, number> = {};
for (const q of list) if (q.kind === "trunk") { const k = q.id.replace(/[-:]\d+.*$/, ""); kinds[k] = (kinds[k] ?? 0) + 1; }
console.log(kinds, "cone:", list.filter((q: any) => q.kind === "trunk" && q.cone).length, "plain:", list.filter((q: any) => q.kind === "trunk" && !q.cone).length);
