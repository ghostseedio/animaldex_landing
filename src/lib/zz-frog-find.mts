import fs from "node:fs";
import {frogSwims} from "@/ark-scene/locomotion/frog-swim";
import {ALL, find} from "../../scripts/ark-profile-text.mts";
const d = JSON.parse(fs.readFileSync("/Users/lennybeadle/AnimalDex-work/real-reproduction/export.json", "utf8"));
const s = d.rows.flatMap((r: any) => r.r?.species ?? []);
const slugOf = (name: string) => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const RX = /\b(no free-swimming tadpole|without a free-swimming tadpole|develop(?:s|ment is)? direct(?:ly)?|direct development|rather than as swimming tadpoles|never enters? (?:the )?water|avoids? (?:open )?water)\b/i;
for (const r of s) { const slug = slugOf(r.name); if (!frogSwims(slug)) continue; const h = find(r, ALL, RX); if (h) console.log(slug, h.field, "|", h.phrase); }
console.log(Object.keys(s.find((r: any) => slugOf(r.name) === "hamiltons-frog")));
