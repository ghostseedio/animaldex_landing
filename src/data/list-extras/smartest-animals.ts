import {ABILITIES, ABILITY_NAMES} from "@/data/animal-abilities";
import type {ListExtras} from "@/data/list-extras/types";
import {getSourcedRanking, sourcedRankCopy, type BrainRank} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import publishedPages from "@/data/published-seo-animal-pages.json";
import type {SourcedCell, SourcedRow} from "@/lib/sourced-content";

const SHOWN_ROWS = 30;

const publishedNames = new Map((publishedPages as unknown as {entries: {slug: string; name: string}[]}).entries.map((entry) => [entry.slug, entry.name]));
const study = (name: string, url: string) => ({name, url: url.startsWith("10.") ? `https://doi.org/${url}` : url});

function brainCells(rank: BrainRank) {
    const size = rank.neuronsMillion >= 1000 ? `${(rank.neuronsMillion / 1000).toLocaleString("en-US")}\u00a0billion` : `${rank.neuronsMillion}\u00a0million`;
    if (rank.neuronBasis === "body") return `${size} (whole nervous system)`;
    return rank.neuronBasis === "count" ? size : `about ${size}`;
}

function abilityCell(rank: BrainRank, ability: typeof ABILITIES[number]): SourcedCell {
    const finding = rank.findings?.[ability];
    if (!finding) return "No study checked";
    const lead = finding.result === "yes" ? "" : finding.result === "no" ? "Not shown: " : "Unclear: ";
    return {text: `${lead}${finding.en}`, href: finding.source.url};
}

/** The first thirty of the ranking, ability by ability, read from the ranking itself so the two cannot disagree. */
function abilityRows(): SourcedRow[] {
    const list = getSourcedRanking("smartest-animals", true)!;
    const ranks = [...list.top ?? [], ...list.ranks].filter((rank): rank is BrainRank => "neuronsMillion" in rank);

    return ranks.slice(0, SHOWN_ROWS).map((rank) => ({
        speciesSlug: rank.speciesSlug,
        cells: [
            getSpeciesBySlug(rank.speciesSlug)?.name ?? publishedNames.get(rank.speciesSlug) ?? rank.speciesSlug,
            ...ABILITIES.map((ability) => abilityCell(rank, ability)),
            brainCells(rank)
        ],
        sources: sourcedRankCopy(rank, "en").sources.filter((source) => source.url === rank.neuronSource.url || source.url === rank.brainSource?.url)
    }));
}

/** Where an animal stands in the list, so that a sentence about it cannot fall behind the order. */
function placeInSmartestList(slug: string) {
    const list = getSourcedRanking("smartest-animals", true)!;
    return [...list.top ?? [], ...list.ranks].findIndex((rank) => rank.speciesSlug === slug) + 1;
}

const ridgway = study("PLOS ONE, 2019", "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206");
const minke = study("Journal of Comparative Neurology, 2025", "10.1002/cne.70089");

