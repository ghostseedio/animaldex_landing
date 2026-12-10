import {abilitiesOf} from "@/ark-control/species";
import {jumpOf} from "@/ark-control/jump";
for (const s of ["sumatran-tiger", "bengal-tiger", "african-lion", "lion", "leopard", "african-leopard", "jaguar", "clouded-leopard", "cheetah", "red-fox", "domestic-cat"]) {
  try { const a = abilitiesOf(s) as any; console.log(s, {D: a.D, h: +a.height.toFixed(2), climb: a.canClimb, swim: a.canSwim, jump: jumpOf(a)}); } catch (e) { console.log(s, "?", String(e).slice(0, 80)); }
}
