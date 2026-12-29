import type {SourcedTable} from "@/lib/sourced-content";

const METHOD = "https://docs.owid.io/projects/etl/analyses/deadliest_animals/";
const OWID = (part: string) => ({name: "Our World in Data, how the figure was chosen", url: `${METHOD}#${part}`});
const OWID_2026 = {name: "Our World in Data, 2026", url: "https://ourworldindata.org/deadliest-animals"};
const WHO = (name: string, page: string) => ({name, url: `https://www.who.int/news-room/fact-sheets/detail/${page}`});

/** How many people each animal kills in a year. Both pages about dangerous animals show this one table. */
export const humanDeathsTable: SourcedTable = {
    id: "deaths-a-year",
    title: "Which animals kill the most people each year?",
    intro: "Mosquitoes, by a very long way. Most of the biggest killers pass on a disease and never kill by force. All figures are estimates, rounded, and some are very rough. A figure with no year is a typical year, as estimated in 2026.",
    columns: ["Animal", "People killed a year", "How"],
    rows: [
        {cells: ["Mosquitoes", "About 760,000 (2023)", "Diseases they carry, mostly malaria. WHO counts 634,000 malaria deaths in 2025."], sources: [OWID_2026, WHO("WHO, malaria", "malaria")]},
        {cells: ["People, for comparison", "About 600,000", "Violence and war only. Suicide and road crashes are not counted."], sources: [OWID("humans")]},
        {cells: ["Snakes", "About 100,000; WHO gives 81,000 to 138,000", "Venomous bites."], sources: [WHO("WHO, snakebite", "snakebite-envenoming"), OWID_2026]},
        {cells: ["Dogs", "About 40,000; estimates run from 16,000 to 70,000", "Mostly rabies passed on by a bite, not the wound."], sources: [OWID("dogs"), WHO("WHO, rabies", "rabies")]},
        {cells: ["Freshwater snails", "About 14,000", "They carry the worm that causes schistosomiasis."], sources: [OWID("freshwater-snails-schistosomiasis")]},
        {cells: ["Kissing bugs", "About 8,000", "They carry Chagas disease."], sources: [OWID("kissing-bugs-chagas-disease")]},
        {cells: ["Sandflies", "About 5,000", "They carry leishmaniasis."], sources: [OWID("sandflies-leishmaniasis")]},
        {cells: ["Roundworms", "About 4,000", "Infection of the gut."], sources: [OWID("ascaris-roundworms-ascariasis")]},
        {cells: ["Scorpions", "About 3,000", "Venomous stings."], sources: [OWID("scorpions")]},
        {cells: ["Tapeworms", "About 2,000", "An infection called cysticercosis."], sources: [OWID("tapeworms-cysticercosis")]},
        {cells: ["Tsetse flies", "About 1,500", "They carry sleeping sickness."], sources: [OWID("tsetse-flies-trypanosomiasis")]},
        {cells: ["Elephants", "About 1,000; older figures say 500", "Trampling and goring."], sources: [OWID("elephants")]},
        {cells: ["Bees, wasps and hornets", "More than 500", "Stings, mostly through allergic shock."], sources: [OWID("bees-wasps-and-hornets")]},
        {cells: ["Lions, tigers, leopards and other big cats", "About 300", "Attacks."], sources: [OWID("big-cats")]},
        {cells: ["Crocodiles and their kin", "About 150 to 240", "Attacks. The higher figure is a yearly average: we added up one database's figures by country for Africa, Asia and Oceania, 2015 to 2024."], sources: [OWID("crocodiles"), {name: "CrocAttack database, 2015-2024", url: "https://crocattack.org/2015-2024attackstats/"}]},
        {cells: ["Jellyfish", "About 100", "Stings, mostly box jellyfish."], sources: [OWID("jellyfish")]},
        {cells: ["Hippopotamuses", "About 50; often quoted as 500", "Attacks. We print the lower figure, which rests on national records."], sources: [OWID("hippopotamuses")]},
        {cells: ["Spiders", "About 50", "Bites. The records are incomplete."], sources: [OWID("spiders")]},
        {cells: ["Bears", "About 20", "Attacks."], sources: [OWID("bears")]},
        {cells: ["Sharks", "About 6; 9 in 2025", "Bites. The 9 in 2025 count unprovoked bites only."], sources: [OWID("sharks"), {name: "International Shark Attack File, yearly summary", url: "https://www.floridamuseum.ufl.edu/shark-attacks/yearly-worldwide-summary/"}]},
        {cells: ["Wolves", "About 2 to 5", "Mostly rabies passed on by a bite."], sources: [OWID("gray-wolves"), {name: "Norwegian Institute for Nature Research, 2021", url: "https://wolf.org/wp-content/uploads/2021/11/WolfAttacksUpdate.pdf"}]}
    ]
};
