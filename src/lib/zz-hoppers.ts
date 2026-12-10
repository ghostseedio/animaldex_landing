import {behaviourProfile, runFactor} from "@/ark-scene/behaviour-profile";
import {abilitiesOf} from "@/ark-control/species";
import table from "@/ark-scene/behaviours.json";
const t = table as unknown as Record<string, unknown>;
const slugs = Object.keys((t.species ?? t) as Record<string, unknown>);
const out: string[] = [];
for (const s of slugs) {
    const p = behaviourProfile(s);
    if (p.fallback) continue;
    const hops = p.move === "hop" || (p.moves ?? []).includes("hop");
    if (hops && p.walkPace && !p.runPace) { const a = abilitiesOf(s); out.push(`${s} walk ${a.walk.toFixed(2)} run ${a.run.toFixed(2)} rf ${runFactor(p)}`); }
}
console.log(slugs.length, out.length); console.log(out.join("\n"));
