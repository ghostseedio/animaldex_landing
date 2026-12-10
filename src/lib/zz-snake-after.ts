import paces from "@/ark-control/snake-paces.json";
import {abilitiesOf} from "@/ark-control/species";
import {behaviourProfile, groundLengthsPerSecond, groundRunFactor, bodyLengthsPerSecond, runFactor} from "@/ark-scene/behaviour-profile";
import {arkBody} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {locoStyle} from "@/ark-scene/locomotion/styles";
const before = new Map<string, string>();
const out: string[] = [];
for (const [slug, row] of Object.entries((paces as any).species as Record<string, any[]>)) {
  const a = abilitiesOf(slug); const p = behaviourProfile(slug); const D = arkBody({model_slug: slug}, intelProfile(slug).plan).display;
  const clipWild = bodyLengthsPerSecond(p) * D * 3.6, clipRun = clipWild * runFactor(p);
  const ww = groundLengthsPerSecond(p) * D * 3.6, wr = ww * groundRunFactor(p);
  out.push(`${slug.padEnd(32)} ${row[3].padEnd(11)} ${String(locoStyle(slug, intelProfile(slug).plan).legless).padEnd(11)} L ${D.toFixed(2)} | steered walk ${(a.walk*3.6).toFixed(2)} run ${(a.run*3.6).toFixed(2)} sprint ${(a.sprint*3.6).toFixed(2)} hurriesAtWalk ${a.hurries} | wild walk ${clipWild.toFixed(2)}->${ww.toFixed(2)} run ${clipRun.toFixed(2)}->${wr.toFixed(2)} km/h`);
}
console.log(out.join("\n"));
