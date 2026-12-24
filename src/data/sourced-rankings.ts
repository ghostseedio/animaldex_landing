/**
 * Ranks 11 to 100 with a source for every row. Each row carries its number, what was measured, where it comes from and
 * how sure it is; ranks 1 to 10 stay in rankings.ts.
 *
 * SOURCED_RANKS_PUBLISHED is the one switch. While it is false the pages show what they showed before.
 */
export const SOURCED_RANKS_PUBLISHED: boolean = false;

/** The languages the tier lists are published in; every text below has both, so the pages stay in step. */
export type SourcedLanguage = "en" | "id";
type Words = Record<SourcedLanguage, string>;

export type SourceLink = {name: string; url: string};

export type SourcedRank = {
    speciesSlug: string;
    /** The weight that orders the list. */
    weightKg: number;
    /** adult: top of the adult range; record: the source gives only its heaviest animal; average: only a mean. */
    weightBasis: "adult" | "record" | "average";
    weightSource: SourceLink;
    /** Strength itself, measured on this animal. A row without it is an estimate. */
    test?: {text: Words; source: SourceLink};
    /** Something it has been documented doing, never used to move a row. */
    feat?: {text: Words; source: SourceLink};
};

export type SourcedRanking = {
    /** The one sentence that says how the estimate is made. */
    method: Words;
    factor: Words;
    ranks: SourcedRank[];
};

