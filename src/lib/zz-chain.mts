// Probe (never commit)
import {abilitiesOf} from "@/ark-control/species";
import {jumpArc, jumpOf} from "@/ark-control/jump";
for (const slug of ["alpine-ibex", "mountain-goat", "chamois"]) { const a = abilitiesOf(slug); const j = jumpOf(a)!; const arc = jumpArc(j, a.run, Math.max(a.run, a.walk)); console.log(slug, "run", a.run.toFixed(2), "arc L", arc.length.toFixed(2), "H", arc.height.toFixed(2), "T", arc.time?.toFixed?.(2)); }
