import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const wich = {name: "Wich and others 2004, Journal of Human Evolution", url: "https://pubmed.ncbi.nlm.nih.gov/15566945/"};
const ketambe = {name: "van Adrichem and others 2006, Primates", url: "https://pubmed.ncbi.nlm.nih.gov/16670816/"};
const pontzer = {name: "Pontzer and others 2010, PNAS", url: "https://pubmed.ncbi.nlm.nih.gov/20679208/"};
const memory = {name: "Martin-Ordas and others 2013, Current Biology", url: "https://pubmed.ncbi.nlm.nih.gov/23871242/"};
const tools = {name: "Mulcahy and Call 2006, Science", url: "https://pubmed.ncbi.nlm.nih.gov/16709782/"};
const calls = {name: "van Schaik and others 2013, PLOS ONE", url: "https://pubmed.ncbi.nlm.nih.gov/24040357/"};
const cultures = {name: "van Schaik and others 2003, Science", url: "https://pubmed.ncbi.nlm.nih.gov/12511649/"};
const branches = {name: "Thorpe and others 2009, PNAS", url: "https://pubmed.ncbi.nlm.nih.gov/19651611/"};
const nests = {name: "van Casteren and others 2012, PNAS", url: "https://pubmed.ncbi.nlm.nih.gov/22509022/"};
const wound = {name: "Laumer and others 2024, Scientific Reports", url: "https://pubmed.ncbi.nlm.nih.gov/38698007/"};
const killing = {name: "Meijaard and others 2011, PLOS ONE", url: "https://pubmed.ncbi.nlm.nih.gov/22096582/"};
const whyKilled = {name: "Davis and others 2013, PLOS ONE", url: "https://pubmed.ncbi.nlm.nih.gov/24130707/"};
const word = {name: "Sastrawan 2020, The Word 'Orangutan' (Australian National University)", url: "https://openresearch-repository.anu.edu.au/entities/publication/e6d98a7e-2127-4fd6-9ff6-951c6bef26aa"};
const wordPlain = {name: "Sastrawan 2021, The Conversation", url: "https://theconversation.com/orangutans-gibbons-and-mr-sooty-what-the-origins-of-words-in-southeast-asia-tell-us-about-our-long-relationships-with-animals-165175"};
const wallace = {name: "Alfred Russel Wallace, The Malay Archipelago, Project Gutenberg", url: "https://www.gutenberg.org/cache/epub/2530/pg2530.txt"};
const rubis = {name: "June Mary Rubis, Oxford thesis on Iban and orangutans", url: "https://ora.ox.ac.uk/objects/uuid:11bec69e-f190-4df4-9311-8f53a6bf1a77/files/r4j03cz99h"};

