import {BIOMIMICRY_EXAMPLES, biomimicryTable, MISTOLD_STORIES, moreIdeasTable, type BiomimicryExample} from "@/data/blog/biomimicry-examples";
import type {BlogPost, BlogSection, BlogSubsection} from "@/data/blog/types";
import type {BlogMediaBlock} from "@/data/content-schema";
import {contentThumb} from "@/data/content-thumbnails";
import type {PhotoCredit} from "@/lib/sourced-content";

type Photo = {file: string; alt: string; width: number; height: number; caption: string; credit: PhotoCredit};

const photo = ({file, ...image}: Photo): BlogMediaBlock => ({
    type: "image",
    image: {src: `/images/blog/biomimicry-in-animals/${file}`, ...image},
    width: image.width > 1.2 * image.height ? "wide" : "prose"
});

/** A photo from Wikimedia Commons: its page there names the maker and the licence. */
const commons = (file: string, author: string, version: string, changes?: string): PhotoCredit => ({
    author,
    licence: `CC BY-SA ${version}`,
    licenceUrl: `https://creativecommons.org/licenses/by-sa/${version}`,
    sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`,
    changes
});

const kingfisher = photo({
    file: "kingfisher.webp", alt: "A common kingfisher on a perch, with its long, pointed beak in profile", width: 1400, height: 1400,
    caption: "A common kingfisher. A bullet train has a nose of almost the same shape as this beak.",
    credit: commons("Common Kingfisher Alcedo atthis.jpg", "Andreas Trepte", "2.5")
});
const geckoFoot = photo({
    file: "gecko-feet.webp", alt: "The sole of a gecko’s foot pressed against glass, with rows of pads on every toe", width: 1340, height: 1400,
    caption: "A gecko’s foot on glass. The pads on its toes carry the tiny hairs that hold it.",
    credit: commons("Gecko foot on glass.JPG", "Bjørn Christian Tørrissen", "3.0")
});
const humpbackFlipper = photo({
    file: "humpback-flipper.webp", alt: "A humpback whale’s long flipper above the water, with bumps along its front edge", width: 1400, height: 931,
    caption: "A humpback whale’s flipper with its bumps along the front edge.",
    credit: commons("Humpback pectoral fin (19940758830).jpg", "Milan Nykodym", "2.0", "Cropped.")
});
const orbWeaver = photo({
    file: "orb-weaver-web.webp", alt: "An orb-weaver spider in the middle of her round web at night", width: 1400, height: 933,
    caption: "An Australian garden orb weaver in her web.",
    credit: commons("Eriophora transmarina in web at night.jpg", "Thennicke", "4.0")
});
const honeycomb = photo({
    file: "honeycomb.webp", alt: "A honeycomb of six-sided wax cells, seen from close by", width: 1200, height: 1200,
    caption: "A comb that bees have left, in Eravikulam National Park, India.",
    credit: commons("Abandoned bee honeycomb.jpg", "Charles J. Sharp", "4.0")
});
const beaverDam = photo({
    file: "beaver-dam.webp", alt: "A beaver dam of branches across a creek, with a wide pond held back behind it", width: 1400, height: 875,
    caption: "A beaver dam on Taylor Creek near Lake Tahoe. The pond behind it is the beavers’ work.",
    credit: commons("Taylor Creek with beaver dam 2012-09-23.jpg", "Schmiebel", "3.0", "Cropped.")
});

function example(item: BiomimicryExample, index: number): BlogSubsection {
    return {
        title: `${index + 1}. ${item.animal}: ${item.title}`,
        paragraphs: [
            `Animal adaptation: ${item.adaptation}`,
            `Biomimicry example: ${item.story}`,
            `Human problem: ${item.problem}`,
            `Nature’s solution: ${item.solution}`,
            `Human lesson: ${item.lesson}`,
            `AnimalDex principle: ${item.principle}`,
            `Simple lesson: ${item.simpleLesson}`,
            `Real-life application: ${item.application}`
        ],
        media: item.animal === "Humpback Whale" ? humpbackFlipper : undefined,
        sources: item.sources
    };
}

/** Five examples under one heading, from the given number on. */
const five = (first: number, name: string, intro: string, media?: BlogMediaBlock): BlogSection => ({
    title: `Examples ${first}–${first + 4}: ${name}`,
    paragraphs: [intro],
    media,
    subsections: BIOMIMICRY_EXAMPLES.map(example).slice(first - 1, first + 4)
});

const exampleSections: BlogSection[] = [
    five(1, "Movement, Grip, and Flow", "These animals show how shape, surface, silence, and irregular edges can improve movement.", geckoFoot),
    five(6, "Materials, Structure, and Sensing", "Nature combines strength, flexibility, ventilation, optical structure, gentle control, and sound-based navigation.", orbWeaver),
    five(11, "Communication and Collective Intelligence", "These systems distribute information through sound, trails, geometry, neighbor awareness, and flexible bodies.", honeycomb),
    five(16, "Agility, Trust, and Protection", "Bodies can keep their balance, build trust, learn through trials, hit hard, and protect without becoming rigid."),
    five(21, "Defense, Power, and Resource Management", "These examples switch between open and protected states, store force, send deep signals, share warmth, and conserve resources."),
    five(26, "Ecosystem Engineering and Environmental Signals", "Nature reshapes water, creates efficient light, produces authentic optical signals, fights bacteria, and warns of environmental stress.", beaverDam),
    five(31, "Adaptive Movement and Presence", "Agility, flexible pathways, contextual tools, pattern interruption, and steady leadership complete the set.")
];

const inUse = BIOMIMICRY_EXAMPLES.filter((item) => item.used).length;

export const biomimicryInAnimalsPost: BlogPost = {
    slug: "biomimicry-in-animals",
    title: "Biomimicry in Animals: 35 Examples of Nature-Inspired Design",
    description: "35 examples of animal biomimicry in one table: the animal, the idea, the invention, and a source for each, from gecko feet and shark skin to whale fins.",
    publishedAt: "2026-06-29",
    updatedAt: "2026-12-29",
    featuredImage: contentThumb("biomimicry-in-animals"),
    readingMinutes: 34,
    author: "AnimalDex",
    tags: ["Biomimicry", "Animal Biomimicry", "Nature-Inspired Design", "Animal Adaptations", "Animal Intelligence", "Bio-Inspired Technology", "Wildlife Education", "AnimalDex"],
    searchIntents: [
        "biomimicry in animals",
        "animal biomimicry examples",
        "biomimicry examples",
        "nature inspired design",
        "animal adaptations",
        "bio inspired technology",
        "biomimicry for kids",
        "animals that inspired inventions",
        "biomimicry and animal intelligence",
        "animal inspired robots"
    ],
    speciesSlugs: BIOMIMICRY_EXAMPLES.flatMap((item) => item.speciesSlug ?? []),
    systemsSpeciesSlugs: ["great-white-shark", "barn-owl", "dolphin", "octopus", "crow", "gorilla"],
    tableOfContents: [
        "Examples of Animal Biomimicry: 35 in One Table",
        "What Is Biomimicry?",
        "Why Animals Are So Good at Solving Problems",
        ...exampleSections.map((section) => section.title),
        "Four Biomimicry Stories That Are Not Quite True",
        "Biomimicry Is More Than Inventions",
        "Biomimicry for Kids: Simple Animal Lessons",
        "Biomimicry and Animal Intelligence",
        "Biomimicry and Conservation",
        "How AnimalDex Uses Biomimicry",
        "12 More Animal Biomimicry Ideas to Explore",
        "Final Thought: Nature Is the Oldest Designer"
    ],
    sections: [
        {
            kicker: "Nature-inspired design",
            title: "Biomimicry in Animals",
            paragraphs: [
                "Biomimicry in animals is the idea that humans can learn from animal adaptations and apply those lessons to design, technology, medicine, architecture, robotics, education, and everyday problem-solving.",
                "A shark is a lesson in movement, surface design, and sensory awareness. A gecko is a lesson in grip. An owl is a lesson in silent flight and acoustic precision. An elephant is a lesson in memory, communication, and gentle power."
            ]
        },
        {
            title: "Examples of Animal Biomimicry: 35 in One Table",
            paragraphs: [`Each row names the animal, the idea it gave us, the invention, and how far that invention has come. ${inUse} of the 35 have been sold or put to work. The others were built and tested, apart from one that was only planned.`],
            blocks: [{kind: "table", table: biomimicryTable}]
        },
        {
            title: "What Is Biomimicry?",
            paragraphs: [
                "Biomimicry means learning from nature to solve human problems. The word combines bio, meaning life, and mimicry, meaning imitation.",
                "The best biomimicry does not merely copy an animal’s outside shape. It asks how the animal solves a problem, what pattern nature is using, whether people can apply that pattern respectfully, and whether design can become more efficient, sustainable, and life-friendly by learning from biology.",
                "A kingfisher enters water with hardly a splash. Gecko feet hold without glue. Shark skin lowers drag. Owl wings break up noisy air. Some termite mounds breathe as warm days turn into cool nights.",
                "Biomimicry is not about saying humans are better than nature. It says nature has already been researching and testing solutions for billions of years, so perhaps we should pay attention."
            ],
            media: kingfisher
        },
        {
            title: "Why Animals Are So Good at Solving Problems",
            paragraphs: [
                "Animals are not random shapes moving through nature. Every species is a living solution to a problem: how to fly, hide, grip, listen, swim, cooperate, build, hunt, rest, adapt, communicate, and survive.",
                "Animals survive because their bodies and behaviors are tuned to real problems. A bird must solve flight. A fish must solve water. A spider must solve capture and construction. A bee must solve navigation and cooperation.",
                "A bat must solve night movement. A dolphin must solve underwater communication. An elephant must solve memory across huge landscapes. A wolf must solve group coordination. A cat must solve stealth and balance. A dog must solve social bonding.",
                "These are not abstract theories. They are survival tools. That is why animal biomimicry is powerful: it starts with real pressures and real solutions. Nature does not design for fashion first. Nature designs for function."
            ],
            pullQuote: "Every species is a living solution to a problem."
        },
        ...exampleSections,
        {
            title: "Four Biomimicry Stories That Are Not Quite True",
            paragraphs: ["Some famous examples are told in a way that does not hold up."],
            blocks: [{kind: "answers", items: MISTOLD_STORIES}]
        },
        {
            title: "Biomimicry Is More Than Inventions",
            paragraphs: [
                "Biomimicry can operate at three levels: form, process, and system.",
                "Form copies a shape: a train’s nose looks like a kingfisher’s beak, a fan’s blades have the bumps of a whale’s flipper, and a film on an airliner has the ridges of a shark’s skin.",
                "Process copies how something works: microbes brew a protein after the idea of spider silk, and gripper pads switch on and off like a gecko’s foot.",
                "System-level biomimicry studies how many parts work together: ant trails plan delivery routes, fish schools guide groups of robots, and small dams slow a stream as a beaver’s do.",
                "The deepest biomimicry does not only ask what nature looks like. It asks how life solves problems."
            ],
            pullQuote: "What problem did nature already solve?"
        },
        {
            title: "Biomimicry for Kids: Simple Animal Lessons",
            paragraphs: ["Biomimicry makes science tangible by connecting animals, creativity, and practical problem-solving."],
            table: {
                columns: ["Animal", "What humans learn"],
                rows: [
                    {cells: ["Gecko", "How to stick without glue"]},
                    {cells: ["Owl", "How to move quietly"]},
                    {cells: ["Shark", "How to glide through water"]},
                    {cells: ["Bee", "How to build strong shapes"]},
                    {cells: ["Spider", "How to make strong threads"]},
                    {cells: ["Elephant", "How to grip gently"]},
                    {cells: ["Bat", "How to find things with sound"]},
                    {cells: ["Ant", "How small teams do big work"]},
                    {cells: ["Butterfly", "How color can come from structure"]},
                    {cells: ["Dragonfly", "How to fly and turn quickly"]}
                ]
            }
        },
        {
            title: "Biomimicry and Animal Intelligence",
            paragraphs: [
                "Intelligence is not only language or mathematics. A spider has web intelligence. A dolphin has sonar intelligence. A bee has navigation and cooperation intelligence. A wolf has pack intelligence.",
                "An elephant has memory intelligence. An octopus has flexible intelligence. A crow has tool intelligence. A cat has balance and boundary intelligence. A dog has social intelligence.",
                "Every animal is intelligent in the way its life requires. Animals are not failed humans. They are specialists."
            ]
        },
        {
            title: "Biomimicry and Conservation",
            paragraphs: [
                "When a species disappears, we do not only lose an animal. We lose a design library, a survival strategy, a form of intelligence, and a teacher.",
                "A frog might teach environmental sensing. A shark might teach surface design. A whale might teach fluid movement. A spider might teach future materials. A beetle might teach water collection. A bird might teach flight.",
                "Extinction is not only sad. It is also a loss of knowledge. The living world is full of unfinished lessons."
            ]
        },
        {
            title: "How AnimalDex Uses Biomimicry",
            paragraphs: [
                "At AnimalDex, we think of the animal kingdom as a living library. Every animal has biology. Every animal has behavior. Every animal has a strategy. And every strategy can teach us something.",
                "AnimalDex is built around a simple idea: the real world is already full of creatures worth collecting, learning from, and protecting.",
                "With AnimalDex, you can scan animals, identify species, build a personal animal collection, learn habitat and behavior, explore symbolism and lessons, and turn zoo trips, nature walks, and pet encounters into learning quests.",
                "AnimalDex is not only an animal identification app. It is a real-world animal collection game and wildlife learning tool. Instead of only asking ‘What animal is this?’ it also asks ‘What does this animal teach?’"
            ],
            inlineLinks: [
                {text: "Animal Encyclopedia", slug: "animals", href: "/animals"},
                {text: "Animal Wisdom", slug: "animal-wisdom", href: "/animal-wisdom"},
                {text: "Animal Symbolism", slug: "animal-symbolism", href: "/animal-symbolism"},
                {text: "Animal lessons", slug: "animal-powers", href: "/animal-powers"},
                {text: "Animal Qualities", slug: "qualities", href: "/qualities"},
                {text: "What If Every Animal Is a Lesson?", slug: "what-if-every-animal-is-a-lesson", href: "/blog/what-if-every-animal-is-a-lesson"},
                {text: "Get the app", slug: "download", href: "/#download"}
            ]
        },
        {
            title: "12 More Animal Biomimicry Ideas to Explore",
            paragraphs: ["Each idea starts with the same question: what problem did nature already solve?"],
            blocks: [{kind: "table", table: moreIdeasTable}]
        },
        {
            title: "Final Thought: Nature Is the Oldest Designer",
            paragraphs: [
                "Biomimicry in animals reminds us that nature is not just scenery. It is research, engineering, memory, intelligence, and design.",
                "The shark teaches movement. The gecko teaches grip. The owl teaches silence. The elephant teaches gentle strength. The ant teaches teamwork. The spider teaches preparation. The dolphin teaches communication. The butterfly teaches transformation. The gorilla teaches presence.",
                "The animal kingdom is not just something to look at. It is something to learn from. The future of design, technology, education, and conservation may begin with a simple act: look closer."
            ],
            pullQuote: "Nature is the oldest designer. Look closer."
        }
    ],
    faq: [
        {question: "What is biomimicry in animals?", answer: "Biomimicry in animals means studying animal adaptations, behaviors, and systems, then applying those ideas to human design, technology, architecture, medicine, robotics, education, and problem-solving."},
        {question: "What is the best example of animal biomimicry?", answer: "One famous example is the nose of Japan’s 500-Series bullet train. The best shape in tests was almost the same as a kingfisher’s beak. The train used 15 percent less electricity than the series before it."},
        {question: "What animals are used in biomimicry?", answer: "Common examples include sharks, geckos, owls, whales, spiders, ants, bees, elephants, dolphins, bats, butterflies, termites, octopuses, fish, and birds."},
        {question: "How does shark skin inspire technology?", answer: "Fast sharks have skin with fine ridges that lower drag. AeroSHARK, a film with such ridges, saves airliners about 1 percent of their fuel. On Sharklet, another ridged film, far fewer staph bacteria stayed than on smooth film in laboratory tests."},
        {question: "How do gecko feet inspire adhesives?", answer: "Millions of tiny hairs on a gecko’s toes come so close to a surface that weak forces between molecules hold them. NASA’s Jet Propulsion Laboratory built gripper pads with such hairs. On a weightless test flight they took hold of a 100-kilogram person."},
        {question: "How do owls inspire quiet technology?", answer: "Tiny saw teeth on an owl’s wing feathers break up noisy air. Engineers in Japan cut small teeth into the power arm on the roof of a bullet train, and the noise fell enough to meet the country’s strict limits."},
        {question: "How do animals inspire robots?", answer: "They show good ways to move, grip, swim, and fly. A snake robot searched a collapsed building after the Mexico City earthquake of 2017. RAVEN, a drone with legs, jumps into flight like a crow. The octobot is soft all through, like an octopus."},
        {question: "Was sonar copied from bats or dolphins?", answer: "No. The first echoes of underwater sonar were received in 1917, long before it was shown in 1938 that bats call at a pitch we cannot hear. Today bats inspire robots that find their way by sound, and dolphins inspired modems that send data through the sea."},
        {question: "Why is biomimicry important?", answer: "Evolution has tested biological solutions across long timescales. Studying those solutions can support technologies that are more efficient, adaptive, sustainable, and compatible with living systems."},
        {question: "Is biomimicry good for kids?", answer: "Yes. Biomimicry connects science, animals, creativity, engineering, and practical problem-solving in a way children can observe directly."},
        {question: "How can I learn more about animal biomimicry?", answer: "Observe how animals move, hide, build, communicate, protect themselves, find food, and cooperate. Then ask what problem each adaptation solves and explore the species guides and lessons in AnimalDex."}
    ],
    sources: [
        {label: "Biomimicry Institute: What is biomimicry?", href: "https://biomimicry.org/inspiration/what-is-biomimicry/"},
        {label: "AskNature: Biological strategies", href: "https://asknature.org/biological-strategies/"}
    ]
};
