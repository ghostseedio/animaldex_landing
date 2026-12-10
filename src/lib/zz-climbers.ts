import {abilitiesOf} from "@/ark-control/species";
import table from "@/ark-scene/behaviours.json";
const slugs = Object.keys((table as any).species);
const out: string[] = [];
for (const s of slugs) { const a = abilitiesOf(s); if (a.canClimb && a.climb > 0) out.push(`${s}\t${a.climb.toFixed(3)}\t${a.walk.toFixed(3)}\t${a.D.toFixed(2)}\t${a.maxSlope}`); }
console.log(out.length); console.log(out.join("\n"));
