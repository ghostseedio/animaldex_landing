import "@/lib/ark-world-v3-first";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
const t: any = new LazyTerrain(await openIsland("wild", {code: "p"}), 1 << 22);
const ids = new Map<string, number>();
for (const p of t.rocks.places) { const k = p.id.split(":").slice(0, 2).join(":").replace(/\d+$/, ""); ids.set(k, (ids.get(k) ?? 0) + 1); }
console.log([...ids].slice(0, 40));
const kinds = new Map<string, number>();
for (const s of t.solids?.all?.() ?? t.island?.solids ?? []) kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
console.log([...kinds]);
