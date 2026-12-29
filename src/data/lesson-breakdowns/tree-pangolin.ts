import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const brookfield = {name: "Brookfield Zoo Chicago, white-bellied pangolin", url: "https://www.brookfieldzoo.org/animals/white-bellied-pangolin"};
const awf = {name: "African Wildlife Foundation, pangolin", url: "https://www.awf.org/wildlife-conservation/pangolin"};
const cambridge = {name: "University of Cambridge, 2025", url: "https://www.cam.ac.uk/stories/pangolins-hunted-food-west-africa"};
const mali = {name: "Ingram and others, African Journal of Ecology", url: "https://www.stir.ac.uk/research/hub/file/1800245"};
const bencao = {name: "Li Shizhen, Bencao Gangmu, chapter on scaly animals (Chinese text)", url: "https://zh.wikisource.org/wiki/%E6%9C%AC%E8%8D%89%E7%B6%B1%E7%9B%AE/%E9%B1%97%E4%B9%8B%E4%B8%80"};
const trade = {name: "IUCN, what the trade ban means for pangolins", url: "https://iucn.org/news/secretariat/201610/what-does-new-trade-ban-mean-pangolin-conservation"};

export const treePangolin: LessonBreakdown = {
    slug: "tree-pangolin",
    name: "tree pangolin",
    oneThing: "guardedness",
    about: "The tree pangolin is about guardedness: keeping the soft parts covered instead of offering them to whatever pokes. It is built to be hard to get into rather than to win a fight.",
    species: "The tree pangolin here is the white-bellied pangolin, Phataginus tricuspis. A few rows report what pangolins in general do, and say so.",
    features: [
        {
            feature: "Overlapping scales",
            does: "Scales cover most of the body and protect it from predators. They are keratin, like human hair and nails.",
            suggests: "A guard that is worn all the time, not picked up in a panic.",
            sources: [brookfield, awf]
        },
        {
            feature: "A soft front",
            does: "The face, the belly and the insides of the legs have no scales.",
            suggests: "There is a soft side, and it matters where it points.",
            sources: [brookfield]
        },
        {
            feature: "Rolling into a ball",
            does: "When a predator comes, it rolls into a tight ball with the scales outward.",
            suggests: "Turn the soft side in and wait.",
            sources: [brookfield]
        },
        {
            feature: "Scales that bite back a little",
            does: "Strong muscles can work the scales of pangolins so that they cut whatever is pushed between them.",
            suggests: "Leave the guard alone and it does nothing. Pry at it and it hurts.",
            sources: [awf]
        },
        {
            feature: "A bad smell",
            does: "Threatened pangolins can give off a foul-smelling fluid from glands. They do not spray it.",
            suggests: "A plain signal to back off, without a chase.",
            sources: [awf]
        },
        {
            feature: "The young go inside",
            does: "Among pangolins, a young one may ride on its mother's tail. At danger it slips under her and she curls round it.",
            suggests: "Guard what cannot yet guard itself.",
            sources: [awf]
        },
        {
            feature: "Closing up against ants",
            does: "While feeding, pangolins can squeeze shut their ears and nostrils to keep insects out.",
            suggests: "Shut the particular door that trouble comes through, and carry on working.",
            sources: [awf]
        },
        {
            feature: "Strong claws for locked food",
            does: "It breaks into ant and termite nests with long curved claws and strong front legs.",
            suggests: "Guarded does not mean weak.",
            sources: [brookfield]
        },
        {
            feature: "A tongue kept well inside",
            does: "A very long sticky tongue, anchored as far back as the last rib and the pelvis, reaches into nests. It has no teeth.",
            suggests: "Reach out only as far as the job, then draw back.",
            sources: [brookfield]
        },
        {
            feature: "A tail that holds on",
            does: "A long gripping tail helps it climb and hold branches.",
            suggests: "Keep a firm hold while the hands are busy.",
            sources: [brookfield]
        },
        {
            feature: "Out at night",
            does: "It searches for food at night and rests by day in hollow trees or burrows.",
            suggests: "Choose when to be in the open.",
            sources: [brookfield]
        },
        {
            feature: "Mostly alone, talking by scent",
            does: "Adults mostly keep to themselves apart from mating and mothering, and leave messages with urine and dung.",
            suggests: "Say where you stand without a confrontation.",
            sources: [brookfield]
        },
        {
            feature: "Where the guard fails",
            does: "Curling up makes it easy for people to catch. In a study in Nigeria's Cross River forest, frequent hunters said the commonest way to catch one was to pick it up by hand.",
            suggests: "A defense made for one threat may not work on another.",
            sources: [cambridge]
        }
    ],
    beliefs: [
        {
            people: "Chinese physicians: Li Shizhen, quoting the earlier doctor Tao Hongjing",
            place: "China",
            period: "Printed in 1596",
            belief: "A pangolin lies by the water with its scales open as if dead, shuts them on the ants that crawl in, then opens them in the water and eats the ants that float up. The book also lists the scales as medicine.",
            sources: [bencao, {name: "Harvard Magazine, on Li Shizhen", url: "https://www.harvardmagazine.com/2010/01/pharmacologist-li-shizhen-biography"}]
        },
        {
            people: "Donso hunters",
            place: "Mali",
            period: "Reported in 1964 and 1994",
            belief: "A pangolin holds a great deal of nyama, a life force. Killing it releases that force, which must be controlled or harm will follow.",
            sources: [mali]
        },
        {
            people: "Bamana farmers",
            place: "Bougouni area, southern Mali",
            period: "Reported in 1980",
            belief: "Carved headdresses include a pangolin, which stands for crops with strong roots, here sorghum.",
            sources: [mali]
        },
        {
            people: "Healers in Ghana",
            place: "Kumasi, Ashanti Region, Ghana",
            period: "Published 2015",
            belief: "Parts of the pangolin, scales among them, are used in remedies for spiritual protection.",
            sources: [{name: "Boakye and others 2015, PLOS ONE", url: "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0117199"}]
        },
        {
            people: "Villagers of several peoples in Benin, among them Fon, Nago and Bariba",
            place: "Benin",
            period: "Interviews in 2018 and 2019",
            belief: "Scales and other parts guard against bewitchment, bring luck or help win a dispute.",
            sources: [{name: "Zanvo and others 2021, Journal of Ethnobiology and Ethnomedicine", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7985750/"}]
        }
    ],
    agreement: [
        {
            text: "Li Shizhen's book gets much right. It says a pangolin has no teeth, has a long tongue and a large stomach, and reports cutting one open and finding it full of ants. The story of playing dead to trap ants is another matter. We found no study that has seen it, and the zoo describes claws breaking into nests and a tongue reaching in.",
            sources: [bencao, brookfield]
        },
        {
            text: "Several beliefs see protection in the pangolin, and the scales do protect their owner. Taken off the animal they have no proven medical effect, and nothing shows that one protects a person. They are keratin, the stuff of a fingernail.",
            sources: [awf, cambridge]
        },
        {
            text: "Scales belong on a living pangolin. International commercial trade in all eight species of pangolin has been banned since early 2017, and this one is listed as endangered because of illegal hunting and lost habitat.",
            sources: [trade, brookfield]
        },
        {
            text: "The line \"You need not fight back\" is ours, and the animal is not wholly passive: its scales can cut and it can give off a bad smell. It guards first and does not go looking for a fight."
        }
    ],
    life: {
        tooLittle: "Every jab gets an answer, you explain yourself to people who only want to poke, and your soft side is out for anyone.",
        balanced: "You can close up calmly, keep those who depend on you inside it, and open again when the poking stops.",
        tooMuch: "You never uncurl, so the people who mean well cannot reach you, and you use the same guard on a problem it cannot stop.",
        question: "Who or what is poking at you just now, and does it need an answer, or only your covered side?"
    },
    updatedAt: "2026-12-29"
};
