import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {drawnRocks} from "@/ark-scene/map/rocks";
test("count", async () => {
  const w = await openIsland("wild", {code: "test"});
  const by = new Map<string, number>();
  for (const s of w.solids ?? []) { const k = `${s.kind}:${s.shape}:${s.id.split(":").slice(0,2).join(":").replace(/\d+/g,"#")}`; by.set(k, (by.get(k) ?? 0) + 1); }
  console.log([...by].sort((a,b)=>b[1]-a[1]).slice(0,40));
  const r = drawnRocks(); const src = new Map<string, number>();
  for (const x of r) { const k = `${x.source}:${x.placed ? (typeof x.placed.shape === "string" ? x.placed.shape : x.placed.shape.style) : "box"}`; src.set(k, (src.get(k) ?? 0) + 1); }
  console.log(r.length, [...src]);
  const t = await openIsland("town", {code: "test"});
  const tb = new Map<string, number>();
  for (const s of t.solids ?? []) { if (s.kind !== "rock" && s.kind !== "log") continue; const k = `${s.kind}:${s.shape}:${s.id.replace(/[\d.-]+/g,"#")}`; tb.set(k, (tb.get(k) ?? 0) + 1); }
  console.log([...tb].sort((a,b)=>b[1]-a[1]).slice(0,40));
});
