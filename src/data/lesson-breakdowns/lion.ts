import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const zoo = {name: "Smithsonian's National Zoo, lion", url: "https://nationalzoo.si.edu/animals/lion"};
const sdzoo = {name: "San Diego Zoo Wildlife Alliance, lion behaviour", url: "https://ielc.libguides.com/sdzg/factsheets/lions/behavior"};
const sutta = {name: "Sīha Sutta (AN 4:33), translated by Thanissaro Bhikkhu", url: "https://www.dhammatalks.org/suttas/AN/AN4_33.html"};
const bestiary = {name: "The Aberdeen Bestiary, folio 7v, University of Aberdeen", url: "https://www.abdn.ac.uk/bestiary/ms24/f7v"};
const bestiaryLions = {name: "The Aberdeen Bestiary, folio 7r, University of Aberdeen", url: "https://www.abdn.ac.uk/bestiary/ms24/f7r"};
const maasai = {name: "Hazzah and others 2017, PLOS ONE", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5279730/"};

export const lion: LessonBreakdown = {
    slug: "lion",
    name: "lion",
    oneThing: "alliance",
    about: "The lion is about alliance: a big, strong cat that does not rely on its own strength alone. Females hold ground and raise cubs together, males team up to win and keep a place among them, and each is weaker alone.",
    species: "Everything here is about one species, Panthera leo. Much of the research was done in the Serengeti in Tanzania, and lions elsewhere may differ: in India, males and females mostly live apart.",
    features: [
        {
            feature: "A pride of relatives",
            does: "A pride is built around related females, and a female usually stays in her mother's pride for life unless food runs short.",
            suggests: "The bond is meant to last.",
            sources: [zoo]
        },
        {
            feature: "A shared nursery",
            does: "Mothers often give birth around the same time, raise the cubs together and nurse one another's young.",
            suggests: "What matters most is not left with one guard.",
            sources: [sdzoo]
        },
        {
            feature: "No queen",
            does: "Companions in a pride each raise a similar number of young. No female can control another's breeding, and each depends on the others to hold the territory.",
            suggests: "The partners are close to equals.",
            sources: [{name: "Packer and others 2001, Science", url: "https://pubmed.ncbi.nlm.nih.gov/11474110/"}]
        },
        {
            feature: "Brothers and partners",
            does: "Young males leave and form coalitions, usually with brothers and cousins, to search for a pride to take over. Unrelated males sometimes pair up too.",
            suggests: "An ally is found before the hard part starts.",
            sources: [zoo, sdzoo]
        },
        {
            feature: "Numbers win ground",
            does: "Larger prides do better in disputes over territory, and larger male coalitions tend to keep their place for longer.",
            suggests: "Together they can hold what one could not.",
            sources: [sdzoo]
        },
        {
            feature: "The roar",
            does: "A roar can be heard up to 5 km (3 miles) away or more. It says the ground is taken and its holders will defend it.",
            suggests: "Say clearly that you are here, and not alone.",
            sources: [sdzoo, zoo]
        },
        {
            feature: "Knowing voices",
            does: "In playback tests, mothers stayed relaxed at the roar of their own resident males and grew agitated at a stranger's. With older cubs they moved away.",
            suggests: "Trust depends on knowing who is who.",
            sources: [{name: "McComb and others 1993, Proceedings of the Royal Society B", url: "https://pubmed.ncbi.nlm.nih.gov/8389047/"}]
        },
        {
            feature: "Not everyone pulls equally",
            does: "When strange roars were played, some females always led the way and others hung back. The leaders noticed and did not punish them.",
            suggests: "An alliance can survive uneven effort, at a cost to some.",
            sources: [{name: "Heinsohn and Packer 1995, Science", url: "https://pubmed.ncbi.nlm.nih.gov/7652573/"}]
        },
        {
            feature: "Head rubbing",
            does: "Lions greet by rubbing heads and sides together. This is thought to keep their bonds strong.",
            suggests: "Bonds are looked after on quiet days.",
            sources: [sdzoo]
        },
        {
            feature: "Harsh to outsiders",
            does: "Males that take over a pride usually kill the young cubs. Mothers defend them, often without success.",
            suggests: "Loyalty inside can go with cruelty to those outside.",
            sources: [zoo, sdzoo]
        },
        {
            feature: "Males can hunt",
            does: "In the wooded savanna of Kruger National Park, South Africa, males got most of their food by hunting for themselves, often buffalo.",
            suggests: "Each partner has strength of its own to bring.",
            sources: [{name: "Funston and others 1998, Animal Behaviour", url: "https://pubmed.ncbi.nlm.nih.gov/9933529/"}]
        },
        {
            feature: "The mane",
            does: "In the Serengeti, a darker mane went with better feeding and more testosterone, and a longer one with success in fights. Dark manes also run hotter.",
            suggests: "Strength on show has a running cost.",
            sources: [{name: "West and Packer 2002, Science", url: "https://pubmed.ncbi.nlm.nih.gov/12193785/"}]
        }
    ],
    beliefs: [
        {
            people: "Ancient Egyptians, under King Amenhotep III",
            place: "Thebes, Egypt",
            period: "About 1390 to 1352 BCE",
            belief: "A lioness-headed goddess, Sekhmet, was 'the powerful one'. The king set up hundreds of statues of her, possibly calling on her power to heal.",
            sources: [{name: "Cleveland Museum of Art, Head of Sekhmet", url: "https://clevelandart.org/art/1916.2011"}]
        },
        {
            people: "The writers of the Hebrew Bible (King James translation)",
            place: "Ancient Israel",
            period: "Antiquity",
            belief: "The tribe of Judah is called a lion's whelp, and a proverb calls the lion the strongest among beasts, one that turns away from none.",
            sources: [{name: "King James Version, Genesis 49:9 and Proverbs 30:30, Project Gutenberg", url: "https://www.gutenberg.org/cache/epub/10/pg10.txt"}]
        },
        {
            people: "Early Buddhists",
            place: "India",
            period: "Antiquity, still read today",
            belief: "The lion comes out at evening, looks around and roars three times, and other animals take fright. The Buddha's teaching is compared to that roar.",
            sources: [sutta]
        },
        {
            people: "Buddhists in Tang China",
            place: "China",
            period: "About 600 CE",
            belief: "Stone lions often stood at temple entrances. The museum notes they may seem to guard it, and that the teaching is said to spread through the lion's roar.",
            sources: [{name: "Cleveland Museum of Art, Guardian Lion", url: "https://clevelandart.org/art/1965.473"}]
        },
        {
            people: "Christian readers of Latin bestiaries, books of beasts",
            place: "Western Europe",
            period: "The Middle Ages",
            belief: "The lion is king of the beasts and disdains large company. It sleeps with its eyes open, and its cubs are born dead until their father breathes on them on the third day.",
            sources: [bestiaryLions, bestiary]
        },
        {
            people: "Maasai warriors",
            place: "Southern Kenya",
            period: "Today (published 2017)",
            belief: "Killing a lion can show a young man's courage and protect the community. The first to spear one in a hunt earns a 'lion name' for life. Lions are protected by law.",
            sources: [maasai]
        }
    ],
    agreement: [
        {
            text: "The roar is the clearest meeting point. A Buddhist text makes it something every creature hears and heeds, and zoologists find that it really does carry for kilometres and tells others that the ground is held.",
            sources: [sutta, sdzoo]
        },
        {
            text: "The king stands alone in the old pictures, and the real lion does not. A medieval bestiary says it disdains the company of large numbers, yet it is the most social of the cats. It also does not face every fight: lions tend to avoid one when they are outnumbered. And it lives on savanna and grassland, not in the jungle.",
            sources: [bestiaryLions, zoo, sdzoo]
        },
        {
            text: "We found nothing that supports cubs born dead. The real danger to new cubs comes from other lions and from hunger: up to 80 percent die in their first two years.",
            sources: [bestiary, zoo]
        },
        {
            text: "The animal so often used to stand for power is itself losing ground. A 2015 study found lions declining in much of Africa, though growing in Botswana, Namibia, South Africa and Zimbabwe. In Maasailand, two programmes, payment for lost livestock and Lion Guardians built on local knowledge and custom, went with far fewer lion killings.",
            sources: [
                {name: "Bauer and others 2015, PNAS", url: "https://pubmed.ncbi.nlm.nih.gov/26504235/"},
                {name: "Hazzah and others 2014, Conservation Biology", url: "https://pubmed.ncbi.nlm.nih.gov/24527992/"}
            ]
        }
    ],
    life: {
        tooLittle: "You carry everything yourself and ask nobody, so what you build lasts only as long as your own strength.",
        balanced: "You keep a few people close, do your share for them, and stand beside them when it counts.",
        tooMuch: "Your group comes first whatever it does, and anyone outside it is fair game.",
        question: "Who would stand with you this week, and what have you done lately to keep it that way?"
    },
    article: {
        slug: "lion-symbolism",
        summary: "The lion was a goddess's face in Egypt, a tribe's emblem in the Bible, the Buddha's roar in India and China, and a king in medieval books of beasts. The real animal shares more than the kings in those pictures do.",
        linkText: "What people have believed about the lion, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
