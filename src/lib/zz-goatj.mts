import {abilitiesOf} from "@/ark-control/species";
import {jumpOf} from "@/ark-control/jump";
for (const s of ["alpine-ibex","mountain-goat","chamois","markhor","siberian-ibex","nubian-ibex","walia-ibex","himalayan-tahr","domestic-goat","pygmy-goat","bighorn-sheep","barbary-sheep","dall-sheep","himalayan-goral"]) {
  const a = abilitiesOf(s); const j = jumpOf(a);
  console.log(s, "D", a.D.toFixed(2), "h", a.height.toFixed(2), "walk", a.walk.toFixed(2), "run", a.run.toFixed(2), "climb", a.canClimb, "slope", a.maxSlope, "jump", j && `${j.kind} L${j.length.toFixed(2)} H${j.height.toFixed(2)}`);
}
