import type {BlogPost} from "@/data/blog/types";
import type {CreditedPhoto, ShortAnswer, SourcedTable, SourceLink} from "@/lib/sourced-content";

/**
 * The top of a matchup page that answers what people ask about two animals: how to tell them apart, what they measure,
 * whether they meet and who would usually win. One entry per page; the page, its text copy and its test read it here.
 * Every number carries the page it was read on.
 */
export type MatchupGuide = {
    slug: string;
    /** Two sentences: how to tell them apart (or what decides it), then who would usually win. */
    answer: readonly [string, string];
    photosTitle: string;
    photosIntro: string;
    photos: readonly [CreditedPhoto, CreditedPhoto];
    /** The telling detail up close, side by side. */
    closeUps?: {title: string; intro?: string; photos: readonly [CreditedPhoto, CreditedPhoto]};
    table: SourcedTable;
    meetingTitle: string;
    meeting: readonly ShortAnswer[];
    fightTitle: string;
    fight: readonly ShortAnswer[];
    changesTitle: string;
    changes: readonly ShortAnswer[];
};

const CC_BY_SA_4 = {licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/"} as const;

const CATSG_LEOPARD = {name: "IUCN Cat Specialist Group: leopard", url: "https://www.catsg.org/living-species-leopard"};
const CATSG_JAGUAR = {name: "IUCN Cat Specialist Group: jaguar", url: "https://www.catsg.org/living-species-jaguar"};
const ADW_LEOPARD = {name: "Animal Diversity Web: leopard", url: "https://animaldiversity.org/accounts/Panthera_pardus/"};
const ADW_JAGUAR = {name: "Animal Diversity Web: jaguar", url: "https://animaldiversity.org/accounts/Panthera_onca/"};
const ZOO_LEOPARD = {name: "Columbus Zoo: African leopard", url: "https://www.columbuszoo.org/animals/african-leopard"};
/** Canine bite force estimated from skull measurements, the same method for every cat in the table. */
const WROE_2005 = {name: "Wroe and others 2005, Proceedings of the Royal Society B", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1564077/"};

const cell = (text: string, ...sources: SourceLink[]) => ({text, sources});

const leopardVsJaguar: MatchupGuide = {
    slug: "leopard-vs-jaguar",
    answer: [
        "Look inside the rosettes: a jaguar's often have small black spots in the middle, a leopard's do not.",
        "In a fight the jaguar would usually win, because it is generally the heavier cat and a skull study put its bite at more than twice the leopard's."
    ],
    photosTitle: "How to tell a leopard from a jaguar",
    photosIntro: "Start with the coat, then look at the head and the tail. The numbers on each photo match the lines under it. The two photos are not to the same scale.",
    photos: [
        {
            src: "/images/matchups/leopard-walking-kruger.webp",
            alt: "A leopard walking through green grass, seen from the side",
            width: 1200,
            height: 800,
            caption: "Leopard: a female of about six in Kruger National Park, South Africa.",
            author: "Charles J. Sharp",
            ...CC_BY_SA_4,
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Leopard_(Panthera_pardus_pardus)_Kruger_2.jpg",
            changes: "Cropped.",
            marks: [
                {x: 62, y: 24, text: "Rosettes: small and close together, with no black spot inside."},
                {x: 14.5, y: 28, text: "Head: smaller beside its body than a jaguar's."},
                {x: 92.5, y: 55, text: "Tail: long, 51 to 101 cm (20 to 40 in)."}
            ]
        },
        {
            src: "/images/matchups/jaguar-walking-pantanal.webp",
            alt: "A male jaguar walking along a sandy river bank, seen from the side",
            width: 1200,
            height: 800,
            caption: "Jaguar: a male in the Pantanal, Brazil.",
            author: "Charles J. Sharp",
            ...CC_BY_SA_4,
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Jaguar_(Panthera_onca_palustris)_male_Three_Brothers_River_2.jpg",
            changes: "Cropped.",
            marks: [
                {x: 58, y: 23, text: "Rosettes: larger, with broken edges, often around small black spots."},
                {x: 11.5, y: 25, text: "Head: unusually large and broad, with powerful jaws."},
                {x: 89.5, y: 53, text: "Tail: shorter, 44 to 80 cm (17 to 31 in), with black rings toward the tip."}
            ]
        }
    ],
    closeUps: {
        title: "The coats up close",
        photos: [
            {
                src: "/images/matchups/leopard-rosettes-close.webp",
                alt: "Close view of a leopard's flank: rings of black around a tawny middle",
                width: 720,
                height: 480,
                caption: "Leopard: the middle of each rosette is tawny and empty.",
                author: "Charles J. Sharp",
                ...CC_BY_SA_4,
                sourceUrl: "https://commons.wikimedia.org/wiki/File:Leopard_(Panthera_pardus_pardus)_Kruger_2.jpg",
                changes: "Cropped."
            },
            {
                src: "/images/matchups/jaguar-rosettes-close.webp",
                alt: "Close view of a jaguar's back: large broken rings, several with black dots inside",
                width: 720,
                height: 481,
                caption: "Jaguar: the rosettes are bigger, and several hold black dots.",
                author: "Charles J. Sharp",
                ...CC_BY_SA_4,
                sourceUrl: "https://commons.wikimedia.org/wiki/File:Jaguar_(Panthera_onca_palustris)_male_Three_Brothers_River_2.jpg",
                changes: "Cropped."
            }
        ]
    },
    table: {
        id: "stats",
        title: "Leopard and jaguar in numbers",
        intro: "Weights and lengths cover both sexes across the whole range of each cat. Males are the larger sex.",
        columns: ["", "Leopard", "Jaguar"],
        rows: [
            {cells: ["Weight", cell("17 to 90 kg (37 to 198 lb)", CATSG_LEOPARD), cell("36 to 148 kg (79 to 326 lb)", CATSG_JAGUAR)]},
            {cells: ["Head and body length", cell("91 to 191 cm (36 to 75 in)", CATSG_LEOPARD), cell("110 to 170 cm (43 to 67 in)", CATSG_JAGUAR)]},
            {cells: ["Tail length", cell("51 to 101 cm (20 to 40 in)", CATSG_LEOPARD), cell("44 to 80 cm (17 to 31 in)", CATSG_JAGUAR)]},
            {cells: ["Shoulder height", cell("46 to 79 cm (18 to 31 in)", ZOO_LEOPARD), cell("Up to 75 cm (30 in)", ADW_JAGUAR)]},
            {cells: ["Top speed", cell("Bursts of up to 60 km/h (37 mph) are reported. We found no study that measured it.", ADW_LEOPARD, ZOO_LEOPARD), cell("We found no measured figure. It is built for power more than speed.", ADW_JAGUAR)]},
            {cells: ["Bite force at the canine teeth, estimated from a skull", cell("467 newtons, for an animal of about 43 kg", WROE_2005), cell("1,014 newtons, for an animal of about 83 kg", WROE_2005)]},
            {cells: ["Prey", cell("Mostly hoofed animals of 10 to 40 kg (22 to 88 lb), also monkeys, hares, rodents and birds", CATSG_LEOPARD), cell("Over 85 kinds, among them peccaries, capybaras, deer, caimans and turtles", CATSG_JAGUAR)]},
            {cells: ["Habitat", cell("Very varied: rainforest, savanna, mountains, dry scrub and desert", CATSG_LEOPARD), cell("Forest, swamp and wet savanna, often near water", CATSG_JAGUAR)]},
            {cells: ["Where it lives", cell("Africa and Asia", CATSG_LEOPARD), cell("The Americas, from southern Arizona to northern Argentina", CATSG_JAGUAR)]},
            {cells: ["Status on the IUCN Red List", cell("Vulnerable", CATSG_LEOPARD), cell("Near Threatened", CATSG_JAGUAR)]}
        ],
        note: "The bite figures are estimates made from skull shape, not measurements on living cats. Use them to compare the two with each other, not with figures from other methods."
    },
    meetingTitle: "Do leopards and jaguars meet in the wild?",
    meeting: [
        {
            question: "Do their ranges touch?",
            answer: "No. Leopards live in Africa and Asia, and jaguars live only in the Americas. An ocean lies between them, so they never meet in the wild.",
            sources: [CATSG_LEOPARD, CATSG_JAGUAR]
        },
        {
            question: "Has a fight ever been recorded?",
            answer: "There is no wild fight to record, because the two are never in the same place. Videos that claim to show one are not from the wild.",
            sources: [CATSG_JAGUAR, CATSG_LEOPARD]
        }
    ],
    fightTitle: "Who would win, a jaguar or a leopard?",
    fight: [
        {
            question: "Usually the jaguar",
            answer: "Nobody has tested this, so it is a comparison and not a result. The jaguar would usually win for two reasons: it is generally heavier and more stocky, and its bite is far stronger. It is the only big cat that regularly kills by piercing the skull with its canine teeth.",
            sources: [CATSG_JAGUAR]
        },
        {
            question: "How much stronger is the bite?",
            answer: "In one study of skulls the jaguar's canine bite came out at 1,014 newtons and the leopard's at 467. Allowing for body size, the jaguar still scored higher than the lion, tiger and leopard in that study.",
            sources: [WROE_2005]
        }
    ],
    changesTitle: "What would change the result",
    changes: [
        {
            question: "Size",
            answer: "Jaguar size changes with the place. Males average 57 kg (126 lb) in Honduras and 100 kg (220 lb) in the Pantanal in Brazil. A big male leopard, up to 90 kg (198 lb), could outweigh a small jaguar. A large Pantanal male would have a clear edge.",
            sources: [ADW_JAGUAR, CATSG_LEOPARD]
        },
        {
            question: "Ground",
            answer: "Near trees the leopard has a way out: it climbs very well. In water the jaguar is at home: it swims well and hunts there.",
            sources: [CATSG_LEOPARD, CATSG_JAGUAR]
        },
        {
            question: "Surprise and age",
            answer: "Both cats hunt by getting close and striking before the other animal is ready, so whichever saw the other first would start ahead. A very young or very old cat of either kind would be at a disadvantage. This is our reasoning, not an observation.",
            sources: [CATSG_LEOPARD, CATSG_JAGUAR]
        }
    ]
};

const CATSG_TIGER = {name: "IUCN Cat Specialist Group: tiger", url: "https://www.catsg.org/living-species-tiger"};
const ADW_TIGER = {name: "Animal Diversity Web: tiger", url: "https://animaldiversity.org/accounts/Panthera_tigris/"};
const SDZ_TIGER = {name: "San Diego Zoo Wildlife Alliance fact sheet: tiger", url: "https://ielc.libguides.com/sdzg/factsheets/tiger"};
const NZ_TIGER = {name: "Smithsonian's National Zoo: tiger", url: "https://nationalzoo.si.edu/animals/tiger"};

const JAGUAR_PHOTO = leopardVsJaguar.photos[1];

const tigerVsJaguar: MatchupGuide = {
    slug: "tiger-vs-jaguar",
    answer: [
        "A tiger has stripes, while a jaguar has rosettes, often with small black spots inside them.",
        "In a fight the tiger would usually win, because it is much the bigger cat and a skull study put its bite about half as strong again as the jaguar's."
    ],
    photosTitle: "How to tell a tiger from a jaguar",
    photosIntro: "The coat settles it: stripes or rosettes. The numbers on each photo match the lines under it. The two photos are not to the same scale.",
    photos: [
        {
            src: "/images/matchups/tiger-walking-ranthambore.webp",
            alt: "A female tiger walking past dry grass, seen from the side",
            width: 1200,
            height: 800,
            caption: "Tiger: a female in Ranthambore National Park, India.",
            author: "Rushil2u",
            licence: "CC BY-SA 3.0",
            licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:T-19.jpg",
            changes: "Resized.",
            marks: [
                {x: 69, y: 38, text: "Stripes: long black stripes down the body. No other cat has them."},
                {x: 20, y: 45, text: "Head: white patches and black bars around the face, and canine teeth of 7.5 to 10 cm (3 to 4 in)."},
                {x: 95, y: 50, text: "Tail: ringed and long, 90 to 110 cm (35 to 43 in)."}
            ]
        },
        {
            ...JAGUAR_PHOTO,
            marks: [
                {x: 58, y: 23, text: "Rosettes: broken rings, often around small black spots. No stripes."},
                {x: 11.5, y: 25, text: "Head: unusually large and broad for the body, with powerful jaws."},
                {x: 89.5, y: 53, text: "Tail: shorter, 44 to 80 cm (17 to 31 in)."}
            ]
        }
    ],
    table: {
        id: "stats",
        title: "Tiger and jaguar in numbers",
        intro: "Weights and lengths cover both sexes across the whole range of each cat. Males are the larger sex.",
        columns: ["", "Tiger", "Jaguar"],
        rows: [
            {cells: ["Weight", cell("75 to 325 kg (165 to 717 lb)", CATSG_TIGER), cell("36 to 148 kg (79 to 326 lb)", CATSG_JAGUAR)]},
            {cells: ["Head and body length", cell("150 to 230 cm (59 to 91 in)", CATSG_TIGER), cell("110 to 170 cm (43 to 67 in)", CATSG_JAGUAR)]},
            {cells: ["Tail length", cell("90 to 110 cm (35 to 43 in)", CATSG_TIGER), cell("44 to 80 cm (17 to 31 in)", CATSG_JAGUAR)]},
            {cells: ["Shoulder height", cell("80 to 100 cm (31 to 39 in)", SDZ_TIGER), cell("Up to 75 cm (30 in)", ADW_JAGUAR)]},
            {cells: ["Top speed", cell("We found no measured figure.", CATSG_TIGER, NZ_TIGER), cell("We found no measured figure.", CATSG_JAGUAR, ADW_JAGUAR)]},
            {cells: ["Bite force at the canine teeth, estimated from a skull", cell("1,525 newtons, for an animal of about 187 kg", WROE_2005), cell("1,014 newtons, for an animal of about 83 kg", WROE_2005)]},
            {cells: ["Prey", cell("Mostly large hoofed animals: deer, wild pigs and gaur", CATSG_TIGER), cell("Over 85 kinds, among them peccaries, capybaras, deer, caimans and turtles", CATSG_JAGUAR)]},
            {cells: ["Habitat", cell("From tropical rainforest and mangrove swamp to cold forest and grassland", NZ_TIGER, SDZ_TIGER), cell("Forest, swamp and wet savanna, often near water", CATSG_JAGUAR)]},
            {cells: ["Where it lives", cell("Asia", CATSG_TIGER), cell("The Americas, from southern Arizona to northern Argentina", CATSG_JAGUAR)]},
            {cells: ["Status on the IUCN Red List", cell("Endangered", CATSG_TIGER), cell("Near Threatened", CATSG_JAGUAR)]}
        ],
        note: "The bite figures are estimates made from skull shape, not measurements on living cats. Use them to compare the two with each other, not with figures from other methods."
    },
    meetingTitle: "Do tigers and jaguars meet in the wild?",
    meeting: [
        {
            question: "Do their ranges touch?",
            answer: "No. Tigers live in Asia and jaguars in the Americas, so they never meet in the wild.",
            sources: [CATSG_TIGER, CATSG_JAGUAR]
        },
        {
            question: "Has a fight ever been recorded?",
            answer: "There is no wild fight to record, because the two are never in the same place.",
            sources: [CATSG_TIGER, CATSG_JAGUAR]
        }
    ],
    fightTitle: "Who would win, a tiger or a jaguar?",
    fight: [
        {
            question: "Usually the tiger",
            answer: "Nobody has tested this, so it is a comparison and not a result. The tiger is the largest living cat. It is heavier, longer and taller than the jaguar, and it has massive forelimbs made for grappling with large prey.",
            sources: [CATSG_TIGER, ADW_TIGER]
        },
        {
            question: "Which has the stronger bite?",
            answer: "The tiger, in total force: 1,525 newtons against 1,014 in one study of skulls. Allowing for body size the jaguar scores higher, so it bites hard for its weight.",
            sources: [WROE_2005]
        }
    ],
    changesTitle: "What would change the result",
    changes: [
        {
            question: "Size",
            answer: "Female tigers weigh 75 to 177 kg (165 to 390 lb). Male jaguars in the Pantanal average 100 kg (220 lb). A big male jaguar could match or outweigh a small tigress.",
            sources: [SDZ_TIGER, ADW_JAGUAR]
        },
        {
            question: "Water",
            answer: "Water would not hand the fight to either. Both cats swim well.",
            sources: [NZ_TIGER, CATSG_JAGUAR]
        },
        {
            question: "Surprise and age",
            answer: "Both cats ambush their prey, so whichever saw the other first would start ahead. A very young or very old cat would be at a disadvantage. This is our reasoning, not an observation.",
            sources: [CATSG_TIGER, CATSG_JAGUAR]
        }
    ]
};

const CATSG_LION = {name: "IUCN Cat Specialist Group: lion", url: "https://www.catsg.org/living-species-lions"};
const ADW_LION = {name: "Animal Diversity Web: lion", url: "https://animaldiversity.org/accounts/Panthera_leo/"};
const SDZ_LION = {name: "San Diego Zoo Wildlife Alliance fact sheet: lion", url: "https://ielc.libguides.com/sdzg/factsheets/lions"};
const NZ_LION = {name: "Smithsonian's National Zoo: lion", url: "https://nationalzoo.si.edu/animals/lion"};
const ADW_GORILLA = {name: "Animal Diversity Web: western gorilla", url: "https://animaldiversity.org/accounts/Gorilla_gorilla/"};
const NZ_GORILLA = {name: "Smithsonian's National Zoo: western lowland gorilla", url: "https://nationalzoo.si.edu/animals/western-lowland-gorilla"};

const GORILLA_PHOTO = {
    src: "/images/matchups/gorilla-silverback-bwindi.webp",
    alt: "A silverback gorilla on all fours among green leaves, looking at the camera",
    width: 1200,
    height: 801,
    caption: "Gorilla: an adult male mountain gorilla in Bwindi Impenetrable Forest, Uganda.",
    author: "RomanoPhileas",
    ...CC_BY_SA_4,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Silverback01_Bwindi.jpg",
    changes: "Cropped."
};

const lionVsGorilla: MatchupGuide = {
    slug: "lion-vs-gorilla",
    answer: [
        "Nobody mixes them up: a lion is a hunter built to kill large animals, and a gorilla is a plant-eating ape with great arm strength.",
        "In a fight a grown male lion would usually win, because it kills large prey for a living and is often the heavier of the two."
    ],
    photosTitle: "What a lion and a gorilla bring to a fight",
    photosIntro: "Both are big males. The numbers on each photo match the lines under it. The two photos are not to the same scale.",
    photos: [
        {
            src: "/images/matchups/lion-walking-kruger.webp",
            alt: "A male lion with a dark mane walking through grass, seen from the side",
            width: 1200,
            height: 800,
            caption: "Lion: a male in Kruger National Park, South Africa.",
            author: "Bernard DUPONT",
            licence: "CC BY-SA 2.0",
            licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Lion_(Panthera_leo)_(52496614246).jpg",
            changes: "Cropped.",
            marks: [
                {x: 17.5, y: 52, text: "Teeth and jaws: made for pulling down and killing prey."},
                {x: 30, y: 42, text: "Mane: only male lions have one. It serves to attract females."},
                {x: 47, y: 73, text: "Shoulders and forepaws: very large and powerful, for tackling big prey."}
            ]
        },
        {
            ...GORILLA_PHOTO,
            marks: [
                {x: 33, y: 29, text: "Head: a big male has large canine teeth and strong jaw muscles."},
                {x: 50, y: 56, text: "Arms: longer than the legs, with a span of about 2.4 m (8 ft) in western lowland males."},
                {x: 69.5, y: 52, text: "Silver back: the mark of a grown male, who leads and defends a group."}
            ]
        }
    ],
    table: {
        id: "stats",
        title: "Lion and gorilla in numbers",
        intro: "Adult males on both sides. Gorilla figures are for the western gorilla. The photo above shows its eastern relative, the mountain gorilla.",
        columns: ["", "Male lion", "Male gorilla"],
        rows: [
            {cells: ["Weight", cell("150 to 250 kg (330 to 550 lb)", NZ_LION), cell("Averages given: 136 kg (300 lb) for western lowland males, 180 kg (397 lb) for wild western males; up to 227 kg (500 lb)", NZ_GORILLA, ADW_GORILLA)]},
            {cells: ["Length or height", cell("Head and body 172 to 250 cm (68 to 98 in)", SDZ_LION), cell("Usually about 175 cm (69 in) tall with bent knees", ADW_GORILLA)]},
            {cells: ["Shoulder height", cell("123 cm (48 in)", SDZ_LION), cell("No figure found. Gorillas are measured by standing height.", ADW_GORILLA)]},
            {cells: ["Top speed", cell("Short bursts of 45 to 60 km/h (28 to 37 mph)", SDZ_LION), cell("We found no measured figure.", NZ_GORILLA, ADW_GORILLA)]},
            {cells: ["Bite force at the canine teeth, estimated from a skull", cell("1,768 newtons, for an animal of about 295 kg", WROE_2005), cell("Not in the same study. We found no comparable figure.", WROE_2005)]},
            {cells: ["Food", cell("Mostly large hoofed animals such as zebra and wildebeest", NZ_LION), cell("Mostly plants: leaves, stems and fruit", NZ_GORILLA)]},
            {cells: ["Habitat", cell("Mainly savanna and open country, also dry forest", CATSG_LION), cell("Tropical forest", ADW_GORILLA)]},
            {cells: ["Where it lives", cell("Africa south of the Sahara, and one forest area in India", CATSG_LION), cell("The forests of equatorial Africa", ADW_GORILLA)]},
            {cells: ["Status on the IUCN Red List", cell("Vulnerable", CATSG_LION), cell("Critically Endangered (western gorilla)", NZ_GORILLA)]}
        ],
        note: "The lion bite figure is an estimate made from skull shape, not a measurement on a living cat. Bite numbers for gorillas that circulate online are not in this study, so we leave them out."
    },
    meetingTitle: "Do lions and gorillas meet in the wild?",
    meeting: [
        {
            question: "Do their ranges touch?",
            answer: "Rarely if ever. Lions are absent from the moist tropical forest around the equator, and that forest is where gorillas live.",
            sources: [NZ_LION, ADW_LION, NZ_GORILLA]
        },
        {
            question: "Has a fight ever been recorded?",
            answer: "We found no record of a wild fight between a lion and a gorilla.",
            sources: [NZ_LION, NZ_GORILLA]
        }
    ],
    fightTitle: "Who would win, a lion or a gorilla?",
    fight: [
        {
            question: "Usually the lion",
            answer: "Nobody has tested this, so it is a comparison and not a result. A lion kills large animals to eat, with jaws and forelegs built for it. A gorilla eats plants. It can charge and it fights rivals, but it is not a hunter of big animals.",
            sources: [NZ_LION, CATSG_LION, NZ_GORILLA]
        },
        {
            question: "What does the gorilla have?",
            answer: "Weight, reach and hands. A big male can weigh as much as a lion, its arms span about 2.4 m (8 ft), and large males have long canine teeth and strong jaws.",
            sources: [NZ_GORILLA, ADW_GORILLA]
        }
    ],
    changesTitle: "What would change the result",
    changes: [
        {
            question: "Size",
            answer: "The weights overlap. A very big silverback of 227 kg (500 lb) against a lion of 150 kg (330 lb) would be a much closer contest.",
            sources: [NZ_GORILLA, NZ_LION]
        },
        {
            question: "Surprise and light",
            answer: "Lions do nearly all their killing at night. A lion that attacked unseen would have a far better chance than one facing an alert gorilla head on.",
            sources: [CATSG_LION]
        },
        {
            question: "Company",
            answer: "Both live in groups. Several lions together, or a gorilla with its group around it, would not be the same contest. This is our reasoning, not an observation.",
            sources: [CATSG_LION, NZ_GORILLA]
        }
    ]
};

const ADW_ORANGUTAN = {name: "Animal Diversity Web: Bornean orangutan", url: "https://animaldiversity.org/accounts/Pongo_pygmaeus/"};
const NZ_ORANGUTAN = {name: "Smithsonian's National Zoo: orangutan", url: "https://nationalzoo.si.edu/animals/orangutan"};
const SDZ_ORANGUTAN = {name: "San Diego Zoo Wildlife Alliance fact sheet: orangutan", url: "https://ielc.libguides.com/sdzg/factsheets/orangutans"};
const DORTMUND_ORANGUTANS = {name: "Study of orangutan conflicts at Dortmund Zoo, with a review of wild behaviour", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6074800/"};

const gorillaVsOrangutan: MatchupGuide = {
    slug: "gorilla-vs-orangutan",
    answer: [
        "A gorilla is black and lives mostly on the ground, while an orangutan is orange-red and lives mostly in the trees.",
        "In a fight on the ground the gorilla would usually win, because a wild adult male weighs roughly one and a half to two times as much as a male orangutan."
    ],
    photosTitle: "What a gorilla and an orangutan bring to a fight",
    photosIntro: "Both photos show adult males. The numbers on each photo match the lines under it. The two photos are not to the same scale.",
    photos: [
        {
            ...GORILLA_PHOTO,
            marks: [
                {x: 33, y: 29, text: "Head: a big male has large canine teeth and strong jaw muscles."},
                {x: 50, y: 56, text: "Arms: longer than the legs, with a span of about 2.4 m (8 ft) in western lowland males."},
                {x: 69.5, y: 52, text: "Silver back: the mark of a grown male, who leads and defends a group."}
            ]
        },
        {
            src: "/images/matchups/orangutan-male-borneo.webp",
            alt: "A male Bornean orangutan with wide dark cheek pads and a red beard, one arm raised",
            width: 1200,
            height: 800,
            caption: "Orangutan: an adult male Bornean orangutan with full cheek pads, in a zoo.",
            author: "Eric Kilby",
            licence: "CC BY-SA 2.0",
            licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Male_Bornean_Orangutan_-_Big_Cheeks.jpg",
            changes: "Resized.",
            marks: [
                {x: 36, y: 38, text: "Cheek pads: many adult males grow them. They help the long call carry."},
                {x: 58, y: 87, text: "Throat sac: very large in adult males, it adds resonance to the call."},
                {x: 85, y: 30, text: "Arms: much longer than the legs, made for moving through trees."}
            ]
        }
    ],
    table: {
        id: "stats",
        title: "Gorilla and orangutan in numbers",
        intro: "Adult males on both sides. Gorilla figures are for the western gorilla. The photo above shows its eastern relative, the mountain gorilla.",
        columns: ["", "Male gorilla", "Male orangutan"],
        rows: [
            {cells: ["Weight", cell("Averages given: 136 kg (300 lb) for western lowland males, 180 kg (397 lb) for wild western males", NZ_GORILLA, ADW_GORILLA), cell("77 to 100 kg (170 to 220 lb) in the wild; Bornean males average 87 kg (192 lb)", NZ_ORANGUTAN, ADW_ORANGUTAN)]},
            {cells: ["Standing height", cell("Usually about 175 cm (69 in) with bent knees", ADW_GORILLA), cell("About 137 cm (54 in)", SDZ_ORANGUTAN)]},
            {cells: ["Arms", cell("Longer than the legs; span about 2.4 m (8 ft)", NZ_GORILLA), cell("Much longer than the legs; span about 2.1 m (7 ft)", NZ_ORANGUTAN, SDZ_ORANGUTAN)]},
            {cells: ["Top speed", cell("We found no measured figure.", NZ_GORILLA, ADW_GORILLA), cell("We found no measured figure.", NZ_ORANGUTAN, ADW_ORANGUTAN)]},
            {cells: ["Bite force", cell("We found no measured figure.", ADW_GORILLA), cell("We found no measured figure.", ADW_ORANGUTAN)]},
            {cells: ["Food", cell("Mostly plants: leaves, stems and fruit", NZ_GORILLA), cell("Mainly fruit, also insects and flowers", NZ_ORANGUTAN)]},
            {cells: ["Habitat", cell("Tropical forest, mostly on the ground", ADW_GORILLA, NZ_GORILLA), cell("Rainforest and peat swamp, mostly in trees", NZ_ORANGUTAN, ADW_ORANGUTAN)]},
            {cells: ["Where it lives", cell("The forests of equatorial Africa", ADW_GORILLA), cell("Sumatra and Borneo", NZ_ORANGUTAN)]},
            {cells: ["Status on the IUCN Red List", cell("Critically Endangered (western gorilla)", NZ_GORILLA), cell("Critically Endangered (all three species)", NZ_ORANGUTAN)]}
        ]
    },
    meetingTitle: "Do gorillas and orangutans meet in the wild?",
    meeting: [
        {
            question: "Do their ranges touch?",
            answer: "No. Gorillas live in Africa, and orangutans live only on Sumatra and Borneo, so they never meet in the wild.",
            sources: [ADW_GORILLA, NZ_ORANGUTAN]
        },
        {
            question: "Do the males fight their own kind?",
            answer: "Yes. Male gorillas fight over females. Orangutan males with cheek pads rarely meet, but when they do the meeting is hostile and often ends in injury, sometimes death.",
            sources: [NZ_GORILLA, DORTMUND_ORANGUTANS]
        }
    ],
    fightTitle: "Who would win, a gorilla or an orangutan?",
    fight: [
        {
            question: "On the ground, usually the gorilla",
            answer: "Nobody has tested this, so it is a comparison and not a result. The gorilla is far heavier and at home on the ground. Orangutans on the ground walk on all fours, on their fists or palms.",
            sources: [NZ_GORILLA, ADW_GORILLA, NZ_ORANGUTAN]
        },
        {
            question: "Which is stronger?",
            answer: "The gorilla, in total, because it has much more body. We found no controlled strength test of either ape, so any claim that one is so many times stronger than a person is not something we can check.",
            sources: [ADW_GORILLA, ADW_ORANGUTAN]
        }
    ],
    changesTitle: "What would change the result",
    changes: [
        {
            question: "Trees",
            answer: "In the canopy the orangutan would have the advantage. It moves carefully through large trees, spreading its weight between branches, with hands and feet made to grip.",
            sources: [NZ_ORANGUTAN, ADW_ORANGUTAN]
        },
        {
            question: "Size and age",
            answer: "A young or old gorilla would give up much of its advantage. So would a female: females of both apes are far smaller than males.",
            sources: [ADW_GORILLA, ADW_ORANGUTAN]
        },
        {
            question: "Would they even fight?",
            answer: "Gorillas are described as peaceful unless provoked, and orangutans as living largely alone. A warning and a retreat is likelier than a fight. This is our reasoning, not an observation.",
            sources: [NZ_GORILLA, NZ_ORANGUTAN]
        }
    ]
};

const CATSG_CHEETAH = {name: "IUCN Cat Specialist Group: cheetah", url: "https://www.catsg.org/living-species-cheetah"};
const ADW_CHEETAH = {name: "Animal Diversity Web: cheetah", url: "https://animaldiversity.org/accounts/Acinonyx_jubatus/"};
const NZ_CHEETAH = {name: "Smithsonian's National Zoo: cheetah", url: "https://nationalzoo.si.edu/animals/cheetah"};
const WILSON_2013 = {name: "Wilson and others 2013, Nature: collar measurements of wild cheetahs", url: "https://pubmed.ncbi.nlm.nih.gov/23765495/"};
const TRIBUNE_KUNO = {name: "The Tribune, 27 November 2023: a tiger in Kuno National Park", url: "https://www.tribuneindia.com/news/madhya-pradesh/tiger-from-rajasthan-enters-mps-kuno-national-park-no-threat-to-cheetahs-says-official-566190/"};

const tigerVsCheetah: MatchupGuide = {
    slug: "tiger-vs-cheetah-speed",
    answer: [
        "A tiger has stripes and is far bigger, while a cheetah has round black spots, a black line from each eye to the mouth and a much slimmer body.",
        "The cheetah is much faster, but in a fight the tiger would usually win, because it is several times heavier and the cheetah has small teeth."
    ],
    photosTitle: "How to tell a tiger from a cheetah",
    photosIntro: "Stripes or spots settles it. The numbers on each photo match the lines under it. The two photos are not to the same scale.",
    photos: [
        {
            ...tigerVsJaguar.photos[0],
            marks: [
                {x: 69, y: 38, text: "Stripes: long black stripes down the body. No other cat has them."},
                {x: 20, y: 45, text: "Head: large, with canine teeth of 7.5 to 10 cm (3 to 4 in)."},
                {x: 50, y: 62, text: "Build: broad shoulders and massive forelegs, made for grappling."}
            ]
        },
        {
            src: "/images/matchups/cheetah-walking.webp",
            alt: "A cheetah walking over grass, seen from the side, its face turned to the camera",
            width: 1200,
            height: 800,
            caption: "Cheetah, walking on grass.",
            author: "Joselodos",
            licence: "CC0",
            licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
            sourceUrl: "https://commons.wikimedia.org/wiki/File:Cheetah_walking_and_looking_at_the_camera.jpg",
            changes: "Cropped.",
            marks: [
                {x: 43, y: 36, text: "Spots: solid round black spots, not stripes."},
                {x: 87, y: 31, text: "Tear lines: a heavy black line from the inner corner of each eye to the mouth."},
                {x: 74, y: 68, text: "Build: a slim body on long legs, made for speed."}
            ]
        }
    ],
    closeUps: {
        title: "The faces up close",
        photos: [
            {
                src: "/images/matchups/tiger-face-close.webp",
                alt: "Close view of a tiger's head from the side, with white patches and black bars",
                width: 720,
                height: 480,
                caption: "Tiger: black bars and white patches, and no tear line.",
                author: "Rushil2u",
                licence: "CC BY-SA 3.0",
                licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
                sourceUrl: "https://commons.wikimedia.org/wiki/File:T-19.jpg",
                changes: "Cropped."
            },
            {
                src: "/images/matchups/cheetah-face-close.webp",
                alt: "Close view of a cheetah's face with a black line running from each eye to the mouth",
                width: 720,
                height: 480,
                caption: "Cheetah: the black tear line runs from the eye to the mouth.",
                author: "Joselodos",
                licence: "CC0",
                licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
                sourceUrl: "https://commons.wikimedia.org/wiki/File:Cheetah_walking_and_looking_at_the_camera.jpg",
                changes: "Cropped."
            }
        ]
    },
    table: {
        id: "stats",
        title: "Tiger and cheetah in numbers",
        intro: "Weights and lengths cover both sexes across the whole range of each cat. Males are the larger sex.",
        columns: ["", "Tiger", "Cheetah"],
        rows: [
            {cells: ["Weight", cell("75 to 325 kg (165 to 717 lb)", CATSG_TIGER), cell("23 to 65 kg (51 to 143 lb)", CATSG_CHEETAH)]},
            {cells: ["Head and body length", cell("150 to 230 cm (59 to 91 in)", CATSG_TIGER), cell("113 to 140 cm (44 to 55 in)", CATSG_CHEETAH)]},
            {cells: ["Tail length", cell("90 to 110 cm (35 to 43 in)", CATSG_TIGER), cell("60 to 84 cm (24 to 33 in)", CATSG_CHEETAH)]},
            {cells: ["Shoulder height", cell("80 to 100 cm (31 to 39 in)", SDZ_TIGER), cell("67 to 94 cm (26 to 37 in)", ADW_CHEETAH)]},
            {cells: ["Top speed", cell("We found no measured figure.", CATSG_TIGER, NZ_TIGER), cell("93 km/h (58 mph) was the fastest of 367 measured runs by five wild cheetahs. Up to 103 km/h (64 mph) is also cited.", WILSON_2013, CATSG_CHEETAH)]},
            {cells: ["Bite force at the canine teeth, estimated from a skull", cell("1,525 newtons, for an animal of about 187 kg", WROE_2005), cell("472 newtons, for an animal of about 30 kg", WROE_2005)]},
            {cells: ["Prey", cell("Mostly large hoofed animals: deer, wild pigs and gaur", CATSG_TIGER), cell("Mostly animals of 10 to 56 kg (22 to 123 lb), such as gazelles and impalas", CATSG_CHEETAH)]},
            {cells: ["Habitat", cell("From tropical rainforest and mangrove swamp to cold forest and grassland", NZ_TIGER, SDZ_TIGER), cell("Open grassland and savanna, also dry forest and semi-desert", CATSG_CHEETAH)]},
            {cells: ["Where it lives", cell("Asia", CATSG_TIGER), cell("Mainly Africa, with a very small population in Iran", CATSG_CHEETAH)]},
            {cells: ["Status on the IUCN Red List", cell("Endangered", CATSG_TIGER), cell("Vulnerable", CATSG_CHEETAH)]}
        ],
        note: "The bite figures are estimates made from skull shape, not measurements on living cats. Use them to compare the two with each other, not with figures from other methods."
    },
    meetingTitle: "Do tigers and cheetahs meet in the wild?",
    meeting: [
        {
            question: "Hardly ever",
            answer: "Tigers live in Asia and most cheetahs in Africa. India is the exception to watch: African cheetahs have been brought to Kuno National Park there, and in November 2023 park officials reported that a wild tiger had walked into the park. They said the cheetahs were in enclosures.",
            sources: [CATSG_TIGER, CATSG_CHEETAH, TRIBUNE_KUNO]
        },
        {
            question: "Has a fight ever been recorded?",
            answer: "We found no record of a fight between a wild tiger and a cheetah.",
            sources: [TRIBUNE_KUNO]
        }
    ],
    fightTitle: "Who would win, a tiger or a cheetah?",
    fight: [
        {
            question: "Usually the tiger",
            answer: "Nobody has tested this, so it is a comparison and not a result. A tiger is several times heavier and bites far harder. A cheetah's teeth are small, its fighting ability is limited, and faced with a larger cat it tends to run rather than fight.",
            sources: [CATSG_TIGER, WROE_2005, NZ_CHEETAH]
        },
        {
            question: "And who is faster?",
            answer: "The cheetah, by a long way. It is the fastest land mammal. We found no measured top speed for a tiger, so we give no number for the gap.",
            sources: [NZ_CHEETAH, WILSON_2013]
        }
    ],
    changesTitle: "What would change the result",
    changes: [
        {
            question: "Room to run",
            answer: "With open ground and warning, the cheetah would most likely just leave.",
            sources: [NZ_CHEETAH]
        },
        {
            question: "Cover and surprise",
            answer: "A tiger ambushes its prey. A cheetah surprised at close range in thick cover would have much less chance to get away. This is our reasoning, not an observation.",
            sources: [CATSG_TIGER, CATSG_CHEETAH]
        },
        {
            question: "Numbers",
            answer: "Some male cheetahs live in small groups. Even so, a group of cheetahs is built for speed and not for fighting a much larger cat.",
            sources: [CATSG_CHEETAH, NZ_CHEETAH]
        }
    ]
};

export const MATCHUP_GUIDES: readonly MatchupGuide[] = [leopardVsJaguar, tigerVsJaguar, lionVsGorilla, gorillaVsOrangutan, tigerVsCheetah];

/** Articles with readers that show a matchup's guide above their own text: article slug to matchup slug. */
const ARTICLE_GUIDES: Readonly<Record<string, string>> = {"tiger-vs-cheetah": "tiger-vs-cheetah-speed"};

/**
 * What such an article said before it had a guide, and the guide now says with measured figures. The page leaves these
 * parts out and answers its own questions as the guide does, so that it says one thing; the rest of the article stays.
 */
const TOLD_BY_THE_GUIDE: Readonly<Record<string, {description: string; updatedAt: string; sections: readonly string[]; faq: NonNullable<BlogPost["faq"]>}>> = {
    "tiger-vs-cheetah": {
        description: "A tiger is several times heavier and would usually win. The cheetah is far faster: 93 km/h (58 mph) measured. Compare size, speed, bite and range.",
        updatedAt: "2026-12-29",
        sections: ["Quick Answer: Tiger or Cheetah?", "Tiger vs Cheetah Compared", "Who Would Win in a Fight?"],
        faq: [
            {question: "Who would win, a tiger or a cheetah?", answer: "Usually the tiger. It is several times heavier and bites far harder, while a cheetah tends to run rather than fight."},
            {question: "Is a tiger faster than a cheetah?", answer: "No. The fastest of 367 measured runs by five wild cheetahs was 93 km/h (58 mph). We found no measured top speed for a tiger."},
            {question: "Do tigers and cheetahs live in the same place?", answer: "Hardly ever. Tigers live in Asia and most cheetahs in Africa. African cheetahs have been brought to Kuno National Park in India, and in November 2023 park officials reported that a wild tiger had walked into the park."}
        ]
    }
};

/** The article as it stands under its guide; any other article comes back as it is. */
export function articleUnderGuide<Post extends BlogPost | undefined>(post: Post): Post {
    const told = post && getArticleMatchupGuide(post.slug) ? TOLD_BY_THE_GUIDE[post.slug] : undefined;
    if (!post || !told) return post;
    const {description, faq} = told, stays = (title: string) => !told.sections.includes(title);
    return {
        ...post, description, updatedAt: changedUnderGuide(post.slug, post.updatedAt), faq,
        sections: post.sections.filter((part) => stays(part.title)),
        ...(post.tableOfContents ? {tableOfContents: post.tableOfContents.filter(stays)} : {})
    };
}

/** The day an article last changed: its own, or the day its guide came if that is later. */
export function changedUnderGuide<Day extends string | null | undefined>(articleSlug: string, changed: Day): Day | string {
    const guided = TOLD_BY_THE_GUIDE[articleSlug]?.updatedAt;
    return guided && !(changed && changed > guided) ? guided : changed;
}

export function getArticleMatchupGuide(articleSlug: string): MatchupGuide | undefined {
    const matchup = ARTICLE_GUIDES[articleSlug];
    return matchup ? getMatchupGuide(matchup) : undefined;
}

export function getMatchupGuide(slug: string): MatchupGuide | undefined {
    return MATCHUP_GUIDES.find((guide) => guide.slug === slug);
}
