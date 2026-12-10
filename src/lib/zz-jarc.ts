import {abilitiesOf} from "@/ark-control/species";
import {jumpArc, jumpOf} from "@/ark-control/jump";
for (const slug of ["domestic-dog", "gray-wolf", "red-fox", "domestic-cat", "ostrich", "red-deer", "impala"]) {
  const a = abilitiesOf(slug); const j = jumpOf(a);
  console.log(slug, "r", a.radius.toFixed(2), "run", a.run.toFixed(2), "jump", JSON.stringify(j), j ? JSON.stringify(jumpArc(j, a.run, a.run)) : "");
}