export const orangutan: LessonBreakdown = {
    slug: "orangutan",
    name: "orangutan",
    oneThing: "patience",
    about: "The orangutan is about patience: taking a very long time over growing up, raising young and getting from here to there. Its life runs slower than any other great ape's.",
    species: "There are three species: the Bornean orangutan, and on Sumatra the Sumatran and the Tapanuli orangutan, the last named in 2017. Rows say where or which animals were studied. Many studies here are of the Sumatran one, and some tests were on apes in human care.",
    features: [
        {
            feature: "Long gaps between babies",
            does: "Wild Sumatran orangutans at one well-studied population had a baby about every 9.3 years on average, the longest gap recorded for any great ape.",
            suggests: "One thing done fully before the next begins.",
            sources: [wich]
        },
        {
            feature: "A long childhood near mother",
            does: "At Ketambe in Sumatra, young could feed and travel on their own by about 6, but stayed near their mothers until about 8.",
            suggests: "Being able is not the same as being finished.",
            sources: [ketambe]
        },
        {
            feature: "A long life",
            does: "In the wild, Sumatran males are estimated to live at least 58 years and females at least 53.",
            suggests: "There is time, and it is used.",
            sources: [wich]
        },
        {
            feature: "Running on very little energy",
            does: "Orangutans in a large enclosure used less energy for their size than nearly any placental mammal ever measured. That may be an answer to food shortages in their forests.",
            suggests: "A slow pace can be a way of lasting.",
            sources: [pontzer]
        },
        {
            feature: "Recalling after years",
            does: "In tests, orangutans and chimpanzees shown the same setup again remembered where tools had been hidden in an event three years before.",
            suggests: "What was learned slowly can still be there later.",
            sources: [memory]
        },
        {
            feature: "Keeping a tool for later",
            does: "In tests, orangutans and bonobos picked a suitable tool, kept it and used it 14 hours later.",
            suggests: "Wait, and be ready when the moment comes.",
            sources: [tools]
        },
        {
            feature: "Plans said aloud",
            does: "The direction a big Sumatran male calls from his night nest points to where he will travel, better than chance, until late the next day.",
            suggests: "Think tomorrow through before setting off.",
            sources: [calls]
        },
        {
            feature: "Local customs",
            does: "Orangutans in different places behave differently in ways that look learned from each other, and places with more chances to learn had more customs.",
            suggests: "Some things pass on only through time spent together.",
            sources: [cultures]
        },
        {
            feature: "Care on thin branches",
            does: "On bendy branches Sumatran orangutans move without a regular rhythm and hold on with several limbs for longer, which stops the sway building up.",
            suggests: "Where the footing gives, do not rush.",
            sources: [branches]
        },
        {
            feature: "A new bed each day",
            does: "They build nests high in the trees daily, using thick branches for the frame and thinner ones for the lining.",
            suggests: "A careful job stays careful the thousandth time.",
            sources: [nests]
        },
        {
            feature: "Treating a wound",
            does: "A male Sumatran orangutan chewed leaves of a climbing plant used in traditional medicine, put the juice on a face wound again and again, then covered it. It is one observation.",
            suggests: "Tend what is hurt, and keep at it.",
            sources: [wound]
        },
        {
            feature: "Slow to replace",
            does: "A survey of villages in Indonesian Borneo estimated that about 750 to 1,800 orangutans had been killed in the year before, a serious threat to an animal that breeds so slowly.",
            suggests: "Patience cannot keep up with fast loss.",
            sources: [killing, wich]
        }
    ],
    beliefs: [
        {
            people: "Speakers of Old Malay and Old Javanese",
            place: "Java and the Malay world",
            period: "First millennium; in a 9th century Javanese Ramayana",
            belief: "The ape was called orangutan, “forest person”. The poem speaks of bearded orangutans climbing up.",
            sources: [word, wordPlain]
        },
        {
            people: "Dayak chiefs, as told to the naturalist A. R. Wallace",
            place: "Sarawak, Borneo",
            period: "1850s",
            belief: "No animal is strong enough to hurt the mias, as they called it. Only the crocodile and the python dare attack it, and it kills both.",
            sources: [wallace]
        },
        {
            people: "Iban people, in stories recorded by the researcher June Rubis",
            place: "Batang Ai, Sarawak, Malaysia",
            period: "Today (fieldwork from 2003)",
            belief: "Orangutans are ancestors of the Iban, who must look after them. One taught people to give birth safely by eating a ginger plant. The stories vary with the teller.",
            sources: [rubis]
        },
        {
            people: "Some villagers, in interview surveys",
            place: "Kalimantan, Indonesian Borneo",
            period: "Interviews in 2008 and 2009",
            belief: "To some it was food and to others a danger. Of those who said they had killed one, more than half did it to eat it, and others out of fear or in self-defence. Most villagers had never killed one.",
            sources: [whyKilled, killing]
        }
    ],
    agreement: [
        {
            text: "“Forest person” is an old name, at least in Malay and Old Javanese. It is not everyone's name. Wallace's Dayak informants said mias, and Rubis argues that the Iban word, maias, is the Indigenous one.",
            sources: [wordPlain, wallace, rubis]
        },
        {
            text: "The Iban stories see kinship, and science agrees that great apes are our close relatives. It does not show that people descend from orangutans. An orangutan has been seen using a plant on a wound, but that says nothing for or against the ginger story.",
            sources: [pontzer, wound, rubis]
        },
        {
            text: "We found no study of fights with crocodiles or pythons. What is known is that the animal is hardy: in Sumatra, wild orangutans die at lower rates than wild chimpanzees of the same age. Its strength does not protect it from people.",
            sources: [wich, killing]
        },
        {
            text: "None of these beliefs is about patience. That reading is our own, from how slowly the animal lives."
        }
    ],
    life: {
        tooLittle: "You want it learned by Friday and drop it when it is not.",
        balanced: "You give a skill, a child or a plan the time it really takes, and you keep looking after it.",
        tooMuch: "You wait so long to be ready that the forest around you changes first.",
        question: "What are you hurrying that would be better grown slowly?"
    },
    article: {
        slug: "orangutan-symbolism",
        summary: "A 9th century Javanese poem already calls the ape a forest person, Dayak chiefs told Wallace that nothing could hurt it, and Iban stories in Sarawak call it an ancestor. The science agrees about kinship, up to a point.",
        linkText: "What people have believed about the orangutan, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
