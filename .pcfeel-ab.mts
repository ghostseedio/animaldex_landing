import {catReachOf} from "@/ark-control/cat-reach"; import {abilitiesOf} from "@/ark-control/species";
for (const s of ["northern-pig-tailed-macaque","cheetah","bengal-tiger"]) { const a = abilitiesOf(s); console.log(s, JSON.stringify(catReachOf(s)), a.canClimb, a.climb, a.climbTopM, a.D); }
