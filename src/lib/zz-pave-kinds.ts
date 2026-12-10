import {pavementGraph} from "@/ark-scene/humans/pavements";
const g = pavementGraph(); const k: Record<string, number> = {}; for (const e of g.edges) k[e.kind] = (k[e.kind] ?? 0) + 1; console.log(JSON.stringify(k));
