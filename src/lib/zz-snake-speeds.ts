import table from "@/ark-scene/behaviours.json";
import {abilitiesOf} from "@/ark-control/species";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {arkStats} from "@/ark-scene/stats";
const slugs = new Set<string>();
for (const s of Object.keys((table as any).species)) slugs.add(s);
const out: string[] = [];
for (const slug of [...slugs].sort()) {
  const plan = intelProfile(slug).plan; const st = locoStyle(slug, plan);
  if (!st.legless || !/snake|python|boa|mamba|cobra|viper|adder|krait|anaconda|taipan|rattle|asp|racer|mamba/.test(slug)) continue;
  const a = abilitiesOf(slug); let speed: any = null; try { speed = (arkStats as any)({model_slug: slug})?.speed; } catch {}
  out.push(`${slug.padEnd(32)} ${String(st.legless).padEnd(12)} walk ${(a.walk * 3.6).toFixed(2)} run ${(a.run * 3.6).toFixed(2)} sprint ${(a.sprint * 3.6).toFixed(2)} km/h hurries ${a.hurries} stat ${speed}`);
}
console.log(out.length); console.log(out.join("\n"));
