import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const mech99 = {name: "Mech 1999, Canadian Journal of Zoology", url: "https://pubs.usgs.gov/publication/1001725"};
const npsLife = {name: "U.S. National Park Service, the life of a wolf", url: "https://www.nps.gov/articles/life-of-a-wolf.htm"};
const npsHunting = {name: "Yellowstone National Park, the limits of wolf hunting", url: "https://www.nps.gov/yell/learn/ys-24-1-understanding-the-limits-to-wolf-hunting-ability.htm"};
const npsTerritory = {name: "Yellowstone National Park, fights between packs", url: "https://home.nps.gov/yell/learn/ys-24-1-territoriality-and-inter-pack-aggression-in-gray-wolves-shaping-a-social-carnivores-life-history.htm"};
const arctic = {name: "Mech and Cluff 2011, PLOS ONE", url: "https://pubmed.ncbi.nlm.nih.gov/21991308/"};
const howling = {name: "Mazzini and others 2013, Current Biology", url: "https://pubmed.ncbi.nlm.nih.gov/23973297/"};
const zoo = {name: "Smithsonian's National Zoo, questions about wolves", url: "https://nationalzoo.si.edu/node/10397"};
const secretHistory = {name: "The Secret History of the Mongols, Chinese text, part 1", url: "https://zh.wikisource.org/wiki/%E5%85%83%E6%9C%9D%E7%A5%95%E5%8F%B2/%E5%8D%B701"};
const livy = {name: "Livy, History of Rome, book 1, Project Gutenberg", url: "https://www.gutenberg.org/cache/epub/19725/pg19725.txt"};
const edda = {name: "Snorri Sturluson, The Younger Edda, translated by R. B. Anderson", url: "https://www.gutenberg.org/cache/epub/18947/pg18947.txt"};
const kjv = {name: "King James Version of the Bible, Project Gutenberg", url: "https://www.gutenberg.org/cache/epub/10/pg10.txt"};
const badRiver = {name: "Bad River Band, Ma'iingan Relationship Plan 2019", url: "https://www.badriver-nsn.gov/wp-content/uploads/2020/01/NRD_MaiinganPlan_2019.pdf"};
const shimek = {name: "Robert Shimek, The Wolf is my Brother (Bad River Band)", url: "https://www.badriver-nsn.gov/wp-content/uploads/2020/09/NRD_Wildlife_Maiingan_Anishinaabe.pdf"};