export const smartestAnimalsExtras: ListExtras = {
    answer: "The dolphin, on our count. Studies have shown all five abilities we look for in dolphins, orangutans, chimpanzees, bonobos and elephants, and the dolphin has the most nerve cells of the five.",
    before: [
        {
            kind: "table",
            table: {
                id: "smart-abilities",
                title: "What studies have shown, for the first 30",
                intro: "The rule: the more of the five abilities a study has shown, the higher the animal stands. Equal numbers go by nerve cells in the front of the brain. Each ability links to the study.",
                columns: ["Animal", ...ABILITIES.map((ability) => ABILITY_NAMES[ability].en), "Brain cells"],
                rows: abilityRows(),
                ranked: true,
                note: "\"No study checked\" means we have not read one, not that the animal cannot do it. \"Not shown\" means a study looked and did not find it. Self-recognition counts when an animal used a mirror to look at its own body and no repeat of the test failed. Brain cells: mammals' cortex and birds' pallium. An octopus and a bee have no front brain like ours, so their figure counts the whole nervous system and they stand last among their equals."
            }
        }
    ],
    after: [
        {
            kind: "answers",
            id: "smart-questions",
            title: "Animal IQ and other questions",
            items: [
                {
                    question: "Animal IQ ranking",
                    answer: "There is no IQ for animals. An IQ score compares one person with other people, and no test is fair to a dolphin, a crow and a bee at once. Instead we count five abilities shown in studies, then compare nerve cells."
                },
                {
                    question: "What is the smartest mammal?",
                    answer: "On our count, the dolphin. Orangutans, chimpanzees, bonobos and elephants also show all five abilities, so the order between them rests on nerve cells. That figure is disputed for whales and dolphins: one minke whale brain gave 3.2 billion cells in the cortex, where an earlier method had given 12.8 billion. If dolphins have far fewer than 13 billion, an ape would lead.",
                    sources: [ridgway, minke]
                },
                {
                    question: "What is the smartest land animal?",
                    answer: "The orangutan stands highest of the land animals here. It shows all five abilities and has about 8.9 billion nerve cells in its cortex, a figure worked out from another part of its brain. The chimpanzee, the bonobo and the elephant show all five too.",
                    sources: [study("Brain, Behavior and Evolution, 2011", "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/")]
                },
                {
                    question: "Which animal is the smartest after humans?",
                    answer: "Science has no single winner. Dolphins, orangutans, chimpanzees, bonobos and elephants each show all five abilities we check. We list the dolphin first because of its nerve cells, which is the weakest part of the answer."
                },
                {
                    question: "Why are horses and rats so high?",
                    answer: "Because studies show four abilities in each, although some are modest. Only a few horses were seen using objects as tools, and rats chose the right hook after training. They are also easy to keep and test, which helps them here.",
                    sources: [study("Animals, 2022", "10.3390/ani12151876"), study("Animal Cognition, 2017", "10.1007/s10071-016-1039-5")]
                },
                {
                    question: "Which animals recognise themselves in a mirror?",
                    answer: "We count dolphins, orangutans, chimpanzees, bonobos, elephants and beluga whales. In elephants and belugas it rests on one animal each. A magpie study found it too, but a larger repeat did not, and the results for horses and dogs are disputed. Some researchers find no convincing proof outside the primates.",
                    sources: [study("PNAS, 2006", "10.1073/pnas.0608062103"), study("PLOS ONE, 2026", "10.1371/journal.pone.0348287"), study("Journal of Comparative Psychology, 2020", "10.1037/com0000223"), study("Animal Cognition, 2022", "10.1007/s10071-021-01538-9"), study("Behavioural Processes, 2018", "10.1016/j.beproc.2017.12.010")]
                },
                {
                    question: "Where did the orca, the crow and the octopus go?",
                    answer: `They are still near the top: the New Caledonian crow is number ${placeInSmartestList("new-caledonian-crow")}, the octopus ${placeInSmartestList("octopus")} and the orca ${placeInSmartestList("orca")}. The crow and the octopus show four abilities. The orca shows three: tools, problem solving and communication. Its memory has hardly been tested, and its mirror test was only a hint.`,
                    sources: [study("Marine Mammal Science, 2012", "10.1111/j.1748-7692.2010.00453.x"), study("Behavioural Processes, 2001", "10.1016/s0376-6357(01)00134-6")]
                },
                {
                    question: "Which clever animals are missing?",
                    answer: "Cuttlefish, cleaner wrasse and bumblebees have striking studies, but we found no count of their nerve cells, and every row here needs one.",
                    sources: [study("Current Biology, 2013", "10.1016/j.cub.2013.10.021"), study("PLOS Biology, 2022", "10.1371/journal.pbio.3001529"), study("Science, 2017", "10.1126/science.aag2360")]
                }
            ]
        }
    ]
};
