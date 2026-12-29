import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const begg = {
    diet: {name: "Begg and others 2003, Journal of Zoology", url: "https://www.honeybadger.com/pdfs/diet.pdf"},
    life: {name: "Begg and others 2005, Journal of Zoology", url: "https://honeybadger.com/pdfs/life-history.pdf"},
    faq: {name: "The Honey Badger research project, questions", url: "https://www.honeybadger.com/faq.html"},
    associations: {name: "The Honey Badger research project, followers", url: "https://www.honeybadger.com/associations.html"}
};
const zooBody = {name: "San Diego Zoo Wildlife Alliance, body", url: "https://ielc.libguides.com/sdzg/factsheets/ratel/characteristics"};
const zooStory = {name: "San Diego Zoo Wildlife Alliance, history and myths", url: "https://ielc.libguides.com/sdzg/factsheets/ratel/taxonomy"};
const zooBehaviour = {name: "San Diego Zoo Wildlife Alliance, behaviour", url: "https://ielc.libguides.com/sdzg/factsheets/ratel/behavior"};
const honeyguide = {name: "Van der Wal and others 2023, Journal of Zoology", url: "https://ueaeprints.uea.ac.uk/97629/1/vanderWal_etal_2023_JZoology.pdf"};
const sparrman = {name: "Anders Sparrman, A Voyage to the Cape of Good Hope, 1785, volume 2", url: "https://archive.org/details/bim_eighteenth-century_a-voyage-to-the-cape-of-_sparrman-anders_1785_2"};
const basra = {name: "BBC News, 12 July 2007", url: "https://news.bbc.co.uk/2/hi/middle_east/6295138.stm"};

