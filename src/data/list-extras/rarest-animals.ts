import type {ListExtras} from "@/data/list-extras/types";
import {rarestTop, rarestRanks} from "@/data/rarest-animal-counts";
import type {CountRank} from "@/data/sourced-rankings";
import type {SourceLink, SourcedRow} from "@/lib/sourced-content";

const redList = (path: string): SourceLink => ({name: "IUCN Red List page", url: `https://www.iucnredlist.org/species/${path}`});

const kenyaCensus: SourceLink = {name: "Kenya National Wildlife Census 2025", url: "https://rhinoresourcecenter.com/wp-content/uploads/2026/01/2025-Kenya-National-Wildlife-Census-2025-Technical-Report-Abridged-Version-AA.pdf"};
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
    answer: "Only 2 northern white rhinos are left, both females (end of 2024), and only 2 or 3 Yangtze giant softshell turtles are known (2025). In the ranking below, the Hawaiian crow comes first, with 5 birds living in the wild (2026).",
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
                    {cells: ["Northern white rhinoceros", "2, both female", "2024", "Critically Endangered"], sources: [kenyaCensus, redList("4183/45813838")]},
                    {cells: ["Yangtze giant softshell turtle", "2 or 3 known", "2025", "Critically Endangered"], sources: [turtle, redList("39621/2931537")]},
                    counted("hawaiian-crow", "Hawaiian crow"),
                    counted("vaquita", "Vaquita"),
                    counted("red-wolf", "Red wolf"),
                    counted("sumatran-rhinoceros", "Sumatran rhinoceros"),
                    {cells: ["Hainan gibbon", "About 42", "2024", "Critically Endangered"], sources: [gibbon, redList("41643/17969392")]},
                    counted("javan-rhinoceros", "Javan rhinoceros"),
                    counted("red-handfish", "Red handfish"),
                    {cells: ["Amsterdam albatross", "66 breeding pairs", "2023", "Endangered"], sources: [albatrosses, redList("22698310/132397831")]},
                    counted("amur-leopard", "Amur leopard"),
                    counted("hirola", "Hirola"),
                    counted("dusky-gopher-frog", "Dusky gopher frog"),
                    counted("bawean-deer", "Bawean deer")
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
                intro: "These animals are not ranked, because there is no count to rank them by.",
                columns: ["Animal", "What is known", "IUCN category"],
                rows: [
                    {
                        cells: ["Saola", "A forest ox of Laos and Vietnam, last confirmed by a camera trap in 2013. Fewer than 50 are thought to remain, but none has been counted.", "Critically Endangered"],
                        sources: [{name: "Mongabay, 2026", url: "https://news.mongabay.com/2026/10/search-for-the-asian-unicorn-faces-an-uncertain-future-amid-funding-losses/"}, redList("18597/166485696")]
                    },
                    {
                        cells: ["Night parrot", "An Australian night bird, missing for more than a century until 2013. Known groups hold tens of birds; the total is not known.", "Critically Endangered"],
                        sources: [{name: "University of Western Australia, 2024", url: "https://www.uwa.edu.au/news/article/2024/september/breakthrough-discovery-indigenous-rangers-in-outback-wa-find-up-to-50-night-parrots-one-of-australias-most-elusive-birds"}, redList("22685237/211825128")]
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
                    answer: "By number, it is one of those with only two or three left: the northern white rhino, with 2 females at the end of 2024, or the Yangtze giant softshell turtle, with 2 or 3 known in 2025. Among animals living wild in our ranking, it is the Hawaiian crow, with 5 birds in 2026.",
                    sources: [kenyaCensus, turtle, rarestTop[0].countSource]
                },
                {
                    question: "Is the rarest animal the most endangered?",
                    answer: "Not always. The IUCN category also weighs how fast an animal is declining and how much room it has. The giant panda had nearly 1,900 wild animals in 2024 and is listed as Vulnerable. The western lowland gorilla had about 361,919 weaned animals in 2013 and is listed as Critically Endangered.",
                    sources: [redList("712/121745669"), redList("9406/115563928")]
                },
                {
                    question: "What animal has only two left?",
                    answer: "The northern white rhino. Both survivors are females, Najin and her daughter Fatu, at Ol Pejeta Conservancy in Kenya, so they cannot breed naturally. Scientists have made embryos to try to bring the animal back.",
                    sources: [kenyaCensus]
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
