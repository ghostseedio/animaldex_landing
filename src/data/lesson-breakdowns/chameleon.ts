import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const lens = {name: "Ott and Schaeffel 1995, Nature", url: "https://pubmed.ncbi.nlm.nih.gov/7854450/"};
const display = {name: "Stuart-Fox and Moussalli 2008, PLOS Biology", url: "https://pubmed.ncbi.nlm.nih.gov/18232740/"};
const grip = {name: "Herrel and others 2013, Journal of Experimental Biology", url: "https://pubmed.ncbi.nlm.nih.gov/23197094/"};
const aristotle = {name: "Aristotle, History of Animals, book 2, translated by D'Arcy Wentworth Thompson", url: "https://classics.mit.edu/Aristotle/history_anim.2.ii.html"};
const pliny = {name: "Pliny the Elder, Natural History, book 8, chapter 51", url: "https://www.attalus.org/translate/pliny_hn8b.html"};
const callaway = {name: "Henry Callaway, The Religious System of the Amazulu, 1868", url: "https://archive.org/details/religioussystem00callgoog"};
const frazer = {name: "J. G. Frazer, The Belief in Immortality, volume 1, Project Gutenberg", url: "https://www.gutenberg.org/cache/epub/20116/pg20116.txt"};
const morocco = {name: "Nijman and Bergin 2017, Contributions to Zoology", url: "https://radar.brookes.ac.uk/radar/file/d0cf87e7-77d4-4b7d-ab01-327eae7326ef/1/nijman2017reptiles.pdf"};

