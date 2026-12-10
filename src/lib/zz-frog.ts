import {abilitiesOf} from "@/ark-control/species";
import {jumpOf, jumpArc} from "@/ark-control/jump";
import {landGait} from "@/ark-scene/locomotion/gaits";
import table from "@/ark-scene/locomotion/land-gaits.json";
const sp = (table as {species: Record<string, string>}).species;
const kinds = Object.entries(sp).filter(([, g]) => g === "leap" || g === "hop").map(([s]) => s);
for (const s of kinds) {
    const a = abilitiesOf(s);
    const j = jumpOf(a);
    const arc = j ? jumpArc(j, a.run || a.walk, Math.max(a.run, a.walk)) : null;
    console.log(s, landGait(s), "swim", a.canSwim, "paddles", a.paddles, "D", a.D.toFixed(2), "walk", a.walk.toFixed(2), "run", a.run.toFixed(2), JSON.stringify(j), arc ? `arc L ${arc.length.toFixed(2)} h ${arc.height.toFixed(2)} t ${arc.time.toFixed(2)}` : "");
}
