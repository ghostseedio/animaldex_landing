import type {ListExtras} from "@/data/list-extras/types";
import {rarestTop, rarestRanks} from "@/data/rarest-animal-counts";
import type {CountRank} from "@/data/sourced-rankings";
import type {SourceLink, SourcedRow} from "@/lib/sourced-content";

const redList = (path: string): SourceLink => ({name: "IUCN Red List page", url: `https://www.iucnredlist.org/species/${path}`});

const lastTwoRhinos: SourceLink = {name: "Ol Pejeta Conservancy, November 2026", url: "https://www.olpejetaconservancy.org/2026/11/14/ol-pejeta-faces-rhino-conservation-challenges-as-population-growth-adds-pressure-on-habitat/"};
const rhinoEmbryos: SourceLink = {name: "Ol Pejeta Conservancy, April 2026", url: "https://www.olpejetaconservancy.org/2026/04/22/new-embryo-boosts-survival-chances-for-the-northern-white-rhino/"};
const turtle: SourceLink = {name: "Mongabay, 2025", url: "https://news.mongabay.com/2025/02/can-a-new-dna-test-un-extinct-the-worlds-rarest-turtle/"};
const gibbon: SourceLink = {name: "Chinese Academy of Sciences, 2026", url: "https://english.cas.cn/newsroom/research-news/202602/t20260224_1151097.shtml"};
const albatrosses: SourceLink = {name: "ACAP, summary of albatross status 2024", url: "https://www.acap.aq/documents/meeting-of-the-parties/mop8/mop8-meeting-documents/4907-mop8-doc-13/file"};

/** A row for an animal of the ranking, from the same count the ranking shows. */
function counted(speciesSlug: string, name: string, year?: string): SourcedRow {
    const rank = [...rarestTop, ...rarestRanks].find((own) => own.speciesSlug === speciesSlug) as CountRank;

    return {
        speciesSlug,
        cells: [name, rank.printed, year ?? String(rank.year), rank.category],
        sources: [rank.countSource, {name: "IUCN Red List page", url: rank.iucnUrl}]
    };
}