export const chameleon: LessonBreakdown = {
    slug: "chameleon",
    name: "chameleon",
    oneThing: "aim",
    about: "The chameleon is about aim: looking carefully, lining up, and only then spending the shot. It is slow on its feet, and the strike at the end is extraordinarily fast.",
    species: "Chameleons are a whole family of lizards, so these facts do not all come from one kind. Each row says which chameleons were studied where the source says so.",
    features: [
        {
            feature: "Two eyes, two directions",
            does: "While looking around, each eye can move on its own. In tests, chameleons even followed two small targets moving opposite ways, one with each eye.",
            suggests: "Look widely before choosing.",
            sources: [{name: "Ketter-Katz and others 2015, Journal of Experimental Biology", url: "https://pubmed.ncbi.nlm.nih.gov/26157161/"}]
        },
        {
            feature: "Then both on one thing",
            does: "Once it follows prey, the two eyes move in step, and the head turns to line up with the target.",
            suggests: "Once you have chosen, give it your whole attention.",
            sources: [{name: "Ott 2001, Experimental Brain Research", url: "https://pubmed.ncbi.nlm.nih.gov/11497059/"}, lens]
        },
        {
            feature: "Measuring by focusing",
            does: "It judges how far away an insect is largely by how its eye has to focus to see it sharply.",
            suggests: "Know the distance before you commit.",
            sources: [lens, {name: "Harkness 1977, Nature", url: "https://pubmed.ncbi.nlm.nih.gov/865631/"}]
        },
        {
            feature: "A magnifying eye",
            does: "The lens of its eye spreads light where other animals' lenses gather it. This gives a larger image than any other backboned animal's eye of the same size.",
            suggests: "See the target large before acting.",
            sources: [lens]
        },
        {
            feature: "A catapult tongue",
            does: "Elastic tissue in the tongue is loaded and then released. Two larger species shot theirs as far as one and a half body lengths.",
            suggests: "Prepare fully, then let go at once.",
            sources: [{name: "de Groot and van Leeuwen 2004, Proceedings of the Royal Society B", url: "https://pubmed.ncbi.nlm.nih.gov/15209111/"}]
        },
        {
            feature: "Small ones shoot hardest",
            does: "Among 20 species, small ones shot furthest for their size, up to two and a half body lengths, with acceleration as high as 264 times gravity.",
            suggests: "Precise does not have to mean gentle.",
            sources: [{name: "Anderson 2016, Scientific Reports", url: "https://pubmed.ncbi.nlm.nih.gov/26725508/"}]
        },
        {
            feature: "A shot that works in the cold",
            does: "Because the tongue runs on stored spring, it lost little speed when the animal was 10 °C (18 °F) colder. Pulling the tongue back, done by muscle alone, slowed far more.",
            suggests: "Work done in advance holds up on a bad day.",
            sources: [{name: "Anderson and Deban 2010, PNAS", url: "https://pubmed.ncbi.nlm.nih.gov/20212130/"}]
        },
        {
            feature: "A firm hold",
            does: "Its feet and tail grip branches. In four species studied, the tree dwellers had longer tails and a stronger tail grip.",
            suggests: "A steady base comes before a good shot.",
            sources: [grip]
        },
        {
            feature: "A slow way of going",
            does: "Chameleons are specialised climbers, and zoologists describe them as slow but tenacious.",
            suggests: "Getting there is not where the speed is spent.",
            sources: [grip]
        },
        {
            feature: "Colour that speaks",
            does: "In southern African dwarf chameleons, the species that change colour most use it to stand out to rivals and mates, not to hide.",
            suggests: "Show yourself when you mean to be read.",
            sources: [display]
        },
        {
            feature: "Colour that also hides",
            does: "One South African dwarf chameleon changed differently for two hunters: it matched the background better for birds, which see colour well, than for snakes.",
            suggests: "Judge who is looking.",
            sources: [{name: "Stuart-Fox and others 2008, Biology Letters", url: "https://pubmed.ncbi.nlm.nih.gov/18492645/"}]
        },
        {
            feature: "Crystals in the skin",
            does: "Panther chameleons, and many others, change colour quickly by retuning a mesh of tiny crystals in skin cells.",
            suggests: "A change on the surface can be quick and deliberate.",
            sources: [{name: "Teyssier and others 2015, Nature Communications", url: "https://pubmed.ncbi.nlm.nih.gov/25757068/"}]
        }
    ],
    beliefs: [
        {
            people: "Aristotle, a Greek philosopher",
            place: "Ancient Greece",
            period: "300s BCE",
            belief: "It turns its eyes in every direction, moves very sluggishly, and changes colour when it is puffed up with air.",
            sources: [aristotle]
        },
        {
            people: "Pliny the Elder, a Roman writer",
            place: "Rome",
            period: "77 CE",
            belief: "It eats and drinks nothing and lives on air, and it takes the colour of whatever it touches, except red and white.",
            sources: [pliny]
        },
        {
            people: "Zulu people, in their own words as written down by Henry Callaway",
            place: "Natal, southern Africa",
            period: "Published 1868",
            belief: "The first one, Unkulunkulu, sent the chameleon to say that people should not die. It loitered, a lizard arrived first with the message of death, and so people die.",
            sources: [callaway, frazer]
        },
        {
            people: "Akamba people",
            place: "Kenya",
            period: "Recorded 1910",
            belief: "God sent the chameleon to call the dead back to life. A bird shouted it down, and the chameleon was made to walk slowly and lurching from then on.",
            sources: [frazer]
        },
        {
            people: "Herbal traders and their customers",
            place: "Morocco",
            period: "Today (surveyed 2013 to 2014)",
            belief: "Burning a chameleon guards against bad luck and curses, and dried chameleons are sold as remedies. The trade breaks protection laws.",
            sources: [morocco]
        }
    ],
    agreement: [
        {
            text: "The eyes and the slowness are seen the same way across more than two thousand years. Aristotle described both, and the Akamba story explains the lurching walk. Science confirms them and adds what none of these accounts mentions: the two eyes come together before the strike.",
            sources: [aristotle, frazer, {name: "Ott 2001, Experimental Brain Research", url: "https://pubmed.ncbi.nlm.nih.gov/11497059/"}]
        },
        {
            text: "Living on air is wrong: it catches insects with its tongue. Taking the colour of anything it touches is wrong too. Some dwarf chameleons do shift to hide from a particular hunter, but the big changes are mostly signals to other chameleons.",
            sources: [lens, display]
        },
        {
            text: "The stories have had a price for the animal. Frazer reports that Zulu who blamed the chameleon hustled it, and that children of some neighbouring peoples killed it with tobacco. In Morocco, a study estimated that about 1,500 chameleons a year passed through market stalls. We found no evidence that any of those remedies works.",
            sources: [frazer, morocco]
        }
    ],
    life: {
        tooLittle: "You act on the first thing that moves, miss, and try again just as fast.",
        balanced: "You look around first, choose one target, check the distance, and then act without holding back.",
        tooMuch: "You keep lining up the shot and never take it, while the moment walks away.",
        question: "What are you still looking at that you are ready to act on?"
    },
    article: {
        slug: "chameleon-symbolism",
        summary: "Greek and Roman writers watched its eyes and colours, and Pliny said it lived on air. Zulu and Akamba stories tell of a slow messenger who arrived too late. Science supports the eyes and the slow walk, not the air.",
        linkText: "What people have believed about the chameleon, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
