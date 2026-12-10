import {canEat, intelProfile} from "@/ark-scene/intelligence-profile";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
const t = intelProfile("sumatran-tiger", null, 50);
console.log("tiger eats", [...t.eats], [...t.eatsSpecies].slice(0, 20), "size", behaviourProfile("sumatran-tiger").size, "hunt", t.hunt);
for (const s of ["pacific-black-duck", "wandering-whistling-duck", "limpkin", "red-deer", "mute-swan", "killdeer", "chital", "wild-boar"]) {
  const p = intelProfile(s, null, 50);
  console.log(s, "in", [...p.in], "size", behaviourProfile(s).size, "canEat", canEat(t, p, behaviourProfile("sumatran-tiger").size ?? null, behaviourProfile(s).size ?? null));
}
