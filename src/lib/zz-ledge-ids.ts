import {townWorldOrigin} from "@/ark-scene/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
const S = townWorldSampler(launchEnclosures(), townWorldOrigin());
for (const tag of ["cliff_ledge", "tree_hollow", "rock_top"] as const) {
    const pts = S.attachPoints(tag);
    const kinds = new Map<string, number>();
    for (const p of pts) { const k = p.id.split(":").slice(0, 2).join(":"); kinds.set(k, (kinds.get(k) ?? 0) + 1); }
    console.log(tag, pts.length, [...kinds].map(([k, v]) => `${k}=${v}`).join(" "), "e.g.", pts.slice(0, 2).map((p) => p.id).join(" | "));
}
