import type {ListExtras, PhotoItem} from "@/data/list-extras/types";
import publishedPages from "@/data/published-seo-animal-pages.json";
import {getSpeciesBySlug} from "@/data/species";
import {ugliestPhotos} from "@/data/ugliest-photos";
import {ugliestRanks, ugliestTop} from "@/data/ugliest-ranking";
import type {SourcedRow} from "@/lib/sourced-content";

const birdPaper = {name: "Scientific Data, 2023 (the iratebirds study)", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10198970/"};
const birdData = {name: "The study's data on Figshare (CC BY 4.0)", url: "https://doi.org/10.6084/m9.figshare.20170082"};
const mammalPaper = {name: "PLOS ONE, 2013 (Frynta and others, CC BY)", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0063110"};
const fishPaper = {name: "PLOS Biology, 2022 (Langlois and others)", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001640"};
const voteNews = {name: "Phys.org (AFP report, 2013)", url: "https://phys.org/news/2013-09-miserable-looking-fish-ugliest-animal-award.html"};
const tePapa = {name: "Te Papa, Museum of New Zealand", url: "https://blog.tepapa.govt.nz/2024/09/09/the-blob-blog/"};

const birdRow = ([name, latin, score, ratings, speciesSlug]: readonly [string, string, string, string, string?]): SourcedRow => ({
    ...(speciesSlug ? {speciesSlug} : {}),
    cells: [`${name} (${latin})`, score, ratings],
    sources: [birdPaper, birdData]
});

const mammalRow = ([family, animals]: readonly [string, string]): SourcedRow => ({cells: [family, animals], sources: [mammalPaper]});

const publishedNames = new Map((publishedPages as unknown as {entries: {slug: string; name: string}[]}).entries.map((entry) => [entry.slug, entry.name]));
const sourceOf = new Map([...ugliestTop, ...ugliestRanks].map((row) => [row.speciesSlug, row.source]));

const photoItems: PhotoItem[] = ugliestPhotos.map((item) => ({
    ...item,
    heading: getSpeciesBySlug(item.speciesSlug)?.name ?? publishedNames.get(item.speciesSlug) ?? item.speciesSlug,
    sources: [sourceOf.get(item.speciesSlug)!]
}));

export const ugliestAnimalsExtras: ListExtras = {
    answer: "The blobfish is the best-known answer to \u201cugliest animal\u201d: it won a public vote in 2013. The droopy face appears out of the water, though. In the deep sea its gel body keeps its shape and it looks more like a big tadpole.",
    tierGuide: {
        S: "the two best-known answers",
        A: "three more well-known answers",
        B: "the rest of our first ten",
        C: "ninety more animals with a look people remark on"
    },
    first: [
        {kind: "photos", id: "ugly-photos", title: "The first 25, in pictures", intro: "In the order of our list.", items: photoItems}
    ],
    after: [
        {
            kind: "table",
            table: {
                id: "ugly-birds",
                title: "Birds: the ten lowest ratings in a large study",
                intro: "People on the internet rated photos of birds from 1 to 10 for how they looked. These are the lowest-rated of 9,381 species that had at least 30 ratings. A middle score was 5.86.",
                columns: ["Bird", "Score out of 10", "Ratings"],
                ranked: true,
                rows: ([
                    ["White-eyed robin", "Pachycephalopsis poliosoma", "3.32", "39"],
                    ["Blanford's lark", "Calandrella blanfordi", "3.47", "39"],
                    ["Helmeted curassow", "Pauxi pauxi", "3.52", "48", "helmeted-curassow"],
                    ["White-winged flufftail", "Sarothrura ayresi", "3.65", "32"],
                    ["Enggano thrush", "Geokichla leucolaema", "3.70", "41"],
                    ["Rufous-backed fantail", "Rhipidura rufidorsa", "3.79", "36"],
                    ["Makira thrush", "Zoothera margaretae", "3.81", "41"],
                    ["Fawn-breasted thrush", "Zoothera machiki", "4.02", "37"],
                    ["Bryan's shearwater", "Puffinus bryani", "4.02", "36"],
                    ["Tapajos antpitta", "Myrmothera subcanescens", "4.03", "43"]
                ] as const).map(birdRow),
                note: "We took the study's scores that allow for each rater's language and for photo quality, kept species with at least 30 ratings, and sorted them. A score rests on only a few photos, sometimes one, so a poor picture can lower it. Data: Haukka and others, CC BY 4.0.",
                noteSources: [birdData]
            }
        },
        {
            kind: "table",
            table: {
                id: "ugly-mammals",
                title: "Mammals: the families people placed last",
                intro: "In a Czech study, 314 volunteers, mostly university students, put pictures of animals from 123 mammal families in order from most to least beautiful. These ten came last, the lowest first. It ranks families, not single species.",
                columns: ["Family", "What belongs to it"],
                ranked: true,
                rows: ([
                    ["Notoryctidae", "Marsupial moles"],
                    ["Bathyergidae", "African mole-rats"],
                    ["Chrysochloridae", "Golden moles"],
                    ["Spalacidae", "Blind mole-rats and their relatives"],
                    ["Caenolestidae", "Shrew opossums"],
                    ["Solenodontidae", "Solenodons"],
                    ["Talpidae", "Moles"],
                    ["Ctenomyidae", "Tuco-tucos"],
                    ["Geomyidae", "Pocket gophers"],
                    ["Dasypodidae", "Armadillos"]
                ] as const).map(mammalRow),
                note: "Each family was shown by one species per picture set. Three sets were drawings and one was photographs.",
                noteSources: [mammalPaper]
            }
        },
        {
            kind: "answers",
            id: "ugly-questions",
            title: "Questions people ask",
            items: [
                {
                    question: "What is the ugliest animal in the world?",
                    answer: "There is no way to measure it. The blobfish is the best-known answer: in an online poll in 2013, in which more than 3,000 people took part, it won with 795 votes. It became the mascot of the Ugly Animal Preservation Society, a group of comedians who speak up for unloved endangered species.",
                    sources: [voteNews]
                },
                {
                    question: "What does a blobfish look like in the deep sea?",
                    answer: "Much less like the famous photo. Most of its body is a clear gel almost as dense as the water, so it keeps its shape while the sea holds it up. Seen where it lives, it looks more like a big tadpole.",
                    sources: [tePapa]
                },
                {
                    question: "What is the ugliest bird in the world?",
                    answer: "In the largest rating study we found, the white-eyed robin scored lowest, but that rests on only 39 ratings and five photos. Some bare-headed birds score low too: the wild turkey scored 4.11 and the California condor 4.21, both far below the middle score of 5.86.",
                    sources: [birdPaper, birdData]
                },
                {
                    question: "What is the ugliest fish?",
                    answer: "In public talk, the blobfish. A study that asked 13,000 people to choose the more beautiful of two reef fish pictures found that fishes with varied, strong colours, clear patterns and rounder bodies scored highest. It did not cover deep-sea fish such as the blobfish.",
                    sources: [voteNews, fishPaper]
                }
            ]
        }
    ]
};
