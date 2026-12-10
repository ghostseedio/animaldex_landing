import {abilitiesOf, runCover} from "@/ark-control/species";
import {arkBody, arkStats} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
const before: Record<string, [number, number, number]> = {ostrich: [15.6, 32.4, 75.0], emu: [10.1, 20.2, 68.7], cheetah: [8.2, 25.4, 82.1], "african-lion": [4.2, 16.7, 67.3], "plains-zebra": [12.8, 29.7, 64.1], "gray-wolf": [6.2, 18.8, 67.8], "african-bush-elephant": [15.9, 42.9, 42.9], "domestic-goat": [6.6, 13.2, 58.2], "red-fox": [3.3, 9.9, 50.4], "komodo-dragon": [1.5, 6.0, 31.5], "domestic-horse": [10.3, 35.4, 62.7], pronghorn: [11.9, 23.7, 80.2]};
const k = (v: number) => (v * 3.6).toFixed(1);
console.log("kind | stat | walk | run before→after | sprint before→after | rig covers (km/h)");
for (const [slug, b] of Object.entries(before)) {
    const a = abilitiesOf(slug);
    const plan = intelProfile(slug).plan;
    const body = arkBody({model_slug: slug}, plan);
    const c = runCover(slug, body.display, body.metres);
    console.log(`${slug} | ${arkStats({model_slug: slug}).speed} | ${k(a.walk)} | ${b[1]}→${k(a.run)} | ${b[2]}→${k(a.sprint)} | ${c ? k(c) : "-"}`);
}
