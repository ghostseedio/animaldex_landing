// Lane SURFACES (coordinator 70 for the owner, 2026-12-05: "the ball python slithers too fast; fix it and other snakes
// maybe; it should be in line with the stats"). Every snake's measured crawl, hurried crawl and top burst (m/s, cited per
// group), turned into body lengths a second of its own adult drawn length (`arkBody`), for the steered paces
// (`src/ark-control/species.ts`) and the wild ones (`src/ark-scene/behaviour-profile.ts` groundLengthsPerSecond /
// groundRunFactor), as `arthropod-paces.json` does for insects.
// usage: npx tsx scripts/ark-snake-paces.mts [plans.json]   (default ~/animaldex-talking-models/rig/plans.json, the rig
// build's per-species taxonomy) > src/ark-control/snake-paces.json
import fs from "node:fs";
import os from "node:os";

import {arkBody} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import table from "@/ark-scene/behaviours.json";

const plansPath = process.argv[2] ?? `${os.homedir()}/animaldex-talking-models/rig/plans.json`;
const plans = JSON.parse(fs.readFileSync(plansPath, "utf8")).species as Record<string, {taxonomy?: {class_name?: string; family_name?: string}}>;

const RATTLER = "most rattlesnakes reach about 3-5 km/h (2-3 mph) in short bursts in lateral undulation (scienceinsights.org, 'How fast are rattlesnakes?')";
const GARTER = "wandering garter snakes' mean maximum crawl 0.74 m/s at 34.5 C (Stevenson, Peterson & Tsuji 1985, Physiol Zool 58:46, 'The thermal dependence of locomotion, tongue flicking, digestion, and oxygen consumption in the wandering garter snake')";
// [walk, hurried crawl, top burst] in m/s, and where they come from. "est." where no measurement was found.
const GROUPS: Record<string, [number, number, number, string]> = {
    constrictor: [0.28, 0.45, 0.45, "pythons and boas creep by rectilinear locomotion, straight on the belly (Animal Diversity Web, Python regius; boas in Newman & Jayne 2018, J Exp Biol 221:jeb166199, 'Crawling without wiggling'); a ball python about 1-1.6 km/h, about 1 mph at most on open ground (owner's figure; enviroliteracy.org 'How fast can a ball python slither?'); est. the same for the other pythons, boas and anacondas"],
    viper: [0.17, 1.0, 1.0, `sidewinding Crotalus cerastes measured at 0.5-0.6 km/h on a treadmill (Secor, Jayne & Bennett 1992, J Exp Biol 163:1): walk; ${RATTLER}: hurried; est. the same for the other vipers and pit vipers (the 29 km/h popular figure for the sidewinder has no source)`],
    colubrid: [0.3, 0.75, 0.75, `${GARTER}; walk est. 0.3; est. the same for rat snakes, milk, corn, garter and other active colubrids`],
    racer: [0.35, 1.3, 1.3, "a red racer, one of the fastest snakes, about 1.3 m/s (as cited in Hu, Nirody, Scott & Shelley 2009, PNAS 106:10081, PMC2700932); est. the same for the eastern indigo and the boomslang, fast active foragers; walk est. 0.35"],
    cobra: [0.35, 1.3, 1.3, "est.: as a racer, about 1.3 m/s (PMC2700932); the popular 19 km/h for the king cobra has no measured source; walk est. 0.35"],
    mamba: [0.5, 3.0, 4.4, "black mamba: 11 km/h measured over 43 m (the German source cited at Wikipedia 'Talk:Mamba'), up to 16 km/h for short distances (Wikipedia 'Black mamba'; Guinness World Records 'Fastest land snake', 16-19 km/h in bursts); walk est. 0.5"],
    slow: [0.12, 0.4, 0.4, `est.: heavy-bodied, burrowing or water snakes that are slow on land (hognoses, wolf and cat snakes, sunbeam and mole snakes, the tentacled snake, sea kraits), a little over half a garter snake's crawl (${GARTER})`],
};

const FAMILY: Record<string, string> = {
    Pythonidae: "constrictor", Boidae: "constrictor", Viperidae: "viper", Colubridae: "colubrid", Elapidae: "cobra",
    Pseudoxyrhophiidae: "slow", Xenopeltidae: "slow", Atractaspididae: "slow", Homalopsidae: "slow",
};
const BY_SLUG: Record<string, string> = {
    "black-mamba": "mamba",
    "eastern-indigo-snake": "racer", boomslang: "racer",
    "western-hognose-snake": "slow", "common-wolf-snake": "slow", "yellow-lipped-sea-krait": "slow",
};

const species: Record<string, [number, number, number, string]> = {};
const slugs = new Set([...Object.keys(plans), ...Object.keys((table as unknown as {species: Record<string, unknown>}).species)]);
for (const slug of [...slugs].sort()) {
    const group = BY_SLUG[slug] ?? FAMILY[plans[slug]?.taxonomy?.family_name ?? ""];
    if (!group) continue;
    const D = arkBody({model_slug: slug}, intelProfile(slug).plan).display;
    if (!(D > 0)) continue;
    const [w, r, t] = GROUPS[group];
    const lps = (v: number) => Math.round((v / D) * 10000) / 10000;
    species[slug] = [lps(w), lps(r), lps(t), group];
}
const used = new Set(Object.values(species).map((row) => row[3]));
process.stdout.write(JSON.stringify({
    about: "Lane SURFACES (coordinator 70 for the owner, 2026-12-05: 'the ball python slithers too fast; it should be in line with the stats'). Per group [walk, hurried crawl, top burst] in m/s, cited (est. rows say so); per species the same in body lengths a second of its adult drawn length (`arkBody` display) and its group (scripts/ark-snake-paces.mts). Neither the steered walk, run and sprint (ark-control/species.ts) nor the wild schedule's walk and run (behaviour-profile.ts groundLengthsPerSecond, groundRunFactor) go over them; a snake hurries at its hurried crawl, its slither wave played by the distance it covers (`locomotion/legless.ts`), so it slows with it.",
    groups: Object.fromEntries(Object.entries(GROUPS).filter(([g]) => used.has(g))),
    species,
}, null, 1) + "\n");
