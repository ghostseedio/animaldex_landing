/**
 * What the drawn habitat map of a guide shows: its zones, and the animals of each zone in the order they are listed.
 *
 * Kept by hand. After a change run `npm run maps:locations`, which finds every animal its place in the picture
 * (location-map-drawings.json). Where a zone lies, and the coastlines, are in scripts/data/location-map-shapes.json.
 */
export type LocationMapText = {
    /** Above the map. */
    title: string;
    description: string;
    zones: Array<{
        id: string;
        name: string;
        /** One line on the habitat, in the list below the map. */
        habitat: string;
        animals: string[];
    }>;
    /** Below the map. */
    footnote: string;
};

const PLACE_NOTE = "Zones are habitat guidance, not guarantees. Pin positions mark the part of the region each animal is realistically worked for; the coastline is simplified for legibility.";
const BALI_NOTE = "Zones are habitat guidance, not guarantees. Pin positions mark the part of the island each animal is realistically worked for; the coastline is simplified for legibility.";
const ZOO_NOTE = "Zones follow the park's own themed areas and stand about where those are. Use them to plan a route, not to navigate the site. House positions: © OpenStreetMap contributors.";

export const locationMapZones: Record<string, LocationMapText> = {
    indonesia: {
        title: "Where to find each animal in Indonesia",
        description: "Indonesia spans two biogeographic worlds across a 5,000km arc. The zones below split it the way a trip does: Sumatra's rainforest, Kalimantan's peat swamp and rivers, Java's farmland and cities where most everyday sightings happen, Sulawesi and West Papua with animals found nowhere else, the dry islands east of Java, and the Coral Triangle water that connects everything.",
        zones: [
            {
                id: "sumatra-forest",
                name: "Sumatran rainforest",
                habitat: "Lowland and hill rainforest along the Bukit Barisan range — the last stronghold for the island's big forest mammals.",
                animals: [
                    "rhinoceros-hornbill", "reticulated-python", "atlas-moth", "long-tailed-macaque", "tree-frog",
                    "asian-weaver-ant", "asian-palm-civet", "sunda-pangolin", "sun-bear", "lesser-mouse-deer",
                    "sunda-clouded-leopard", "helmeted-hornbill", "sumatran-orangutan", "tiger", "asian-elephant"
                ]
            },
            {
                id: "kalimantan-rivers",
                name: "Kalimantan peat forest & rivers",
                habitat: "Blackwater rivers, peat swamp and dipterocarp forest across Indonesian Borneo.",
                animals: ["common-kingfisher", "proboscis-monkey", "bornean-orangutan", "water-monitor", "mosquito"]
            },
            {
                id: "wallacea-dry",
                name: "Bali, Nusa Tenggara & the dry islands",
                habitat: "Savanna, monsoon scrub and limestone hills from West Bali east through Nusa Tenggara — Komodo country.",
                animals: ["bali-myna", "komodo-dragon", "reef-manta-ray"]
            },
            {
                id: "coral-triangle",
                name: "Coral Triangle water",
                habitat: "Raja Ampat, the Banda Sea and the reef systems that make this the richest marine region on earth.",
                animals: ["green-sea-turtle", "clownfish"]
            },
            {
                id: "java-lowlands",
                name: "Java's farmland, cities & volcanoes",
                habitat: "Rice terraces, volcano slopes and the most densely settled countryside in Southeast Asia, with the last Javan rhinos in the far west.",
                animals: [
                    "zebra-dove", "common-sun-skink", "common-house-gecko", "javan-myna", "house-fly", "common-house-spider",
                    "javan-rhinoceros"
                ]
            },
            {
                id: "sulawesi",
                name: "Sulawesi's forests & reefs",
                habitat: "Island forest full of animals found nowhere else, from Tangkoko to Nantu, with the Lembeh Strait beside it.",
                animals: ["celebes-crested-macaque", "spectral-tarsier", "babirusa", "knobbed-hornbill", "mimic-octopus"]
            },
            {
                id: "west-papua",
                name: "West Papua & Raja Ampat",
                habitat: "Rainforest islands and wide bays in the far east, home of the birds of paradise.",
                animals: ["red-bird-of-paradise", "whale-shark"]
            }
        ],
        footnote: PLACE_NOTE
    },
    bali: {
        title: "Where to find each animal in Bali",
        description: "Bali's wildlife splits cleanly by habitat: a dry national park in the northwest, volcanic forest and rice terraces through the middle, coral walls along the east coast, and cool open water off Nusa Penida. Each zone below lists the animals you can realistically work for there.",
        zones: [
            {
                id: "west-bali",
                name: "West Bali National Park",
                habitat: "Dry monsoon forest, savanna and mangrove in the island's least-developed corner.",
                animals: [
                    "bali-myna", "oriental-pied-hornbill", "crested-serpent-eagle", "reticulated-python", "water-monitor",
                    "wild-boar", "black-giant-squirrel", "asian-palm-civet", "javan-pond-heron", "atlas-moth", "javan-rusa-deer"
                ]
            },
            {
                id: "north-coast",
                name: "North coast & Lovina",
                habitat: "Calm black-sand shoreline with deep water close in, and the island's dolphin runs.",
                animals: ["spinner-dolphin", "white-bellied-sea-eagle", "barn-swallow", "little-egret", "jellyfish"]
            },
            {
                id: "central-highlands",
                name: "Central highlands & rice terraces",
                habitat: "Volcanic ridges, crater lakes and terraced paddies — the richest insect and small-bird habitat on the island.",
                animals: [
                    "long-tailed-macaque", "common-kingfisher", "cattle-egret", "great-egret", "javan-myna", "zebra-dove",
                    "spotted-dove", "eurasian-tree-sparrow", "barn-owl", "large-flying-fox", "tokay-gecko", "common-house-gecko",
                    "asian-common-toad", "dragonfly", "firefly", "cicada", "asian-honey-bee", "mosquito", "house-fly", "termite",
                    "praying-mantis", "rhinoceros-beetle", "giant-african-land-snail", "millipede", "centipede", "flying-dragon",
                    "sundas-pit-viper", "giant-golden-orb-weaver", "honey-bee"
                ]
            },
            {
                id: "east-reefs",
                name: "East coast reefs — Amed & Tulamben",
                habitat: "Volcanic black sand dropping onto coral walls and a wreck, reachable straight off the beach.",
                animals: [
                    "clownfish", "octopus", "cuttlefish", "lionfish", "mantis-shrimp", "pygmy-seahorse", "moray-eel",
                    "warty-frogfish", "blackspotted-puffer", "giant-trevally", "blacktip-reef-shark", "leaf-sheep-sea-slug"
                ]
            },
            {
                id: "nusa-penida",
                name: "Nusa Penida & Lembongan",
                habitat: "Cold upwelling and cleaning stations off limestone cliffs — Bali's best big-animal water.",
                animals: [
                    "reef-manta-ray", "ocean-sunfish", "green-sea-turtle", "hawksbill-sea-turtle", "olive-ridley-sea-turtle",
                    "sea-cucumber"
                ]
            },
            {
                id: "south-coast",
                name: "South coast & Bukit peninsula",
                habitat: "Limestone cliffs, temple headlands and reef flats at the busiest end of the island.",
                animals: ["jumping-spider", "orchid-mantis", "hermit-crab"]
            }
        ],
        footnote: BALI_NOTE
    },
    jakarta: {
        title: "Where to find each animal in Jakarta",
        description: "Jakarta's wildlife lives in the gaps the city left: mangrove and fishpond edge along the north coast, canal and reservoir water through the middle, the old zoo and botanical forest in the south, and the Thousand Islands reefs an hour offshore.",
        zones: [
            {
                id: "thousand-islands",
                name: "Thousand Islands reefs",
                habitat: "Coral cays north of the bay, the only clear water within reach of the city.",
                animals: ["green-sea-turtle", "hawksbill-sea-turtle"]
            },
            {
                id: "muara-angke",
                name: "Muara Angke mangroves & north coast",
                habitat: "Mangrove reserve, fishponds and the harbour edge where the waterbirds and sea eagles work.",
                animals: [
                    "common-kingfisher", "crocodile", "white-bellied-sea-eagle", "water-monitor", "long-tailed-macaque",
                    "black-crowned-night-heron", "little-black-cormorant"
                ]
            },
            {
                id: "ragunan-forest",
                name: "Ragunan & the southern green belt",
                habitat: "Zoo grounds, botanical planting and the last closed canopy inside the city limits.",
                animals: [
                    "cicada", "orangutan", "elephant", "tiger", "giraffe", "reticulated-python", "asian-palm-civet",
                    "oriental-garden-lizard"
                ]
            },
            {
                id: "city-streets",
                name: "Kampung streets, parks & canals",
                habitat: "Monas, the kampung lanes and roadside trees — where the city's everyday species actually are.",
                animals: [
                    "barn-swallow", "asian-honey-bee", "zebra-dove", "asian-common-toad", "common-sun-skink",
                    "common-house-gecko", "javan-myna", "common-myna", "house-fly", "red-breasted-parakeet", "plantain-squirrel",
                    "black-naped-oriole", "brown-throated-sunbird", "amazon-sailfin-catfish"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    "west-java": {
        title: "Where to find each animal in West Java",
        description: "West Java stacks its habitats by altitude: mangrove and paddy on the north coast, tea and farmland across the middle, montane rainforest on Halimun-Salak and Gede, surf-hit reef along the south coast, and the forested Pangandaran peninsula at its eastern end.",
        zones: [
            {
                id: "halimun-salak",
                name: "Halimun-Salak montane forest",
                habitat: "Cloud forest and steep river valleys in the west of the province, the province's richest forest block.",
                animals: [
                    "cicada", "reticulated-python", "tree-frog", "asian-palm-civet", "large-flying-fox", "sunda-pangolin",
                    "javan-slow-loris", "silvery-gibbon", "javan-surili", "leopard", "crested-serpent-eagle", "wreathed-hornbill",
                    "black-giant-squirrel", "flying-dragon", "asian-vine-snake"
                ]
            },
            {
                id: "north-coast-paddy",
                name: "North coast paddy & mangrove",
                habitat: "Flat rice country, fishponds and mangrove fringe along the Java Sea.",
                animals: ["common-kingfisher", "crocodile", "white-bellied-sea-eagle", "water-monitor"]
            },
            {
                id: "south-coast-reef",
                name: "South coast & Pelabuhan Ratu water",
                habitat: "Open Indian Ocean swell, headland reef and turtle beaches on the province's wild side.",
                animals: ["green-sea-turtle", "clownfish"]
            },
            {
                id: "bandung-farmland",
                name: "Bandung, tea terraces & kampung",
                habitat: "Highland farmland, tea estates and the towns strung between them.",
                animals: [
                    "barn-swallow", "barn-owl", "asian-honey-bee", "common-sun-skink", "common-house-gecko", "javan-myna",
                    "common-myna", "eurasian-tree-sparrow", "house-fly", "javan-ferret-badger", "atlas-moth"
                ]
            },
            {
                id: "pangandaran",
                name: "Pangandaran peninsula",
                habitat: "A small forest reserve between two beaches in the south-east of the province.",
                animals: ["javan-rusa-deer", "long-tailed-macaque"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "komodo-national-park": {
        title: "Where to find each animal in Komodo National Park",
        description: "The park is a set of dry islands in fast, cold water. Savanna and lontar palm cover the ridges, monsoon forest fills the valleys, mangrove lines the sheltered bays, and the channels between islands hold some of the best reef diving in Indonesia.",
        zones: [
            {
                id: "komodo-savanna",
                name: "Komodo island savanna",
                habitat: "Dry grass ridges and lontar palm — the dragons' own ground, walked with a ranger.",
                animals: ["komodo-dragon", "zebra-finch"]
            },
            {
                id: "rinca-forest",
                name: "Rinca monsoon forest",
                habitat: "Deciduous valley forest and gully cover on Rinca, greener than Komodo through the wet season.",
                animals: ["long-tailed-macaque", "javan-rusa-deer", "water-buffalo"]
            },
            {
                id: "mangrove-bays",
                name: "Mangrove bays & tidal flats",
                habitat: "Sheltered inlets where water monitors, kingfishers and sea eagles hunt along the mangrove edge.",
                animals: [
                    "common-kingfisher", "white-bellied-sea-eagle", "water-monitor", "mosquito", "large-flying-fox",
                    "chocolate-chip-sea-star"
                ]
            },
            {
                id: "channel-reefs",
                name: "Channel reefs & manta points",
                habitat: "Cold upwelling through the straits, feeding the manta stations and reef walls the park is known for.",
                animals: [
                    "green-sea-turtle", "reef-manta-ray", "clownfish", "sea-cucumber", "dolphin", "whale-shark",
                    "hawksbill-sea-turtle", "whitetip-reef-shark", "giant-trevally", "napoleon-wrasse", "spinner-dolphin"
                ]
            },
            {
                id: "ranger-camps",
                name: "Ranger camps & village edge",
                habitat: "Loh Liang, Loh Buaya and Komodo village, where the everyday commensal species live.",
                animals: ["common-sun-skink", "common-house-gecko", "house-fly", "sundas-pit-viper"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "ujung-kulon": {
        title: "Where to find each animal in Ujung Kulon",
        description: "Ujung Kulon is a peninsula that went back to forest. Rhino country sits in the interior, grazing lawns open along the old plantation clearings, rivers and swamp drain to the coast, and Panaitan's reefs sit offshore.",
        zones: [
            {
                id: "peninsula-forest",
                name: "Peninsula rainforest",
                habitat: "Closed lowland rainforest across the peninsula's interior — the Javan rhino's last ground.",
                animals: [
                    "cicada", "reticulated-python", "long-tailed-macaque", "tree-frog", "asian-weaver-ant", "asian-palm-civet",
                    "large-flying-fox", "javan-rhinoceros", "rhinoceros-hornbill", "wild-boar", "leopard",
                    "oriental-pied-hornbill"
                ]
            },
            {
                id: "grazing-lawns",
                name: "Cidaon grazing lawns",
                habitat: "Open grazing clearings kept short by banteng and deer, watched from the platform at dawn.",
                animals: ["barn-swallow", "banteng", "green-peafowl", "javan-rusa-deer", "dhole"]
            },
            {
                id: "cigenter-river",
                name: "Cigenter river & swamp",
                habitat: "Slow forest river and freshwater swamp, worked by canoe for kingfishers and monitors.",
                animals: ["common-kingfisher", "white-bellied-sea-eagle", "water-monitor", "saltwater-crocodile"]
            },
            {
                id: "panaitan-water",
                name: "Panaitan & offshore water",
                habitat: "Reef and open Sunda Strait water off the park's western islands.",
                animals: ["green-sea-turtle", "clownfish", "dolphin"]
            },
            {
                id: "park-posts",
                name: "Tamanjaya & Mount Honje",
                habitat: "Ranger posts, homestays and hill forest on the mainland side of the park.",
                animals: ["common-sun-skink", "common-house-gecko", "javan-myna", "silvery-gibbon"]
            }
        ],
        footnote: PLACE_NOTE
    },
    borneo: {
        title: "Where to find each animal in Borneo",
        description: "Borneo reads as one green island but works as several habitats: dipterocarp forest in the interior highlands, wildlife-dense river corridors like the Kinabatangan, mangrove and peat along the coast, turtle islands and reefs off Sabah, and the towns where the island's adaptable species live.",
        zones: [
            {
                id: "interior-forest",
                name: "Interior dipterocarp forest",
                habitat: "The Heart of Borneo highlands — tall, unbroken forest holding the hornbills, sun bears and clouded leopards.",
                animals: [
                    "rhinoceros-hornbill", "sun-bear", "binturong", "sunda-pangolin", "king-cobra", "atlas-moth",
                    "oriental-pied-hornbill", "long-tailed-macaque", "asian-weaver-ant", "tree-frog", "asian-palm-civet",
                    "lesser-mouse-deer", "helmeted-hornbill", "sunda-clouded-leopard", "bornean-bristlehead", "prevosts-squirrel",
                    "bornean-bearded-pig"
                ]
            },
            {
                id: "kinabatangan-rivers",
                name: "Kinabatangan & river corridors",
                habitat: "Oxbow lakes and riverside forest strips where the wildlife concentrates into a thin, workable band.",
                animals: [
                    "proboscis-monkey", "common-kingfisher", "water-monitor", "bornean-orangutan", "bornean-pygmy-elephant",
                    "saltwater-crocodile", "sunda-colugo", "edible-nest-swiftlet", "wallaces-flying-frog"
                ]
            },
            {
                id: "mangrove-coast",
                name: "Mangrove & peat coast",
                habitat: "Tidal mangrove, nipa and peat swamp fringing the island's long, flat coastline.",
                animals: ["white-bellied-sea-eagle", "silvery-lutung"]
            },
            {
                id: "coastal-towns",
                name: "Towns, plantations & kampung",
                habitat: "Kuching, Kota Kinabalu and the plantation belt in between.",
                animals: ["asian-glossy-starling", "common-myna", "common-house-gecko", "common-sun-skink"]
            },
            {
                id: "sabah-reefs",
                name: "Turtle Islands & Sipadan",
                habitat: "Nesting beaches and coral walls in the warm sea off eastern Sabah.",
                animals: ["green-sea-turtle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "singapore-zoo": {
        title: "Where to find each animal in Singapore Zoo",
        description: "The zoo is laid out as open habitat enclosures rather than cages, so it maps cleanly: orangutans and Komodo dragons in the middle, the walk-through Fragile Forest in the south-east, African plains in the south, baboons in the north, elephants beside the reservoir, and the grounds themselves, where a good number of wild species have moved in.",
        zones: [
            {
                id: "fragile-forest",
                name: "Fragile Forest & Rainforest Walk",
                habitat: "The walk-through dome where bats, lemurs and pigeons live close to the path, with proboscis monkeys and chimpanzees nearby.",
                animals: ["large-flying-fox", "ring-tailed-lemur", "nicobar-pigeon", "proboscis-monkey", "chimpanzee"]
            },
            {
                id: "orangutan-island",
                name: "Orangutan Island & Reptile Kingdom",
                habitat: "Ropes and branches above the boardwalk, and the warm houses and sunny runs of the big reptiles, in the middle of the zoo.",
                animals: ["sumatran-orangutan", "komodo-dragon"]
            },
            {
                id: "rift-valley",
                name: "Great Rift Valley & tamarins",
                habitat: "The baboons' rocky slopes and the small monkeys nearby, in the north.",
                animals: ["hamadryas-baboon", "cotton-top-tamarin"]
            },
            {
                id: "river-habitats",
                name: "Elephants of Asia & the reservoir",
                habitat: "The elephants' ground beside the reservoir, where wild water monitors come to the bank.",
                animals: ["asian-elephant", "water-monitor"]
            },
            {
                id: "otter-pools",
                name: "Otters, tigers & penguins",
                habitat: "Pools and planted enclosures towards the entrance side of the zoo.",
                animals: ["asian-small-clawed-otter", "tiger", "african-penguin"]
            },
            {
                id: "wild-africa",
                name: "Wild Africa",
                habitat: "Open savanna paddocks for the plains grazers and the big cats that share the sightline.",
                animals: ["lion", "giraffe", "plains-zebra", "white-rhinoceros"]
            },
            {
                id: "zoo-grounds",
                name: "Grounds, paths & Mandai edge",
                habitat: "The planted grounds and forest boundary, where wild mynas, skinks and geckos work the visitors.",
                animals: [
                    "oriental-pied-hornbill", "long-tailed-macaque", "asian-palm-civet", "javan-myna", "common-myna",
                    "common-sun-skink", "common-house-gecko", "tree-frog", "asian-weaver-ant", "house-fly"
                ]
            }
        ],
        footnote: ZOO_NOTE
    },
    "london-zoo": {
        title: "Where to find each animal in London Zoo",
        description: "London Zoo is compact, so it maps as a short walk: giraffes and zebras in the west, lemurs and monkeys along the northern side, gorillas, tigers and reptiles in the middle, lions and meerkats in the south-east, penguins at their own beach, and the gardens and canal edge where wild London turns up uninvited.",
        zones: [
            {
                id: "into-africa",
                name: "Into Africa",
                habitat: "The giraffe house and the paddocks beside it, on the western side.",
                animals: ["giraffe", "plains-zebra", "okapi", "pygmy-hippopotamus"]
            },
            {
                id: "rainforest-life",
                name: "Rainforest Life & Monkey Valley",
                habitat: "The rainforest house, the lemurs' small wood, the otters and the walk-through with the colobus monkeys, on the northern side.",
                animals: ["naked-mole-rat", "ring-tailed-lemur", "black-and-white-colobus", "asian-small-clawed-otter"]
            },
            {
                id: "gorilla-kingdom",
                name: "Gorilla Kingdom & Tiger Territory",
                habitat: "The gorillas' island and the tigers' tall, planted enclosure, in the middle of the zoo.",
                animals: ["western-gorilla", "tiger"]
            },
            {
                id: "reptile-houses",
                name: "Reptile & amphibian houses",
                habitat: "The dragon house, the giant tortoises and the building for reptiles and amphibians, in the middle of the zoo.",
                animals: ["galapagos-tortoise", "komodo-dragon", "darwins-frog"]
            },
            {
                id: "land-of-lions",
                name: "Land of the Lions",
                habitat: "The lions' ground and the meerkats beside it, in the south-east.",
                animals: ["lion", "meerkat"]
            },
            {
                id: "penguin-beach",
                name: "Penguin Beach",
                habitat: "The penguins' beach and pool; the capybaras have two pools of their own.",
                animals: ["humboldt-penguin", "capybara"]
            },
            {
                id: "zoo-gardens",
                name: "Gardens, canal & Regent's Park edge",
                habitat: "Planting, bins and the canal towpath — where London's own foxes, magpies and hedgehogs live.",
                animals: [
                    "common-blackbird", "eurasian-magpie", "house-sparrow", "european-robin", "great-tit", "eurasian-jay",
                    "common-buzzard", "mute-swan", "common-kingfisher", "european-hedgehog", "red-fox", "eastern-gray-squirrel",
                    "house-mouse", "common-european-toad", "common-frog", "snail", "earwig", "common-house-spider",
                    "lycaenid-butterfly", "bumblebee", "western-honey-bee"
                ]
            }
        ],
        footnote: ZOO_NOTE
    },
    "african-safari": {
        title: "Where to find each animal in East Africa",
        description: "A classic safari route works four habitats in a week: the short-grass plains of the Serengeti-Mara, the dry acacia country north and east of them, the rivers and swamps that hold game through the dry season, and the riverine forest strips where the primates and hornbills sit.",
        zones: [
            {
                id: "serengeti-mara",
                name: "Serengeti & Maasai Mara plains",
                habitat: "Short-grass savanna carrying the migration herds and the predators that live off them.",
                animals: [
                    "lion", "giraffe", "plains-zebra", "spotted-hyena", "cheetah", "white-headed-vulture", "secretary-bird",
                    "white-rhinoceros", "lilac-breasted-roller", "helmeted-guineafowl", "african-bush-elephant", "impala",
                    "banded-mongoose", "serval", "bat-eared-fox", "african-wild-dog", "african-rock-python", "leopard",
                    "cape-buffalo", "blue-wildebeest", "common-warthog"
                ]
            },
            {
                id: "northern-drylands",
                name: "Northern acacia drylands",
                habitat: "Thorn bush, red soil and dry riverbeds — harder country, and where the dry-country specialists live.",
                animals: ["honey-badger"]
            },
            {
                id: "riverine-forest",
                name: "Riverine forest & escarpment",
                habitat: "Fig and fever-tree galleries along permanent water, plus the forested Rift escarpment above them.",
                animals: ["african-grey-hornbill", "vervet-monkey", "african-civet"]
            },
            {
                id: "rivers-swamps",
                name: "Rivers, swamps & flood plains",
                habitat: "Hippo pools, papyrus swamp and seasonal flood plains that concentrate game as the land dries.",
                animals: ["marabou-stork", "african-fish-eagle", "nile-monitor", "common-hippopotamus", "nile-crocodile"]
            },
            {
                id: "camps-and-towns",
                name: "Camps, lodges & town edges",
                habitat: "Tented camps, park gates and the towns you stage from, where the commensal species live.",
                animals: ["tropical-house-gecko", "house-fly"]
            }
        ],
        footnote: PLACE_NOTE
    },
    china: {
        title: "Where to find each animal in China",
        description: "China's wildlife splits by geography as much as by climate: bamboo mountains in Sichuan, the Tibetan plateau in the west, the Yangtze's lakes and wetlands through the middle, grassland and desert in Inner Mongolia, tiger forest in the far north-east, a tropical corner in Yunnan, and the dense eastern cities where the adaptable species thrive.",
        zones: [
            {
                id: "sichuan-bamboo",
                name: "Sichuan bamboo mountains",
                habitat: "Wet montane bamboo forest on the eastern edge of the plateau — panda and red panda country.",
                animals: [
                    "giant-panda", "atlas-moth", "golden-pheasant", "chinese-hwamei", "asiatic-black-bear", "tree-frog",
                    "red-panda", "golden-snub-nosed-monkey", "takin"
                ]
            },
            {
                id: "tibetan-plateau",
                name: "Tibetan plateau & the high west",
                habitat: "Cold, thin-aired rangeland and rock above 4,000m, where the high-altitude specialists live.",
                animals: ["snow-leopard", "chiru"]
            },
            {
                id: "yangtze-wetlands",
                name: "Yangtze lakes & wetlands",
                habitat: "Floodplain lakes, reed beds and rice country along the river, down to the mudflats of Jiangsu — the country's waterbird engine.",
                animals: [
                    "common-kingfisher", "red-crowned-crane", "chinese-giant-salamander", "mandarin-duck", "chinese-pond-heron",
                    "chinese-softshell-turtle", "water-deer", "chinese-cobra", "siberian-crane", "chinese-alligator",
                    "spoon-billed-sandpiper"
                ]
            },
            {
                id: "inner-mongolia",
                name: "Inner Mongolian grassland & desert",
                habitat: "Open steppe running into the Gobi, grazed hard and hunted over by raptors.",
                animals: ["steppe-eagle"]
            },
            {
                id: "eastern-cities",
                name: "Eastern cities, parks & farmland",
                habitat: "The dense eastern plain: canal towns, park trees and farmland between the megacities.",
                animals: [
                    "eurasian-tree-sparrow", "oriental-magpie-robin", "asian-common-toad", "eurasian-magpie", "common-myna",
                    "shield-stink-bug", "common-house-gecko", "red-fox", "chinese-mantis", "azure-winged-magpie"
                ]
            },
            {
                id: "north-east-forests",
                name: "North-eastern forests",
                habitat: "Cold forest of pine, birch and oak along the Russian border.",
                animals: ["tiger"]
            },
            {
                id: "south-yunnan",
                name: "Tropical Yunnan",
                habitat: "Rainforest and tea country around Xishuangbanna, close to Laos and Myanmar.",
                animals: ["asian-elephant"]
            }
        ],
        footnote: PLACE_NOTE
    },
    germany: {
        title: "Where to find each animal in Germany",
        description: "Germany is a worked landscape with wild edges: managed forest across the middle and south, the Alps along the Austrian border, Wadden Sea mudflats in the north, farmland everywhere between, and cities where foxes and martens have moved in for good.",
        zones: [
            {
                id: "bavarian-alps",
                name: "Bavarian Alps & foothills",
                habitat: "Limestone peaks, spruce slopes and alpine pasture along the southern border.",
                animals: ["common-raven", "alpine-marmot"]
            },
            {
                id: "mixed-forests",
                name: "Mixed forest — Harz to the Black Forest",
                habitat: "Beech and spruce forest across the central uplands, where the returning large mammals sit.",
                animals: [
                    "european-robin", "red-deer", "european-badger", "great-tit", "eurasian-jay", "tree-frog",
                    "european-nightjar", "eurasian-lynx", "european-wildcat", "north-american-raccoon", "fire-salamander",
                    "eurasian-eagle-owl"
                ]
            },
            {
                id: "north-wetlands",
                name: "Wadden Sea & northern wetlands",
                habitat: "Tidal mudflat, marsh and shallow coast — the migration stopover the whole flyway depends on.",
                animals: ["common-kingfisher", "white-stork", "common-frog", "harbor-seal"]
            },
            {
                id: "farmland-belt",
                name: "Farmland & open country",
                habitat: "Arable plains and hedgerow country across the north-east, hunted over by owls and buzzards.",
                animals: ["barn-owl", "common-buzzard", "european-goldfinch", "western-honey-bee", "gray-wolf", "roe-deer"]
            },
            {
                id: "cities-and-suburbs",
                name: "Cities, gardens & suburbs",
                habitat: "The Ruhr, Berlin and every garden in between — Germany's most reliable wildlife habitat.",
                animals: [
                    "red-fox", "european-hedgehog", "common-blackbird", "common-european-toad", "european-wasp-german-wasp",
                    "snail", "paper-wasp", "earwig", "common-house-spider", "red-squirrel", "european-hornet", "wild-boar"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    india: {
        title: "Where to find each animal in India",
        description: "India's wildlife maps onto its rainfall: rainforest down the Western Ghats, desert in the Thar, dry forest around Gir, tall grassland along the Terai belt under the Himalaya, river and delta wetlands in the east, turtle beaches in Odisha, snow leopard country on the highest ridges, and cities that hold more wildlife than most visitors expect.",
        zones: [
            {
                id: "western-ghats",
                name: "Western Ghats rainforest",
                habitat: "Wet evergreen forest and shola-grassland down the west coast range — India's endemism hotspot.",
                animals: [
                    "tiger", "indian-peafowl", "king-cobra", "sloth-bear", "atlas-moth", "great-hornbill",
                    "giant-malabar-squirrel", "tree-frog", "asian-palm-civet", "lion-tailed-macaque", "purple-frog",
                    "asian-elephant"
                ]
            },
            {
                id: "thar-desert",
                name: "Thar desert & dry Rajasthan",
                habitat: "Sand, thorn scrub and salt flat in the north-west, worked in the cool hours only.",
                animals: ["indian-star-tortoise"]
            },
            {
                id: "terai-grassland",
                name: "Terai grassland & sal forest",
                habitat: "Elephant grass and sal woodland under the Himalayan foothills — tiger and rhino ground.",
                animals: ["leopard", "indian-rock-python", "indian-rhinoceros"]
            },
            {
                id: "ganges-wetlands",
                name: "Ganges rivers & delta",
                habitat: "Braided river channels, oxbows and the Sundarbans delta in the east.",
                animals: ["gharial", "common-kingfisher"]
            },
            {
                id: "cities-and-farmland",
                name: "Cities, temples & farmland",
                habitat: "Rooftops, temple tanks and field edges — where most Indian wildlife encounters actually happen.",
                animals: ["common-myna", "house-crow", "oriental-magpie-robin", "common-house-gecko", "northern-palm-squirrel"]
            },
            {
                id: "high-himalaya",
                name: "High Himalaya",
                habitat: "Cold desert, cliffs and summer pasture above the trees, in Ladakh and Spiti.",
                animals: ["snow-leopard"]
            },
            {
                id: "gir-forest",
                name: "Gir & Gujarat",
                habitat: "Dry teak forest, thorn scrub and farmland on the Kathiawar peninsula.",
                animals: ["lion"]
            },
            {
                id: "odisha-coast",
                name: "Odisha's turtle beaches",
                habitat: "Sandy shore and river mouths on the Bay of Bengal.",
                animals: ["olive-ridley-sea-turtle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    japan: {
        title: "Where to find each animal in Japan",
        description: "Japan is a long archipelago, so its wildlife changes with latitude: subarctic forest and drift ice in Hokkaido, high alpine ridges through central Honshu, wetlands and paddy across the plains, glowing squid in Toyama Bay, warm current water offshore, subtropical islands in the south, and dense cities that keep their own wild residents.",
        zones: [
            {
                id: "hokkaido-forest",
                name: "Hokkaido forest & Shiretoko",
                habitat: "Subarctic forest, drift-ice coast and the country's least-settled wild ground.",
                animals: ["cicada", "sika-deer", "japanese-bush-warbler", "brown-bear", "stellers-sea-eagle"]
            },
            {
                id: "japan-alps",
                name: "Japanese Alps",
                habitat: "Steep 3,000m ridges and snow country through central Honshu — serow and macaque ground.",
                animals: ["japanese-serow", "japanese-macaque", "japanese-marten", "asiatic-black-bear", "rock-ptarmigan"]
            },
            {
                id: "paddy-wetlands",
                name: "Kushiro & lowland wetlands",
                habitat: "Marsh, reed bed and flooded paddy — cranes, herons and the country's freshwater life.",
                animals: [
                    "common-kingfisher", "mandarin-duck", "red-crowned-crane", "great-egret", "mosquito", "chinese-pond-heron",
                    "diving-bell-spider"
                ]
            },
            {
                id: "kuroshio-water",
                name: "Kuroshio current water",
                habitat: "The warm current running up the Pacific side, and the cold water meeting it offshore.",
                animals: ["dolphin", "giant-pacific-octopus", "stars-and-stripes-pufferfish"]
            },
            {
                id: "cities-and-paddy",
                name: "Cities, shrines & farmland",
                habitat: "Tokyo's parks, shrine woodland and the rice country between the conurbations.",
                animals: ["barn-swallow", "eurasian-tree-sparrow", "paper-wasp", "raccoon-dog", "joro-spider", "jungle-crow"]
            },
            {
                id: "toyama-bay",
                name: "Toyama Bay",
                habitat: "Deep, cold water close to the shore of the Sea of Japan, where squid light up the spring nights.",
                animals: ["firefly-squid"]
            },
            {
                id: "southern-islands",
                name: "Kyushu, Yakushima & Okinawa",
                habitat: "Mild rice plains, turtle beaches and warm whale water in the far south.",
                animals: ["hooded-crane", "humpback-whale", "loggerhead-sea-turtle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    australia: {
        title: "Where to find each animal in Australia",
        description: "Australia's wildlife is organised by water: the arid red centre across most of the continent, wet forest down the east coast and Tasmania, tropical rainforest in the Daintree, the Great Barrier Reef offshore, Top End wetlands in the north, the mild south-west around Perth, and the farmland and cities in the south-east corner.",
        zones: [
            {
                id: "red-centre",
                name: "The red centre & spinifex country",
                habitat: "Sand plain, spinifex and gibber desert across the continental interior.",
                animals: [
                    "red-kangaroo", "wedge-tailed-eagle", "zebra-finch", "emu", "budgerigar", "spinifex-hopping-mouse",
                    "perentie", "brush-tailed-mulgara", "night-parrot"
                ]
            },
            {
                id: "east-forests",
                name: "Eastern forests & Tasmania",
                habitat: "Wet eucalypt and rainforest down the Great Dividing Range and across Tasmania.",
                animals: [
                    "koala", "tasmanian-devil", "laughing-kookaburra", "frilled-lizard", "platypus", "eastern-gray-kangaroo",
                    "common-wombat", "short-beaked-echidna"
                ]
            },
            {
                id: "barrier-reef",
                name: "Great Barrier Reef",
                habitat: "2,300km of reef and lagoon along the Queensland coast.",
                animals: ["dolphin", "clownfish", "green-sea-turtle", "humpback-whale"]
            },
            {
                id: "top-end-wetlands",
                name: "Top End wetlands",
                habitat: "Kakadu's flood plains and billabongs, transformed by each wet season.",
                animals: ["saltwater-crocodile"]
            },
            {
                id: "southeast-cities",
                name: "South-east farmland & cities",
                habitat: "The settled corner: paddocks, suburbs and the bush blocks between them.",
                animals: ["common-house-gecko", "sulphur-crested-cockatoo", "blue-tongued-skink"]
            },
            {
                id: "wet-tropics",
                name: "Daintree & Mission Beach",
                habitat: "Old rainforest between the ranges and the reef in north Queensland.",
                animals: ["southern-cassowary"]
            },
            {
                id: "south-west",
                name: "Perth, Rottnest & the south-west",
                habitat: "Heath, tall eucalypt forest and an island without foxes just off Perth.",
                animals: ["quokka"]
            }
        ],
        footnote: PLACE_NOTE
    },
    brazil: {
        title: "Where to find each animal in Brazil",
        description: "Brazil holds three of the world's great wildlife systems at once: Amazon rainforest in the north, the Cerrado savanna through the middle, and the Pantanal's seasonal wetland in the south-west — plus an Atlantic coast and the cities on it.",
        zones: [
            {
                id: "amazon",
                name: "Amazon rainforest",
                habitat: "Terra firme and várzea forest across the basin — the densest canopy life on the continent.",
                animals: [
                    "scarlet-macaw", "toco-toucan", "poison-dart-frog", "great-horned-owl", "green-iguana", "spectacled-owl",
                    "southern-tamandua", "capuchin-monkey", "leafcutter-ant", "jaguarundi", "golden-silk-orb-weaver",
                    "amazon-milk-frog", "black-caiman", "amazon-river-dolphin", "red-bellied-piranha"
                ]
            },
            {
                id: "cerrado",
                name: "Cerrado savanna",
                habitat: "Twisted savanna woodland and grassland across the central plateau.",
                animals: ["giant-anteater", "southern-lapwing", "crested-caracara", "maned-wolf"]
            },
            {
                id: "pantanal",
                name: "Pantanal wetland",
                habitat: "The world's biggest freshwater wetland, which floods and drains on an annual clock.",
                animals: ["capybara", "green-anaconda", "black-howler-monkey", "jaguar", "hyacinth-macaw", "giant-otter", "yacare-caiman"]
            },
            {
                id: "atlantic-water",
                name: "Atlantic coast water",
                habitat: "Warm coastal water, turtle beaches and the reef patches off the north-east.",
                animals: ["green-sea-turtle", "dolphin", "humpback-whale"]
            },
            {
                id: "coastal-cities",
                name: "Coastal cities & Atlantic forest edge",
                habitat: "Rio, São Paulo and the fragmented Mata Atlântica behind them.",
                animals: [
                    "great-kiskadee", "tropical-house-gecko", "house-fly", "brazilian-wandering-spider", "common-marmoset",
                    "golden-lion-tamarin", "three-toed-sloth", "rufous-hornero"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    canada: {
        title: "Where to find each animal in Canada",
        description: "Canada is mapped by its biomes: boreal forest across the middle, Arctic tundra and sea ice in the north, the Rockies down the west, orcas and salmon on the Pacific coast, prairie in between, Great Lakes wetlands in the south-east, and an Atlantic coast with seabird colonies and whale water.",
        zones: [
            {
                id: "boreal-forest",
                name: "Boreal forest",
                habitat: "Spruce, muskeg and lake country running coast to coast — the continent's largest intact forest.",
                animals: [
                    "moose", "northern-flicker", "pileated-woodpecker", "american-red-squirrel", "eastern-gray-squirrel",
                    "white-tailed-deer", "wood-frog", "american-black-bear", "american-marten", "gray-wolf"
                ]
            },
            {
                id: "arctic-north",
                name: "Arctic tundra & sea ice",
                habitat: "Treeless tundra, coastal ice and the islands north of the mainland.",
                animals: ["polar-bear", "wolverine", "reindeer", "snowy-owl"]
            },
            {
                id: "rockies",
                name: "Rocky Mountains",
                habitat: "Alpine ridges, avalanche chutes and montane valleys down the western cordillera.",
                animals: ["common-raven", "grizzly-bear"]
            },
            {
                id: "prairies",
                name: "Prairies",
                habitat: "Grain country and remnant short-grass prairie across the middle provinces.",
                animals: ["common-nighthawk", "bumblebee", "red-sided-garter-snake"]
            },
            {
                id: "great-lakes",
                name: "Great Lakes & wetlands",
                habitat: "Marsh, beaver pond and shoreline wetland through the southern lake country.",
                animals: ["canada-goose", "common-loon", "north-american-beaver", "great-blue-heron"]
            },
            {
                id: "atlantic-coast",
                name: "Atlantic coast & whale water",
                habitat: "Seabird cliffs, cold shelf water and the St Lawrence estuary the belugas use.",
                animals: ["bald-eagle", "atlantic-puffin", "harbor-seal", "beluga-whale"]
            },
            {
                id: "southern-cities",
                name: "Southern cities & suburbs",
                habitat: "Toronto, Montreal and the ravine and garden habitat that comes with them.",
                animals: ["american-robin", "bronze-ground-beetle", "common-house-spider", "house-fly", "walking-stick"]
            },
            {
                id: "pacific-coast",
                name: "Pacific coast",
                habitat: "Rainforest fjords, salmon rivers and the whale water around Vancouver Island.",
                animals: ["orca", "sockeye-salmon"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "united-states": {
        title: "Where to find each animal in United States",
        description: "The United States divides cleanly for wildlife: eastern hardwood forest, the Great Plains through the middle, the Rockies down the west, desert in the south-west, Gulf and Everglades wetlands in the south-east, cold Pacific water offshore, the metro corridors where raccoons and hawks have adapted, and Hawaii with a goose of its own.",
        zones: [
            {
                id: "eastern-woodlands",
                name: "Eastern woodlands",
                habitat: "Oak, hickory and second-growth forest from the Appalachians to the coastal plain.",
                animals: [
                    "northern-cardinal", "northern-flicker", "eastern-phoebe", "pileated-woodpecker", "great-horned-owl",
                    "eastern-screech-owl", "white-tailed-deer", "eastern-gray-squirrel", "american-toad", "bobcat",
                    "brown-recluse", "common-eastern-firefly"
                ]
            },
            {
                id: "great-plains",
                name: "Great Plains",
                habitat: "Short and tall-grass prairie, wheat country and the remnant bison range in it.",
                animals: ["monarch-butterfly", "american-bison", "red-tailed-hawk", "eastern-cottontail"]
            },
            {
                id: "rockies",
                name: "Rocky Mountains & the interior west",
                habitat: "Alpine ridges, sage basins and canyon country through the western states.",
                animals: ["cougar", "grizzly-bear", "gray-wolf", "california-condor"]
            },
            {
                id: "gulf-wetlands",
                name: "Gulf coast & Everglades wetlands",
                habitat: "Cypress swamp, sawgrass and bayou across the warm south-east.",
                animals: [
                    "bald-eagle", "american-alligator", "great-blue-heron", "north-american-beaver", "whooping-crane", "mosquito",
                    "american-bullfrog", "damselfly", "manatee"
                ]
            },
            {
                id: "pacific-water",
                name: "Pacific coast water",
                habitat: "Cold upwelling, kelp forest and the migration lane running along the west coast.",
                animals: ["dolphin", "humpback-whale", "sea-otter"]
            },
            {
                id: "metro-corridor",
                name: "Cities, suburbs & parks",
                habitat: "The north-east corridor and every green strip in it — the country's most-watched wildlife.",
                animals: ["north-american-raccoon", "american-robin", "jumping-spider", "common-house-spider"]
            },
            {
                id: "south-west-desert",
                name: "Desert Southwest",
                habitat: "Cactus desert and dry grassland from Arizona to west Texas.",
                animals: ["western-diamondback-rattlesnake"]
            },
            {
                id: "hawaii",
                name: "Hawaii",
                habitat: "Volcano slopes, lava fields and grassland on islands far out in the Pacific.",
                animals: ["nene"]
            }
        ],
        footnote: PLACE_NOTE
    },
    thailand: {
        title: "Where to find each animal in Thailand",
        description: "Thailand runs from montane forest in the north to reef in the south. The zones below follow that line: northern hill forest, the elephant country around Khao Yai, the Chao Phraya's wetlands, Bangkok itself, mangrove along the gulf, rainforest down the peninsula, and Andaman reefs on the west coast.",
        zones: [
            {
                id: "northern-forests",
                name: "Northern hill forest",
                habitat: "Evergreen and teak forest over the northern ranges, cooler and wetter than the plains.",
                animals: [
                    "tiger", "king-cobra", "great-hornbill", "reticulated-python", "atlas-moth", "lar-gibbon", "asian-weaver-ant",
                    "asian-honey-bee", "tree-frog", "asian-palm-civet", "sunda-pangolin"
                ]
            },
            {
                id: "chao-phraya-wetlands",
                name: "Chao Phraya wetlands",
                habitat: "Canals, freshwater marsh and the delta's fish-rich water.",
                animals: [
                    "common-kingfisher", "black-crowned-night-heron", "water-monitor", "mosquito", "black-headed-ibis",
                    "smooth-coated-otter", "spoon-billed-sandpiper"
                ]
            },
            {
                id: "gulf-mangroves",
                name: "Gulf mangrove coast",
                habitat: "Tidal mangrove and mudflat down the gulf shoreline.",
                animals: ["mangrove-snake", "long-tailed-macaque"]
            },
            {
                id: "andaman-reefs",
                name: "Andaman Sea reefs",
                habitat: "Limestone islands and coral walls off the west coast — Thailand's clear water.",
                animals: ["clownfish", "green-sea-turtle", "whale-shark", "dugong"]
            },
            {
                id: "bangkok",
                name: "Bangkok, temples & towns",
                habitat: "Temple grounds, klongs and market streets, which hold more wildlife than they look like they do.",
                animals: [
                    "common-myna", "oriental-magpie-robin", "asian-common-toad", "common-house-gecko", "common-sun-skink",
                    "tokay-gecko"
                ]
            },
            {
                id: "khao-yai",
                name: "Khao Yai & the eastern hills",
                habitat: "Evergreen forest and open grass on the hills north-east of Bangkok.",
                animals: ["asian-elephant", "gaur"]
            },
            {
                id: "southern-forest",
                name: "Southern rainforest",
                habitat: "Limestone hills and lowland rainforest down the peninsula, from Prachuap Khiri Khan to Khao Sok.",
                animals: ["dusky-leaf-monkey", "sunda-colugo"]
            }
        ],
        footnote: PLACE_NOTE
    },
    mexico: {
        title: "Where to find each animal in Mexico",
        description: "Mexico stacks deserts, cloud forest and reef into one country: Sonoran desert in the north, whale lagoons in Baja California, fish caves in the north-east, monarch forest and lakes in the central highlands, cloud forest in Chiapas, Yucatán jungle in the south-east, turtle beaches in Oaxaca, Caribbean reef offshore, and Mexico City's own resident wildlife.",
        zones: [
            {
                id: "sonoran-desert",
                name: "Sonoran & Chihuahuan desert",
                habitat: "Cactus desert and dry sierra across the northern states.",
                animals: ["tarantula-hawk-wasp", "mexican-beaded-lizard", "greater-roadrunner"]
            },
            {
                id: "yucatan-jungle",
                name: "Yucatán jungle & cenotes",
                habitat: "Flat limestone forest, ruins and cenote water in the south-east.",
                animals: [
                    "scarlet-macaw", "mantled-howler-monkey", "boa-constrictor", "ocelot", "great-horned-owl", "green-iguana",
                    "white-nosed-coati", "leafcutter-ant", "cicada", "jaguarundi", "belize-crocodile", "jaguar",
                    "american-flamingo", "black-spiny-tailed-iguana", "turquoise-browed-motmot"
                ]
            },
            {
                id: "sierra-madre",
                name: "Sierra Madre cloud forest",
                habitat: "Wet oak and pine cloud forest on the southern ranges — quetzal country.",
                animals: ["resplendent-quetzal"]
            },
            {
                id: "central-lakes",
                name: "Central highlands & monarch forest",
                habitat: "Volcanic lakes on the central plateau, and the fir forests of Michoacán where the monarchs spend the winter.",
                animals: ["monarch-butterfly", "black-crowned-night-heron", "american-bullfrog"]
            },
            {
                id: "caribbean-water",
                name: "Caribbean reef",
                habitat: "The Mesoamerican reef running south from Cancún — turtle and reef-fish water.",
                animals: ["green-sea-turtle", "whale-shark"]
            },
            {
                id: "north-east",
                name: "North-eastern ranges & caves",
                habitat: "Open grazing land, and the dark limestone caves where the blind tetra lives.",
                animals: ["red-tailed-hawk", "blind-cave-tetra"]
            },
            {
                id: "mexico-city",
                name: "Mexico City & town edges",
                habitat: "Plazas, park trees and market streets across the valley of Mexico, and the old canals of Xochimilco, the axolotl's last water.",
                animals: ["axolotl", "great-tailed-grackle", "common-house-gecko", "house-fly"]
            },
            {
                id: "baja-lagoons",
                name: "Baja California's lagoons",
                habitat: "Shallow, salty bays on the Pacific side, sheltered from the waves.",
                animals: ["gray-whale"]
            },
            {
                id: "oaxaca-coast",
                name: "Oaxaca's turtle beaches",
                habitat: "Long sandy beaches on the Pacific side of the south.",
                animals: ["olive-ridley-sea-turtle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    peru: {
        title: "Where to find each animal in Peru",
        description: "Peru is three countries in one: Amazon rainforest in the east, the Andes down the spine, and a desert coast on cold Pacific water. The zones below follow that split, plus the flooded forest of Pacaya-Samiria, the cloud forest and whale beaches of the north, and the cities on the coast.",
        zones: [
            {
                id: "amazon",
                name: "Amazon rainforest",
                habitat: "Lowland rainforest east of the Andes, with clay licks and oxbow lakes through it.",
                animals: [
                    "scarlet-macaw", "squirrel-monkey", "poison-dart-frog", "harpy-eagle", "green-iguana", "opossum",
                    "amazon-milk-frog", "jaguarundi"
                ]
            },
            {
                id: "andes",
                name: "Andean highlands",
                habitat: "Puna grassland, cloud forest edge and the 4,000m passes between them.",
                animals: ["andean-condor", "andean-cock-of-the-rock", "vicuna", "spectacled-bear", "southern-mountain-viscacha"]
            },
            {
                id: "pacaya-wetlands",
                name: "Pacaya-Samiria flooded forest",
                habitat: "Seasonally flooded forest and blackwater channels in the northern Amazon.",
                animals: ["capybara", "green-anaconda", "hoatzin", "giant-otter", "amazon-river-dolphin", "pygmy-marmoset"]
            },
            {
                id: "pampas-savanna",
                name: "Madre de Dios savanna",
                habitat: "Open pampas pockets inside the forest, worked by anteaters and open-country birds.",
                animals: ["giant-anteater", "toco-toucan", "jaguar", "black-caiman"]
            },
            {
                id: "humboldt-water",
                name: "Humboldt current water",
                habitat: "Cold, plankton-rich water off the desert coast — seabird and marine mammal territory.",
                animals: ["green-sea-turtle", "humboldt-penguin", "inca-tern"]
            },
            {
                id: "coastal-cities",
                name: "Lima & the coastal strip",
                habitat: "Desert cities, irrigated valleys and the parks that hold their wildlife.",
                animals: ["house-fly"]
            },
            {
                id: "cloud-forest",
                name: "Northern cloud forest",
                habitat: "Wet mountain forest around the Utcubamba valley in the Amazonas region.",
                animals: ["marvellous-spatuletail"]
            },
            {
                id: "northern-beaches",
                name: "Northern beaches",
                habitat: "Warm water off Máncora and Los Órganos, where the cold current turns out to sea.",
                animals: ["humpback-whale"]
            }
        ],
        footnote: PLACE_NOTE
    },
    kenya: {
        title: "Where to find each animal in Kenya",
        description: "Kenya sorts by altitude and rainfall: short-grass plains in the south-west, hot thorn bush through Samburu and the north, alkaline lakes down the Rift Valley, montane forest on the central highlands, turtle water off the coast, and the towns and farmland where the everyday species live.",
        zones: [
            {
                id: "mara-plains",
                name: "Maasai Mara & southern plains",
                habitat: "Short-grass savanna and acacia country carrying the migration herds and their predators.",
                animals: [
                    "lion", "giraffe", "cheetah", "secretary-bird", "plains-zebra", "spotted-hyena", "white-headed-vulture",
                    "lilac-breasted-roller", "african-wild-dog", "egyptian-mongoose", "african-rock-python", "african-bullfrog",
                    "african-bush-elephant", "blue-wildebeest"
                ]
            },
            {
                id: "northern-drylands",
                name: "Samburu & the northern drylands",
                habitat: "Thorn bush, lava rock and dry riverbeds north of the highlands — gerenuk and dry-country specialists.",
                animals: ["gerenuk", "honey-badger", "grevys-zebra", "vulturine-guineafowl"]
            },
            {
                id: "rift-lakes",
                name: "Rift Valley lakes",
                habitat: "Alkaline and freshwater lakes down the Rift — flamingo flats, hippo pools and waterbird cover.",
                animals: ["african-fish-eagle", "common-hippopotamus"]
            },
            {
                id: "highland-forest",
                name: "Aberdares & Mount Kenya forest",
                habitat: "Montane forest, bamboo belt and moorland on the central highlands.",
                animals: [
                    "african-grey-hornbill", "african-harrier-hawk", "bushbuck", "vervet-monkey", "rock-hyrax", "african-civet",
                    "common-genet", "green-mamba", "giant-african-millipede", "black-rhinoceros", "black-and-white-colobus",
                    "jacksons-chameleon", "grey-crowned-crane"
                ]
            },
            {
                id: "nairobi-farmland",
                name: "Nairobi, towns & farmland",
                habitat: "City edges, smallholdings and lodge gardens — where the commensal species actually live.",
                animals: ["house-crow", "cockroach", "house-fly", "tropical-house-gecko", "superb-starling", "marabou-stork"]
            },
            {
                id: "indian-ocean-coast",
                name: "Indian Ocean coast",
                habitat: "Coral lagoons, seagrass and turtle beaches around Watamu and Malindi.",
                animals: ["green-sea-turtle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    madagascar: {
        title: "Where to find each animal in Madagascar",
        description: "Madagascar's wildlife changes completely from east to west: rainforest down the eastern escarpment, dry deciduous forest on the west, spiny forest in the arid south, lakes and marsh inland, and whale water off the north-west coast.",
        zones: [
            {
                id: "eastern-rainforest",
                name: "Eastern rainforest",
                habitat: "Wet escarpment forest from Masoala to Ranomafana — the island's lemur strongholds.",
                animals: [
                    "cicada", "aye-aye", "fossa", "satanic-leaf-tailed-gecko", "madagascar-day-gecko", "tomato-frog", "indri",
                    "madagascar-ground-boa", "black-and-white-ruffed-lemur", "lowland-streaked-tenrec", "giraffe-weevil",
                    "sunset-moth", "darwin-s-bark-spider"
                ]
            },
            {
                id: "spiny-forest",
                name: "Southern spiny forest",
                habitat: "Octopus trees and drought scrub in the arid south, unlike anything else on earth.",
                animals: ["ring-tailed-lemur", "verreauxs-sifaka", "crested-coua"]
            },
            {
                id: "western-dry",
                name: "Western dry forest & grassland",
                habitat: "Deciduous forest, baobab country and burnt grassland on the western plains.",
                animals: ["barn-owl", "ploughshare-tortoise"]
            },
            {
                id: "inland-lakes",
                name: "Inland lakes & marsh",
                habitat: "Lake Alaotra and the marsh systems that hold the island's freshwater birds.",
                animals: ["madagascar-pochard"]
            },
            {
                id: "nosy-be-water",
                name: "North-west coast & whale water",
                habitat: "Nosy Be's reefs and the channel humpbacks pass through between July and September.",
                animals: ["green-sea-turtle", "humpback-whale", "panther-chameleon"]
            },
            {
                id: "antananarivo",
                name: "Antananarivo & highland towns",
                habitat: "Terraced hills, rice paddy and the capital's own rooftops.",
                animals: ["common-house-gecko"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "sri-lanka": {
        title: "Where to find each animal in Sri Lanka",
        description: "Sri Lanka packs a leopard-holding dry zone, a cloud-forest hill country, tank wetlands and blue whale water into an island you can cross in a day. The zones below follow that split.",
        zones: [
            {
                id: "central-highlands",
                name: "Central highlands & cloud forest",
                habitat: "Horton Plains, tea country and the wet montane forest above it.",
                animals: [
                    "indian-peafowl", "sloth-bear", "atlas-moth", "sri-lanka-frogmouth", "tree-frog", "red-slender-loris",
                    "asian-palm-civet", "hump-snout-lizard"
                ]
            },
            {
                id: "dry-zone",
                name: "Dry zone — Yala & Wilpattu",
                habitat: "Thorn scrub, open park country and rock outcrops holding leopard and elephant.",
                animals: ["leopard", "painted-stork"]
            },
            {
                id: "tank-wetlands",
                name: "Ancient tanks & wetlands",
                habitat: "Reservoirs built two thousand years ago, now the island's best waterbird habitat.",
                animals: [
                    "common-kingfisher", "indian-rock-python", "asian-elephant", "toque-macaque", "tufted-gray-langur",
                    "mugger-crocodile"
                ]
            },
            {
                id: "south-coast-water",
                name: "South coast & whale water",
                habitat: "The shelf edge off Mirissa, where blue whales pass close to shore.",
                animals: ["green-sea-turtle", "hawksbill-sea-turtle", "blue-whale", "spinner-dolphin"]
            },
            {
                id: "colombo",
                name: "Colombo, temples & home gardens",
                habitat: "The wet-zone towns and their layered home gardens, full of everyday birds and reptiles.",
                animals: [
                    "common-myna", "house-crow", "oriental-magpie-robin", "asian-common-toad", "common-house-gecko",
                    "water-monitor", "crimson-fronted-barbet"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    ecuador: {
        title: "Where to find each animal in Ecuador",
        description: "Ecuador puts Amazon rainforest, high Andes, a Pacific coast and the Galápagos inside one small country. The zones below cover all four; the islands, about 1,000km offshore, stand in a frame of their own.",
        zones: [
            {
                id: "galapagos",
                name: "Galápagos islands",
                habitat: "Lava, cactus scrub and the shoreline where the archipelago's endemics live.",
                animals: [
                    "marine-iguana", "galapagos-tortoise", "blue-footed-booby", "galapagos-sea-lion", "galapagos-penguin",
                    "medium-ground-finch"
                ]
            },
            {
                id: "pacific-water",
                name: "Pacific coast water",
                habitat: "The warm coast around Puerto López, where humpback whales come from June to September to mate and give birth.",
                animals: ["humpback-whale", "dolphin", "green-sea-turtle"]
            },
            {
                id: "andes",
                name: "Andean volcanoes & páramo",
                habitat: "The avenue of volcanoes and the wet páramo grassland between them.",
                animals: ["andean-condor", "spectacled-bear", "sword-billed-hummingbird", "plate-billed-mountain-toucan", "olinguito"]
            },
            {
                id: "amazon",
                name: "Amazon lowlands — Yasuní",
                habitat: "Some of the most species-dense rainforest on the planet, east of the Andes.",
                animals: [
                    "scarlet-macaw", "poison-dart-frog", "tree-frog", "green-iguana", "ocelot", "emerald-toucanet",
                    "emerald-tree-boa", "amazon-milk-frog", "capybara", "hoatzin", "amazon-river-dolphin", "squirrel-monkey"
                ]
            },
            {
                id: "coastal-lowlands",
                name: "Coastal lowlands & mangrove",
                habitat: "River deltas, mangrove and wet lowland forest between the Andes and the sea.",
                animals: ["mantled-howler-monkey", "white-faced-capuchin"]
            },
            {
                id: "quito-guayaquil",
                name: "Quito, Guayaquil & town edges",
                habitat: "Highland and coastal cities, their parks and the farmland around them.",
                animals: ["great-kiskadee", "common-house-gecko", "house-fly"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "costa-rica": {
        title: "Where to find each animal in Costa Rica",
        description: "Costa Rica fits a dozen life zones into a country the size of Denmark. The zones below are the ones a wildlife trip actually uses: Caribbean lowland rainforest, Monteverde's cloud forest, Guanacaste's dry forest, the Tortuguero canals, the rainforest around Corcovado and the Pacific water beside it.",
        zones: [
            {
                id: "caribbean-lowlands",
                name: "Caribbean lowland rainforest",
                habitat: "Hot, wet lowland forest on the Atlantic slope — the country's densest canopy life.",
                animals: [
                    "scarlet-macaw", "red-eyed-tree-frog", "mantled-howler-monkey", "white-faced-capuchin", "eyelash-viper",
                    "poison-dart-frog", "keel-billed-toucan", "emerald-toucanet", "great-curassow", "central-american-agouti",
                    "spectacled-owl", "white-nosed-coati", "green-iguana", "three-toed-sloth", "collared-peccary",
                    "spider-monkey", "leafcutter-ant", "ocelot", "turquoise-browed-motmot", "jaguarundi",
                    "strawberry-poison-dart-frog"
                ]
            },
            {
                id: "monteverde",
                name: "Monteverde cloud forest",
                habitat: "Wind-blown cloud forest on the continental divide, wet all year.",
                animals: ["resplendent-quetzal"]
            },
            {
                id: "guanacaste-dry",
                name: "Guanacaste dry forest",
                habitat: "Deciduous forest and open pasture in the north-west, which drops its leaves in the dry season.",
                animals: ["monarch-butterfly", "tarantula-hawk-wasp"]
            },
            {
                id: "tortuguero",
                name: "Tortuguero canals & turtle beach",
                habitat: "Freshwater canals behind a nesting beach, worked by boat.",
                animals: ["green-basilisk"]
            },
            {
                id: "pacific-water",
                name: "Pacific coast water",
                habitat: "Warm gulf water, rocky points and the reef patches along the southern Pacific coast.",
                animals: ["green-sea-turtle", "humpback-whale"]
            },
            {
                id: "san-jose",
                name: "San José & the central valley",
                habitat: "Coffee farms, town gardens and the valley's built-up middle.",
                animals: ["great-kiskadee", "common-house-gecko", "house-fly", "brown-anole"]
            },
            {
                id: "pacific-rainforest",
                name: "Pacific rainforest & Corcovado",
                habitat: "Wet lowland forest and river mouths from the Tárcoles down to the Osa Peninsula.",
                animals: ["bairds-tapir", "american-crocodile"]
            }
        ],
        footnote: PLACE_NOTE
    },
    norway: {
        title: "Where to find each animal in Norway",
        description: "Norway is a coast with a country behind it: seabird islands and whale water in the north, Finnmark's tundra above the tree line, polar bears on Svalbard, boreal forest and lake country inland, fjord mountains down the west, and the farmland and towns of the south-east.",
        zones: [
            {
                id: "lofoten-coast",
                name: "Lofoten & the seabird coast",
                habitat: "Steep island cliffs and skerries holding puffin, guillemot and tern colonies.",
                animals: ["atlantic-puffin", "harbor-seal", "common-murre", "arctic-tern", "sperm-whale", "eurasian-oystercatcher"]
            },
            {
                id: "barents-water",
                name: "Barents & Norwegian Sea",
                habitat: "Cold shelf water off the north coast, where the whales and orca follow the herring.",
                animals: ["dolphin", "orca", "humpback-whale", "king-eider"]
            },
            {
                id: "finnmark-tundra",
                name: "Finnmark tundra",
                habitat: "Open tundra and reindeer pasture above the tree line in the far north-east.",
                animals: ["reindeer"]
            },
            {
                id: "boreal-forest",
                name: "Boreal forest",
                habitat: "Pine and spruce forest across the inland east, with lynx and pine marten in it.",
                animals: [
                    "blue-tit", "european-robin", "eurasian-jay", "red-squirrel", "european-badger", "pine-marten", "moose",
                    "eurasian-lynx"
                ]
            },
            {
                id: "fjord-mountains",
                name: "Fjord mountains",
                habitat: "Plateau and peak country between the western fjords, snow-held into summer.",
                animals: ["common-raven", "musk-ox", "wolverine", "atlantic-salmon"]
            },
            {
                id: "inland-lakes",
                name: "Inland lakes & marsh",
                habitat: "Bog, lake and river systems through the central valleys.",
                animals: ["common-frog", "mosquito"]
            },
            {
                id: "farmland-south",
                name: "Southern farmland",
                habitat: "Grazed lowland and hedgerow country around the Oslofjord and the south coast.",
                animals: ["tawny-owl", "european-goldfinch", "common-buzzard", "western-honey-bee", "crane-fly"]
            },
            {
                id: "southern-towns",
                name: "Oslo, towns & gardens",
                habitat: "City parks, allotments and the suburban edge where the adaptable species live.",
                animals: ["common-blackbird", "eurasian-magpie", "red-fox", "european-hedgehog", "common-house-spider", "paper-wasp"]
            },
            {
                id: "svalbard",
                name: "Svalbard",
                habitat: "Arctic islands halfway to the North Pole, with glaciers, bird cliffs and drifting ice.",
                animals: ["polar-bear", "walrus", "arctic-fox"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "south-africa": {
        title: "Where to find each animal in South Africa",
        description: "South Africa's wildlife splits between the bushveld of the north-east, the Kalahari's red dunes in the west, the penguin and whale coast around Cape Town, the forest and fynbos of the southern Cape, the wetland of iSimangaliso in the east, and the cities in between.",
        zones: [
            {
                id: "kruger-bushveld",
                name: "Kruger & the lowveld bushveld",
                habitat: "Mopane and acacia bushveld in the north-east — the country's classic big-game ground.",
                animals: [
                    "lion", "spotted-hyena", "cheetah", "giraffe", "white-rhinoceros", "secretary-bird", "ostrich",
                    "helmeted-guineafowl", "leopard-tortoise", "african-bullfrog", "african-rock-python",
                    "giant-african-millipede", "african-bush-elephant", "leopard", "cape-buffalo"
                ]
            },
            {
                id: "kalahari",
                name: "Kalahari & the arid west",
                habitat: "Red dunes, dry riverbeds and camelthorn in the Northern Cape.",
                animals: ["meerkat", "springbok", "yellow-mongoose", "cape-ground-squirrel", "sociable-weaver"]
            },
            {
                id: "cape-forest",
                name: "Garden Route forest & fynbos",
                habitat: "Knysna's afromontane forest and the fynbos belt along the southern coast.",
                animals: ["african-harrier-hawk"]
            },
            {
                id: "cities-and-towns",
                name: "Cities, farms & town edges",
                habitat: "Johannesburg, the Highveld farms and the suburbs that back onto them.",
                animals: ["tropical-house-gecko", "house-fly"]
            },
            {
                id: "cape-coast",
                name: "Cape Town & the Overberg",
                habitat: "Rocky coves, fynbos slopes and wheat fields in the far south-west.",
                animals: ["african-penguin", "southern-right-whale", "rock-hyrax", "blue-crane", "cape-dwarf-chameleon"]
            },
            {
                id: "isimangaliso",
                name: "iSimangaliso & St Lucia",
                habitat: "Estuary, dune forest and turtle beaches on the north-east coast.",
                animals: ["common-hippopotamus", "loggerhead-sea-turtle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    singapore: {
        title: "Where to find each animal in Singapore",
        description: "Singapore fits every habitat into 730km²: primary forest in the Central Catchment, mangrove and mudflat at Sungei Buloh, reef around the southern islands, and a city that a surprising amount of wildlife has learned to use.",
        zones: [
            {
                id: "central-catchment",
                name: "Central Catchment & Bukit Timah",
                habitat: "The island's last primary rainforest, plus the secondary forest that grew back around the reservoirs.",
                animals: [
                    "cicada", "reticulated-python", "oriental-pied-hornbill", "long-tailed-macaque", "asian-weaver-ant",
                    "asian-palm-civet", "sunda-colugo", "sunda-pangolin"
                ]
            },
            {
                id: "sungei-buloh",
                name: "Sungei Buloh wetlands",
                habitat: "Mangrove boardwalks and tidal mudflat on the north-west shore, best on a falling tide.",
                animals: [
                    "common-kingfisher", "otter", "water-monitor", "smooth-coated-otter", "mosquito", "saltwater-crocodile",
                    "mangrove-horseshoe-crab", "archerfish", "buffy-fish-owl", "white-bellied-sea-eagle"
                ]
            },
            {
                id: "southern-islands",
                name: "Southern Islands water",
                habitat: "Sisters' Islands and the reef patches that survive in the shipping lane's shadow.",
                animals: ["green-sea-turtle", "clownfish", "dolphin", "seahorse"]
            },
            {
                id: "city-estates",
                name: "HDB estates, parks & park connectors",
                habitat: "Void decks, roadside rain trees and the park connector network — the city's own ecosystem.",
                animals: [
                    "barn-swallow", "asian-honey-bee", "javan-myna", "asian-glossy-starling", "house-crow", "pied-fantail",
                    "common-myna", "common-sun-skink", "asian-common-toad", "common-house-gecko", "cockroach", "house-fly",
                    "red-junglefowl", "crimson-sunbird", "paradise-flying-snake"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    tanzania: {
        title: "Where to find each animal in Tanzania",
        description: "Tanzania holds the southern half of the Serengeti system plus a great deal more: Maasai steppe drylands, the Eastern Arc's forest islands, the Rufiji's flood plains, chimpanzee forest on Lake Tanganyika, the coast and islands around Zanzibar, and the towns you stage a safari from.",
        zones: [
            {
                id: "serengeti",
                name: "Serengeti & Ngorongoro plains",
                habitat: "Short-grass plains and crater floor carrying the migration and its predators.",
                animals: [
                    "lion", "giraffe", "plains-zebra", "spotted-hyena", "cheetah", "secretary-bird", "white-headed-vulture",
                    "lilac-breasted-roller", "helmeted-guineafowl", "leopard-tortoise", "african-rock-python", "blue-wildebeest",
                    "leopard", "kori-bustard", "fischers-lovebird", "greater-flamingo"
                ]
            },
            {
                id: "masai-steppe",
                name: "Maasai steppe drylands",
                habitat: "Acacia thorn and open steppe east of the rift, grazed by cattle and wildlife together.",
                animals: ["gerenuk", "honey-badger", "mohol-bushbaby", "african-bush-elephant"]
            },
            {
                id: "eastern-arc",
                name: "Eastern Arc forest",
                habitat: "Ancient forest islands on the Udzungwa and Uluguru mountains, full of endemics.",
                animals: ["vervet-monkey", "african-civet"]
            },
            {
                id: "rufiji-wetlands",
                name: "Rufiji rivers & flood plains",
                habitat: "Nyerere's river channels, sandbanks and lakes — hippo and waterbird country.",
                animals: ["african-fish-eagle", "nile-monitor", "common-hippopotamus", "african-wild-dog"]
            },
            {
                id: "towns-and-camps",
                name: "Arusha, camps & town edges",
                habitat: "Safari towns, lodge gardens and the roadside strip between parks.",
                animals: ["pied-crow", "house-crow", "house-fly", "tropical-house-gecko"]
            },
            {
                id: "gombe-mahale",
                name: "Gombe & Mahale",
                habitat: "Steep forest above the shore of Lake Tanganyika.",
                animals: ["chimpanzee"]
            },
            {
                id: "zanzibar-coast",
                name: "Zanzibar, Mafia & the coast",
                habitat: "Coral islands, turtle beaches and coastal forest on the Indian Ocean.",
                animals: ["coconut-crab", "green-sea-turtle", "whale-shark", "black-and-rufous-elephant-shrew"]
            }
        ],
        footnote: PLACE_NOTE
    },
    "united-kingdom": {
        title: "Where to find each animal in United Kingdom",
        description: "British wildlife works in small, well-watched habitats: Highland glens and moor in the north, seabird cliffs on the northern coast, basking sharks off the Hebrides, broadleaf woodland through the middle, farmland everywhere, fen and broads in the east, and cities that have become genuinely good habitat.",
        zones: [
            {
                id: "highlands",
                name: "Scottish Highlands",
                habitat: "Glens, heather moor and remnant Caledonian pine in the north.",
                animals: ["common-raven", "red-squirrel"]
            },
            {
                id: "seabird-coast",
                name: "Northern seabird coast",
                habitat: "Orkney, Shetland and the cliff colonies of the far north.",
                animals: ["atlantic-puffin", "harbor-seal", "northern-gannet", "common-bottlenose-dolphin", "european-otter"]
            },
            {
                id: "woodlands",
                name: "Broadleaf woodland",
                habitat: "Oak and beech woodland through the Welsh borders and the west.",
                animals: ["european-badger", "european-robin", "red-deer", "great-tit", "eurasian-jay", "eastern-gray-squirrel"]
            },
            {
                id: "farmland",
                name: "Farmland & hedgerows",
                habitat: "Arable East Anglia and the Midlands — barn owl and buzzard country.",
                animals: ["barn-owl", "lycaenid-butterfly", "common-buzzard", "seven-spotted-ladybird", "western-honey-bee"]
            },
            {
                id: "fens-and-broads",
                name: "Fens, broads & rivers",
                habitat: "Reed bed, dyke and slow river across the eastern lowlands, with seal beaches along the coast.",
                animals: ["common-kingfisher", "damselfly", "common-frog", "grey-seal"]
            },
            {
                id: "cities-and-gardens",
                name: "Cities, parks & gardens",
                habitat: "London and the southern conurbations, where foxes and hedgehogs do better than in the countryside.",
                animals: [
                    "red-fox", "european-hedgehog", "common-blackbird", "eurasian-magpie", "house-sparrow",
                    "common-european-toad", "common-house-spider", "stag-beetle"
                ]
            },
            {
                id: "hebrides",
                name: "Hebrides",
                habitat: "Cold, clear water full of plankton around Scotland's western islands.",
                animals: ["basking-shark"]
            }
        ],
        footnote: PLACE_NOTE
    },
    spain: {
        title: "Where to find each animal in Spain",
        description: "Spain is drier and wilder than most of Europe: Pyrenean forest along the French border, bear and wolf country in the Cantabrian Mountains, the meseta's farmland in the middle, Andalusian scrub in the south, Doñana's marshes on the Atlantic corner, orcas in the Strait of Gibraltar, Mediterranean water on the east coast, and pilot whales off the Canary Islands.",
        zones: [
            {
                id: "pyrenees",
                name: "Pyrenees & northern forest",
                habitat: "Beech and fir forest rising into alpine pasture along the northern border.",
                animals: ["red-deer", "eurasian-jay", "european-hornet", "bearded-vulture"]
            },
            {
                id: "meseta-farmland",
                name: "Meseta farmland & steppe",
                habitat: "Cereal plains and dehesa oak pasture across the central plateau.",
                animals: [
                    "hoopoe", "european-roller", "barn-owl", "european-goldfinch", "barn-swallow", "common-buzzard",
                    "european-bee-eater", "european-rabbit", "western-honey-bee", "cinereous-vulture"
                ]
            },
            {
                id: "andalusian-scrub",
                name: "Andalusian scrub & sierra",
                habitat: "Mediterranean maquis and olive country — the Iberian lynx's ground.",
                animals: ["iberian-lynx", "ocellated-lizard", "common-genet", "two-tailed-pasha"]
            },
            {
                id: "donana",
                name: "Doñana marshes",
                habitat: "Seasonal marsh, dune and pine on the Guadalquivir delta — Europe's flamingo corner.",
                animals: ["common-kingfisher", "greater-flamingo"]
            },
            {
                id: "mediterranean",
                name: "Mediterranean water",
                habitat: "Warm coastal water and posidonia meadow off the eastern seaboard.",
                animals: ["dolphin", "loggerhead-sea-turtle", "octopus"]
            },
            {
                id: "cities-and-plazas",
                name: "Cities, plazas & village roofs",
                habitat: "Madrid's parks and the village rooftops where swifts and storks nest.",
                animals: [
                    "eurasian-magpie", "red-fox", "common-swift", "common-wall-lizard", "european-hedgehog",
                    "common-european-toad", "paper-wasp", "common-wall-gecko", "common-house-spider", "white-stork"
                ]
            },
            {
                id: "cantabrian-mountains",
                name: "Cantabrian Mountains",
                habitat: "Oak and beech slopes, heath and high pasture from Galicia to León.",
                animals: ["brown-bear", "gray-wolf"]
            },
            {
                id: "strait-of-gibraltar",
                name: "Strait of Gibraltar",
                habitat: "The narrow, busy water between Spain and Morocco, full of tuna in summer.",
                animals: ["orca"]
            },
            {
                id: "canary-islands",
                name: "Canary Islands",
                habitat: "Deep, calm water between Tenerife and La Gomera, 1,000km south-west of the mainland.",
                animals: ["short-finned-pilot-whale"]
            }
        ],
        footnote: PLACE_NOTE
    },
    jamaica: {
        title: "Where to find each animal in Jamaica",
        description: "Jamaica's wildlife is coastal and mountainous at once: reef along the north shore, tropicbirds on Portland's cliffs, manatee and mangrove on the south, the Black River morass in the west, limestone Cockpit Country inland, and the Blue Mountains above Kingston.",
        zones: [
            {
                id: "blue-mountains",
                name: "Blue Mountains",
                habitat: "Cloud-wrapped ridge forest and coffee slopes east of Kingston.",
                animals: ["cicada", "tree-frog", "turkey-vulture", "zebra-longwing"]
            },
            {
                id: "cockpit-country",
                name: "Cockpit Country",
                habitat: "Sinkhole limestone and dry hill forest in the island's roadless middle.",
                animals: ["honey-bee", "american-kestrel"]
            },
            {
                id: "black-river-morass",
                name: "Black River morass",
                habitat: "The island's biggest freshwater wetland, worked by boat for crocodiles and waterbirds.",
                animals: ["great-egret", "american-crocodile", "giant-water-bug", "water-scorpion", "northern-jacana"]
            },
            {
                id: "north-coast-reefs",
                name: "North coast reefs",
                habitat: "Fringing reef and drop-offs along the Montego Bay to Ocho Rios shore.",
                animals: ["green-sea-turtle", "dolphin", "octopus", "hawksbill-sea-turtle", "spotted-eagle-ray", "lionfish"]
            },
            {
                id: "south-coast",
                name: "South coast & mangrove",
                habitat: "Shallow bays, mangrove and seagrass — manatee and pelican water.",
                animals: ["brown-pelican", "manatee", "magnificent-frigatebird", "greater-bulldog-bat"]
            },
            {
                id: "kingston",
                name: "Kingston & town yards",
                habitat: "Yard trees, gullies and the city's edge against the hills.",
                animals: ["common-house-gecko", "house-fly", "greater-antillean-grackle"]
            },
            {
                id: "portland-cliffs",
                name: "Portland's sea cliffs",
                habitat: "Limestone cliffs and coves on the wet north-east coast.",
                animals: ["white-tailed-tropicbird"]
            }
        ],
        footnote: PLACE_NOTE
    },
    afghanistan: {
        title: "Where to find each animal in Afghanistan",
        description: "Afghanistan is a mountain country with deserts at its edges: the Hindu Kush across the middle, Nuristan's forest on the eastern slopes, northern plains along the Amu Darya, the Registan desert in the south, and Kabul in its valley.",
        zones: [
            {
                id: "hindu-kush",
                name: "Hindu Kush & the Wakhan",
                habitat: "High rock, glacier and summer pasture above 3,500m — snow leopard and ibex ground.",
                animals: [
                    "snow-leopard", "golden-eagle", "markhor", "siberian-ibex", "peregrine-falcon", "eurasian-eagle-owl",
                    "marco-polo-sheep", "pallass-cat", "leopard", "bearded-vulture", "himalayan-snowcock"
                ]
            },
            {
                id: "nuristan-forest",
                name: "Nuristan & Kunar forest",
                habitat: "Cedar and oak forest on the wet eastern slopes, the country's last real woodland.",
                animals: ["european-nightjar", "eurasian-lynx", "gray-wolf"]
            },
            {
                id: "northern-plains",
                name: "Northern plains & steppe",
                habitat: "Loess steppe and irrigated valley along the Amu Darya in the north.",
                animals: ["barn-swallow", "hoopoe", "steppe-eagle", "golden-jackal", "common-buzzard", "european-roller"]
            },
            {
                id: "registan-desert",
                name: "Registan desert",
                habitat: "Sand and gravel desert across the south, worked at dawn and dusk only.",
                animals: ["russian-tortoise", "striped-hyena"]
            },
            {
                id: "kabul",
                name: "Kabul & valley towns",
                habitat: "Compound gardens, poplar lines and market streets in the valley towns.",
                animals: ["red-fox", "eurasian-magpie", "house-mouse", "common-swift", "house-fly", "common-myna"]
            }
        ],
        footnote: PLACE_NOTE
    },
    israel: {
        title: "Where to find each animal in Israel",
        description: "Israel sits on the migration bottleneck between three continents, and its habitats stack up fast: Negev desert in the south, Galilee woodland in the north, the Hula valley's rebuilt wetland, a farmed coastal plain, and Mediterranean water offshore.",
        zones: [
            {
                id: "negev",
                name: "Negev desert",
                habitat: "Rock desert, wadi and crater country across the southern half of the country.",
                animals: [
                    "striped-hyena", "desert-locust", "desert-hedgehog", "nubian-ibex", "onager", "cairo-spiny-mouse",
                    "spiny-tailed-lizard"
                ]
            },
            {
                id: "galilee-forest",
                name: "Galilee & Carmel woodland",
                habitat: "Mediterranean oak and pine woodland on the northern hills.",
                animals: ["european-robin", "european-badger", "rock-hyrax", "wild-boar"]
            },
            {
                id: "hula-wetlands",
                name: "Hula valley wetlands",
                habitat: "Re-flooded marsh and fish ponds that hold hundreds of thousands of migrating birds.",
                animals: ["common-kingfisher", "great-egret", "little-egret", "tree-frog", "white-stork", "great-white-pelican"]
            },
            {
                id: "coastal-plain",
                name: "Coastal plain & farmland",
                habitat: "Citrus groves, fields and open country between the sea and the hills.",
                animals: [
                    "hoopoe", "honey-bee", "european-roller", "barn-owl", "golden-jackal", "common-buzzard", "european-goldfinch",
                    "european-bee-eater", "little-owl", "egyptian-mongoose", "white-throated-kingfisher",
                    "middle-east-blind-mole-rat", "greek-tortoise"
                ]
            },
            {
                id: "mediterranean",
                name: "Mediterranean water",
                habitat: "Warm shelf water off the coast, with turtle nesting beaches along it.",
                animals: ["dolphin", "loggerhead-sea-turtle", "octopus"]
            },
            {
                id: "cities-and-towns",
                name: "Tel Aviv, Jerusalem & town edges",
                habitat: "Rooftops, stone walls and park trees, worked by swifts, geckos and hedgehogs.",
                animals: [
                    "house-sparrow", "common-swift", "mediterranean-house-gecko", "house-mouse", "house-centipede", "house-fly",
                    "common-pill-woodlouse", "silverfish"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    colombia: {
        title: "Where to find each animal in Colombia",
        description: "Colombia has more bird species than any other country, and its geography explains why: Amazon forest in the south-east, three Andean ranges through the middle, the Llanos grassland to the east, the Chocó's rainforest on the Pacific, and the Magdalena's wetlands running north to the Caribbean.",
        zones: [
            {
                id: "amazon",
                name: "Amazon rainforest",
                habitat: "Lowland rainforest in the south-east, with the Amazon itself at its far end.",
                animals: [
                    "scarlet-macaw", "poison-dart-frog", "squirrel-monkey", "glass-frog", "three-toed-sloth", "harpy-eagle",
                    "kinkajou", "opossum", "ocelot", "tayra", "spectacled-owl", "boa-constrictor", "tree-frog",
                    "amazon-river-dolphin"
                ]
            },
            {
                id: "andes",
                name: "Andean cordilleras",
                habitat: "Three mountain ranges, cloud forest and páramo above them.",
                animals: [
                    "spectacled-bear", "emerald-toucanet", "andean-condor", "andean-cock-of-the-rock", "sword-billed-hummingbird",
                    "oilbird"
                ]
            },
            {
                id: "llanos",
                name: "Llanos grassland",
                habitat: "Seasonally flooded savanna running east toward the Orinoco.",
                animals: ["giant-anteater", "jaguar", "scarlet-ibis"]
            },
            {
                id: "magdalena-wetlands",
                name: "Magdalena wetlands & Caribbean coast",
                habitat: "River marsh, ciénagas and mangrove on the run north to the sea.",
                animals: [
                    "capybara", "common-basilisk", "keel-billed-toucan", "white-faced-capuchin", "central-american-agouti",
                    "cotton-top-tamarin", "american-flamingo", "green-iguana"
                ]
            },
            {
                id: "cities-and-coffee",
                name: "Cities & the coffee belt",
                habitat: "Bogotá, Medellín and the farm country on the slopes between them.",
                animals: ["great-kiskadee", "common-house-gecko", "house-fly", "southern-lapwing"]
            },
            {
                id: "pacific-choco",
                name: "Chocó & the Pacific coast",
                habitat: "The wettest forest on the continent, right beside warm water where whales have their calves.",
                animals: ["golden-poison-frog", "humpback-whale"]
            }
        ],
        footnote: PLACE_NOTE
    },
    iceland: {
        title: "Where to find each animal in Iceland",
        description: "Iceland's wildlife is a coast-and-cold story: seabird cliffs around the edge, whale water off the north and west, glacial rivers and lakes inland, tundra and ice in the highland interior, and a thin band of farmland and towns holding everything else.",
        zones: [
            {
                id: "seabird-cliffs",
                name: "Seabird cliffs & shoreline",
                habitat: "Basalt cliffs, skerries and black-sand shores holding the breeding colonies and hauled-out seals.",
                animals: ["atlantic-puffin", "harbor-seal", "arctic-tern", "common-murre"]
            },
            {
                id: "whale-water",
                name: "Whale water — Skjálfandi & Faxaflói",
                habitat: "Cold, productive bays off the north and west coast where the whales and orca feed through summer.",
                animals: ["humpback-whale", "northern-fulmar", "orca", "common-minke-whale", "blue-whale"]
            },
            {
                id: "highland-interior",
                name: "Highland interior & tundra",
                habitat: "Glacier margins, lava desert and open tundra in the uninhabited middle of the island.",
                animals: ["snowy-owl", "reindeer", "common-raven", "snow-bunting", "arctic-fox", "rock-ptarmigan"]
            },
            {
                id: "rivers-lakes",
                name: "Glacial rivers & lakes",
                habitat: "Braided glacial rivers and Mývatn's shallow lake system, which pull in the ducks and swans.",
                animals: ["whooper-swan", "harlequin-duck", "common-loon", "red-necked-phalarope", "arctic-char"]
            },
            {
                id: "farmland-towns",
                name: "Farmland, gardens & towns",
                habitat: "Reykjavík, the coastal towns and the grazed lowland belt behind them.",
                animals: ["european-starling", "european-robin", "bumblebee", "house-sparrow", "house-mouse", "house-fly", "snail"]
            }
        ],
        footnote: PLACE_NOTE
    },
    dubai: {
        title: "Where to find each animal in Dubai",
        description: "Dubai's wildlife sits at the edges of the built city: the desert conservation reserve inland, Hatta's mountains on the Oman border, Ras Al Khor's flamingo lagoon in the middle of town, and Gulf water offshore.",
        zones: [
            {
                id: "desert-reserve",
                name: "Dubai Desert Conservation Reserve",
                habitat: "Protected dune and ghaf woodland inland, where the oryx and gazelle were reintroduced.",
                animals: ["dromedary-camel", "arabian-oryx", "arabian-sand-boa", "desert-hedgehog", "desert-locust", "spiny-tailed-lizard"]
            },
            {
                id: "hatta-mountains",
                name: "Hatta mountains",
                habitat: "Bare Hajar rock, wadi pools and the falcon cliffs above them.",
                animals: ["peregrine-falcon"]
            },
            {
                id: "creek-wetlands",
                name: "Ras Al Khor & the creek",
                habitat: "Tidal lagoon and mangrove in the middle of the city — the flamingo hide is on the ring road.",
                animals: ["great-egret", "greater-flamingo", "damselfly", "osprey", "black-winged-stilt"]
            },
            {
                id: "gulf-water",
                name: "Gulf water & reefs",
                habitat: "Warm, shallow Gulf water with artificial reef and seagrass beds along the coast.",
                animals: ["dolphin", "hawksbill-sea-turtle", "seahorse", "clownfish", "green-sea-turtle"]
            },
            {
                id: "city-and-parks",
                name: "City, parks & villa gardens",
                habitat: "Irrigated parks, villa gardens and the mall landscaping the city's birds have taken over.",
                animals: [
                    "honey-bee", "house-sparrow", "eurasian-collared-dove", "common-myna", "house-crow", "red-fox", "cockroach",
                    "house-fly", "silverfish", "hoopoe", "rose-ringed-parakeet", "northern-palm-squirrel"
                ]
            }
        ],
        footnote: PLACE_NOTE
    },
    russia: {
        title: "Where to find each animal in Russia",
        description: "Russia crosses eleven time zones and most of the northern biomes with them: taiga through the middle, Arctic tundra along the top, the Altai and Caucasus in the south, steppe on the Volga, the White Sea's cold water in the north-west, tiger forest in Primorye, and a Pacific coast with whales and sea otters.",
        zones: [
            {
                id: "siberian-taiga",
                name: "Siberian taiga",
                habitat: "The largest forest on earth: larch, pine and bog running from the Urals to the Pacific.",
                animals: [
                    "moose", "european-robin", "eurasian-jay", "red-squirrel", "brown-bear", "pine-marten", "eurasian-lynx",
                    "tree-frog", "siberian-musk-deer", "gray-wolf", "sable"
                ]
            },
            {
                id: "arctic-coast",
                name: "Arctic tundra & coast",
                habitat: "Permafrost tundra and sea ice along the northern seaboard.",
                animals: ["reindeer", "wolverine", "polar-bear", "walrus", "northern-hawk-owl"]
            },
            {
                id: "altai-mountains",
                name: "Altai & southern mountains",
                habitat: "Alpine ridges and larch valleys along the Mongolian border.",
                animals: ["common-raven"]
            },
            {
                id: "southern-steppe",
                name: "Southern steppe",
                habitat: "Open grassland and grain country north of the Caucasus.",
                animals: [
                    "european-goldfinch", "common-buzzard", "western-honey-bee", "field-cricket", "crane-fly", "roe-deer",
                    "saiga-antelope"
                ]
            },
            {
                id: "volga-wetlands",
                name: "Volga delta & wetlands",
                habitat: "Reed bed, lake and delta channel on the run down to the Caspian.",
                animals: ["damselfly", "mosquito"]
            },
            {
                id: "white-sea",
                name: "White Sea & northern coast",
                habitat: "Cold northern water and rocky shore, with beluga pods working the bays.",
                animals: ["beluga-whale", "arctic-tern"]
            },
            {
                id: "western-cities",
                name: "Western cities & dachas",
                habitat: "Moscow, St Petersburg and the dacha belt of gardens and birch scrub around them.",
                animals: [
                    "european-starling", "common-blackbird", "paper-wasp", "european-hedgehog", "common-house-spider",
                    "common-frog", "european-badger", "hooded-crow"
                ]
            },
            {
                id: "primorye",
                name: "Primorye's forests",
                habitat: "Mixed forest of pine, oak and birch in the far south-east, next to China and the Sea of Japan.",
                animals: ["tiger", "leopard"]
            },
            {
                id: "pacific-coast",
                name: "Kamchatka, Sakhalin & the Pacific",
                habitat: "Cold, rich sea and volcanic coast at the eastern end of the country.",
                animals: ["gray-whale", "sea-otter", "stellers-sea-eagle"]
            }
        ],
        footnote: PLACE_NOTE
    },
    pakistan: {
        title: "Where to find each animal in Pakistan",
        description: "Pakistan runs from 8,000m peaks to mangrove in about 1,500km: the Karakoram and Himalaya in the north, conifer forest below them, Punjab's irrigated farmland, Balochistan's desert, the Indus river and its delta, and the turtle beaches of the Arabian Sea.",
        zones: [
            {
                id: "karakoram",
                name: "Karakoram & the northern peaks",
                habitat: "Glacier, scree and summer pasture in the highest concentration of big mountains on earth.",
                animals: ["snow-leopard", "markhor", "bharal", "golden-eagle", "brown-bear", "siberian-ibex"]
            },
            {
                id: "northern-forest",
                name: "Northern conifer forest",
                habitat: "Deodar and pine forest on the Swat and Hazara slopes.",
                animals: ["indian-peafowl", "leopard", "gray-wolf", "himalayan-monal"]
            },
            {
                id: "punjab-farmland",
                name: "Punjab farmland",
                habitat: "Canal-irrigated fields and shisham groves across the plains.",
                animals: ["hoopoe"]
            },
            {
                id: "balochistan-desert",
                name: "Balochistan desert",
                habitat: "Stone desert, sand and dry range across the west.",
                animals: ["urial"]
            },
            {
                id: "indus-wetlands",
                name: "Indus river & delta",
                habitat: "River channel, barrage lakes and the mangrove delta south of Thatta.",
                animals: ["common-kingfisher", "smooth-coated-otter", "mugger-crocodile", "pied-kingfisher"]
            },
            {
                id: "cities-and-canals",
                name: "Cities, bazaars & canal towns",
                habitat: "Lahore and Karachi's rooftops, canal banks and shade trees.",
                animals: [
                    "common-myna", "house-crow", "rock-pigeon", "oriental-magpie-robin", "eurasian-tree-sparrow",
                    "common-house-gecko", "house-fly", "asian-common-toad", "northern-palm-squirrel"
                ]
            },
            {
                id: "arabian-sea",
                name: "Karachi & the Arabian Sea",
                habitat: "Turtle beaches, salty creeks and lagoons along the coast.",
                animals: ["green-sea-turtle", "greater-flamingo"]
            }
        ],
        footnote: PLACE_NOTE
    }
};
