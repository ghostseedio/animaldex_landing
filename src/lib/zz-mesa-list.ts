import "@/lib/ark-world-v3-first";
import {COLUMN_KINDS, landformPieces} from "@/ark-scene/islands/wild/art/landforms";
const rows = landformPieces().map((p, n) => ({n, asset: p.asset, col: Boolean(COLUMN_KINDS[p.asset as keyof typeof COLUMN_KINDS]), x: Math.round(p.x), z: Math.round(p.z), y: +p.y.toFixed(1), scale: +p.scale.toFixed(2), stretch: +(p.stretch ?? 1).toFixed(2), float: Boolean(p.float), lie: Boolean(p.lie), d: Math.round(Math.hypot(p.x, p.z))}));
const by = new Map<string, number>();
for (const r of rows) by.set(`${r.asset}${r.col ? " (column)" : ""}`, (by.get(`${r.asset}${r.col ? " (column)" : ""}`) ?? 0) + 1);
console.log(Array.from(by.entries()).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  "));
console.log(rows.filter((r) => /butte|mesa|stack|table/i.test(r.asset)).sort((a, b) => a.d - b.d).slice(0, 15).map((r) => JSON.stringify(r)).join("\n"));
console.log("COLUMN_KINDS", JSON.stringify(COLUMN_KINDS));
