// Lane ARBOREAL: re-pin positions/PIN.json canopyRange (canopy-range.ts, canopy-graph.json, canopy-ways.json) after a change. node scripts/ark-canopy-pin.mjs
import fs from "node:fs"; import c from "node:crypto";
const D = "src/ark-scene/positions/";
const pin = JSON.parse(fs.readFileSync(D + "PIN.json", "utf8"));
for (const f of Object.keys(pin.canopyRange.sha256)) pin.canopyRange.sha256[f] = c.createHash("sha256").update(fs.readFileSync(D + f)).digest("hex");
fs.writeFileSync(D + "PIN.json", JSON.stringify(pin, null, 2) + "\n");
