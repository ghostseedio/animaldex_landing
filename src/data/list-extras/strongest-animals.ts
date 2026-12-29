import type {ListExtras} from "@/data/list-extras/types";
import type {SourceLink, SourcedRow} from "@/lib/sourced-content";

const adw = (account: string): SourceLink => ({name: "Animal Diversity Web", url: `https://animaldiversity.org/accounts/${account}/`});
const sdz = (sheet: string): SourceLink => ({name: "San Diego Zoo Wildlife Alliance Library", url: `https://ielc.libguides.com/sdzg/factsheets/${sheet}/behavior`});
const erickson: SourceLink = {name: "PLOS ONE, 2012", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3303775/"};
const skulls: SourceLink = {name: "Wroe and others, 2005", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1564077/"};
const midge: SourceLink = {name: "eLife, 2021", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8565926/"};

function row(speciesSlug: string | undefined, sources: SourceLink[], ...cells: string[]): SourcedRow {
    return {cells, sources, ...(speciesSlug ? {speciesSlug} : {})};
}

export const strongestAnimalsExtras: ListExtras = {
    answer: "The blue whale is the strongest animal overall, and the African bush elephant is the strongest on land.",
    after: [
        {
            kind: "table",
            table: {
                id: "strongest-on-land",
                title: "Strongest animals on land",
                intro: "Ordered by adult weight, because almost none of these animals has had its full strength tested. A gorilla, tiger or lion is far lighter; they are in the full ranking's first ten for how they use their strength.",
                columns: ["Animal", "Adults weigh up to", "What its strength does"],
                ranked: true,
                rows: [
                    row("african-bush-elephant", [adw("Loxodonta_africana"), sdz("african_elephant")], "African bush elephant", "6,100 kg", "Uproots whole trees"),
                    row("african-forest-elephant", [adw("Loxodonta_cyclotis"), sdz("african_elephant")], "African forest elephant", "6,000 kg", "Opens up the forest by breaking and trampling small trees"),
                    row("asian-elephant", [adw("Elephas_maximus"), {name: "FAO", url: "https://www.fao.org/4/v9570e/v9570e02.htm"}], "Asian elephant", "6,000 kg", "Working elephants haul logs that can weigh 2 tonnes"),
                    row("white-rhinoceros", [adw("Ceratotherium_simum"), sdz("whiterhino")], "White rhinoceros", "3,600 kg", "Bulls charge at up to 40 km/h (25 mph)"),
                    row("hippopotamus", [adw("Hippopotamus_amphibius"), sdz("hippopotamus")], "Hippopotamus", "3,200 kg", "Kills crocodiles that come too close to its calves"),
                    row("indian-rhinoceros", [adw("Rhinoceros_unicornis")], "Indian rhinoceros", "2,400 kg", "Tamed animals are reported to have pulled ploughs"),
                    row("javan-rhinoceros", [adw("Rhinoceros_sondaicus")], "Javan rhinoceros", "2,000 kg", "Bends tall plants down to reach the leaves"),
                    row("giraffe", [adw("Giraffa_camelopardalis")], "Giraffe", "1,930 kg", "Bulls fight with their necks, and one hard blow can knock a rival down"),
                    row("black-rhinoceros", [adw("Diceros_bicornis")], "Black rhinoceros", "1,400 kg", "Breaks and knocks down plants with its horns to reach higher branches"),
                    row("domestic-cattle", [adw("Bos_taurus"), {name: "FAO draught manual", url: "https://www.fao.org/4/W0613T/w0613T0g.htm"}], "Domestic cattle", "1,363 kg", "Can keep up a pull of 10 to 12% of body weight")
                ]
            }
        },
        {
            kind: "table",
            table: {
                id: "strongest-for-size",
                title: "Strongest animals for their size",
                intro: "How many times its own weight an animal managed in a study. Holding on, pulling and carrying are different tests, so read the last column before you compare.",
                columns: ["Animal", "Times its own weight", "What was measured"],
                ranked: true,
                rows: [
                    row(undefined, [{name: "Journal of Experimental Biology, 2007", url: "https://pubmed.ncbi.nlm.nih.gov/17704078/"}], "Soil mite (Archegozetes longisetosus)", "1,180", "Holding on with its claws to a rough flat surface"),
                    row("dung-beetle", [{name: "Queen Mary University of London", url: "https://www.qmul.ac.uk/news/latest-news/2010/se/pulling-power-points-the-way-to-the-worlds-strongest-insect.html"}], "Horned dung beetle (Onthophagus taurus)", "1,141", "A male resisting being pulled out of a tunnel"),
                    row(undefined, [midge], "Larva of a net-winged midge (Hapalothrix lugubris)", "1,120 on average", "Holding on with suckers to a smooth surface"),
                    row(undefined, [{name: "Journal of Experimental Biology, 2014", url: "https://pubmed.ncbi.nlm.nih.gov/25031458/"}], "Northern clingfish", "About 150", "Holding on with its sucker to rough surfaces covered in sea growth"),
                    row(undefined, [midge], "Indian stick insect", "Close to 100", "Holding on to a smooth surface"),
                    row(undefined, [{name: "Journal of the Royal Society Interface, 2023", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10681024/"}], "Flightless island weevil (Pachyrhynchus sarcitis kotoensis)", "Up to 73", "Holding on to a rough surface while spun in a centrifuge"),
                    row(undefined, [{name: "PNAS, 2000", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC18661/"}], "Palmetto tortoise beetle (Hemisphaerota cyanea)", "About 60", "Holding on against a pull for two minutes"),
                    row("rhinoceros-beetle", [{name: "Journal of Experimental Biology, 1996", url: "https://pubmed.ncbi.nlm.nih.gov/9318326/"}], "Rhinoceros beetle (Xyloryctes thestalus)", "More than 30", "Carrying a load while walking"),
                    row(undefined, [{name: "PeerJ, 2021", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7849507/"}], "Harvester ant (Messor barbarus)", "Up to 13", "Carrying items back to the nest"),
                    row(undefined, [{name: "Journal of Comparative Physiology A, 2006", url: "https://pubmed.ncbi.nlm.nih.gov/16957944/"}], "Geckos", "Up to 2.5", "Carrying a load up a smooth surface")
                ],
                note: "Larger numbers are often quoted online, such as a rhinoceros beetle lifting 850 times its weight. We found no study for them, so they are not here."
            }
        },
        {
            kind: "table",
            more: {href: "/tier-list/animals-with-strongest-bite-force", text: "See the full list of animals with the strongest bite force"},
            table: {
                id: "strongest-bite",
                title: "Strongest bites",
                intro: "The strongest bite ever measured is a saltwater crocodile's. Measured bites come first. Figures worked out from computer models or skulls come after, and cannot be compared with them exactly.",
                columns: ["Animal", "Bite force", "How it was found"],
                rows: [
                    row("saltwater-crocodile", [erickson], "Saltwater crocodile", "16,414 N", "Measured, one large animal"),
                    row("american-alligator", [erickson], "American alligator", "9,452 N", "Measured, strongest of 15"),
                    row("mugger-crocodile", [erickson], "Mugger crocodile", "7,295 N", "Measured, one animal"),
                    row("spotted-hyena", [erickson], "Spotted hyena", "4,500 N", "Measured, the highest for a meat-eating mammal when the study was written"),
                    row("american-crocodile", [erickson], "American crocodile", "4,355 N", "Measured, stronger of 2"),
                    row("great-white-shark", [{name: "University of New England repository", url: "https://rune.une.edu.au/web/handle/1959.11/14841"}], "Great white shark", "More than 17,600 N", "Computer model of a large shark"),
                    row("lion", [skulls], "Lion", "1,768 N", "Worked out from a skull, at the fangs"),
                    row("tiger", [skulls], "Tiger", "1,525 N", "Worked out from a skull, at the fangs"),
                    row("jaguar", [skulls], "Jaguar", "1,014 N", "Worked out from a skull, at the fangs"),
                    row("brown-bear", [skulls], "Brown bear", "751 N", "Worked out from a skull, at the fangs")
                ],
                note: "Bite force is in newtons (N). The false gharial and the Orinoco, New Guinea and Siamese crocodiles were also measured above the hyena. Skull figures are for the fang tips and are lower than many numbers quoted online. We found no published measurement for a hippopotamus that we could check."
            }
        }
    ]
};
