import {buildScenery, townStreetPosts} from "@/ark-scene/islands/town/render/scenery";
import {townPlan} from "@/ark-scene/islands/town/plan";
const t0 = Date.now(); const posts = townStreetPosts(townPlan()); console.log("posts ms", Date.now() - t0, posts.length);
const real = buildScenery(townPlan()).furniture!.spots;
const mine = posts.filter((p) => p.kind !== "tree");
console.log("real", real.length, "mine", mine.length, "same", real.every((r, i) => mine[i] && mine[i].x === r.x && mine[i].z === r.z && mine[i].kind === r.kind));
const k: Record<string, number> = {}; for (const p of posts) k[p.kind] = (k[p.kind] ?? 0) + 1; console.log(k);
