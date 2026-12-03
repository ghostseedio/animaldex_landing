// PC-FEEL (coordinator 70 for the owner, 2026-12-04): an insect's or other arthropod's measured walk and top run in body
// lengths a second, cited per group, for the steered paces (`src/ark-control/species.ts`) and the wild ones
// (`src/ark-scene/behaviour-profile.ts` groundLengthsPerSecond / groundRunFactor).
// usage: node scripts/ark-arthropod-paces.mjs [plans.json]   (default ~/animaldex-talking-models/rig/plans.json, the rig
// build's per-species taxonomy) > src/ark-control/arthropod-paces.json
import fs from "node:fs";
import os from "node:os";

const plansPath = process.argv[2] ?? `${os.homedir()}/animaldex-talking-models/rig/plans.json`;
const plans = JSON.parse(fs.readFileSync(plansPath, "utf8")).species;
const bodies = JSON.parse(fs.readFileSync(new URL("../src/ark-scene/map/body.json", import.meta.url), "utf8"));

const TRIPOD = "insects walk in a tripod over about 5-30 body lengths/s ('Universal features in panarthropod inter-limb coordination during forward walking', arXiv 2104.01203, 2021)";
// [walk, top run] in body lengths a second, and where they come from. "est." where no measurement was found.
const GROUPS = {
    cockroach: [12, 50, "Periplaneta americana runs at up to 1.5 m/s, 50 body lengths/s (Full & Tu 1991, J Exp Biol 156:215); Blaberus discoidalis at most about 25, walking freely at about half its escape speed (Full & Tu 1990, J Exp Biol 148:129, as cited in PMC3102013); walk est. 12"],
    beetle: [4, 20, "Namib dung beetles (Pachysoma) walk in a tripod at 3.1-4.2 body lengths/s and gallop at up to 20 (Smolka, Byrne, Scholtz & Dacke 2013, Current Biology 23:R913); est. the same for beetles that walk"],
    "tiger-beetle": [4, 120, "Cicindela hudsoni about 2.5 m/s, about 125 body lengths/s (Kamoun & Hogenhout 1996, J Insect Behav 9; UF Book of Insect Records ch. 39 'Fastest Runner'); walk as other beetles (Smolka et al. 2013, Current Biology 23:R913)"],
    fly: [11, 18, "Drosophila walking freely: 7.2-44.7 mm/s, most often 28 mm/s, a fly about 2.5 mm long (Mendes, Bartos, Akay, Marka & Mann 2013, eLife 2:e00231): about 11 body lengths/s, 18 at most"],
    ant: [10, 40, "Cataglyphis fortis runs at up to about 0.4 m/s on the level, about 40 body lengths/s (Seidl & Wehner 2008, Front Zool 5:8); the Saharan silver ant's 108 (Pfeffer, Wahl, Wittlinger & Wolf 2019, J Exp Biol 222:jeb208454) is the record; walk est. 10, as Drosophila's usual (Mendes et al. 2013, eLife 2:e00231)"],
    spider: [4, 54, "Hololena funnel-web spiders run at times over 70 body lengths/s, with aerial phases from about 54 (Spagna, Valdivia & Mohan 2011, J Arachnol 39:84); a tarantula's sprint 4-10 (Booster, Su, Adolph & Ahn 2015, J Exp Biol 218:977); walk est. 4"],
    tarantula: [4, 10, "Aphonopelma hentzi sprints at 3.97 body lengths/s at 17 C and 10.1 at 38 C (Booster, Su, Adolph & Ahn 2015, J Exp Biol 218:977); walk est. the cool sprint"],
    arachnid: [2, 10, "est.: no measured walk found for scorpions, whip scorpions, harvestmen, solifuges, ticks or mites; held to a tarantula's warm sprint, 10 body lengths/s (Booster et al. 2015, J Exp Biol 218:977)"],
    "stick-insect": [1, 1, "adult stick insects scarcely walk faster than 1 body length/s on the flat, and do not run (arXiv 2104.01203, 2021)"],
    mantis: [1.5, 5, `est.: a sit-and-wait stalker, between a stick insect's 1 body length/s and the slow end of the tripod range; ${TRIPOD}`],
    grasshopper: [2, 6, `est.: walks between hops; ${TRIPOD}`],
    bug: [3, 8, `est.: ${TRIPOD}`],
    moth: [1, 2, "est.: an adult moth or butterfly walks only a step or two on a flower or leaf (it flies)"],
    dragonfly: [1, 1, "est.: an adult dragonfly or damselfly perches and barely walks (it flies)"],
    insect: [4, 15, `est.: ${TRIPOD}`],
    caterpillar: [0.06, 0.06, "Manduca sexta fifth instars (about 6 cm) crawl at 0.37 +/- 0.13 cm/s (van Griethuijsen & Trimmer 2009, J Exp Biol 212:1455; SICB abstract 'Climbing on the floor'): about 0.06 body lengths/s, and never run"],
    crab: [2, 50, "ghost crabs run at up to 2.1 m/s on hard sand (Burrows & Hoyle 1973, J Exp Zool 'The mechanism of rapid running in the ghost crab, Ocypode ceratophthalma'), about 50 body lengths/s; walk est. 2"],
    crayfish: [2, 3, "red swamp crayfish (about 4 cm carapace) walk at 18.5 +/- 2.8 cm/s in an aquarium (table in arXiv 2506.15922): about 2 body lengths/s; est. the same for lobsters, prawns and shrimps on foot; run est. 3"],
    isopod: [3, 6, `est.: woodlice walk steadily and speed up in the dry (Animal Diversity Web, Porcellio scaber); ${TRIPOD}`],
    centipede: [4, 15, "centipedes run at up to about 15 body lengths/s; a house centipede about 0.4 m/s, about 10 (Oxford University Press blog, 'House centipede'; UWM Field Station 'Bug of the week'); walk est. 4"],
    millipede: [0.5, 0.5, "est.: slow, deliberate walkers that never run (Science Focus, 'Centipede versus millipede')"],
    "horseshoe-crab": [0.5, 1, "est.: a slow walker on the sea floor and the beach"],
    "sea-spider": [0.3, 0.3, "est.: a slow walker on the sea floor"],
};

