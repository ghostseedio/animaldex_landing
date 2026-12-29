import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const zooBehaviour = {name: "San Diego Zoo Wildlife Alliance, polar bear behaviour", url: "https://ielc.libguides.com/sdzg/factsheets/polarbear/behavior"};
const zooDiet = {name: "San Diego Zoo Wildlife Alliance, polar bear diet", url: "https://ielc.libguides.com/sdzg/factsheets/polarbear/diet"};
const zooBody = {name: "San Diego Zoo Wildlife Alliance, polar bear body", url: "https://ielc.libguides.com/sdzg/factsheets/polarbear/characteristics"};
const nwf = {name: "National Wildlife Federation, polar bear", url: "https://www.nwf.org/Educational-Resources/Wildlife-Guide/Mammals/Polar-Bear"};
const mirror = {name: "The King's Mirror, translated by L. M. Larson, 1917", url: "https://archive.org/details/kingsmirrorspecu00konuuoft"};
const veer = {name: "Gerrit de Veer, The Three Voyages of William Barents", url: "https://archive.org/details/threevoyagesofwi54veer"};
const chukotka = {name: "Kochneva, Polar Bear in the Culture of the Native Peoples of Chukotka, 2007", url: "https://nannut.org/wp-content/uploads/2021/04/Polar-Bear-in-Material-and-Spiritual-Culture-of-the-Native-Peoples-of-Chukotka-2007.pdf"};
const rasmussen = {name: "Knud Rasmussen, Intellectual Culture of the Iglulik Eskimos, 1929", url: "https://archive.org/details/intellectualcult00rasm_1"};
const dowsley = {name: "Dowsley and Wenzel 2008, Arctic", url: "https://dlc.dlib.indiana.edu/dlcrest/api/core/bitstreams/0df582e3-7f70-4493-930f-be6144f13af5/content"};

