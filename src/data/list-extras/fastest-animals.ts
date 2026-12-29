import type {ListExtras} from "@/data/list-extras/types";
import type {SourceLink, SourcedRow} from "@/lib/sourced-content";

const source = (name: string, url: string): SourceLink => ({name, url});
const guinness = source("Guinness World Records", "https://guinnessworldrecords.com/world-records/70929-fastest-bird-diving");
const sdz = (account: string) => source("San Diego Zoo Wildlife Alliance Library", `https://ielc.libguides.com/sdzg/factsheets/${account}/behavior`);
const adw = (account: string) => source("Animal Diversity Web", `https://animaldiversity.org/accounts/${account}/`);
const florida = (path: string) => source("Florida Museum of Natural History", `https://www.floridamuseum.ufl.edu/${path}/`);
const mammals = source("Journal of Zoology, 1983", "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf");
const texas = source("Texas Parks & Wildlife", "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/");
const whales = source("IFAW", "https://www.ifaw.org/international/journal/fastest-whales-dolphins-ocean");

function row(speciesSlug: string, sources: SourceLink[], ...cells: string[]): SourcedRow {
    return {cells, sources, speciesSlug};
}

const columns = ["Animal", "Top speed", "How it was found"];

export const fastestAnimalsExtras: ListExtras = {
    answer: "The peregrine falcon is the fastest animal in the world, at about 320 km/h (199 mph) in a hunting dive.",
    before: [
        {
            kind: "table",
            table: {
                id: "fastest-in-the-air",
                title: "Fastest animals in the air",
                intro: "Dives and level flight are different things, so the last column says which.",
                columns,
                ranked: true,
                rows: [
                    row("peregrine-falcon", [guinness], "Peregrine falcon", "320 km/h (199 mph)", "Dive, estimated"),
                    row("golden-eagle", [sdz("goldeneagle")], "Golden eagle", "240 to 320 km/h (149 to 199 mph)", "Dive, reported"),
                    row("red-tailed-hawk", [source("Syracuse University", "https://artsandsciences.syracuse.edu/alumni/nest-cam/top-10-facts-about-red-tailed-and-other-hawks/")], "Red-tailed hawk", "Up to 193 km/h (120 mph)", "Dive, reported"),
                    row("white-throated-needletail", [source("New Zealand Birds Online", "https://www.nzbirdsonline.org.nz/species/white-throated-needletail")], "White-throated needletail", "170 km/h (106 mph)", "Flapping flight, reported"),
                    row("bald-eagle", [florida("science/bald-eagle-specimen")], "Bald eagle", "About 160 km/h (99 mph)", "Dive, reported"),
                    row("common-loon", [source("National Park Service", "https://www.nps.gov/acad/learn/nature/loons.htm")], "Common loon", "Up to 113 km/h (70 mph)", "Flight, reported"),
                    row("common-swift", [source("Journal of Avian Biology, 2010", "https://lup.lub.lu.se/record/1568547")], "Common swift", "112 km/h (70 mph)", "Level flight, measured"),
                    row("alpine-swift", [adw("Tachymarptis_melba")], "Alpine swift", "110 km/h (68 mph)", "Flight, reported"),
                    row("wilsons-snipe", [adw("Gallinago_delicata")], "Wilson's snipe", "95 to 105 km/h (59 to 65 mph)", "Straight flight, estimated"),
                    row("mallard", [texas], "Mallard", "About 97 km/h (60 mph)", "When pressed, reported")
                ],
                note: "A strong wind from behind does not count. With one, race pigeons once averaged 177 km/h (110 mph), and a grey-headed albatross kept up 127 km/h (79 mph) for more than eight hours in an Antarctic storm.",
                noteSources: [source("Guinness World Records", "https://www.guinnessworldrecords.com/world-records/63785-fastest-pigeon-race"), source("PLOS ONE, 2012", "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0041449")]
            }
        },
        {
            kind: "table",
            table: {
                id: "fastest-on-land",
                title: "Fastest animals on land",
                intro: "Most land speeds were not timed with good instruments. Read them as estimates unless the row says otherwise.",
                columns,
                ranked: true,
                rows: [
                    row("cheetah", [sdz("cheetah")], "Cheetah", "Up to 112 km/h (70 mph)", "Commonly given; the best timed run was 102 km/h (64 mph)"),
                    row("blackbuck", [mammals], "Blackbuck", "105 km/h (65 mph)", "Collected from published figures"),
                    row("pronghorn", [adw("Antilocapra_americana")], "Pronghorn", "98 km/h (61 mph)", "Sprint, reported"),
                    row("goitered-gazelle", [mammals], "Goitered gazelle", "97 km/h (60 mph)", "Collected from published figures"),
                    row("springbok", [mammals], "Springbok", "97 km/h (60 mph)", "Collected from published figures"),
                    row("blue-wildebeest", [mammals], "Blue wildebeest", "80 km/h (50 mph)", "Collected from published figures"),
                    row("hartebeest", [adw("Alcelaphus_buselaphus")], "Hartebeest", "70 to 80 km/h (43 to 50 mph)", "Reported"),
                    row("reindeer", [adw("Rangifer_tarandus")], "Reindeer", "80 km/h (50 mph)", "Reported"),
                    row("saiga-antelope", [mammals], "Saiga antelope", "80 km/h (50 mph)", "Collected from published figures"),
                    row("black-tailed-jackrabbit", [texas], "Black-tailed jackrabbit", "Up to 72 km/h (45 mph)", "Over half a mile, reported")
                ]
            }
        },
        {
            kind: "table",
            table: {
                id: "fastest-in-the-water",
                title: "Fastest animals in the water",
                intro: "Speed in water is hard to measure, and many famous figures are old. This list uses what each source can show.",
                columns,
                ranked: true,
                rows: [
                    row("swordfish", [source("NOAA Fisheries", "https://www.fisheries.noaa.gov/species/north-atlantic-swordfish")], "Swordfish", "Up to 80 km/h (50 mph)", "Stated, no measurement given"),
                    row("wahoo", [florida("discover-fish/species-profiles/wahoo")], "Wahoo", "Up to 75 km/h (47 mph)", "Recorded in short bursts"),
                    row("bluefin-tuna", [florida("discover-fish/species-profiles/bluefin-tuna")], "Bluefin tuna", "Up to 72 km/h (45 mph)", "Stated, no measurement given"),
                    row("dolphin", [whales], "Short-beaked common dolphin", "Up to 60 km/h (37 mph)", "Reported"),
                    row("sei-whale", [whales], "Sei whale", "Over 55 km/h (34 mph)", "Reported"),
                    row("orca", [source("Live Science", "https://www.livescience.com/59822-fastest-animals.html")], "Orca", "About 55 km/h (34 mph)", "Reported as possible beside a boat"),
                    row("fin-whale", [whales], "Fin whale", "40 km/h (25 mph)", "Reported"),
                    row("common-minke-whale", [whales], "Common minke whale", "About 39 km/h (24 mph)", "Reported"),
                    row("blue-whale", [whales], "Blue whale", "Over 32 km/h (20 mph)", "Short bursts, reported"),
                    row("sailfish", [source("Integrative and Comparative Biology, 2015", "https://doi.org/10.1093/icb/icv017"), source("Biology Open, 2016", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5087677/"), source("Guinness World Records", "https://www.guinnessworldrecords.com/world-records/70737-fastest-fish")], "Sailfish", "About 25 km/h (16 mph), not above 36 km/h", "Measured while hunting")
                ],
                note: "Sailfish are often given 110 km/h. That comes from a fishing trial between 1910 and 1925, when one took 91 m of line off a reel in 3 seconds. A 2016 study of its muscles put the limit at 36 to 54 km/h. High figures for marlin and swordfish are of the same kind: they are not measurements of the fish swimming."
            }
        }
    ]
};
