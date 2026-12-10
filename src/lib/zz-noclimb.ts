import {abilitiesOf} from "@/ark-control/species";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import table from "@/ark-scene/behaviours.json";
const re = /(^|-)(cat|wildcat|genet|raccoon|rat|mouse|monitor|snake|python|boa|marten|squirrel|lynx|ocelot|margay|leopard|jaguar|serval|caracal|kinkajou|coati|civet|possum|opossum|dormouse|iguana|chameleon|anole|gecko|skink|bear|monkey|macaque|lemur|ape|gibbon|chimpanzee|bonobo|orangutan|tamarin|marmoset|capuchin|baboon|panda|weasel|stoat|mink|fisher|wolverine|tayra|binturong|cougar|puma|tiger|lion|cheetah|goat|ibex)(-|$)/;
for (const s of Object.keys((table as any).species)) {
  if (!re.test(s)) continue;
  const a = abilitiesOf(s); const p = behaviourProfile(s);
  if (!a.canClimb) console.log(s, "\tmove", p.move, "\tmoves", JSON.stringify((p as any).moves ?? (p as any).secondary ?? null));
}
