import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const zoo = {name: "Smithsonian's National Zoo, questions about snakes", url: "https://nationalzoo.si.edu/animals/news/do-snakes-have-ears-and-other-sensational-serpent-questions"};
const kjv = {name: "King James Version of the Bible, Project Gutenberg", url: "https://www.gutenberg.org/cache/epub/10/pg10.txt"};
const flood = {name: "British Museum, the Flood Tablet (Google Arts & Culture)", url: "https://artsandculture.google.com/asset/the-flood-tablet-relating-part-of-the-epic-of-gilgamesh/wQGL1dmyVmXRYA"};
const kovacs = {name: "Gilgamesh, Tablet XI, translated by Maureen Gallery Kovacs", url: "https://www.ancienttexts.org/library/mesopotamian/gilgamesh/tab11.htm"};

export const snake: LessonBreakdown = {
    slug: "snake",
    name: "snake",
    oneThing: "economy",
    about: "The snake is about economy: doing a great deal with very little. It has no legs, it can go a long time between meals, and much of what it does is done with nothing to spare.",
    species: "There are more than 3,500 species of snake and they differ a lot, so each row says which snakes it is about.",
    features: [
        {
            feature: "No legs, several ways to travel",
            does: "Snakes get about by wriggling, bunching up, sidewinding or creeping in a straight line. A boa creeping straight does not bend its body at all.",
            suggests: "One simple shape, used in many ways.",
            sources: [zoo, {name: "Newman and Jayne 2018, Journal of Experimental Biology", url: "https://pubmed.ncbi.nlm.nih.gov/29212845/"}]
        },
        {
            feature: "Just enough contact with the ground",
            does: "On steeper sand, the sidewinder rattlesnake lays more of its body on the slope, which keeps it from slipping.",
            suggests: "It changes only what the ground calls for.",
            sources: [{name: "Marvi and others 2014, Science", url: "https://pubmed.ncbi.nlm.nih.gov/25301625/"}]
        },
        {
            feature: "A stretchy mouth",
            does: "Soft tissue between the two lower jaws let large Burmese pythons open very wide. One ate a deer of 35 kg (77 lb).",
            suggests: "No hands or cutting teeth, so the mouth does the whole job.",
            sources: [
                {name: "Jayne and others 2024, Reptiles & Amphibians", url: "https://journals.ku.edu/reptilesandamphibians/article/download/21867/20494"},
                {name: "Jayne and others 2022, Integrative Organismal Biology", url: "https://doi.org/10.1093/iob/obac033"}
            ]
        },
        {
            feature: "A gut that powers up and down",
            does: "After a meal the Burmese python's stomach, gut and other organs gear up. When digestion is over, the stomach and small intestine wind back down.",
            suggests: "Run the costly machinery only while there is work for it.",
            sources: [{name: "Secor 2008, Journal of Experimental Biology", url: "https://pubmed.ncbi.nlm.nih.gov/19043049/"}]
        },
        {
            feature: "Long fasts",
            does: "Ball pythons, ratsnakes and western diamondback rattlesnakes came through 168 days without food, lowering their resting energy use by as much as 72%.",
            suggests: "When less comes in, spend less.",
            sources: [{name: "McCue 2007, Zoology", url: "https://pubmed.ncbi.nlm.nih.gov/17644357/"}]
        },
        {
            feature: "Waiting in the right spot",
            does: "A timber rattlesnake picks a likely place and stays still for many hours. In tests it chose such places by the smell of its prey.",
            suggests: "Choose the place well, then do not chase.",
            sources: [{name: "Clark 2004, Journal of Chemical Ecology", url: "https://pubmed.ncbi.nlm.nih.gov/15139311/"}]
        },
        {
            feature: "A forked tongue",
            does: "The tongue picks up chemicals and carries them to a sense organ in the mouth. Two tips let a snake sample two places at once and follow a trail.",
            suggests: "A small tool that answers one question well: which way?",
            sources: [{name: "Schwenk 1994, Science", url: "https://pubmed.ncbi.nlm.nih.gov/17744784/"}, zoo]
        },
        {
            feature: "Heat pits",
            does: "Pit vipers, and many pythons and boas, have pits that sense warmth, so they can find a warm animal and aim a strike. Many other snakes have none.",
            suggests: "Attention goes to the one signal that counts.",
            sources: [{name: "Gracheva and others 2010, Nature", url: "https://pubmed.ncbi.nlm.nih.gov/20228791/"}, zoo]
        },
        {
            feature: "A squeeze that stops in time",
            does: "Boa constrictors can feel a heartbeat in what they hold. In tests with a false heart, they eased off soon after it stopped.",
            suggests: "Use the force the job needs and then stop.",
            sources: [{name: "Boback and others 2012, Biology Letters", url: "https://pubmed.ncbi.nlm.nih.gov/22258447/"}]
        },
        {
            feature: "Bites without venom",
            does: "Venom costs energy to make, and a venomous snake does not always put any into a bite. Such “dry bites” are reported in anything from a few percent to about half of cases.",
            suggests: "Not every threat gets the full supply.",
            sources: [{name: "Pucca and others 2020, Toxins", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7690386/"}]
        },
        {
            feature: "Warmth from outside",
            does: "A snake relies on its surroundings for body heat, and may put part of itself in the sun while the rest stays hidden.",
            suggests: "Take what is already there.",
            sources: [zoo]
        },
        {
            feature: "A whole new skin",
            does: "Snakes shed the outer skin, down to the clear caps over their lidless eyes. A healthy one in good conditions should lose it in one piece.",
            suggests: "Worn-out cover is replaced, not patched.",
            sources: [zoo]
        }
    ],
    beliefs: [
        {
            people: "Babylonians and Assyrians",
            place: "Mesopotamia; this copy is from a royal library at Nineveh",
            period: "7th century BCE copy of an older story",
            belief: "In the Epic of Gilgamesh a snake carries off the plant that makes the old young again, and sheds its skin as it goes.",
            sources: [flood, kovacs]
        },
        {
            people: "Ancient Egyptians",
            place: "Egypt",
            period: "Ancient Egypt, under its kings",
            belief: "A rearing cobra on the king's brow protected him. A giant serpent, Apophis, was chaos itself and the enemy of the sun god.",
            sources: [{name: "Michael C. Carlos Museum, Emory University", url: "https://carlos.emory.edu/slithering-through-egypt"}]
        },
        {
            people: "Hindus, in the Prashna Upanishad",
            place: "India",
            period: "Ancient; still scripture today",
            belief: "A person who meditates on the sacred syllable Om is freed from sin “As a snake is freed from its skin”.",
            sources: [{name: "Robert Ernest Hume, The Thirteen Principal Upanishads (translation)", url: "https://archive.org/details/thirteenprincipa028442mbp"}]
        },
        {
            people: "Jews and Christians, in the book of Genesis",
            place: "The Hebrew Bible",
            period: "Ancient; still scripture today",
            belief: "The serpent is the most cunning beast of the field. It leads the first woman to eat the forbidden fruit and is made to crawl on its belly and eat dust.",
            sources: [kjv]
        },
        {
            people: "Christians, in the Gospel of Matthew",
            place: "The New Testament",
            period: "Ancient; still scripture today",
            belief: "Jesus tells his followers to be “wise as serpents, and harmless as doves” (Matthew 10:16).",
            sources: [kjv]
        },
        {
            people: "Greeks at the healing sanctuary of Asklepios",
            place: "Epidaurus, Greece",
            period: "Late 4th century BCE inscriptions",
            belief: "Cures cut in stone tell of the god's snakes: one healed a man's ulcerated toe with its tongue while he slept.",
            sources: [{name: "Miraculous cures at Epidauros, translation at Attalus", url: "https://www.attalus.org/docs/sig2/s1168.html"}]
        },
        {
            people: "Barkandji people, in the words of the artist Badger Bates",
            place: "The Darling River (Barka), New South Wales, Australia",
            period: "Today (2022)",
            belief: "The Ngatyi, or Rainbow Serpents, made the land and the river, bring water and protect people. They can change form and are shown respect.",
            sources: [{name: "Australian Museum, Save our Ngatyi", url: "https://australian.museum/learn/first-nations/barka/save-our-ngatyi/"}]
        }
    ],
    agreement: [
        {
            text: "The old stories of shedding start from something true: a healthy snake can leave its whole outer skin behind, eye coverings and all. They part from the science on what it means. Shedding lets a snake grow and heal, and comes with breeding too. It does not make the animal young again. Lizards and insects shed as well, as Aristotle had already written in the 4th century BCE.",
            sources: [zoo, {name: "Aristotle, History of Animals, Book 8, translated by D'Arcy Thompson", url: "https://classics.mit.edu/Aristotle/history_anim.8.viii.html"}]
        },
        {
            text: "Danger is real: Egypt's cobra was a fair thing to fear. But a venomous snake does not always spend venom when it bites, so the snake of the stories, always ready to do its worst, is not quite the animal.",
            sources: [{name: "Pucca and others 2020, Toxins", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7690386/"}]
        },
        {
            text: "Snakes do not eat dust. They eat animals, and they flick the tongue to pick up chemicals. Studies show clever-looking behaviour, such as a boa judging its squeeze by a heartbeat, but that is not the cunning or wisdom of a story."
        },
        {
            text: "The cures at Epidaurus and the Ngatyi belong to religion and cannot be tested by watching snakes. We report them as what people hold, not as facts about the animal. And none of the beliefs here is about economy. That reading is our own."
        }
    ],
    life: {
        tooLittle: "You carry every option and half-finished job, and each one gets a thin slice of you.",
        balanced: "You keep what does the work, put your full effort in when it counts and rest without guilt when it does not.",
        tooMuch: "You strip away help, friends and rest in the name of focus, or wait so long for the perfect moment that it never comes.",
        question: "What are you still carrying that no longer does any work for you?"
    },
    article: {
        slug: "snake-symbolism",
        summary: "A Mesopotamian epic, a Hindu scripture and a living Aboriginal tradition each see something different in the snake: stolen youth, release and the making of rivers. The science agrees with the shed skin and not with much of what was built on it.",
        linkText: "What people have believed about the snake, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