// Heaviest first, equal weights by name. Left out because rank 10 "Crocodile" stands for them: the true crocodiles.
// Left out as the same species as another row: western and mountain gorilla, domestic yak, zebu, watusi, forest buffalo
// and domestic pig. Left out because it does not move: the giant clam. Left out for want of a citable adult weight: the
// black caiman.
const strongest: SourcedRank[] = [
    {speciesSlug: "bowhead-whale", weightKg: 100000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Balaena_mysticetus/"}, feat: {text: {en: "Breaks sea ice 8 inches (20 cm) thick with its skull.", id: "Memecahkan es laut setebal 20 cm dengan tengkoraknya."}, source: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/bowhead-whale"}}},
    {speciesSlug: "southern-right-whale", weightKg: 73000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Eubalaena_australis/"}},
    {speciesSlug: "fin-whale", weightKg: 72575, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/fin-whale"}},
    {speciesSlug: "sei-whale", weightKg: 45359, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/sei-whale"}},
    {speciesSlug: "gray-whale", weightKg: 40823, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/gray-whale"}},
    {speciesSlug: "sperm-whale", weightKg: 40823, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/sperm-whale"}},
    {speciesSlug: "humpback-whale", weightKg: 36287, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/humpback-whale"}, test: {text: {en: "300 kW of power through an 8.5-second breach", id: "Daya 300 kW selama lompatan 8,5 detik"}, source: {name: "eLife, 2020", url: "https://elifesciences.org/articles/51760"}}},
    {speciesSlug: "whale-shark", weightKg: 14000, weightBasis: "average", weightSource: {name: "IFAW", url: "https://www.ifaw.org/uk/animals/whale-sharks"}},
    {speciesSlug: "common-minke-whale", weightKg: 9000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Balaenoptera_acutorostrata/"}},
    {speciesSlug: "african-forest-elephant", weightKg: 6000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Loxodonta_cyclotis/"}},
    {speciesSlug: "asian-elephant", weightKg: 6000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Elephas_maximus/"}, feat: {text: {en: "Working elephants haul logs of up to 2 tonnes.", id: "Gajah pekerja menarik kayu gelondongan hingga 2 ton."}, source: {name: "FAO", url: "https://www.fao.org/4/v9570e/v9570e02.htm"}}},
    {speciesSlug: "basking-shark", weightKg: 4536, weightBasis: "adult", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/basking-shark/"}},
    {speciesSlug: "southern-elephant-seal", weightKg: 3700, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Mirounga_leonina/"}},
    {speciesSlug: "beluga-sturgeon", weightKg: 3200, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Huso-huso.html"}},
    {speciesSlug: "short-finned-pilot-whale", weightKg: 2994, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/short-finned-pilot-whale"}},
    {speciesSlug: "manta-ray", weightKg: 2404, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/giant-manta-ray"}},
    {speciesSlug: "indian-rhinoceros", weightKg: 2400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rhinoceros_unicornis/"}, feat: {text: {en: "Tamed animals are reported to have pulled ploughs.", id: "Badak yang dijinakkan dilaporkan pernah menarik bajak."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rhinoceros_unicornis/"}}},
    {speciesSlug: "northern-elephant-seal", weightKg: 2300, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Mirounga_angustirostris/"}},
    {speciesSlug: "javan-rhinoceros", weightKg: 2000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Rhinoceros_sondaicus/"}},
    {speciesSlug: "giraffe", weightKg: 1930, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Giraffa_camelopardalis/"}},
    {speciesSlug: "false-killer-whale", weightKg: 1842, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Pseudorca_crassidens/"}},
    {speciesSlug: "walrus", weightKg: 1814, weightBasis: "adult", weightSource: {name: "Alaska Department of Fish and Game", url: "https://www.adfg.alaska.gov/index.cfm?adfg=walrus.main"}},
    {speciesSlug: "beluga-whale", weightKg: 1600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Delphinapterus_leucas/"}, feat: {text: {en: "Breaks ice 10 cm thick with its head to breathe.", id: "Memecahkan es setebal 10 cm dengan kepalanya untuk bernapas."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Delphinapterus_leucas/"}}},
    {speciesSlug: "narwhal", weightKg: 1600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Monodon_monoceros/"}},
    {speciesSlug: "manatee", weightKg: 1500, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Trichechus_manatus/"}},
    {speciesSlug: "black-rhinoceros", weightKg: 1400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Diceros_bicornis/"}},
    {speciesSlug: "domestic-cattle", weightKg: 1363, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bos_taurus/"}, feat: {text: {en: "Can keep up a pull of 10 to 12 percent of its body weight.", id: "Mampu terus menarik dengan gaya 10 sampai 12 persen berat tubuhnya."}, source: {name: "FAO", url: "https://www.fao.org/4/W0613T/w0613T0g.htm"}}},
    {speciesSlug: "ocean-sunfish", weightKg: 1300, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Mola-mola.html"}},
    {speciesSlug: "water-buffalo", weightKg: 1200, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bubalus_bubalis/"}, feat: {text: {en: "Can keep up a pull of 10 to 12 percent of its body weight.", id: "Mampu terus menarik dengan gaya 10 sampai 12 persen berat tubuhnya."}, source: {name: "FAO", url: "https://www.fao.org/4/W0613T/w0613T0g.htm"}}},
    {speciesSlug: "common-eland", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Taurotragus_oryx/"}},
    {speciesSlug: "gaur", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Bos_frontalis/"}},
    {speciesSlug: "giant-eland", weightKg: 1000, weightBasis: "record", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Taurotragus_derbianus/"}},
    {speciesSlug: "greenland-shark", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Somniosus_microcephalus/"}},
    {speciesSlug: "sumatran-rhinoceros", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Dicerorhinus_sumatrensis/"}},
    {speciesSlug: "wild-yak", weightKg: 1000, weightBasis: "adult", weightSource: {name: "Handbook of the Mammals of the World (Zenodo)", url: "https://zenodo.org/records/6584287"}},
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
    {speciesSlug: "dolphin", weightKg: 635, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/common-bottlenose-dolphin"}, test: {text: {en: "1,468 newtons of thrust from a bottlenose dolphin at the start", id: "Gaya dorong 1.468 newton dari lumba-lumba hidung botol saat mulai berenang"}, source: {name: "Journal of Experimental Biology, 2014", url: "https://doi.org/10.1242/jeb.087924"}}},
    {speciesSlug: "tiger-shark", weightKg: 635, weightBasis: "adult", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/tiger-shark/"}},
    {speciesSlug: "brown-bear", weightKg: 600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ursus_arctos/"}, feat: {text: {en: "Can drag a dead elk uphill.", id: "Mampu menyeret bangkai rusa elk menanjak."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ursus_arctos/"}}},
    {speciesSlug: "dromedary-camel", weightKg: 600, weightBasis: "adult", weightSource: {name: "San Diego Zoo", url: "https://animals.sandiegozoo.org/animals/camel"}, feat: {text: {en: "Camels carry an extra 90 kg while walking 32 km a day.", id: "Unta membawa beban tambahan 90 kg sambil berjalan 32 km sehari."}, source: {name: "San Diego Zoo", url: "https://animals.sandiegozoo.org/animals/camel"}}},
    {speciesSlug: "giant-freshwater-stingray", weightKg: 600, weightBasis: "record", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Himantura_chaophraya/"}},
    {speciesSlug: "largetooth-sawfish", weightKg: 600, weightBasis: "record", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/largetooth-sawfish/"}},
    {speciesSlug: "weddell-seal", weightKg: 600, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Leptonychotes_weddellii/"}},
    {speciesSlug: "elk", weightKg: 590, weightBasis: "adult", weightSource: {name: "Alaska Department of Fish and Game", url: "https://www.adfg.alaska.gov/index.cfm?adfg=elk.main"}},
    {speciesSlug: "malayan-tapir", weightKg: 540, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tapirus_indicus/"}, feat: {text: {en: "Pushes over saplings up to 6.5 cm thick to feed.", id: "Merobohkan pohon muda setebal 6,5 cm untuk makan."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Tapirus_indicus/"}}},
    {speciesSlug: "swordfish", weightKg: 528, weightBasis: "record", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/north-atlantic-swordfish"}},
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
    {speciesSlug: "musk-ox", weightKg: 400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Ovibos_moschatus/"}, feat: {text: {en: "Two bulls clash with the force of a car hitting a wall at 27 km/h.", id: "Dua jantan beradu dengan gaya setara mobil menabrak tembok pada 27 km/jam."}, source: {name: "Alaska Department of Fish and Game", url: "https://adfg.alaska.gov/static/education/wns/muskox.pdf"}}},
    {speciesSlug: "takin", weightKg: 400, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Budorcas_taxicolor/"}, feat: {text: {en: "Topples saplings up to 10 cm thick to reach the leaves.", id: "Merobohkan pohon muda setebal 10 cm untuk meraih daunnya."}, source: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Budorcas_taxicolor/"}}},
    {speciesSlug: "california-sea-lion", weightKg: 390, weightBasis: "record", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Zalophus_californianus/"}},
    {speciesSlug: "mountain-zebra", weightKg: 372, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Equus_zebra/"}},
    {speciesSlug: "bearded-seal", weightKg: 363, weightBasis: "adult", weightSource: {name: "NOAA Fisheries", url: "https://www.fisheries.noaa.gov/species/bearded-seal"}},
    {speciesSlug: "american-alligator", weightKg: 360, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Alligator_mississippiensis/"}, test: {text: {en: "9,452 newtons of bite force, the strongest of 15 tested", id: "Gaya gigit 9.452 newton, terkuat dari 15 ekor yang diuji"}, source: {name: "PLOS ONE, 2012", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0031781"}}},
    {speciesSlug: "okapi", weightKg: 350, weightBasis: "adult", weightSource: {name: "Animal Diversity Web, University of Michigan", url: "https://animaldiversity.org/accounts/Okapia_johnstoni/"}},
    {speciesSlug: "smalltooth-sawfish", weightKg: 350, weightBasis: "record", weightSource: {name: "FishBase", url: "https://www.fishbase.se/summary/Pristis-pectinata.html"}},
    {speciesSlug: "thresher-shark", weightKg: 340, weightBasis: "record", weightSource: {name: "Florida Museum of Natural History", url: "https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/thresher-shark/"}},
    {speciesSlug: "reindeer", weightKg: 318, weightBasis: "record", weightSource: {name: "Alaska Department of Fish and Game", url: "https://www.adfg.alaska.gov/index.cfm?adfg=caribou.main"}},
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

const sourcedRankings: Record<string, SourcedRanking> = {
    "strongest-animals": {
        method: {
            en: "Almost no animal has had its full strength tested, so ranks 11 to 100 are ordered by adult weight, the best general guide to total strength, and marked \"Estimate\" unless strength itself was measured.",
            id: "Hampir tidak ada hewan yang pernah diuji kekuatan penuhnya, jadi peringkat 11 sampai 100 diurutkan menurut berat dewasa, petunjuk umum terbaik untuk kekuatan total, dan ditandai \"Perkiraan\" kecuali kekuatannya sendiri pernah diukur."
        },
        factor: {
            en: "Sourced adult weight for ranks 11 to 100",
            id: "Berat dewasa bersumber untuk peringkat 11 sampai 100"
        },
        ranks: strongest
    }
};

const WEIGHT_WORDS: Record<SourcedRank["weightBasis"], Words> = {
    adult: {en: "Adults weigh up to {kg}\u00a0kg", id: "Berat dewasa hingga {kg}\u00a0kg"},
    record: {en: "Heaviest on record: {kg}\u00a0kg", id: "Rekor terberat: {kg}\u00a0kg"},
    average: {en: "Average weight: {kg}\u00a0kg", id: "Berat rata-rata: {kg}\u00a0kg"}
};

const STATUS_WORDS: Record<"measured" | "estimate", Words> = {
    measured: {en: "Measured", id: "Terukur"},
    estimate: {en: "Estimate", id: "Perkiraan"}
};

export function sourcedLanguage(locale: string): SourcedLanguage {
    return locale === "id" ? "id" : "en";
}

/** The sourced rows of a list, or null while they are not published (or not written yet). */
export function getSourcedRanking(slug: string, published = SOURCED_RANKS_PUBLISHED): SourcedRanking | null {
    return published ? sourcedRankings[slug] ?? null : null;
}

/** What a row says, in the page's language: the number first, then what else is known, and its sources. */
export function sourcedRankCopy(rank: SourcedRank, language: SourcedLanguage) {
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
