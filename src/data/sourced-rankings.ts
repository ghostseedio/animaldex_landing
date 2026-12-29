import {ABILITIES, ABILITY_NAMES, ANIMAL_ABILITIES, type Findings} from "@/data/animal-abilities";
import {rarestRanks, rarestTop} from "@/data/rarest-animal-counts";
import {ugliestRanks, ugliestTop} from "@/data/ugliest-ranking";
import type {SourceLink} from "@/lib/sourced-content";

/**
 * The full rankings with a source for every row. Each row carries its number, what was measured, where it comes from and
 * how sure it is. Who the first ten are, and the sentence on each, stays in rankings.ts; `top` holds their numbers.
 *
 * Every list has a switch of its own. While it is false the page shows what it showed before.
 */
export const SOURCED_LISTS_PUBLISHED: Readonly<Record<string, boolean>> = {
    "strongest-animals": true,
    "fastest-animals": true,
    "smartest-animals": true,
    "most-dangerous-animals": true,
    "rarest-animals": true,
    "ugliest-animals": true
};

/** The languages the tier lists are published in; every text below has both, so the pages stay in step. */
export type SourcedLanguage = "en" | "id";
type Words = Record<SourcedLanguage, string>;

export type StrengthRank = {
    speciesSlug: string;
    /** The weight that orders the list. */
    weightKg: number;
    /**
     * adult: top of the adult range; record: the source gives only its heaviest animal; average: only a mean; male: what a
     * male typically weighs; over: the source says "over" this.
     */
    weightBasis: "adult" | "record" | "average" | "male" | "over";
    weightSource: SourceLink;
    /** Strength itself, measured on this animal. A row without it is an estimate. */
    test?: {text: Words; source: SourceLink};
    /** Something it has been documented doing, never used to move a row. */
    feat?: {text: Words; source: SourceLink};
};

export type SpeedRank = {
    speciesSlug: string;
    /** The speed that orders the list, in whole km/h. */
    speedKmh: number;
    /**
     * run, hop, fly, dive, swim: the top speed the source gives. steady: cruising on migration, tracked by radar. A
     * speed over the ground with a strong wind behind the bird does not count, and an animal without a speed on record
     * is not in the list.
     */
    speedBasis: "run" | "hop" | "fly" | "dive" | "swim" | "steady";
    /** Timed or tracked with instruments; a speed that was only reported is an estimate. */
    measured: boolean;
    speedSource: SourceLink;
    /** What a reader should know about this number, where another one is better known. */
    speedNote?: Words;
};

export type BrainRank = {
    speciesSlug: string;
    /** Nerve cells in the front brain (mammals: cortex, birds: pallium), in millions, to two figures. Breaks ties. */
    neuronsMillion: number;
    /**
     * count: counted in this species. brain: worked out from its brain weight and its counted relatives. relative: the
     * figure of its closest relative. part: worked out from a count in another part of its brain. body: a count of its
     * whole nervous system, which does not compare with a front brain.
     */
    neuronBasis: "count" | "brain" | "relative" | "part" | "body";
    neuronSource: SourceLink;
    brainGrams?: number;
    brainSource?: SourceLink;
    note?: Words;
    /** What studies showed; none for an animal we have not checked. */
    findings?: Findings;
};

export type DangerRank = {
    speciesSlug: string;
    /** People killed and people attacked, bitten or stung, in the same record. Their share orders the list. */
    deaths: number;
    cases: number;
    harm: "attack" | "bite" | "sting" | "injury";
    /**
     * count: this animal's own record. group: the record of the wider group it belongs to. relative: the record of its
     * closest counted relative. few: its own record, but under ten cases.
     */
    dangerBasis: "count" | "group" | "relative" | "few";
    /** Whose record it is, when it is not the animal's own. */
    countedIn?: Words;
    /** Where the record is narrower than it sounds: a place, a time, or only severe cases. */
    scope?: Words;
    dangerSource: SourceLink;
    /** Where the number of cases comes from, when it is not the source of the deaths. */
    casesSource?: SourceLink;
};

/** An IUCN category is a name the Red List lets anyone quote; its numbers are not used here. */
export type RedListCategory = "Extinct in the Wild" | "Critically Endangered" | "Endangered" | "Vulnerable" | "Near Threatened" | "Least Concern";

export type CountRank = {
    speciesSlug: string;
    /** The number that orders the list: the middle of a range, and two for every breeding pair. */
    animalsLeft: number;
    /** The number as the row prints it. */
    printed: string;
    /** The year the animals were counted, or the year of the count's report where it gives none. */
    year: number;
    /** What was counted, and what was not. */
    counted: string;
    /** Worked out from a sample, or a rounded or open number, and not every animal counted. */
    estimate: boolean;
    /** Whoever made the count, or the closest thing to it that can be opened. Never IUCN's own numbers. */
    countSource: SourceLink;
    category: RedListCategory;
    iucnUrl: string;
};

/** A list with nothing to measure: each row says what people notice and one fact about it, with its source. */
export type UglyRank = {
    speciesSlug: string;
    feature: string;
    fact: string;
    source: SourceLink;
};

export type SourcedRank = StrengthRank | SpeedRank | BrainRank | DangerRank | CountRank | UglyRank;

export type SourcedRanking = {
    /** The line of the page's methodology and factors that `method` and `factor` replace, counted from the end. */
    replacesFromEnd: number;
    /** The one sentence that says how the estimate is made. */
    method: Words;
    factor: Words;
    /** The numbers and sources of the first ten, by animal; their order and their sentences are in rankings.ts. */
    top?: SourcedRank[];
    ranks: SourcedRank[];
};

