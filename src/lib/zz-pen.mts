import {abilitiesOf} from "@/ark-control/species";
for (const s of ["ball-python","burmese-python","asian-vine-snake","reticulated-python","emerald-tree-boa"]) { const a = abilitiesOf(s); console.log(s, a.walk.toFixed(2), a.run.toFixed(2), a.sprint.toFixed(2)); }