export const honeyBadger: LessonBreakdown = {
    slug: "honey-badger",
    name: "honey badger",
    oneThing: "grit",
    about: "The honey badger is about grit: staying at a job while being bitten, stung or grabbed. It can be hurt, but its body often keeps the price low enough for it to carry on.",
    species: "Everything here is about one species, Mellivora capensis, also called the ratel. Much of the fieldwork was done in the southern Kalahari, so badgers elsewhere may differ.",
    features: [
        {
            feature: "Loose, tough skin",
            does: "When something grabs it, it can turn inside its own skin and bite back.",
            suggests: "Being grabbed does not end the matter.",
            sources: [zooBody]
        },
        {
            feature: "Some resistance to snake venom",
            does: "A change in the muscle receptor that cobra-type venom attacks makes it harder for that venom to take hold. It is resistance, not immunity.",
            suggests: "Some of what would stop others stops it less.",
            sources: [{name: "Drabeck and others 2015, Toxicon", url: "https://pubmed.ncbi.nlm.nih.gov/25796346/"}, zooStory]
        },
        {
            feature: "Venomous snakes on the menu",
            does: "In the southern Kalahari, puff adders and Cape cobras were each more than a tenth of what it ate by weight, as was the harmless mole snake.",
            suggests: "Some of its meals can fight back.",
            sources: [begg.diet]
        },
        {
            feature: "Digging for almost everything",
            does: "Most of what it caught there came out of the ground: 85% of prey items for females and 80% for males were taken by digging.",
            suggests: "The food is there, but it takes work to reach.",
            sources: [begg.diet]
        },
        {
            feature: "Shutting the back door",
            does: "Hunting gerbils with many exits, it closed escape holes with its front paws, then dug at two or three others in turn.",
            suggests: "It works out the problem as well as pushing at it.",
            sources: [begg.diet]
        },
        {
            feature: "Out again after a good day",
            does: "The studied badgers looked for food every day, even when the day before had gone well.",
            suggests: "The work is a habit, not an emergency.",
            sources: [begg.diet]
        },
        {
            feature: "A menu that changes with the season",
            does: "When one kind of food runs short it turns to others, and it ate about as much for its body weight in every season.",
            suggests: "Keeping going can mean changing the target.",
            sources: [begg.diet]
        },
        {
            feature: "Back to the bees",
            does: "Two of the studied badgers went into 13 bee hives over 37 visits. On 61% of the visits the bees drove them off.",
            suggests: "Losing once did not end the attempt.",
            sources: [begg.diet]
        },
        {
            feature: "Not proof against everything",
            does: "Lions and leopards have killed honey badgers, and bees have stung some to death.",
            suggests: "Grit has a price, and sometimes it is too high.",
            sources: [begg.faq, zooStory]
        },
        {
            feature: "A warning when cornered",
            does: "Badly threatened, it gives a loud rattling roar and can release a strong smell.",
            suggests: "It says no loudly before it has to fight.",
            sources: [zooBehaviour, begg.faq]
        },
        {
            feature: "A long apprenticeship",
            does: "A mother raises one cub alone. It stays 12 to 16 months or more, and for the first 10 to 12 depends on her for food while it learns to climb, dig and hunt.",
            suggests: "Toughness is partly learned, slowly.",
            sources: [begg.life]
        },
        {
            feature: "Followers",
            does: "Pale chanting goshawks trail it and catch what its digging flushes out. As many as six have been seen behind one badger.",
            suggests: "Someone who keeps digging turns things up for others too.",
            sources: [begg.associations]
        }
    ],
    beliefs: [
        {
            people: "Khoikhoi people and Dutch colonial farmers, as told to the Swedish naturalist Anders Sparrman",
            place: "The Cape, southern Africa",
            period: "1770s",
            belief: "It is almost impossible to kill and can turn inside its loose skin to bite. It follows the honeyguide, a bird, to bees' nests.",
            sources: [sparrman]
        },
        {
            people: "People of northern India, as recorded by the naturalist T. C. Jerdon",
            place: "Northern India",
            period: "Published 1874",
            belief: "It digs up the dead. It was popularly known as the grave-digger.",
            sources: [{name: "T. C. Jerdon, The Mammals of India, 1874", url: "https://archive.org/details/mammalsofindiana00jerdrich"}]
        },
        {
            people: "Somali people, as recorded by R. E. Drake-Brockman",
            place: "Somaliland, the Horn of Africa",
            period: "Published 1910",
            belief: "A man it bites is left impotent, so people were very afraid to tackle it.",
            sources: [{name: "R. E. Drake-Brockman, The Mammals of Somaliland, 1910", url: "https://archive.org/details/mammalsofsomalil00drakrich"}]
        },
        {
            people: "Hadzabe and Maasai honey hunters, among others",
            place: "Tanzania",
            period: "Today (interviews published 2023)",
            belief: "The honey badger and the greater honeyguide work together: the bird leads, the badger breaks open the nest. Many say they have seen it.",
            sources: [honeyguide]
        },
        {
            people: "Residents of Basra",
            place: "Iraq",
            period: "2007",
            belief: "A rumour held that British troops had released strange man-eating beasts into the city. Several that farmers killed were identified as honey badgers.",
            sources: [basra]
        },
        {
            people: "Internet audiences",
            place: "Online, in English",
            period: "From 2011",
            belief: "The honey badger 'doesn't care' what comes at it. The line spread from a comic video made with borrowed film.",
            sources: [zooStory]
        }
    ],
    notFound: "We found no ancient religious text or artwork about the honey badger that we could check, so none is listed here.",
    agreement: [
        {
            text: "The oldest account here and modern zoology agree about the skin. In the 1770s Sparrman was told that the animal can turn inside its skin and bite whoever holds it, and a zoo's fact sheet says the same today.",
            sources: [sparrman, zooBody]
        },
        {
            text: "They part on how unbeatable it is. 'Almost impossible to kill' and 'doesn't care' both go too far. Lions and leopards kill honey badgers, bees have stung some to death, and in one set of observations the bees won more often than not.",
            sources: [begg.faq, begg.diet]
        },
        {
            text: "The honeyguide story is still open. A well-known film scene of it was staged with a tame badger, and many honey hunters elsewhere doubt it. Yet many Hadzabe and Maasai in Tanzania say they have watched it happen. The researchers who interviewed them concluded that it probably does occur, but only in some places, or is very hard to see, and that much is still unsure.",
            sources: [honeyguide]
        },
        {
            text: "We found nothing that supports the idea about its bite, or the rumour in Basra. Honey badgers are native to Iraq, and a veterinary college official there suggested that flooded marshes had pushed them toward the city. We also found no study showing that they dig up the dead, though they do dig for much of their food.",
            sources: [basra, begg.diet]
        }
    ],
    life: {
        tooLittle: "One sharp remark or one bad afternoon, and you drop the thing you came to do.",
        balanced: "You feel the sting and keep your hands on the job. You also notice when the bees have won for today, and come back better prepared.",
        tooMuch: "You treat every warning as noise, stay in fights that cost more than the prize, and call it strength.",
        question: "What did you give up because it stung, and was the sting big enough to stop you?"
    },
    article: {
        slug: "honey-badger-symbolism",
        summary: "At the Cape in the 1770s the honey badger was said to be almost impossible to kill, in northern India it was called the grave-digger, and some honey hunters in Tanzania still say it works with a bird. The science backs some of this and not the rest.",
        linkText: "What people have believed about the honey badger, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
