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

export const MATCHUP_GUIDES: readonly MatchupGuide[] = [leopardVsJaguar];

export function getMatchupGuide(slug: string): MatchupGuide | undefined {
    return MATCHUP_GUIDES.find((guide) => guide.slug === slug);
}
