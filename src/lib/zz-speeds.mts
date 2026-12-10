import {abilitiesOf} from "@/ark-control/species";
import {arkBody, arkStats} from "@/ark-scene/stats";
import {behaviourProfile, GAIT_CADENCE} from "@/ark-scene/behaviour-profile";
import {sprintPace} from "@/ark-scene/locomotion/flee";
import {intelProfile} from "@/ark-scene/intelligence-profile";
const kinds = (process.argv[2] ?? "ostrich,emu,cheetah,african-lion,plains-zebra,gray-wolf,african-bush-elephant,domestic-goat,red-fox,european-rabbit,komodo-dragon,pronghorn,domestic-horse").split(",");
console.log("slug\tstat\tD\twalk\trun\tsprint\ttop(L1)\tnoSlide (km/h)");
for (const slug of kinds) {
    const a = abilitiesOf(slug);
    const plan = intelProfile(slug).plan;
    const D = arkBody({model_slug: slug}, plan).display;
    const stat = arkStats({model_slug: slug}).speed;
    const p = behaviourProfile(slug);
    const k = (v: number) => (v * 3.6).toFixed(1);
    const noSlide = p.gait ? p.gait * GAIT_CADENCE * D : NaN;
    console.log(`${slug}\t${stat}\t${D.toFixed(2)}\t${k(a.walk)}\t${k(a.run)}\t${k(a.sprint)}\t${k(sprintPace({plan, slug, length: D, speedStat: stat}))}\t${k(noSlide)}`);
}