const ARACHNID = new Set(["Scorpiones", "Amblypygi", "Uropygi", "Pseudoscorpiones", "Opiliones", "Ixodida", "Mesostigmata", "Trombidiformes", "Solifugae"]);
const INSECT_ORDER = {Coleoptera: "beetle", Hymenoptera: "ant", Diptera: "fly", Phasmida: "stick-insect", Mantodea: "mantis", Orthoptera: "grasshopper", Hemiptera: "bug", Lepidoptera: "moth", Odonata: "dragonfly"};

function groupOf(slug, cls, order) {
    if (/caterpillar|larva|grub|maggot|inchworm|silkworm|hornworm/.test(slug)) return "caterpillar";
    if (cls === "Insecta" || cls === "Collembola") {
        if (/tiger-beetle/.test(slug)) return "tiger-beetle";
        if (order === "Blattodea") return /termite/.test(slug) ? "ant" : "cockroach";
        return INSECT_ORDER[order] ?? "insect";
    }
    if (cls === "Arachnida") {
        if (order === "Araneae") return /tarantula|birdeater/.test(slug) ? "tarantula" : "spider";
        return ARACHNID.has(order) ? "arachnid" : null;
    }
    if (cls === "Malacostraca") {
        if (order === "Decapoda") return /crab/.test(slug) ? "crab" : "crayfish";
        if (order === "Stomatopoda") return "crayfish";
        if (order === "Isopoda" || order === "Amphipoda") return "isopod";
        return null;
    }
    if (cls === "Chilopoda") return "centipede";
    if (cls === "Diplopoda") return "millipede";
    if (cls === "Merostomata") return "horseshoe-crab";
    if (cls === "Pycnogonida") return "sea-spider";
    return null;
}

const species = {};
for (const slug of [...(bodies.i ?? [])].sort()) {
    const t = plans[slug]?.taxonomy ?? {};
    const group = groupOf(slug, t.class_name ?? null, t.order_name ?? null);
    if (group) species[slug] = group;
}
const used = new Set(Object.values(species));
process.stdout.write(JSON.stringify({
    about: "PC-FEEL (coordinator 70 for the owner, 2026-12-04: 'measure every insect and arthropod's steered speed against real figures in body lengths per second, cited; clamp to real values'). Per group [walk, top run] in body lengths a second of the animal's own drawn length, cited per group (est. rows say so); `species` maps each walking arthropod to its group, from the rig build's taxonomy (scripts/ark-arthropod-paces.mjs). Neither the steered walk, run and sprint (ark-control/species.ts) nor the wild schedule's walk and run (behaviour-profile.ts groundLengthsPerSecond, groundRunFactor: behaviour-schedule.ts, behaviour-recipes.ts) go over them.",
    groups: Object.fromEntries(Object.entries(GROUPS).filter(([g]) => used.has(g))),
    species,
}, null, 1) + "\n");
