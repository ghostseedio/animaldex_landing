import fs from "node:fs";
import {frogSwims} from "@/ark-scene/locomotion/frog-swim";
const d = JSON.parse(fs.readFileSync("/Users/lennybeadle/AnimalDex-work/real-reproduction/export.json", "utf8"));
const s = d.rows.flatMap((r: any) => r.r?.species ?? []);
const slugOf = (name: string) => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const fields = ["typical_habitat", "interesting_facts", "signature_traits", "species_spotlight", "diet_summary", "sleep_pattern", "species_subtitle_story", "female_offspring_notes"];
for (const r of s) {
    const slug = slugOf(r.name);
    if (!frogSwims(slug)) continue;
    const text = fields.map((f) => (Array.isArray(r[f]) ? r[f].join(" ") : r[f] ?? "")).join(" ");
    const hits = text.match(/[^.]*\b(water|swim\w*|aquatic|pond|stream|pool|dry|desert|direct develop\w*|never|without)\b[^.]*\./gi) ?? [];
    console.log("==", slug, r.family_name);
    for (const h of hits.slice(0, 6)) console.log("   ", h.trim().slice(0, 200));
}