// Ranks 1 to 10 in rankings.ts are picked by hand; these are their numbers.
const strongestTop: StrengthRank[] = [
    {speciesSlug: "blue-whale", weightKg: 150000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/blue-whale"}},
    {speciesSlug: "elephant", weightKg: 6100, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Loxodonta_africana/"}},
    {speciesSlug: "white-rhinoceros", weightKg: 3600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ceratotherium_simum/"}},
    {speciesSlug: "hippopotamus", weightKg: 3200, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Hippopotamus_amphibius/"}},
    {speciesSlug: "orca", weightKg: 10000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/killer-whale"}},
    {speciesSlug: "gorilla", weightKg: 180, weightBasis: "male", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Gorilla_gorilla/"}},
    {speciesSlug: "tiger", weightKg: 300, weightBasis: "adult", weightSource: {name: "Smithsonian National Zoo", url: "https://nationalzoo.si.edu/animals/tiger"}, feat: {text: {en: "One was recorded dragging a gaur bull of 700 kg.", id: "Seekor harimau pernah tercatat menyeret gaur jantan seberat 700 kg."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Panthera_tigris/"}}},
    {speciesSlug: "lion", weightKg: 189, weightBasis: "male", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Panthera_leo/"}},
    {speciesSlug: "great-white-shark", weightKg: 2000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/white-shark"}, feat: {text: {en: "A computer model puts a large one's bite at more than 17,600 newtons.", id: "Model komputer memperkirakan gigitan hiu yang besar lebih dari 17.600 newton."}, source: {name: "University of New England repository", url: "https://rune.une.edu.au/web/handle/1959.11/14841"}}},
    {speciesSlug: "crocodile", weightKg: 1200, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Crocodylus_porosus/"}, test: {text: {en: "16,414 newtons of bite in a saltwater crocodile, the highest ever measured", id: "Gigitan 16.414 newton pada buaya muara, yang tertinggi yang pernah diukur"}, source: {name: "PLOS ONE, 2012", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0031781"}}}
];

// Heaviest first, equal weights by name. Left out because rank 10 "Crocodile" stands for them: the true crocodiles.
// Left out as the same species as another row: western and mountain gorilla, domestic yak, zebu, watusi, forest buffalo
// and domestic pig. Left out because it does not move: the giant clam. Left out for want of a citable adult weight: the
// black caiman.
const strongest: StrengthRank[] = [
    {speciesSlug: "bowhead-whale", weightKg: 100000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Balaena_mysticetus/"}, feat: {text: {en: "Breaks sea ice 8 inches (20 cm) thick with its skull.", id: "Memecahkan es laut setebal 20 cm dengan tengkoraknya."}, source: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/bowhead-whale"}}},
    {speciesSlug: "southern-right-whale", weightKg: 73000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Eubalaena_australis/"}},
    {speciesSlug: "fin-whale", weightKg: 73000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/fin-whale"}},
    {speciesSlug: "sei-whale", weightKg: 45000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/sei-whale"}},
    {speciesSlug: "gray-whale", weightKg: 41000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/gray-whale"}},
    {speciesSlug: "sperm-whale", weightKg: 41000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/sperm-whale"}},
    {speciesSlug: "humpback-whale", weightKg: 36000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/humpback-whale"}, test: {text: {en: "One measured whale put 300 kW of power into an 8.5-second breach, about what 25 draft horses manage at their hardest pull", id: "Seekor paus yang diukur mengerahkan daya 300 kW dalam lompatan 8,5 detik, kira-kira setara tarikan terkuat 25 kuda beban"}, source: {name: "eLife, 2020", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7065846/"}}},
    {speciesSlug: "whale-shark", weightKg: 14000, weightBasis: "average", weightSource: {name: "IFAW", url: "https://www.ifaw.org/uk/animals/whale-sharks"}},
    {speciesSlug: "common-minke-whale", weightKg: 9000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Balaenoptera_acutorostrata/"}},
    {speciesSlug: "african-forest-elephant", weightKg: 6000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Loxodonta_cyclotis/"}},
    {speciesSlug: "asian-elephant", weightKg: 6000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Elephas_maximus/"}, feat: {text: {en: "Working elephants haul logs of up to 2 tonnes.", id: "Gajah pekerja menarik kayu gelondongan hingga 2 ton."}, source: {name: "FAO", url: "https://www.fao.org/4/v9570e/v9570e02.htm"}}},
    {speciesSlug: "basking-shark", weightKg: 4500, weightBasis: "over", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/basking-shark/"}},
    {speciesSlug: "southern-elephant-seal", weightKg: 3700, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Mirounga_leonina/"}},
    {speciesSlug: "beluga-sturgeon", weightKg: 3200, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Huso-huso.html"}},
    {speciesSlug: "short-finned-pilot-whale", weightKg: 3000, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/short-finned-pilot-whale"}},
    {speciesSlug: "manta-ray", weightKg: 2400, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/giant-manta-ray"}},
    {speciesSlug: "indian-rhinoceros", weightKg: 2400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rhinoceros_unicornis/"}, feat: {text: {en: "Tamed animals are reported to have pulled ploughs.", id: "Badak yang dijinakkan dilaporkan pernah menarik bajak."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rhinoceros_unicornis/"}}},
    {speciesSlug: "northern-elephant-seal", weightKg: 2300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Mirounga_angustirostris/"}},
    {speciesSlug: "javan-rhinoceros", weightKg: 2000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rhinoceros_sondaicus/"}},
    {speciesSlug: "giraffe", weightKg: 1930, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Giraffa_camelopardalis/"}},
    {speciesSlug: "false-killer-whale", weightKg: 1842, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Pseudorca_crassidens/"}},
    {speciesSlug: "beluga-whale", weightKg: 1600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Delphinapterus_leucas/"}, feat: {text: {en: "Breaks ice 10 cm thick with its head to breathe.", id: "Memecahkan es setebal 10 cm dengan kepalanya untuk bernapas."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Delphinapterus_leucas/"}}},
    {speciesSlug: "narwhal", weightKg: 1600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Monodon_monoceros/"}},
    {speciesSlug: "manatee", weightKg: 1500, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Trichechus_manatus/"}},
    {speciesSlug: "walrus", weightKg: 1500, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Odobenus_rosmarus/"}},
    {speciesSlug: "black-rhinoceros", weightKg: 1400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Diceros_bicornis/"}},
    {speciesSlug: "domestic-cattle", weightKg: 1363, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bos_taurus/"}, feat: {text: {en: "Can keep up a pull of 10 to 12 percent of its body weight.", id: "Mampu terus menarik dengan gaya 10 sampai 12 persen berat tubuhnya."}, source: {name: "FAO", url: "https://www.fao.org/4/W0613T/w0613T0g.htm"}}},
    {speciesSlug: "ocean-sunfish", weightKg: 1300, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Mola-mola.html"}},
    {speciesSlug: "water-buffalo", weightKg: 1200, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bubalus_bubalis/"}, feat: {text: {en: "Can keep up a pull of 10 to 12 percent of its body weight.", id: "Mampu terus menarik dengan gaya 10 sampai 12 persen berat tubuhnya."}, source: {name: "FAO", url: "https://www.fao.org/4/W0613T/w0613T0g.htm"}}},
    {speciesSlug: "common-eland", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Taurotragus_oryx/"}},
    {speciesSlug: "gaur", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bos_frontalis/"}},
    {speciesSlug: "giant-eland", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Taurotragus_derbianus/"}},
    {speciesSlug: "greenland-shark", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Somniosus_microcephalus/"}},
    {speciesSlug: "sumatran-rhinoceros", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Dicerorhinus_sumatrensis/"}},
    {speciesSlug: "wild-yak", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bos_grunniens/"}},
    {speciesSlug: "american-bison", weightKg: 900, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bison_bison/"}},
    {speciesSlug: "domestic-horse", weightKg: 900, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_caballus/"}, test: {text: {en: "2,300 lb (1,043 kg) of pull from a pair of draft horses", id: "Gaya tarik 2.300 lb (1.043 kg) dari sepasang kuda penarik"}, source: {name: "TIME, on the Iowa State Fair test", url: "https://content.time.com/time/magazine/article/0,9171,727416,00.html"}}},
    {speciesSlug: "leatherback-sea-turtle", weightKg: 900, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Dermochelys_coriacea/"}},
    {speciesSlug: "reef-manta-ray", weightKg: 844, weightBasis: "record", weightSource: {name: "Manta Trust", url: "https://www.mantatrust.org/mobula-alfredi"}},
    {speciesSlug: "cape-buffalo", weightKg: 835, weightBasis: "adult", weightSource: {name: "African Wildlife Foundation", url: "https://www.awf.org/wildlife-conservation/african-buffalo"}},
    {speciesSlug: "banteng", weightKg: 800, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bos_javanicus/"}},
    {speciesSlug: "polar-bear", weightKg: 800, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ursus_maritimus/"}, feat: {text: {en: "Pulled a part-eaten beluga calf, estimated at 140 to 250 kg, out of the water onto the ice.", id: "Menarik anak beluga yang sudah sebagian dimakan, perkiraan berat 140 sampai 250 kg, dari air ke atas es."}, source: {name: "Arctic, 1990", url: "https://pubs.aina.ucalgary.ca/arctic/Arctic43-2-99.pdf"}}},
    {speciesSlug: "moose", weightKg: 771, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Alces_alces/"}},
    {speciesSlug: "atlantic-blue-marlin", weightKg: 748, weightBasis: "record", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Makaira_nigricans/"}},
    {speciesSlug: "bactrian-camel", weightKg: 690, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Camelus_bactrianus/"}, feat: {text: {en: "Camels carry an extra 90 kg while walking 32 km a day.", id: "Unta membawa beban tambahan 90 kg sambil berjalan 32 km sehari."}, source: {name: "San Diego Zoo", url: "https://animals.sandiegozoo.org/animals/camel"}}},
    {speciesSlug: "bluefin-tuna", weightKg: 680, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Thunnus_thynnus/"}},
    {speciesSlug: "dolphin", weightKg: 640, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/common-bottlenose-dolphin"}, test: {text: {en: "1,468 newtons of thrust from a bottlenose dolphin at the start", id: "Gaya dorong 1.468 newton dari lumba-lumba hidung botol saat mulai berenang"}, source: {name: "Journal of Experimental Biology, 2014", url: "https://doi.org/10.1242/jeb.087924"}}},
    {speciesSlug: "tiger-shark", weightKg: 635, weightBasis: "adult", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/tiger-shark/"}},
    {speciesSlug: "brown-bear", weightKg: 600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ursus_arctos/"}, feat: {text: {en: "Can drag a dead elk uphill.", id: "Mampu menyeret bangkai rusa elk menanjak."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ursus_arctos/"}}},
    {speciesSlug: "dromedary-camel", weightKg: 600, weightBasis: "adult", weightSource: {name: "San Diego Zoo", url: "https://animals.sandiegozoo.org/animals/camel"}, feat: {text: {en: "Camels carry an extra 90 kg while walking 32 km a day.", id: "Unta membawa beban tambahan 90 kg sambil berjalan 32 km sehari."}, source: {name: "San Diego Zoo", url: "https://animals.sandiegozoo.org/animals/camel"}}},
    {speciesSlug: "giant-freshwater-stingray", weightKg: 600, weightBasis: "record", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Himantura_chaophraya/"}},
    {speciesSlug: "largetooth-sawfish", weightKg: 600, weightBasis: "record", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/largetooth-sawfish/"}},
    {speciesSlug: "weddell-seal", weightKg: 600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Leptonychotes_weddellii/"}},
    {speciesSlug: "malayan-tapir", weightKg: 540, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tapirus_indicus/"}, feat: {text: {en: "Pushes over saplings up to 6.5 cm thick to feed.", id: "Merobohkan pohon muda setebal 6,5 cm untuk makan."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tapirus_indicus/"}}},
    {speciesSlug: "swordfish", weightKg: 530, weightBasis: "record", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/north-atlantic-swordfish"}},
    {speciesSlug: "elk", weightKg: 500, weightBasis: "adult", weightSource: {name: "National Park Service, Olympic", url: "https://www.nps.gov/olym/learn/nature/roosevelt-elk.htm"}},
    {speciesSlug: "leopard-seal", weightKg: 500, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Hydrurga_leptonyx/"}},
    {speciesSlug: "amazonian-manatee", weightKg: 480, weightBasis: "average", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Trichechus_inunguis/"}},
    {speciesSlug: "shortfin-mako", weightKg: 470, weightBasis: "record", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/shortfin-mako/"}},
    {speciesSlug: "grevys-zebra", weightKg: 451, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_grevyi/"}},
    {speciesSlug: "kiang", weightKg: 440, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_kiang/"}},
    {speciesSlug: "american-black-bear", weightKg: 409, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ursus_americanus/"}},
    {speciesSlug: "bongo", weightKg: 405, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tragelaphus_eurycerus/"}},
    {speciesSlug: "dugong", weightKg: 400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Dugong_dugon/"}},
    {speciesSlug: "european-sturgeon", weightKg: 400, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Acipenser-sturio.html"}},
    {speciesSlug: "giant-grouper", weightKg: 400, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Epinephelus-lanceolatus.html"}},
    {speciesSlug: "musk-ox", weightKg: 400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ovibos_moschatus/"}},
    {speciesSlug: "takin", weightKg: 400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Budorcas_taxicolor/"}, feat: {text: {en: "Topples saplings up to 10 cm thick to reach the leaves.", id: "Merobohkan pohon muda setebal 10 cm untuk meraih daunnya."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Budorcas_taxicolor/"}}},
    {speciesSlug: "california-sea-lion", weightKg: 390, weightBasis: "record", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Zalophus_californianus/"}},
    {speciesSlug: "mountain-zebra", weightKg: 372, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_zebra/"}},
    {speciesSlug: "bearded-seal", weightKg: 360, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/bearded-seal"}},
    {speciesSlug: "american-alligator", weightKg: 360, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Alligator_mississippiensis/"}, test: {text: {en: "9,452 newtons of bite force, the strongest of 15 tested", id: "Gaya gigit 9.452 newton, terkuat dari 15 ekor yang diuji"}, source: {name: "PLOS ONE, 2012", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0031781"}}},
    {speciesSlug: "okapi", weightKg: 350, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Okapia_johnstoni/"}},
    {speciesSlug: "smalltooth-sawfish", weightKg: 350, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Pristis-pectinata.html"}},
    {speciesSlug: "thresher-shark", weightKg: 340, weightBasis: "record", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/thresher-shark/"}},
    {speciesSlug: "reindeer", weightKg: 318, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rangifer_tarandus/"}},
    {speciesSlug: "bull-shark", weightKg: 317, weightBasis: "record", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/bull-shark/"}},
    {speciesSlug: "greater-kudu", weightKg: 315, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tragelaphus_strepsiceros/"}},
    {speciesSlug: "australian-sea-lion", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Neophoca_cinerea/"}},
    {speciesSlug: "bairds-tapir", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tapirus_bairdii/"}},
    {speciesSlug: "hooded-seal", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Cystophora_cristata/"}},
    {speciesSlug: "mountain-nyala", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tragelaphus_buxtoni/"}},
    {speciesSlug: "plains-zebra", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_quagga/"}},
    {speciesSlug: "roan-antelope", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Hippotragus_equinus/"}},
    {speciesSlug: "tamaraw", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bubalus_mindorensis/"}},
    {speciesSlug: "waterbuck", weightKg: 300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Kobus_ellipsiprymnus/"}},
    {speciesSlug: "giant-forest-hog", weightKg: 275, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Hylochoerus_meinertzhageni/"}},
    {speciesSlug: "oarfish", weightKg: 272, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Regalecus-glesne.html"}},
    {speciesSlug: "wild-boar", weightKg: 272, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Sus_scrofa/"}},
    {speciesSlug: "blue-wildebeest", weightKg: 270, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Connochaetes_taurinus/"}}
];

// Fastest first by the highest speed a source gives, whatever the movement; equal speeds by name. A timed speed beats a
// reported one for the same movement. The mammals' running speeds are the maxima the 2017 study collected. Its formula
// for running mammals (25.5 M^0.26 (1 - e^(-22 M^-0.6)), M in kg) gives the speed of an antelope, deer or wild ass that
// has none on record; it is not used for other animals, whose recorded relatives it overshoots. Left out because a top
// ten row stands for them: the other eagles, the gray wolf and the Atlantic sailfish. Left out for want of a speed we
// can cite: most other birds and fish.
// Ranks 1 to 10, in the order of rankings.ts.
const fastestTop: SpeedRank[] = [
    {speciesSlug: "peregrine-falcon", speedKmh: 320, speedBasis: "dive", measured: false, speedSource: {name: "Guinness World Records", url: "https://guinnessworldrecords.com/world-records/70929-fastest-bird-diving"}},
    {speciesSlug: "golden-eagle", speedKmh: 240, speedBasis: "dive", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/goldeneagle/behavior"}},
    {speciesSlug: "red-tailed-hawk", speedKmh: 193, speedBasis: "dive", measured: false, speedSource: {name: "Syracuse University", url: "https://artsandsciences.syracuse.edu/alumni/nest-cam/top-10-facts-about-red-tailed-and-other-hawks/"}},
    {speciesSlug: "white-throated-needletail", speedKmh: 170, speedBasis: "fly", measured: false, speedSource: {name: "New Zealand Birds Online", url: "https://www.nzbirdsonline.org.nz/species/white-throated-needletail"}},
    {speciesSlug: "bald-eagle", speedKmh: 160, speedBasis: "dive", measured: false, speedSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/science/bald-eagle-specimen/"}},
    {speciesSlug: "common-loon", speedKmh: 113, speedBasis: "fly", measured: false, speedSource: {name: "National Park Service, Acadia", url: "https://www.nps.gov/acad/learn/nature/loons.htm"}},
    {speciesSlug: "common-swift", speedKmh: 112, speedBasis: "fly", measured: true, speedSource: {name: "Journal of Avian Biology, 2010", url: "https://lup.lub.lu.se/record/1568547"}},
    {speciesSlug: "cheetah", speedKmh: 112, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/cheetah/behavior"}},
    {speciesSlug: "alpine-swift", speedKmh: 110, speedBasis: "fly", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tachymarptis_melba/"}},
    {speciesSlug: "blackbuck", speedKmh: 105, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}}
];

const fastest: SpeedRank[] = [
    {speciesSlug: "wilsons-snipe", speedKmh: 105, speedBasis: "fly", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Gallinago_delicata/"}},
    {speciesSlug: "pronghorn", speedKmh: 98, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Antilocapra_americana/"}},
    {speciesSlug: "goitered-gazelle", speedKmh: 97, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "mallard", speedKmh: 97, speedBasis: "fly", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "mourning-dove", speedKmh: 97, speedBasis: "fly", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "ruby-throated-hummingbird", speedKmh: 97, speedBasis: "fly", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "springbok", speedKmh: 97, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "pigeon", speedKmh: 96, speedBasis: "fly", measured: false, speedSource: {name: "Guinness World Records", url: "https://www.guinnessworldrecords.com/world-records/63785-fastest-pigeon-race"}, speedNote: {en: "In still air. With a strong wind behind them, race pigeons once averaged 177\u00a0km/h.", id: "Tanpa angin. Dengan angin kencang dari belakang, merpati balap pernah mencapai rata-rata 177\u00a0km/jam."}},
    {speciesSlug: "california-condor", speedKmh: 89, speedBasis: "fly", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Gymnogyps_californianus/"}},
    {speciesSlug: "wild-turkey", speedKmh: 89, speedBasis: "fly", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Meleagris_gallopavo/"}},
    {speciesSlug: "northern-gannet", speedKmh: 86, speedBasis: "dive", measured: false, speedSource: {name: "PNAS, 2016", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5087068/"}},
    {speciesSlug: "blue-wildebeest", speedKmh: 80, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "european-starling", speedKmh: 80, speedBasis: "fly", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "hartebeest", speedKmh: 80, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Alcelaphus_buselaphus/"}},
    {speciesSlug: "reindeer", speedKmh: 80, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rangifer_tarandus/"}},
    {speciesSlug: "saiga-antelope", speedKmh: 80, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "swordfish", speedKmh: 80, speedBasis: "swim", measured: false, speedSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/north-atlantic-swordfish"}},
    {speciesSlug: "wahoo", speedKmh: 75, speedBasis: "swim", measured: true, speedSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/wahoo/"}},
    {speciesSlug: "american-crow", speedKmh: 72, speedBasis: "fly", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "black-tailed-jackrabbit", speedKmh: 72, speedBasis: "run", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "bluefin-tuna", speedKmh: 72, speedBasis: "swim", measured: false, speedSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/bluefin-tuna/"}},
    {speciesSlug: "elk", speedKmh: 72, speedBasis: "run", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "red-deer", speedKmh: 72, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "red-fox", speedKmh: 72, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "african-wild-dog", speedKmh: 70, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "common-eland", speedKmh: 70, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "domestic-horse", speedKmh: 70, speedBasis: "run", measured: true, speedSource: {name: "Guinness World Records", url: "https://guinnessworldrecords.com/world-records/fastest-speed-for-a-race-horse"}},
    {speciesSlug: "ostrich", speedKmh: 70, speedBasis: "run", measured: false, speedSource: {name: "Live Science, citing San Diego Zoo", url: "https://www.livescience.com/59822-fastest-animals.html"}},
    {speciesSlug: "plains-zebra", speedKmh: 70, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "topi", speedKmh: 70, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "wolf", speedKmh: 70, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Canis_lupus/"}},
    {speciesSlug: "onager", speedKmh: 69, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_hemionus/"}},
    {speciesSlug: "gray-fox", speedKmh: 68, speedBasis: "run", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "domestic-dog", speedKmh: 67, speedBasis: "run", measured: true, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}, speedNote: {en: "Timed. Few dogs are this fast.", id: "Diukur waktunya. Hanya sedikit anjing secepat ini."}},
    {speciesSlug: "bar-tailed-godwit", speedKmh: 66, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "bactrian-camel", speedKmh: 65, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/extantcamels/behavior"}, speedNote: {en: "In short bursts, given for living camels in general.", id: "Hanya sebentar, disebut untuk unta masa kini secara umum."}},
    {speciesSlug: "coyote", speedKmh: 65, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Canis_latrans/"}},
    {speciesSlug: "fallow-deer", speedKmh: 65, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "red-kangaroo", speedKmh: 65, speedBasis: "hop", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance", url: "https://ielc.libguides.com/sdzg/factsheets/redkangaroo/behavior"}},
    {speciesSlug: "spotted-hyena", speedKmh: 65, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "arctic-hare", speedKmh: 64, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "common-pheasant", speedKmh: 64, speedBasis: "fly", measured: false, speedSource: {name: "Texas Parks & Wildlife", url: "https://tpwd.texas.gov/publications/nonpwdpubs/young_naturalist/animals/animal_speeds/"}},
    {speciesSlug: "grevys-zebra", speedKmh: 64, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_grevyi/"}},
    {speciesSlug: "guanaco", speedKmh: 64, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/guanaco/behavior"}},
    {speciesSlug: "mountain-zebra", speedKmh: 64, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "white-tailed-deer", speedKmh: 64, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "ruff", speedKmh: 63, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "american-bison", speedKmh: 62, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bison_bison/"}},
    {speciesSlug: "greylag-goose", speedKmh: 62, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "whooper-swan", speedKmh: 62, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "barnacle-goose", speedKmh: 61, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "mule-deer", speedKmh: 61, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "american-flamingo", speedKmh: 60, speedBasis: "fly", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/americanflamingo/behavior"}},
    {speciesSlug: "argali", speedKmh: 60, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "canada-goose", speedKmh: 60, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "dolphin", speedKmh: 60, speedBasis: "swim", measured: false, speedSource: {name: "IFAW", url: "https://www.ifaw.org/international/journal/fastest-whales-dolphins-ocean"}},
    {speciesSlug: "giraffe", speedKmh: 60, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "leopard", speedKmh: 60, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "lion", speedKmh: 60, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/lions/behavior"}, speedNote: {en: "In short bursts. Popular articles often give 80\u00a0km/h.", id: "Hanya sebentar. Artikel populer sering menyebut 80\u00a0km/jam."}},
    {speciesSlug: "roe-deer", speedKmh: 60, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "common-wood-pigeon", speedKmh: 59, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "king-eider", speedKmh: 58, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "mute-swan", speedKmh: 58, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "white-stork", speedKmh: 58, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "cape-buffalo", speedKmh: 57, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "brown-bear", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/brownbear/behavior"}, speedNote: {en: "It can keep this up for 3\u00a0km.", id: "Bisa bertahan sejauh 3\u00a0km."}},
    {speciesSlug: "european-rabbit", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "golden-jackal", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "great-white-pelican", speedKmh: 56, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "moose", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Alces_alces/"}},
    {speciesSlug: "okapi", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/okapi/behavior"}},
    {speciesSlug: "orca", speedKmh: 56, speedBasis: "swim", measured: false, speedSource: {name: "IFAW", url: "https://www.ifaw.org/international/journal/fastest-whales-dolphins-ocean"}, speedNote: {en: "The fastest one on record.", id: "Orca tercepat yang pernah tercatat."}},
    {speciesSlug: "roan-antelope", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "tiger", speedKmh: 56, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "common-warthog", speedKmh: 55, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "dunlin", speedKmh: 55, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "great-cormorant", speedKmh: 55, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "sei-whale", speedKmh: 55, speedBasis: "swim", measured: false, speedSource: {name: "IFAW", url: "https://www.ifaw.org/international/journal/fastest-whales-dolphins-ocean"}},
    {speciesSlug: "bank-swallow", speedKmh: 51, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "common-raven", speedKmh: 51, speedBasis: "steady", measured: true, speedSource: {name: "PLOS Biology, 2007", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0050197"}},
    {speciesSlug: "chamois", speedKmh: 50, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rupicapra_rupicapra/"}},
    {speciesSlug: "equus-africanus-somaliensis", speedKmh: 50, speedBasis: "run", measured: false, speedSource: {name: "San Diego Zoo Wildlife Alliance Library", url: "https://ielc.libguides.com/sdzg/factsheets/africanwildass/behavior"}},
    {speciesSlug: "snowshoe-hare", speedKmh: 50, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "southern-cassowary", speedKmh: 50, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Casuarius_casuarius/"}},
    {speciesSlug: "striped-hyena", speedKmh: 50, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "swift-fox", speedKmh: 50, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Vulpes_velox/"}},
    {speciesSlug: "american-black-bear", speedKmh: 48, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "bighorn-sheep", speedKmh: 48, speedBasis: "run", measured: false, speedSource: {name: "Journal of Zoology, 1983", url: "https://biologyfiles.ucr.edu/people/faculty/Garland/Garl1983_JZL.pdf"}},
    {speciesSlug: "eastern-gray-kangaroo", speedKmh: 48, speedBasis: "hop", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Macropus_giganteus/"}},
    {speciesSlug: "emu", speedKmh: 48, speedBasis: "run", measured: false, speedSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Dromaius_novaehollandiae/"}}
];

// Ordered by how many of five abilities a study has shown (animal-abilities.ts), then by nerve cells in the front
// brain: in mammals the cortex, in birds the pallium, its counterpart. An octopus and a bee have no front brain like
// ours: their count is of the whole nervous system or brain ("body") and they stand last among their equals. An
// uncounted animal is worked out from its mean adult brain weight, along the line its counted relatives follow (n in
// millions, b in g, n = e^a b^k): dolphin a 2.45 k 0.96; whale a 1.47 k 1.00; carn a 2.60 k 0.77; hoof a 2.42 k 0.78;
// parrot a 4.68 k 0.92; owl a 5.08 k 0.77; monkeys and apes by the 2011 paper's own formula, 37.81 b^0.891. Carn's
// slope starts from the brown bear for bears. Baleen whales follow the whale line, scaled to their thinner cortex.
const testedBrains: BrainRank[] = [
    {speciesSlug: "dolphin", neuronsMillion: 13000, neuronBasis: "count", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, note: {en: "Whales and dolphins: two ways of counting disagree by several times.", id: "Paus dan lumba-lumba: dua cara menghitung berbeda beberapa kali lipat."}},
    {speciesSlug: "orca", neuronsMillion: 43000, neuronBasis: "count", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, note: {en: "Whales and dolphins: two ways of counting disagree by several times.", id: "Paus dan lumba-lumba: dua cara menghitung berbeda beberapa kali lipat."}},
    {speciesSlug: "orangutan", neuronsMillion: 8900, neuronBasis: "part", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}},
    {speciesSlug: "chimpanzee", neuronsMillion: 7400, neuronBasis: "count", neuronSource: {name: "PNAS, 2016", url: "https://doi.org/10.1073/pnas.1524208113"}, note: {en: "Twice the count for one half of the brain.", id: "Dua kali hitungan satu belahan otak."}},
    {speciesSlug: "elephant", neuronsMillion: 5600, neuronBasis: "count", neuronSource: {name: "Frontiers in Neuroanatomy, 2014", url: "https://doi.org/10.3389/fnana.2014.00046"}, note: {en: "Counted in an African elephant.", id: "Dihitung pada gajah Afrika."}},
    {speciesSlug: "gorilla", neuronsMillion: 8500, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 438, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-horse", neuronsMillion: 1600, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 575, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-goat", neuronsMillion: 470, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 120, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-sheep", neuronsMillion: 460, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 115, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-cattle", neuronsMillion: 1400, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 480, brainSource: {name: "PLOS ONE, 2016", url: "https://doi.org/10.1371/journal.pone.0154580"}},
    {speciesSlug: "wolf", neuronsMillion: 600, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://doi.org/10.3389/fnana.2017.00118"}, brainGrams: 138, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "spotted-hyena", neuronsMillion: 670, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://doi.org/10.3389/fnana.2017.00118"}, brainGrams: 160, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "giant-panda", neuronsMillion: 200, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://doi.org/10.3389/fnana.2017.00118"}, brainGrams: 256, brainSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "brown-bear", neuronsMillion: 250, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-dog", neuronsMillion: 530, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-cat", neuronsMillion: 250, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "pig", neuronsMillion: 310, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "north-american-raccoon", neuronsMillion: 440, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "banded-mongoose", neuronsMillion: 120, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "meerkat", neuronsMillion: 120, neuronBasis: "relative", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://doi.org/10.3389/fnana.2017.00118"}},
    {speciesSlug: "brown-rat", neuronsMillion: 31, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "house-mouse", neuronsMillion: 14, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "common-marmoset", neuronsMillion: 240, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "long-tailed-macaque", neuronsMillion: 800, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "tufted-capuchin", neuronsMillion: 1800, neuronBasis: "relative", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "raven", neuronsMillion: 1200, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "rook", neuronsMillion: 820, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "carrion-crow", neuronsMillion: 820, neuronBasis: "relative", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "new-caledonian-crow", neuronsMillion: 820, neuronBasis: "relative", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "eurasian-jay", neuronsMillion: 530, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "california-scrub-jay", neuronsMillion: 530, neuronBasis: "relative", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "eurasian-magpie", neuronsMillion: 440, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "african-grey-parrot", neuronsMillion: 850, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "kea", neuronsMillion: 1300, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "budgerigar", neuronsMillion: 150, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "rock-pigeon", neuronsMillion: 72, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "domestic-chicken", neuronsMillion: 61, neuronBasis: "relative", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "octopus", neuronsMillion: 500, neuronBasis: "body", neuronSource: {name: "Frontiers in Physiology, 2018", url: "https://doi.org/10.3389/fphys.2018.01160"}},
    {speciesSlug: "honey-bee", neuronsMillion: 1, neuronBasis: "body", neuronSource: {name: "Comptes Rendus Biologies, 2025", url: "https://doi.org/10.5802/crbiol.187"}},
    {speciesSlug: "beluga-whale", neuronsMillion: 9300, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 2126, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "bonobo", neuronsMillion: 6600, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 330, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "lar-gibbon", neuronsMillion: 2400, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 107, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "california-sea-lion", neuronsMillion: 1300, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 391, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}}
];

// No study checked for the five abilities: nerve cells alone.
const untestedBrains: BrainRank[] = [
    {speciesSlug: "short-finned-pilot-whale", neuronsMillion: 37000, neuronBasis: "relative", neuronSource: {name: "Frontiers in Neuroanatomy, 2014", url: "https://www.frontiersin.org/articles/10.3389/fnana.2014.00132/full"}},
    {speciesSlug: "false-killer-whale", neuronsMillion: 36000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 4307, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "sperm-whale", neuronsMillion: 34000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 7818, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "humpback-whale", neuronsMillion: 21000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 6439, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "fin-whale", neuronsMillion: 19000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 7111, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "blue-whale", neuronsMillion: 18000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 6729, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "gray-whale", neuronsMillion: 13000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 4317, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "narwhal", neuronsMillion: 13000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 2997, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "sei-whale", neuronsMillion: 13000, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 4900, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "spinner-dolphin", neuronsMillion: 4100, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 450, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "mandrill", neuronsMillion: 3700, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 173, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "olive-baboon", neuronsMillion: 3700, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 173, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "hamadryas-baboon", neuronsMillion: 3500, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 160, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "walrus", neuronsMillion: 3400, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 1349, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "southern-elephant-seal", neuronsMillion: 3200, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 1248, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "gelada", neuronsMillion: 3000, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 133, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "harbor-porpoise", neuronsMillion: 2800, neuronBasis: "count", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}},
    {speciesSlug: "siamang", neuronsMillion: 2800, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 125, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "amazon-river-dolphin", neuronsMillion: 2700, neuronBasis: "brain", neuronSource: {name: "PLOS ONE, 2019", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0226206"}, brainGrams: 610, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "hoolock-gibbon", neuronsMillion: 2600, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 117, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "silvery-gibbon", neuronsMillion: 2400, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 107, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "stump-tailed-macaque", neuronsMillion: 2400, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 103, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "celebes-crested-macaque", neuronsMillion: 2200, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 95, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "francois-langur", neuronsMillion: 2200, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 94, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "leopard-seal", neuronsMillion: 2200, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 738, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "patas-monkey", neuronsMillion: 2200, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 97, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "proboscis-monkey", neuronsMillion: 2200, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 96, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "barbary-macaque", neuronsMillion: 2100, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 92, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "northern-pig-tailed-macaque", neuronsMillion: 2100, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 89, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "red-shanked-douc", neuronsMillion: 2100, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 89, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "tufted-gray-langur", neuronsMillion: 2100, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 91, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "woolly-monkey", neuronsMillion: 2100, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 89, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "black-rhinoceros", neuronsMillion: 2000, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 790, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "blue-and-yellow-macaw", neuronsMillion: 1900, neuronBasis: "count", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}},
    {speciesSlug: "dromedary-camel", neuronsMillion: 1900, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 762, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "hyacinth-macaw", neuronsMillion: 1900, neuronBasis: "brain", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}, brainGrams: 22, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "black-and-white-colobus", neuronsMillion: 1800, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 77, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "scarlet-macaw", neuronsMillion: 1800, neuronBasis: "brain", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}, brainGrams: 21, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "weddell-seal", neuronsMillion: 1800, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 571, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "white-faced-capuchin", neuronsMillion: 1800, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 74, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "giraffe", neuronsMillion: 1700, neuronBasis: "count", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}},
    {speciesSlug: "green-winged-macaw", neuronsMillion: 1700, neuronBasis: "brain", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}, brainGrams: 20, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "hippopotamus", neuronsMillion: 1700, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 631, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "toque-macaque", neuronsMillion: 1700, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 71, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "cape-buffalo", neuronsMillion: 1600, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 583, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "de-brazzas-monkey", neuronsMillion: 1600, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 68, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "plains-zebra", neuronsMillion: 1600, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 588, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "vervet-monkey", neuronsMillion: 1600, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 65, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "bactrian-camel", neuronsMillion: 1500, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 540, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "bearded-seal", neuronsMillion: 1500, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 460, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "dusky-leaf-monkey", neuronsMillion: 1500, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 64, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "hooded-seal", neuronsMillion: 1500, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 471, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "palm-cockatoo", neuronsMillion: 1500, neuronBasis: "brain", neuronSource: {name: "Massen and others, data set, 2021", url: "https://doi.org/10.34894/ROFNL1"}, brainGrams: 17, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "australian-sea-lion", neuronsMillion: 1400, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2017", url: "https://www.frontiersin.org/articles/10.3389/fnana.2017.00118/full"}, brainGrams: 403, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "common-eland", neuronsMillion: 1400, neuronBasis: "brain", neuronSource: {name: "Frontiers in Neuroanatomy, 2015", url: "https://www.frontiersin.org/articles/10.3389/fnana.2015.00039/full"}, brainGrams: 515, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}},
    {speciesSlug: "eurasian-eagle-owl", neuronsMillion: 1400, neuronBasis: "count", neuronSource: {name: "PNAS, 2022", url: "https://www.pnas.org/doi/10.1073/pnas.2121624119"}},
    {speciesSlug: "silvery-lutung", neuronsMillion: 1400, neuronBasis: "brain", neuronSource: {name: "Brain, Behavior and Evolution, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3064932/"}, brainGrams: 59, brainSource: {name: "Nature Ecology & Evolution, 2018", url: "https://doi.org/10.6084/m9.figshare.6803276"}}
];

export function abilitiesShown(findings: Findings | undefined) {
    return Object.values(findings ?? {}).filter((finding) => finding.result === "yes").length;
}

/** Cells that compare: a count of a whole nervous system says nothing beside a count of a front brain. */
const frontCells = (rank: BrainRank) => (rank.neuronBasis === "body" ? 0 : rank.neuronsMillion);

const smartest: BrainRank[] = [...testedBrains, ...untestedBrains]
    .map((rank): BrainRank => (ANIMAL_ABILITIES[rank.speciesSlug] ? {...rank, findings: ANIMAL_ABILITIES[rank.speciesSlug]} : rank))
    .sort((a, b) => abilitiesShown(b.findings) - abilitiesShown(a.findings) || frontCells(b) - frontCells(a) || b.neuronsMillion - a.neuronsMillion || a.speciesSlug.localeCompare(b.speciesSlug));

// The biggest share of deaths first; where nobody died the thinnest record first, since a few cases prove little.
// Counts are of the wound, bite or sting itself: no diseases carried, no car crashes. Domestic cattle: 0.87% of 572
// patients, printed as a share. Indian rhinoceros: 19.9% of 31.8% of 506 attacks, also printed as shares. US poison
// centres: thirteen yearly tables added up. Left out because no count of cases and deaths was found: black mamba, honey
// badger, white and black rhinoceros, green anaconda, common caiman, African rock python, moose, elk, giraffe, walrus and orca, among
// others. Left out because under ten cases: Cape buffalo, nurse shark, Gaboon viper.
const mostDangerousTop: DangerRank[] = [
    {speciesSlug: "crocodile", deaths: 2434, cases: 4429, harm: "attack", dangerBasis: "group", countedIn: {en: "crocodiles and their kin in Africa, Asia and Oceania", id: "buaya dan kerabatnya di Afrika, Asia, dan Oseania"}, scope: {en: "2015 to 2024, added up from the figures by country.", id: "2015 sampai 2024, dijumlahkan dari angka per negara."}, dangerSource: {name: "CrocAttack database, 2015-2024", url: "https://crocattack.org/2015-2024attackstats/"}},
    {speciesSlug: "hippopotamus", deaths: 12, cases: 22, harm: "attack", dangerBasis: "count", scope: {en: "Mozambique, 2006 to 2008.", id: "Mozambik, 2006 sampai 2008."}, dangerSource: {name: "Oryx, 2010", url: "https://doi.org/10.1017/S003060530999086X"}},
    {speciesSlug: "elephant", deaths: 31, cases: 37, harm: "attack", dangerBasis: "group", countedIn: {en: "African elephants", id: "gajah Afrika"}, scope: {en: "Mozambique, 2006 to 2008.", id: "Mozambik, 2006 sampai 2008."}, dangerSource: {name: "Oryx, 2010", url: "https://doi.org/10.1017/S003060530999086X"}},
    {speciesSlug: "lion", deaths: 165, cases: 282, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "tiger", deaths: 856, cases: 1046, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "polar-bear", deaths: 13, cases: 26, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "indian-rhinoceros", deaths: 32, cases: 161, harm: "attack", dangerBasis: "count", scope: {en: "Two national parks in Nepal, 2013 to 2022.", id: "Dua taman nasional di Nepal, 2013 sampai 2022."}, dangerSource: {name: "Scientific Reports, 2025", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12378417/"}},
    {speciesSlug: "leopard", deaths: 44, cases: 162, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "great-white-shark", deaths: 59, cases: 351, harm: "attack", dangerBasis: "count", scope: {en: "Unprovoked bites on record.", id: "Gigitan tanpa provokasi yang tercatat."}, dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "king-cobra", deaths: 1, cases: 32, harm: "bite", dangerBasis: "count", scope: {en: "Malaysia, 2015 to 2020, with hospital care; four in ten needed a breathing machine.", id: "Malaysia, 2015 sampai 2020, dengan perawatan rumah sakit; empat dari sepuluh memerlukan alat bantu napas."}, dangerSource: {name: "PLoS Neglected Tropical Diseases, 2024", url: "https://doi.org/10.1371/journal.pntd.0012359"}}
];

const mostDangerous: DangerRank[] = [
    {speciesSlug: "nile-crocodile", deaths: 81, cases: 117, harm: "attack", dangerBasis: "count", scope: {en: "Southern Zambia and southern Malawi, 2015 to 2024.", id: "Zambia selatan dan Malawi selatan, 2015 sampai 2024."}, dangerSource: {name: "CrocAttack database, 2015-2024", url: "https://crocattack.org/2015-2024attackstats/"}},
    {speciesSlug: "asian-elephant", deaths: 90, cases: 137, harm: "attack", dangerBasis: "count", scope: {en: "Nepal, 2010 to 2014.", id: "Nepal, 2010 sampai 2014."}, dangerSource: {name: "PLOS ONE, 2016", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0161717"}},
    {speciesSlug: "saltwater-crocodile", deaths: 560, cases: 920, harm: "attack", dangerBasis: "count", scope: {en: "Ten regions of Asia and the Pacific where it is the crocodile that attacks, 2015 to 2024.", id: "Sepuluh wilayah di Asia dan Pasifik tempat buaya inilah yang menyerang, 2015 sampai 2024."}, dangerSource: {name: "CrocAttack database, 2015-2024", url: "https://crocattack.org/2015-2024attackstats/"}},
    {speciesSlug: "mugger-crocodile", deaths: 186, cases: 459, harm: "attack", dangerBasis: "count", scope: {en: "Four states of India, 2015 to 2024.", id: "Empat negara bagian India, 2015 sampai 2024."}, dangerSource: {name: "CrocAttack database, 2015-2024", url: "https://crocattack.org/2015-2024attackstats/"}},
    {speciesSlug: "false-gharial", deaths: 10, cases: 31, harm: "attack", dangerBasis: "count", dangerSource: {name: "Marine and Freshwater Research, 2022", url: "https://doi.org/10.1071/MF22015"}},
    {speciesSlug: "gaur", deaths: 5, cases: 16, harm: "attack", dangerBasis: "count", dangerSource: {name: "Kerala Forest Department, in Onmanorama", url: "https://www.onmanorama.com/news/kerala/2023/05/23/wild-animal-attacks-in-kerala-man-wildlife-conflict-on-rise-kerala.html"}},
    {speciesSlug: "jaguar", deaths: 7, cases: 23, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "black-caiman", deaths: 19, cases: 66, harm: "attack", dangerBasis: "count", scope: {en: "Attacks since 2014.", id: "Serangan sejak 2014."}, dangerSource: {name: "CrocAttack database", url: "https://crocattack.org/black-caiman-melanosuchus-niger/"}},
    {speciesSlug: "tiger-shark", deaths: 39, cases: 142, harm: "attack", dangerBasis: "count", dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "spotted-hyena", deaths: 3, cases: 11, harm: "bite", dangerBasis: "count", scope: {en: "Severe cases in one hospital.", id: "Kasus berat di satu rumah sakit."}, dangerSource: {name: "Journal of Surgical Case Reports, 2020", url: "https://doi.org/10.1093/jscr/rjaa446"}},
    {speciesSlug: "geography-cone-snail", deaths: 36, cases: 141, harm: "sting", dangerBasis: "group", countedIn: {en: "cone snails, more than half of them this one", id: "siput kerucut, lebih dari separuhnya spesies ini"}, dangerSource: {name: "Toxins, 2018", url: "https://doi.org/10.3390/toxins11010010"}},
    {speciesSlug: "reticulated-python", deaths: 6, cases: 24, harm: "attack", dangerBasis: "count", scope: {en: "Remembered by one forest people in the Philippines, 1934 to 1973.", id: "Menurut ingatan satu masyarakat hutan di Filipina, 1934 sampai 1973."}, dangerSource: {name: "PNAS, 2011", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3248510/"}},
    {speciesSlug: "bull-shark", deaths: 26, cases: 119, harm: "attack", dangerBasis: "count", dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "komodo-dragon", deaths: 5, cases: 24, harm: "attack", dangerBasis: "count", dangerSource: {name: "Komodo National Park, in Merdeka, 2012", url: "https://www.merdeka.com/peristiwa/5-kasus-keganasan-komodo-liar-menyerang-manusia.html"}},
    {speciesSlug: "oceanic-whitetip-shark", deaths: 3, cases: 15, harm: "attack", dangerBasis: "count", dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "blue-ringed-octopus", deaths: 2, cases: 12, harm: "bite", dangerBasis: "count", scope: {en: "Only written-up cases, which are mostly severe.", id: "Hanya kasus yang dilaporkan, sebagian besar berat."}, dangerSource: {name: "Northern Territory Naturalist, 2008", url: "https://archive.org/download/biostor-254152/biostor-254152.pdf"}},
    {speciesSlug: "brown-bear", deaths: 95, cases: 663, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "american-black-bear", deaths: 54, cases: 393, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "american-crocodile", deaths: 16, cases: 120, harm: "attack", dangerBasis: "count", scope: {en: "Mexico, over the past ten years of the record.", id: "Meksiko, selama sepuluh tahun terakhir catatan itu."}, dangerSource: {name: "CrocAttack database", url: "https://crocattack.org/american-crocodile-crocodylus-acutus/"}},
    {speciesSlug: "cougar", deaths: 18, cases: 155, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "belize-crocodile", deaths: 13, cases: 112, harm: "attack", dangerBasis: "count", dangerSource: {name: "CrocAttack database", url: "https://crocattack.org/morelets-crocodile-crocodylus-moreletii/"}},
    {speciesSlug: "wild-boar", deaths: 172, cases: 1532, harm: "attack", dangerBasis: "count", scope: {en: "Worldwide, 2000 to 2019.", id: "Seluruh dunia, 2000 sampai 2019."}, dangerSource: {name: "Human-Wildlife Interactions, 2023", url: "https://digitalcommons.usu.edu/hwi/vol17/iss1/4/"}, casesSource: {name: "AgWeb report of the study", url: "https://www.agweb.com/news/livestock/pork/wild-pigs-kill-more-people-sharks-shocking-new-research-reveals"}},
    {speciesSlug: "wolf", deaths: 12, cases: 109, harm: "attack", dangerBasis: "count", scope: {en: "Attacks without rabies, 2002 to 2020. In older records back to 1950, many from places with few guns, 268 of 409 attacks killed, mostly children.", id: "Serangan tanpa rabies, 2002 sampai 2020. Dalam catatan lama sejak 1950, banyak dari daerah dengan sedikit senjata api, 268 dari 409 serangan berakibat fatal, sebagian besar korbannya anak-anak."}, dangerSource: {name: "Norwegian Institute for Nature Research, report 1944, 2021", url: "https://wolf.org/wp-content/uploads/2021/11/WolfAttacksUpdate.pdf"}},
    {speciesSlug: "shortfin-mako", deaths: 1, cases: 10, harm: "attack", dangerBasis: "count", dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "american-alligator", deaths: 8, cases: 94, harm: "attack", dangerBasis: "count", scope: {en: "Florida, 2015 to 2024.", id: "Florida, 2015 sampai 2024."}, dangerSource: {name: "CrocAttack database, 2015-2024", url: "https://crocattack.org/2015-2024attackstats/"}},
    {speciesSlug: "asiatic-black-bear", deaths: 47, cases: 590, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "australian-funnel-web-spider", deaths: 13, cases: 198, harm: "bite", dangerBasis: "count", scope: {en: "All before the antivenom of 1981.", id: "Semuanya sebelum ada antibisa pada 1981."}, dangerSource: {name: "Medical Journal of Australia, 2005", url: "https://www.mja.com.au/journal/2005/182/8/funnel-web-spider-bite-systematic-review-recorded-clinical-cases"}},
    {speciesSlug: "sloth-bear", deaths: 57, cases: 1183, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "chilean-recluse-spider", deaths: 8, cases: 216, harm: "bite", dangerBasis: "count", scope: {en: "Santiago, Chile, 1955 to 1988.", id: "Santiago, Cile, 1955 sampai 1988."}, dangerSource: {name: "Revista do Instituto de Medicina Tropical de Sao Paulo, 1989", url: "https://doi.org/10.1590/s0036-46651989000600007"}},
    {speciesSlug: "coyote", deaths: 2, cases: 146, harm: "attack", dangerBasis: "count", scope: {en: "Recorded attacks worldwide, 1950 to 2019.", id: "Serangan tercatat di seluruh dunia, 1950 sampai 2019."}, dangerSource: {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"}},
    {speciesSlug: "monocled-cobra", deaths: 1, cases: 85, harm: "bite", dangerBasis: "count", dangerSource: {name: "Military Medicine, 2005", url: "https://doi.org/10.7205/milmed.170.4.336"}},
    {speciesSlug: "crown-of-thorns-starfish", deaths: 1, cases: 109, harm: "sting", dangerBasis: "count", dangerSource: {name: "Okinawa Prefectural Institute of Health, 2012", url: "https://www.pref.okinawa.jp/_res/projects/default_project/_page_/001/005/070/h24report.pdf"}},
    {speciesSlug: "domestic-cattle", deaths: 5, cases: 572, harm: "injury", dangerBasis: "count", scope: {en: "Hospital patients gored by bulls, over 40 years.", id: "Pasien rumah sakit yang diseruduk sapi jantan, selama 40 tahun."}, dangerSource: {name: "American Journal of Surgery, 2021", url: "https://doi.org/10.1016/j.amjsurg.2020.11.031"}},
    {speciesSlug: "bushmaster", deaths: 71, cases: 8861, harm: "bite", dangerBasis: "count", dangerSource: {name: "Epidemiologia e Servicos de Saude, 2026", url: "https://doi.org/10.1590/s2237-96222026v35e20250181.en"}},
    {speciesSlug: "dromedary-camel", deaths: 1, cases: 128, harm: "injury", dangerBasis: "count", scope: {en: "Hospital patients in Qatar.", id: "Pasien rumah sakit di Qatar."}, dangerSource: {name: "Injury, 2023", url: "https://doi.org/10.1016/j.injury.2023.111093"}},
    {speciesSlug: "southern-cassowary", deaths: 1, cases: 150, harm: "attack", dangerBasis: "count", dangerSource: {name: "Memoirs of the Queensland Museum", url: "https://archive.org/download/biostor-239786/biostor-239786.pdf"}},
    {speciesSlug: "australian-box-jellyfish", deaths: 1, cases: 225, harm: "sting", dangerBasis: "count", scope: {en: "One region, 1991 to 2004; about 70 deaths are known in all of Australia.", id: "Satu wilayah, 1991 sampai 2004; sekitar 70 kematian diketahui di seluruh Australia."}, dangerSource: {name: "Medical Journal of Australia, 2005", url: "https://www.mja.com.au/journal/2005/183/11/prospective-study-chironex-fleckeri-and-other-box-jellyfish-stings-top-end"}},
    {speciesSlug: "desert-horned-viper", deaths: 4, cases: 1019, harm: "bite", dangerBasis: "group", countedIn: {en: "snakes around Riyadh, mostly horned vipers", id: "ular di sekitar Riyadh, sebagian besar ular bertanduk"}, dangerSource: {name: "Saudi Journal of Biological Sciences, 2015", url: "https://doi.org/10.1016/j.sjbs.2014.09.008"}},
    {speciesSlug: "western-honey-bee", deaths: 216, cases: 66283, harm: "sting", dangerBasis: "count", scope: {en: "Reported cases in Brazil.", id: "Kasus yang dilaporkan di Brasil."}, dangerSource: {name: "Journal of Venomous Animals and Toxins including Tropical Diseases, 2015", url: "https://doi.org/10.1186/s40409-015-0011-1"}},
    {speciesSlug: "chinese-cobra", deaths: 6, cases: 2150, harm: "bite", dangerBasis: "group", countedIn: {en: "the Chinese cobra and the many-banded krait", id: "kobra Tiongkok dan krait banyak pita"}, dangerSource: {name: "PLoS Neglected Tropical Diseases, 2023", url: "https://doi.org/10.1371/journal.pntd.0011376"}},
    {speciesSlug: "asian-hornet", deaths: 4, cases: 1524, harm: "sting", dangerBasis: "group", countedIn: {en: "hornets in France", id: "tabuhan di Prancis"}, dangerSource: {name: "Anses, 2025", url: "https://fredon.fr/hauts-de-france/sites/default/files/Envenimations%20par%20des%20frelons%20%C3%A0%20pattes%20jaunes.pdf"}},
    {speciesSlug: "european-hornet", deaths: 4, cases: 1524, harm: "sting", dangerBasis: "group", countedIn: {en: "hornets in France", id: "tabuhan di Prancis"}, dangerSource: {name: "Anses, 2025", url: "https://fredon.fr/hauts-de-france/sites/default/files/Envenimations%20par%20des%20frelons%20%C3%A0%20pattes%20jaunes.pdf"}},
    {speciesSlug: "brazilian-wandering-spider", deaths: 1, cases: 422, harm: "bite", dangerBasis: "count", dangerSource: {name: "Revista do Instituto de Medicina Tropical de Sao Paulo, 2000", url: "https://doi.org/10.1590/s0036-46652000000100003"}},
    {speciesSlug: "domestic-horse", deaths: 3, cases: 1756, harm: "injury", dangerBasis: "count", scope: {en: "A year in Sweden, falls while riding included.", id: "Setahun di Swedia, termasuk jatuh saat berkuda."}, dangerSource: {name: "BMC Sports Science, Medicine and Rehabilitation, 2023", url: "https://doi.org/10.1186/s13102-023-00646-y"}},
    {speciesSlug: "pigmy-rattlesnake", deaths: 21, cases: 15917, harm: "bite", dangerBasis: "group", countedIn: {en: "pit vipers of the United States", id: "ular beludak Amerika Serikat"}, dangerSource: {name: "BMC Emergency Medicine, 2009", url: "https://doi.org/10.1186/1471-227X-9-13"}},
    {speciesSlug: "sidewinder", deaths: 21, cases: 15917, harm: "bite", dangerBasis: "group", countedIn: {en: "pit vipers of the United States", id: "ular beludak Amerika Serikat"}, dangerSource: {name: "BMC Emergency Medicine, 2009", url: "https://doi.org/10.1186/1471-227X-9-13"}},
    {speciesSlug: "western-diamondback-rattlesnake", deaths: 21, cases: 15917, harm: "bite", dangerBasis: "group", countedIn: {en: "pit vipers of the United States", id: "ular beludak Amerika Serikat"}, dangerSource: {name: "BMC Emergency Medicine, 2009", url: "https://doi.org/10.1186/1471-227X-9-13"}},
    {speciesSlug: "european-wasp-german-wasp", deaths: 2, cases: 2197, harm: "sting", dangerBasis: "group", countedIn: {en: "wasps in France", id: "tawon di Prancis"}, dangerSource: {name: "Anses, 2025", url: "https://fredon.fr/hauts-de-france/sites/default/files/Envenimations%20par%20des%20frelons%20%C3%A0%20pattes%20jaunes.pdf"}},
    {speciesSlug: "sundas-pit-viper", deaths: 2, cases: 3387, harm: "bite", dangerBasis: "group", countedIn: {en: "green pit vipers of Asia", id: "ular beludak hijau Asia"}, dangerSource: {name: "Journal of Clinical Medicine, 2026", url: "https://doi.org/10.3390/jcm15218569"}},
    {speciesSlug: "bald-faced-hornet", deaths: 17, cases: 41106, harm: "sting", dangerBasis: "group", countedIn: {en: "bees, wasps and hornets in the United States", id: "lebah, tawon, dan tabuhan di Amerika Serikat"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "bumblebee", deaths: 17, cases: 41106, harm: "sting", dangerBasis: "group", countedIn: {en: "bees, wasps and hornets in the United States", id: "lebah, tawon, dan tabuhan di Amerika Serikat"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "paper-wasp", deaths: 17, cases: 41106, harm: "sting", dangerBasis: "group", countedIn: {en: "bees, wasps and hornets in the United States", id: "lebah, tawon, dan tabuhan di Amerika Serikat"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "yellowjacket-hornet", deaths: 17, cases: 41106, harm: "sting", dangerBasis: "group", countedIn: {en: "bees, wasps and hornets in the United States", id: "lebah, tawon, dan tabuhan di Amerika Serikat"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "brown-recluse", deaths: 5, cases: 12097, harm: "bite", dangerBasis: "count", scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "red-imported-fire-ant", deaths: 3, cases: 8749, harm: "sting", dangerBasis: "count", dangerSource: {name: "PLOS ONE, 2026", url: "https://doi.org/10.1371/journal.pone.0350501"}},
    {speciesSlug: "common-stingray", deaths: 1, cases: 7220, harm: "sting", dangerBasis: "group", countedIn: {en: "stinging fish of all kinds, stingrays among them", id: "segala jenis ikan penyengat, termasuk pari"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "domestic-dog", deaths: 43, cases: 344201, harm: "bite", dangerBasis: "count", scope: {en: "A year in the United States, hospital visits only.", id: "Setahun di Amerika Serikat, hanya kunjungan rumah sakit."}, dangerSource: {name: "CDC MMWR QuickStats, 2023", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10495186/"}, casesSource: {name: "Injury Epidemiology, 2020", url: "https://doi.org/10.1186/s40621-020-00281-y"}},
    {speciesSlug: "domestic-cat", deaths: 1, cases: 10279, harm: "bite", dangerBasis: "count", scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "milk-snake", deaths: 0, cases: 10, harm: "bite", dangerBasis: "group", countedIn: {en: "kingsnakes and milk snakes", id: "ular raja dan ular susu"}, scope: {en: "Calls to French poison centres.", id: "Panggilan ke pusat keracunan Prancis."}, dangerSource: {name: "Toxins, 2022", url: "https://doi.org/10.3390/toxins14080570"}},
    {speciesSlug: "blacktip-reef-shark", deaths: 0, cases: 14, harm: "attack", dangerBasis: "count", dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "brown-widow-spider", deaths: 0, cases: 15, harm: "bite", dangerBasis: "count", scope: {en: "South Africa, 1987 to 1992; the bites were mild.", id: "Afrika Selatan, 1987 sampai 1992; gigitannya ringan."}, dangerSource: {name: "South African Medical Journal, 1993", url: "https://europepmc.org/article/MED/8211456"}},
    {speciesSlug: "platypus", deaths: 0, cases: 16, harm: "sting", dangerBasis: "count", dangerSource: {name: "Australian Mammalogy, 1998", url: "https://doi.org/10.1071/AM98330"}},
    {speciesSlug: "scalloped-hammerhead", deaths: 0, cases: 18, harm: "attack", dangerBasis: "group", countedIn: {en: "hammerhead sharks", id: "hiu martil"}, dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "trapdoor-spider", deaths: 0, cases: 20, harm: "bite", dangerBasis: "count", dangerSource: {name: "Toxicon, 2004", url: "https://doi.org/10.1016/j.toxicon.2003.11.009"}},
    {speciesSlug: "lionfish", deaths: 0, cases: 23, harm: "sting", dangerBasis: "count", scope: {en: "Stings at home aquariums.", id: "Sengatan di akuarium rumah."}, dangerSource: {name: "Veterinary and Human Toxicology, 1989", url: "https://europepmc.org/article/MED/2929130"}},
    {speciesSlug: "false-widow-spider", deaths: 0, cases: 24, harm: "bite", dangerBasis: "count", dangerSource: {name: "Clinical Toxicology, 2022", url: "https://doi.org/10.1080/15563650.2021.1928165"}},
    {speciesSlug: "american-bison", deaths: 0, cases: 25, harm: "attack", dangerBasis: "count", scope: {en: "Yellowstone National Park, 2000 to 2015.", id: "Taman Nasional Yellowstone, 2000 sampai 2015."}, dangerSource: {name: "US National Park Service, 2016", url: "https://www.nps.gov/orgs/1778/bisoninjury.htm"}},
    {speciesSlug: "corn-snake", deaths: 0, cases: 29, harm: "bite", dangerBasis: "count", scope: {en: "Calls to French poison centres.", id: "Panggilan ke pusat keracunan Prancis."}, dangerSource: {name: "Toxins, 2022", url: "https://doi.org/10.3390/toxins14080570"}},
    {speciesSlug: "ball-python", deaths: 0, cases: 32, harm: "bite", dangerBasis: "count", scope: {en: "Calls to French poison centres.", id: "Panggilan ke pusat keracunan Prancis."}, dangerSource: {name: "Toxins, 2022", url: "https://doi.org/10.3390/toxins14080570"}},
    {speciesSlug: "tasselled-wobbegong", deaths: 0, cases: 38, harm: "attack", dangerBasis: "group", countedIn: {en: "wobbegong sharks", id: "hiu wobbegong"}, dangerSource: {name: "International Shark Attack File", url: "https://www.floridamuseum.ufl.edu/shark-attacks/factors/species-implicated/"}},
    {speciesSlug: "boa-constrictor", deaths: 0, cases: 42, harm: "bite", dangerBasis: "count", dangerSource: {name: "Toxins, 2022", url: "https://doi.org/10.3390/toxins14080570"}},
    {speciesSlug: "yellow-sac-spider", deaths: 0, cases: 59, harm: "bite", dangerBasis: "count", dangerSource: {name: "American Journal of Tropical Medicine and Hygiene, 2006", url: "https://doi.org/10.4269/ajtmh.2006.74.1043"}},
    {speciesSlug: "gila-monster", deaths: 0, cases: 105, harm: "bite", dangerBasis: "count", dangerSource: {name: "Clinical Toxicology, 2015", url: "https://doi.org/10.3109/15563650.2014.988791"}},
    {speciesSlug: "reef-stonefish", deaths: 0, cases: 135, harm: "sting", dangerBasis: "count", dangerSource: {name: "International Journal of Emergency Medicine, 2025", url: "https://doi.org/10.1186/s12245-025-00940-1"}},
    {speciesSlug: "giant-huntsman-spider", deaths: 0, cases: 168, harm: "bite", dangerBasis: "group", countedIn: {en: "huntsman spiders of Australia", id: "laba-laba pemburu Australia"}, dangerSource: {name: "Toxicon, 2003", url: "https://doi.org/10.1016/s0041-0101(03)00129-6"}},
    {speciesSlug: "striped-skunk", deaths: 0, cases: 183, harm: "bite", dangerBasis: "group", countedIn: {en: "skunks", id: "sigung"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "golden-jackal", deaths: 0, cases: 220, harm: "attack", dangerBasis: "count", dangerSource: {name: "Indian Forester, 2009", url: "https://indianforester.co.in/index.php/indianforester/article/download/572/504/554"}},
    {speciesSlug: "amazonian-giant-centipede", deaths: 0, cases: 245, harm: "bite", dangerBasis: "group", countedIn: {en: "centipedes, in a Bangkok hospital", id: "kelabang, di sebuah rumah sakit Bangkok"}, dangerSource: {name: "Clinical Toxicology, 2021", url: "https://doi.org/10.1080/15563650.2020.1865543"}},
    {speciesSlug: "red-fox", deaths: 0, cases: 267, harm: "bite", dangerBasis: "group", countedIn: {en: "foxes", id: "rubah"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "ocellate-river-stingray", deaths: 0, cases: 476, harm: "injury", dangerBasis: "group", countedIn: {en: "freshwater stingrays of the Brazilian Amazon", id: "pari air tawar di Amazon Brasil"}, scope: {en: "Amazonas state, 2007 to 2014.", id: "Negara bagian Amazonas, 2007 sampai 2014."}, dangerSource: {name: "Revista da Sociedade Brasileira de Medicina Tropical, 2018", url: "https://doi.org/10.1590/0037-8682-0356-2017"}},
    {speciesSlug: "goliath-birdeater", deaths: 0, cases: 500, harm: "bite", dangerBasis: "group", countedIn: {en: "tarantulas", id: "tarantula"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "red-kneed-tarantula", deaths: 0, cases: 500, harm: "bite", dangerBasis: "group", countedIn: {en: "tarantulas", id: "tarantula"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "wolf-spider", deaths: 0, cases: 515, harm: "bite", dangerBasis: "count", dangerSource: {name: "Toxicon, 1990", url: "https://doi.org/10.1016/0041-0101(90)90260-e"}},
    {speciesSlug: "red-bellied-piranha", deaths: 0, cases: 711, harm: "bite", dangerBasis: "group", countedIn: {en: "piranhas in Brazil", id: "piranha di Brasil"}, scope: {en: "One person was found dead with piranha bites; the study does not show that the bites killed them.", id: "Satu orang ditemukan meninggal dengan bekas gigitan piranha; studinya tidak menunjukkan bahwa gigitan itu penyebabnya."}, dangerSource: {name: "Revista da Sociedade Brasileira de Medicina Tropical, 2025", url: "https://doi.org/10.1590/0037-8682-0213-2025"}},
    {speciesSlug: "portuguese-man-o-war", deaths: 0, cases: 1079, harm: "sting", dangerBasis: "count", scope: {en: "Atlantic coast of France, 2008 to 2011.", id: "Pesisir Atlantik Prancis, 2008 sampai 2011."}, dangerSource: {name: "Clinical Toxicology, 2012", url: "https://doi.org/10.3109/15563650.2012.707657"}},
    {speciesSlug: "north-american-raccoon", deaths: 0, cases: 1666, harm: "bite", dangerBasis: "count", scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "jellyfish", deaths: 0, cases: 3431, harm: "sting", dangerBasis: "group", countedIn: {en: "jellyfish, anemones and their relatives", id: "ubur-ubur, anemon laut, dan kerabatnya"}, scope: {en: "Calls to United States poison centres, 2012 to 2024. Some box jellyfish elsewhere do kill.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024. Sebagian ubur-ubur kotak di tempat lain dapat membunuh."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "tick", deaths: 0, cases: 10194, harm: "bite", dangerBasis: "group", countedIn: {en: "ticks", id: "caplak"}, scope: {en: "Calls to United States poison centres, 2012 to 2024. Deaths from diseases ticks carry are not counted.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024. Kematian akibat penyakit yang dibawa caplak tidak dihitung."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "brown-rat", deaths: 0, cases: 11025, harm: "bite", dangerBasis: "group", countedIn: {en: "rats, mice, rabbits and their kin", id: "tikus, mencit, kelinci, dan kerabatnya"}, scope: {en: "Calls to United States poison centres, 2012 to 2024.", id: "Panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}},
    {speciesSlug: "southern-black-widow", deaths: 0, cases: 18053, harm: "bite", dangerBasis: "count", scope: {en: "All black widows; calls to United States poison centres, 2012 to 2024.", id: "Semua janda hitam; panggilan ke pusat keracunan Amerika Serikat, 2012 sampai 2024."}, dangerSource: {name: "US National Poison Data System annual reports 2012-2024", url: "https://poisoncenters.org/annual-reports/"}}
];

const sourcedRankings: Record<string, SourcedRanking> = {
    "ugliest-animals": {
        replacesFromEnd: 1,
        method: {
            en: "Nobody can measure ugliness, so this order is our own choice. It is helped by a public vote and by studies of which animals people rate as less attractive, shown further down, but no score or formula sets it.",
            id: "Keburukan rupa tidak bisa diukur, jadi urutan ini adalah pilihan kami sendiri, dibantu oleh pemungutan suara dan penelitian. Tidak ada skor atau rumus."
        },
        factor: {
            en: "What people notice about the animal, one fact about it with a source, and our own judgement of how often people call it ugly or odd.",
            id: "Ciri yang diperhatikan orang, satu fakta bersumber, dan penilaian kami sendiri."
        },
        top: ugliestTop,
        ranks: ugliestRanks
    },
    "strongest-animals": {
        replacesFromEnd: 1,
        method: {
            en: "Almost no animal has had its full strength tested, so ranks 11 to 100 are ordered by adult weight, the best general guide to total strength, and marked \"Estimate\" unless strength itself was measured.",
            id: "Hampir tidak ada hewan yang pernah diuji kekuatan penuhnya, jadi peringkat 11 sampai 100 diurutkan menurut berat dewasa, petunjuk umum terbaik untuk kekuatan total, dan ditandai \"Perkiraan\" kecuali kekuatannya sendiri pernah diukur."
        },
        factor: {
            en: "Sourced adult weight for ranks 11 to 100",
            id: "Berat dewasa bersumber untuk peringkat 11 sampai 100"
        },
        top: strongestTop,
        ranks: strongest
    },
    "fastest-animals": {
        replacesFromEnd: 3,
        method: {
            en: "Every rank goes by the highest speed a source gives, whether the animal dives, flies, runs or swims, marked \"Measured\" when it was timed or tracked with instruments and \"Estimate\" when it was only reported. A speed reached with a strong wind behind the bird does not count, and an animal without a speed on record is left out.",
            id: "Setiap peringkat diurutkan menurut kecepatan tertinggi yang disebut sumbernya, baik saat menukik, terbang, berlari, maupun berenang, dan ditandai \"Terukur\" jika dicatat dengan alat serta \"Perkiraan\" jika hanya dilaporkan. Kecepatan yang dicapai dengan angin kencang dari belakang tidak dihitung, dan hewan tanpa catatan kecepatan tidak dimasukkan."
        },
        factor: {
            en: "Highest sourced speed, in any medium",
            id: "Kecepatan tertinggi yang bersumber, di medium apa pun"
        },
        top: fastestTop,
        ranks: fastest
    },
    "smartest-animals": {
        replacesFromEnd: 3,
        method: {
            en: "Animals are ordered by how many of five abilities a study has shown in them: tool use, problem solving, memory, self-recognition and communication. Equal numbers are ordered by nerve cells in the front of the brain, and animals we have not checked come last, by nerve cells alone.",
            id: "Hewan diurutkan menurut berapa dari lima kemampuan yang sudah ditunjukkan oleh penelitian: memakai alat, memecahkan masalah, ingatan, mengenali diri, dan komunikasi. Jika jumlahnya sama, urutannya menurut sel saraf di otak depan, dan hewan yang belum kami periksa berada paling akhir menurut sel saraf saja."
        },
        factor: {
            en: "Abilities shown in studies, then nerve cells in the front brain",
            id: "Kemampuan yang ditunjukkan penelitian, lalu sel saraf di otak depan"
        },
        top: smartest.slice(0, 10),
        ranks: smartest.slice(10)
    },
    "most-dangerous-animals": {
        replacesFromEnd: 1,
        method: {
            en: "Ranks 11 to 100 go by danger face to face, the share of recorded attacks, bites or stings that killed, and not by how many people an animal kills in a year; \"Measured\" means its own cases were counted, and \"Estimate\" means the count is from its group or closest relative, or rests on fewer than ten cases.",
            id: "Peringkat 11 sampai 100 diurutkan menurut bahaya saat berhadapan langsung, yaitu bagian serangan, gigitan, atau sengatan tercatat yang berakibat fatal, bukan jumlah orang yang tewas dalam setahun; \"Terukur\" berarti kasusnya sendiri dihitung, dan \"Perkiraan\" berarti angkanya dari kelompok atau kerabat terdekatnya, atau hanya dari kurang dari sepuluh kasus."
        },
        factor: {
            en: "Share of recorded attacks that killed for ranks 11 to 100",
            id: "Bagian serangan tercatat yang berakibat fatal untuk peringkat 11 sampai 100"
        },
        top: mostDangerousTop,
        ranks: mostDangerous
    },
    "rarest-animals": {
        replacesFromEnd: 1,
        method: {
            en: "Fewest first. A range is placed by its middle, and a breeding pair counts as two animals. A row says when its number covers only adults, one country or one park.",
            id: "Fewest first. A range is placed by its middle, and a breeding pair counts as two animals. A row says when its number covers only adults, one country or one park."
        },
        factor: {
            en: "Animals left, by the newest count we could open",
            id: "Animals left, by the newest count we could open"
        },
        top: rarestTop,
        ranks: rarestRanks
    }
};

const WEIGHT_WORDS: Record<StrengthRank["weightBasis"], Words> = {
    adult: {en: "Adults weigh up to {kg}\u00a0kg", id: "Berat dewasa hingga {kg}\u00a0kg"},
    record: {en: "Heaviest on record: {kg}\u00a0kg", id: "Rekor terberat: {kg}\u00a0kg"},
    average: {en: "Average weight: {kg}\u00a0kg", id: "Berat rata-rata: {kg}\u00a0kg"},
    male: {en: "Males typically weigh {kg}\u00a0kg", id: "Berat jantan umumnya {kg}\u00a0kg"},
    over: {en: "Weighs over {kg}\u00a0kg", id: "Beratnya lebih dari {kg}\u00a0kg"}
};

const SPEED_WORDS: Record<SpeedRank["speedBasis"], Words> = {
    run: {en: "{speed} running", id: "{speed} saat berlari"},
    hop: {en: "{speed} hopping", id: "{speed} saat melompat"},
    fly: {en: "{speed} in flight", id: "{speed} saat terbang"},
    dive: {en: "{speed} in a dive", id: "{speed} saat menukik"},
    swim: {en: "{speed} swimming", id: "{speed} saat berenang"},
    steady: {en: "{speed} in steady flight", id: "{speed} saat terbang stabil"}
};

const SPEED_NOTES: Partial<Record<SpeedRank["speedBasis"], Words>> = {
    steady: {en: "Tracked by radar on migration, so it can sprint faster.", id: "Dilacak radar saat bermigrasi, jadi bisa melesat lebih cepat."}
};

const NEURON_NOTES: Partial<Record<BrainRank["neuronBasis"], Words>> = {
    brain: {en: "Nerve cells worked out from a brain of about {g}\u00a0g.", id: "Jumlah sel saraf dihitung dari otak seberat sekitar {g}\u00a0g."},
    relative: {en: "Nerve cells taken from its closest relative.", id: "Jumlah sel saraf diambil dari kerabat terdekatnya."},
    part: {en: "Nerve cells worked out from a count in another part of its brain.", id: "Jumlah sel saraf dihitung dari bagian lain otaknya."}
};

const HARM_WORDS: Record<DangerRank["harm"], {many: Words; one: Words}> = {
    attack: {many: {en: "attacks", id: "serangan"}, one: {en: "attack", id: "serangan"}},
    bite: {many: {en: "bites", id: "gigitan"}, one: {en: "bite", id: "gigitan"}},
    sting: {many: {en: "stings", id: "sengatan"}, one: {en: "sting", id: "sengatan"}},
    injury: {many: {en: "injuries", id: "cedera"}, one: {en: "injury", id: "cedera"}}
};

const DANGER_NOTES: Record<Exclude<DangerRank["dangerBasis"], "count">, Words> = {
    group: {en: "Counted for its whole group: {who}.", id: "Dihitung untuk seluruh kelompoknya: {who}."},
    relative: {en: "Counted for its closest relative on record: {who}.", id: "Dihitung untuk kerabat terdekat yang tercatat: {who}."},
    few: {en: "Very few on record.", id: "Sangat sedikit yang tercatat."}
};

const STATUS_WORDS: Record<"measured" | "estimate", Words> = {
    measured: {en: "Measured", id: "Terukur"},
    estimate: {en: "Estimate", id: "Perkiraan"}
};

export function sourcedLanguage(locale: string): SourcedLanguage {
    return locale === "id" ? "id" : "en";
}

/** The sourced rows of a list, or null while they are not published (or not written yet). */
export function getSourcedRanking(slug: string, published = SOURCED_LISTS_PUBLISHED[slug] ?? false): SourcedRanking | null {
    return published ? sourcedRankings[slug] ?? null : null;
}

/** What a row says, in the page's language: the number first, then what else is known, and its sources. */
export function sourcedRankCopy(rank: SourcedRank, language: SourcedLanguage) {
    if ("animalsLeft" in rank) return countCopy(rank);
    if ("speedKmh" in rank) return speedCopy(rank, language);
    if ("neuronsMillion" in rank) return brainCopy(rank, language);
    if ("deaths" in rank) return dangerCopy(rank, language);
    // English only: the Indonesian address of this list forwards to the English page.
    if ("feature" in rank) return {metric: rank.feature, reason: rank.fact, status: "Source", sources: [rank.source]};

    return strengthCopy(rank, language);
}

/** English only: the other languages of these pages forward to the English list. */
function countCopy(rank: CountRank) {
    return {
        metric: `${rank.printed} (${rank.year})`,
        reason: `${rank.counted} IUCN category: ${rank.category}.`,
        status: rank.estimate ? "Estimate" : "Counted",
        sources: [rank.countSource, {name: "IUCN Red List page", url: rank.iucnUrl}]
    };
}

/** The share of recorded attacks that killed, in percent. */
export function dangerShare(rank: Pick<DangerRank, "deaths" | "cases">) {
    return (rank.deaths / rank.cases) * 100;
}

function dangerCopy(rank: DangerRank, language: SourcedLanguage) {
    const format = (value: number, digits = 0) => value.toLocaleString(language === "id" ? "id-ID" : "en-US", {maximumFractionDigits: digits});
    const share = dangerShare(rank);
    const percent = format(share, share >= 10 ? 0 : share >= 0.1 ? 1 : 3);
    const harm = HARM_WORDS[rank.harm][rank.cases === 1 ? "one" : "many"][language];
    const counts = language === "id"
        ? `${format(rank.deaths)} kematian dari ${format(rank.cases)} ${harm}.`
        : `${format(rank.deaths)} ${rank.deaths === 1 ? "death" : "deaths"} in ${format(rank.cases)} ${harm}.`;
    const note = rank.dangerBasis === "count" ? "" : DANGER_NOTES[rank.dangerBasis][language].replace("{who}", rank.countedIn?.[language] ?? "");

    return {
        metric: language === "id" ? `${percent}% ${harm} berakibat fatal` : `${percent}% of ${HARM_WORDS[rank.harm].many.en} are fatal`,
        reason: [counts, note, rank.scope?.[language]].filter(Boolean).join(" "),
        status: STATUS_WORDS[rank.dangerBasis === "count" ? "measured" : "estimate"][language],
        sources: [rank.dangerSource, rank.casesSource].filter((source): source is SourceLink => Boolean(source))
    };
}

function brainCopy(rank: BrainRank, language: SourcedLanguage) {
    const format = (value: number) => value.toLocaleString(language === "id" ? "id-ID" : "en-US");
    const billion = rank.neuronsMillion >= 1000;
    const size = `${format(billion ? rank.neuronsMillion / 1000 : rank.neuronsMillion)}\u00a0${language === "id" ? (billion ? "miliar" : "juta") : (billion ? "billion" : "million")}`;
    const where = rank.neuronBasis === "body"
        ? (language === "id" ? " di seluruh sistem sarafnya" : " in its whole nervous system")
        : "";
    const cells = language === "id" ? `${size} sel saraf${where}` : `${size} nerve cells${where}`;
    const shown = abilitiesShown(rank.findings);
    const count = language === "id" ? `${shown} dari ${ABILITIES.length} kemampuan` : `${shown} of ${ABILITIES.length} abilities`;
    const named = (result: "yes" | "no") => ABILITIES.filter((ability) => rank.findings?.[ability]?.result === result)
        .map((ability) => ABILITY_NAMES[ability][language].toLowerCase()).join(", ");
    const abilities = !rank.findings
        ? [language === "id" ? "Lima kemampuan itu belum kami periksa: hanya sel saraf." : "Not checked for the five abilities: brain cells only."]
        : [
            named("yes") && (language === "id" ? `Sudah ditunjukkan: ${named("yes")}.` : `Shown: ${named("yes")}.`),
            named("no") && (language === "id" ? `Dicari tetapi tidak terlihat: ${named("no")}.` : `Tested, not shown: ${named("no")}.`)
        ];
    const note = (NEURON_NOTES[rank.neuronBasis]?.[language] ?? "").replace("{g}", format(rank.brainGrams ?? 0));
    const studies = Object.values(rank.findings ?? {}).map((finding) => finding.source);

    return {
        metric: rank.findings ? `${count}; ${cells}` : cells,
        reason: [...abilities, note, rank.note?.[language]].filter(Boolean).join(" "),
        status: STATUS_WORDS[rank.neuronBasis === "count" ? "measured" : "estimate"][language],
        sources: [rank.neuronSource, rank.brainSource, ...studies]
            .filter((source): source is SourceLink => Boolean(source))
            .filter((source, index, all) => all.findIndex((other) => other.url === source.url) === index)
    };
}

function speedCopy(rank: SpeedRank, language: SourcedLanguage) {
    const speed = `${rank.speedKmh}\u00a0km/${language === "id" ? "jam" : "h"} (${Math.round(rank.speedKmh / 1.609344)}\u00a0mph)`;

    return {
        metric: SPEED_WORDS[rank.speedBasis][language].replace("{speed}", speed),
        reason: [SPEED_NOTES[rank.speedBasis]?.[language], rank.speedNote?.[language]].filter(Boolean).join(" "),
        status: STATUS_WORDS[rank.measured ? "measured" : "estimate"][language],
        sources: [rank.speedSource]
    };
}

function strengthCopy(rank: StrengthRank, language: SourcedLanguage) {
    const weight = WEIGHT_WORDS[rank.weightBasis][language].replace("{kg}", new Intl.NumberFormat(language).format(rank.weightKg));
    const sources = [rank.test?.source, rank.weightSource, rank.feat?.source]
        .filter((source): source is SourceLink => Boolean(source))
        .filter((source, index, all) => all.findIndex((other) => other.url === source.url) === index);

    return {
        metric: rank.test ? rank.test.text[language] : weight,
        reason: [rank.test ? `${weight}.` : null, rank.feat?.text[language]].filter(Boolean).join(" "),
        status: STATUS_WORDS[rank.test ? "measured" : "estimate"][language],
        sources
    };
}