export const polarBear: LessonBreakdown = {
    slug: "polar-bear",
    name: "polar bear",
    oneThing: "endurance",
    about: "The polar bear is about endurance: going through the hard season awake and out in it. Brown bears sleep the winter away, while the polar bear mostly stays up, waits for its meals and lives off its reserves when there are none.",
    species: "Everything here is about one species, Ursus maritimus. Bears in different parts of the Arctic live differently: some stay on sea ice all year, and others must come ashore when it melts.",
    features: [
        {
            feature: "No winter sleep",
            does: "Unlike black and brown bears, polar bears do not hibernate through winter. That is when there is sea ice to hunt seals from.",
            suggests: "The hardest season is also a working season.",
            sources: [nwf]
        },
        {
            feature: "Waiting at the ice",
            does: "It often hunts by sitting and waiting, and may lie motionless and listening for hours for a seal to come back to its hole or lair.",
            suggests: "Holding still can be the work.",
            sources: [zooDiet]
        },
        {
            feature: "Mostly coming up empty",
            does: "Hunting takes a lot of time, and generally fewer than 2 in 100 attempts succeed.",
            suggests: "A miss is the normal result, not a reason to stop.",
            sources: [zooBehaviour]
        },
        {
            feature: "Finding the hole",
            does: "It can detect a ringed seal's breathing hole by smell from at least 1 km (0.6 miles) away.",
            suggests: "Patience starts with choosing where to be.",
            sources: [zooBehaviour]
        },
        {
            feature: "Fat first",
            does: "It eats the fat of seals before the rest. Its genes show strong changes linked to the heart and blood vessels, which may help it live with that rich diet.",
            suggests: "Take on what lasts longest.",
            sources: [zooDiet, {name: "Liu and others 2014, Cell", url: "https://pubmed.ncbi.nlm.nih.gov/24813606/"}]
        },
        {
            feature: "Built against the cold",
            does: "Adults carry 5 to 10 cm (2 to 4 inches) of fat under the skin, and both the fat and the thick pelt keep in heat.",
            suggests: "What gets you through is stored in advance.",
            sources: [zooBody]
        },
        {
            feature: "Fur that sheds ice",
            does: "Ice sticks weakly to its fur. In laboratory tests the reason was the grease on the hairs.",
            suggests: "Not letting the cold cling saves effort.",
            sources: [{name: "Carolan and others 2025, Science Advances", url: "https://pubmed.ncbi.nlm.nih.gov/39879302/"}]
        },
        {
            feature: "A slow mover",
            does: "Running and swimming cost it a great deal of energy, and it overheats easily when it runs. It would sooner lie and wait than chase.",
            suggests: "Lasting often means not rushing.",
            sources: [zooBehaviour]
        },
        {
            feature: "The mother's long fast",
            does: "A pregnant female stays in a den for half a year or longer without eating or drinking, and loses about 40% of her body weight.",
            suggests: "Some things are carried through for someone else.",
            sources: [zooBehaviour]
        },
        {
            feature: "A thin margin",
            does: "Bears tracked on the spring sea ice used far more energy than had been assumed, and more than half of them took in less than they spent.",
            suggests: "Endurance is not the same as having plenty.",
            sources: [{name: "Pagano and others 2018, Science", url: "https://pubmed.ncbi.nlm.nih.gov/29420288/"}]
        },
        {
            feature: "Summer on shore",
            does: "Of 20 bears followed on land in Manitoba, Canada, 19 lost weight, between 0.4 and 1.7 kg (0.9 to 3.7 lb) a day, although some ate berries, birds and other land foods.",
            suggests: "Reserves run down, and some seasons can only be outlasted.",
            sources: [{name: "Pagano and others 2024, Nature Communications", url: "https://pubmed.ncbi.nlm.nih.gov/38351211/"}]
        }
    ],
    beliefs: [
        {
            people: "The writer of The King's Mirror, a Norwegian book of instruction",
            place: "Norway, writing about Greenland",
            period: "The 1200s",
            belief: "The white bear wanders mostly on the sea ice, hunting seals and whales, and swims as well as any seal or whale.",
            sources: [mirror]
        },
        {
            people: "Dutch sailors wintering with Willem Barents",
            place: "Novaya Zemlya, in the Russian Arctic",
            period: "1597",
            belief: "Eating a bear's liver made them ill: three were so sick that their skin peeled from head to foot.",
            sources: [veer]
        },
        {
            people: "Chukchi and Yupik peoples",
            place: "Chukotka, north-east Russia",
            period: "Recorded from the 1890s to the 2000s",
            belief: "A hunted bear is a great guest. It is offered water and food, asked to forgive the hunter, and its head and hide are given a place of honour for days.",
            sources: [chukotka]
        },
        {
            people: "Iglulik Inuit, as recorded by Knud Rasmussen",
            place: "Arctic Canada",
            period: "1921 to 1924",
            belief: "A killed bear's soul stays for three days. Tools are hung up beside parts of the bear during that time, and its soul must be treated with care.",
            sources: [rasmussen]
        },
        {
            people: "Inuit hunters and communities",
            place: "Nunavut, Canada",
            period: "Today (published 2008)",
            belief: "Polar bears have minds like people's and deserve respect in thought, word and deed. A disrespectful hunter may find bears avoid them, or attack.",
            sources: [dowsley]
        }
    ],
    agreement: [
        {
            text: "Two old reports hold up well. The Norwegian book places the bear out on the sea ice hunting seals, which is where zoologists find it. And the Dutch sailors' illness fits what is known now: the liver holds so much vitamin A that it is poisonous to people.",
            sources: [mirror, veer, zooBody]
        },
        {
            text: "The praise of its swimming needs care. It does swim, but a stroke costs it far more energy than a walking stride, so swimming is not the easy thing it is for a seal.",
            sources: [mirror, zooBehaviour]
        },
        {
            text: "Peoples of Chukotka and Inuit write of a bear that is a guest or a person with a mind of its own. Science does not test that, and it is not ours to judge. A study of its fur says its findings build on what Inuit already knew about materials that shed ice.",
            sources: [chukotka, dowsley, {name: "Carolan and others 2025, Science Advances", url: "https://pubmed.ncbi.nlm.nih.gov/39879302/"}]
        },
        {
            text: "Endurance has a limit, and the sea ice sets it. The body tricks that carry a mother through her long fast in the den mostly do not work outside it, and a study of summer bears warned that longer ice-free seasons are likely to leave them in poorer condition.",
            sources: [zooBehaviour, {name: "Whiteman and others 2015, Science", url: "https://pubmed.ncbi.nlm.nih.gov/26185248/"}]
        }
    ],
    life: {
        tooLittle: "You wait for the conditions to be right before you start, and the season passes.",
        balanced: "You keep going through a hard stretch at a pace you can hold, and you look after your reserves.",
        tooMuch: "You pride yourself on doing without, and do not notice that you are running down.",
        question: "Which hard season are you in, and what will keep you going to the end of it?"
    },
    article: {
        slug: "polar-bear-symbolism",
        summary: "A Norwegian writer in the 1200s described a bear that hunts out on the sea ice, peoples of Chukotka welcomed a hunted bear as a guest, and Inuit speak of a bear with a mind of its own. The science bears some of this out.",
        linkText: "What people have believed about the polar bear, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
