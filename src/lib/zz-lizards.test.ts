import "@/lib/ark-world-v3-first";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
test("l", () => {
  for (const s of ["common-wall-lizard","western-fence-lizard","green-anole","mediterranean-house-gecko","tokay-gecko","blue-tongued-skink","five-lined-skink","common-lizard","sand-lizard","eastern-fence-lizard","leopard-gecko","house-mouse","red-fox","european-hedgehog","green-iguana","bearded-dragon","common-collared-lizard"]) {
    try { const a = abilitiesOf(s); console.log(s, JSON.stringify({D: a.D, r: a.radius, h: a.height, climb: a.canClimb, slope: a.maxSlope, walk: a.walk})); } catch (e) { console.log(s, "none"); }
  }
});