export const rarestAnimalsExtras: ListExtras = {
    answer: "Only 2 northern white rhinos are left, both females (November 2026), and only 2 or 3 Yangtze giant softshell turtles are known (2025). In the ranking below, the Hawaiian crow comes first, with 5 birds living in the wild (2026).",
    before: [
        {
            kind: "table",
            table: {
                id: "rarest-on-earth",
                title: "The rarest animals on Earth",
                intro: "Fewest first, with animals that are not in our catalogue too. The northern white rhino lives under guard in Kenya and is not living wild.",
                columns: ["Animal", "How many", "Year", "IUCN category"],
                ranked: true,
                rows: [
                    {cells: ["Northern white rhinoceros", "2, both female", "2026", "Critically Endangered"], sources: [lastTwoRhinos, rhinoEmbryos, redList("4183/45813838")]},
                    {cells: ["Yangtze giant softshell turtle", "2 or 3 known", "2025", "Critically Endangered"], sources: [turtle, redList("39621/2931537")]},
                    counted("hawaiian-crow", "Hawaiian crow"),
                    counted("vaquita", "Vaquita"),
                    counted("lord-howe-island-stick-insect", "Lord Howe Island stick insect"),
                    counted("red-wolf", "Red wolf"),
                    counted("sumatran-rhinoceros", "Sumatran rhinoceros"),
                    {cells: ["Hainan gibbon", "About 42", "2024", "Critically Endangered"], sources: [gibbon, redList("41643/17969392")]},
                    counted("javan-rhinoceros", "Javan rhinoceros"),
                    counted("red-handfish", "Red handfish"),
                    {cells: ["Amsterdam albatross", "66 breeding pairs", "2023", "Endangered"], sources: [albatrosses, redList("22698310/132397831")]},
                    counted("madagascar-pochard", "Madagascar pochard"),
                    counted("amur-leopard", "Amur leopard"),
                    counted("hirola", "Hirola"),
                    counted("dusky-gopher-frog", "Dusky gopher frog")
                ],
                note: "The counts do not all measure the same thing: some are of adults, one park or breeding pairs. The full ranking says which."
            }
        }
    ],
    after: [
        {
            kind: "table",
            table: {
                id: "nobody-could-count",
                title: "Perhaps rarer still, but nobody could count them",
                intro: "These animals are not ranked, because there is no count of the whole species to rank them by.",
                columns: ["Animal", "What is known", "IUCN category"],
                rows: [
                    {
                        cells: ["Saola", "A forest ox of Laos and Vietnam, last confirmed by a camera trap in 2013. Fewer than 50 are thought to remain, but none has been counted.", "Critically Endangered"],
                        sources: [{name: "Mongabay, 2026", url: "https://news.mongabay.com/2026/10/search-for-the-asian-unicorn-faces-an-uncertain-future-amid-funding-losses/"}, redList("18597/166485696")]
                    },
                    {
                        cells: ["Night parrot", "An Australian night bird, missing for more than a century until 2013. Known groups hold tens of birds; the total is not known.", "Critically Endangered"],
                        sources: [{name: "University of Western Australia, 2024", url: "https://www.uwa.edu.au/news/article/2024/september/breakthrough-discovery-indigenous-rangers-in-outback-wa-find-up-to-50-night-parrots-one-of-australias-most-elusive-birds"}, redList("22685237/211825128")]
                    },
                    {
                        cells: ["Dama gazelle", "A large gazelle of the Sahara. Surely under 200 are left in the wild in Chad and Niger, says Sahara Conservation. That is a judgement, not a count.", "Critically Endangered"],
                        sources: [{name: "Sahara Conservation", url: "https://saharaconservation.org/sahel-and-sahara-fauna/dama-gazelle/"}, redList("8968/280381412")]
                    },
                    {
                        cells: ["Addax", "A desert antelope. A released herd in Chad numbers more than 140, but the few that never left the wild have not been counted.", "Critically Endangered"],
                        sources: [{name: "Sahara Conservation", url: "https://saharaconservation.org/sahel-and-sahara-fauna/addax/"}, redList("512/50180603")]
                    },
                    {
                        cells: ["Ploughshare tortoise", "A Madagascar tortoise taken for the pet trade. A study guessed 500 older animals in 2015; poaching since has left an unknown, very low number.", "Critically Endangered"],
                        sources: [{name: "Oryx study of the illegal trade", url: "https://www.cambridge.org/core/services/aop-cambridge-core/content/view/C1DA78BBC0307B96B1C3A75C723BA54E/S0030605317001880a.pdf/illegal_pet_trade_is_driving_madagascars_ploughshare_tortoise_to_extinction.pdf"}, redList("9016/12950950")]
                    },
                    {
                        cells: ["Axolotl", "Its canals in Mexico City held an estimated 6,000 per square kilometre in 1998 and 36 in 2014. Those are densities, not a total.", "Critically Endangered"],
                        sources: [{name: "Conservation International", url: "https://www.conservation.org/blog/axolotls-are-on-the-brink-can-we-bring-them-back"}, redList("1095/53947343")]
                    },
                    {
                        cells: ["Tooth-billed pigeon", "Samoa's manumea. A 2025 search saw it five times, perhaps the same birds again. Nobody knows how many are left.", "Critically Endangered"],
                        sources: [{name: "Smithsonian Magazine", url: "https://www.smithsonianmag.com/smart-news/elusive-critically-endangered-bird-and-one-of-the-closest-living-relatives-of-dodos-was-spotted-for-the-first-time-in-five-years-180987933/"}, redList("22691890/266433917")]
                    },
                    {
                        cells: ["Pygmy three-toed sloth", "It lives on one island off Panama. A 2012 count found 79 in the mangroves, but it also lives inland, where the total is only guessed.", "Critically Endangered"],
                        sources: [{name: "ScienceDaily, on the 2015 study", url: "https://www.sciencedaily.com/releases/2015/06/150626083921.htm"}, redList("61925/210445926")]
                    },
                    {
                        cells: ["Siamese crocodile", "No one knows how many are left in the wild. The latest estimate for Cambodia, its main stronghold, is about 400.", "Critically Endangered"],
                        sources: [{name: "Fauna & Flora", url: "https://www.fauna-flora.org/siamese-crocodile/"}, redList("5671/3048087")]
                    }
                ]
            }
        },
        {
            kind: "answers",
            id: "rarest-questions",
            title: "Questions about the rarest animals",
            items: [
                {
                    question: "What is the rarest animal in the world?",
                    answer: "By number, it is one of those with only two or three left: the northern white rhino, with 2 females in November 2026, or the Yangtze giant softshell turtle, with 2 or 3 known in 2025. Among animals living wild in our ranking, it is the Hawaiian crow, with 5 birds in 2026.",
                    sources: [lastTwoRhinos, turtle, rarestTop[0].countSource]
                },
                {
                    question: "Is the rarest animal the most endangered?",
                    answer: "Not always. The IUCN category also weighs how fast an animal is declining and how much room it has. The giant panda had nearly 1,900 wild animals in 2024 and is listed as Vulnerable. The western lowland gorilla had about 361,919 weaned animals in 2013 and is listed as Critically Endangered.",
                    sources: [{name: "People's Daily, 2024", url: "https://en.people.cn/n3/2024/0126/c90000-20127094.html"}, {name: "Western gorilla study, 2018", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5916511/"}, redList("712/121745669"), redList("9406/115563928")]
                },
                {
                    question: "What animal has only two left?",
                    answer: "The northern white rhino. Both survivors are females, Najin and her daughter Fatu, at Ol Pejeta Conservancy in Kenya, so they cannot breed naturally. Scientists had made 39 embryos by April 2026 to try to bring the animal back.",
                    sources: [lastTwoRhinos, rhinoEmbryos]
                },
                {
                    question: "Which animals came back?",
                    answer: "New Zealand's kakapo went from 51 birds in 1995 to 325 in 2026. The Iberian lynx went from fewer than 100 in the early 2000s to at least 2,663 in 2025. The California condor went from 22 in the wild in 1982 to 607 birds in 2025, 392 of them flying free. The golden lion tamarin went from about 200 in the 1970s to about 4,800 by 2023.",
                    sources: [
                        {name: "New Zealand Department of Conservation", url: "https://www.doc.govt.nz/news/media-releases/2026-media-releases/kakapo-population-reaches-new-milestone/"},
                        {name: "Spanish environment ministry", url: "https://www.miteco.gob.es/es/prensa/ultimas-noticias/2026/junio/la-poblacion-de-lince-iberico-alcanzo-los-2-663-ejemplares-en-20.html"},
                        {name: "US Fish and Wildlife Service, 2010", url: "https://www.fws.gov/story/2010-10/wild-condor-population-california-reaches-100-total-birds"},
                        {name: "US Fish and Wildlife Service status report, 2025", url: "https://www.fws.gov/sites/default/files/documents/2026-02/2025-california-condor-population-status_508-compliant.pdf"},
                        {name: "Save the Golden Lion Tamarin", url: "https://www.savetheliontamarin.org/news/population-census-shows-31-increase-in-wild-glts"}
                    ]
                }
            ]
        }
    ]
};