export const wolf: LessonBreakdown = {
    slug: "wolf",
    name: "wolf",
    oneThing: "staying power",
    about: "The wolf is about staying power that comes from a family. It keeps covering ground, keeps trying after hunts that fail, and sends its grown young out to start again.",
    species: "Everything here is about one species, the gray wolf, Canis lupus. Much of the fieldwork comes from Yellowstone in the United States and from Arctic Canada, so wolves elsewhere may differ.",
    features: [
        {
            feature: "A pack is a family",
            does: "A wild pack is typically two parents and their young, with the parents guiding what the group does. The old idea of a constant fight to be “alpha” came mostly from unrelated wolves in captivity.",
            suggests: "The group holds because it is raising someone, not because someone is winning.",
            sources: [mech99]
        },
        {
            feature: "Pups raised by the pack",
            does: "Pups live on their mother's milk for about the first month. Then other pack members bring up swallowed meat for them.",
            suggests: "The next generation is everybody's job.",
            sources: [npsLife]
        },
        {
            feature: "Long days on the move",
            does: "Wolves may travel as far as 48 km (30 miles) in a day, usually at a trot of about 8 km/h (5 mph).",
            suggests: "A steady pace beats a burst.",
            sources: [npsLife]
        },
        {
            feature: "Carrying on in the dark",
            does: "A collared wolf on Ellesmere Island covered at least 5,979 km (3,715 miles) in about nine months. Four months without sunlight hardly changed how far it moved.",
            suggests: "A bad season is not a reason to stop.",
            sources: [arctic]
        },
        {
            feature: "Not a perfect hunter",
            does: "A wolf has no claws that pull in and its long snout weakens its bite. Its hunts often fail, and it mostly kills prey that is young, old or weakened.",
            suggests: "It gets there by trying again, not by being flawless.",
            sources: [npsHunting]
        },
        {
            feature: "Help counts, up to a point",
            does: "In Yellowstone, four wolves did better than fewer when hunting elk, but more than four made no clear difference. For bison, which are harder, gains went on to about 13.",
            suggests: "The size of the team should fit the size of the job.",
            sources: [npsHunting]
        },
        {
            feature: "Howls for particular companions",
            does: "Howls gather a pack and warn off others. In captive wolves, how close two animals were predicted howling after one was led away better than stress did.",
            suggests: "Keep calling the ones who matter.",
            sources: [zoo, howling]
        },
        {
            feature: "Borders without a fight",
            does: "Scent marks and howls tell neighbouring packs where a pack is. When these fail and packs meet, the fight is almost always fierce.",
            suggests: "A clear signal is cheaper than a clash.",
            sources: [npsTerritory]
        },
        {
            feature: "Old wolves matter",
            does: "In fights between Yellowstone packs, a pack with one more old wolf than its rival had far better odds of winning, though old wolves hunt less.",
            suggests: "Those who have seen it before are part of the strength.",
            sources: [npsTerritory]
        },
        {
            feature: "Standing by a packmate",
            does: "Researchers saw seven cases of a wolf stepping in while a packmate was attacked by another pack. In four, the wolf under attack got away.",
            suggests: "Staying can cost something, and some do it anyway.",
            sources: [npsTerritory]
        },
        {
            feature: "Leaving to start again",
            does: "A young wolf often leaves at one or two years old. Some have travelled as far as 800 km (500 miles), and a pair that holds ground with enough food can start a new pack.",
            suggests: "Staying power can mean beginning somewhere else.",
            sources: [npsLife]
        },
        {
            feature: "Rivals are the chief natural danger",
            does: "In Yellowstone, being killed by another pack was by far the most common natural cause of death among collared wolves.",
            suggests: "Holding your ground has a price.",
            sources: [npsTerritory]
        }
    ],
    beliefs: [
        {
            people: "Mongols, in The Secret History",
            place: "Mongolia",
            period: "13th century chronicle",
            belief: "The first ancestor of Genghis Khan's line was a blue-grey wolf, born by heaven's will, whose mate was a pale deer.",
            sources: [secretHistory]
        },
        {
            people: "Romans, as told by the historian Livy",
            place: "Rome",
            period: "Written in the time of the emperor Augustus",
            belief: "A she-wolf heard the abandoned twins Romulus and Remus crying and nursed them. Livy also reports that some thought the story began with a woman nicknamed Lupa.",
            sources: [livy]
        },
        {
            people: "Norse tradition, as written by Snorri Sturluson",
            place: "Iceland",
            period: "Early 13th century",
            belief: "The god Odin feeds the food from his table to his two wolves. At the end of the world another wolf, Fenrir, swallows him.",
            sources: [edda]
        },
        {
            people: "Christians, in the Gospel of Matthew",
            place: "The New Testament",
            period: "Ancient; still scripture today",
            belief: "False prophets come in sheep's clothing but inwardly are “ravening wolves” (Matthew 7:15).",
            sources: [kjv]
        },
        {
            people: "Ojibwe (Anishinaabe) people",
            place: "Great Lakes region, North America",
            period: "Today (Bad River plan, 2019)",
            belief: "Ma'iingan, the wolf, is a brother who walked the earth with the first man. What happens to one will happen to the other.",
            sources: [badRiver, shimek]
        },
        {
            people: "Cattle ranchers",
            place: "Western United States",
            period: "From the settlement of the West",
            belief: "Wolves were a threat to their living. Hunting and poisoning brought the animal close to extinction there.",
            sources: [zoo]
        }
    ],
    agreement: [
        {
            text: "The Ojibwe brother and the Mongol ancestor see the wolf as kin. Field science agrees on one thing only: wolves live as families. It cannot test whether people and wolves share a fate or a forefather.",
            sources: [mech99, shimek]
        },
        {
            text: "The ravening wolf is half true. Wolves do kill animals far larger than themselves. But Yellowstone's researchers say the idea of an unstoppable killing machine is wrong: their bodies limit what they can do.",
            sources: [npsHunting]
        },
        {
            text: "Two popular pictures do not hold. A wild pack is usually a family, not a ladder of fighters under an “alpha”. And howling is not aimed at the moon; it calls the pack and warns off others.",
            sources: [mech99, zoo]
        },
        {
            text: "The belief that wolves must be cleared away did real damage to the wolf. None of these beliefs speaks of staying power. That reading is our own."
        }
    ],
    life: {
        tooLittle: "You join for the exciting hunt and drift off after the first miss.",
        balanced: "You keep showing up for your people, share the work, try again after a failure, and know when it is time to strike out.",
        tooMuch: "You defend your own group against everyone else and mistake never stopping for loyalty.",
        question: "Who are you still willing to walk the long way with, and who is carrying you?"
    },
    article: {
        slug: "wolf-symbolism",
        summary: "A she-wolf feeds the founders of Rome, a wolf swallows a Norse god, and Ojibwe people call the wolf a brother. Field studies support the family and not the picture of a flawless killer.",
        linkText: "What people have believed about the wolf, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
