// Lane ARBOREAL: re-pin positions/PIN.json canopyRange (canopy-range.ts, canopy-graph.json, canopy-graph-v3.json,
// canopy-ways.json) after a change, and publish the v3 graph's gzip copy for the edge (public/ark/engine/<name>.<sha12>.json.gz,
// voyage-world engine-deps' pattern: too big to bundle). node scripts/ark-canopy-pin.mjs
import fs from "node:fs"; import c from "node:crypto"; import z from "node:zlib";
const D = "src/ark-scene/positions/";
const pin = JSON.parse(fs.readFileSync(D + "PIN.json", "utf8"));
pin.canopyRange.sha256["canopy-graph-v3.json"] ??= "";
for (const f of Object.keys(pin.canopyRange.sha256)) pin.canopyRange.sha256[f] = c.createHash("sha256").update(fs.readFileSync(D + f)).digest("hex");
fs.writeFileSync(D + "PIN.json", JSON.stringify(pin, null, 2) + "\n");
const sha = pin.canopyRange.sha256["canopy-graph-v3.json"];
const out = `public/ark/engine/canopy-graph-v3.${sha.slice(0, 12)}.json.gz`;
for (const old of fs.readdirSync("public/ark/engine")) if (old.startsWith("canopy-graph-v3.") && `public/ark/engine/${old}` !== out) fs.unlinkSync(`public/ark/engine/${old}`);
if (!fs.existsSync(out)) fs.writeFileSync(out, z.gzipSync(fs.readFileSync(D + "canopy-graph-v3.json"), {level: 9}));
console.log(JSON.stringify(pin.canopyRange.sha256, null, 1), out);
