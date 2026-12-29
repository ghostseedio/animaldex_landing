import {CanonicalContentMetadata, type ContentImage} from "@/data/content-schema";
import type {RankingLifeLessons} from "@/data/ranking-life-lessons";
import {contentThumb} from "@/data/content-thumbnails";
import {isLegendaryEarthBeastSpeciesSlug} from "@/data/legendary-earth-beasts";
import {qualityRankingPages} from "@/data/quality-ranking-pages";
import {getQualityRankingCandidates, type QualityRankingConfig} from "@/data/quality-rankings";
import {buildDeterministicCanonicalStats} from "@/data/species-stats-deterministic";
import {getSourcedRanking, sourcedRankCopy, type SourcedRank} from "@/data/sourced-rankings";
import type {SpeciesStats} from "@/lib/battle-tier";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {speciesEntries, SpeciesEntry} from "@/data/species";
import {tierListHeroImage} from "@/data/tier-list-hero-images";

export type RankingCategory =
    | "speed"
    | "strength"
    | "size"
    | "intelligence"
    | "danger"
    | "agility"
    | "bite_force"
    | "endurance"
    | "hunting"
    | "eyesight"
    | "resilience"
    | "armor"
    | "stealth"
    | "teamwork"
    | "adaptability"
    | "camouflage"
    | "strike"
    | "invasive"
    | "reproduction"
    | "reputation"
    | "rarity"
    | "fatality"
    | "culture"
    | "communication"
    | "character";

export type RankingEntry = {
    rank: number;
    speciesSlug: string;
    primaryMetric: string;
    shortReason: string;
};

export type RankingTier = "S" | "A" | "B" | "C" | "D" | "E";
export type RankingStatKey = keyof SpeciesStats;

export type ResolvedRankingEntry = RankingEntry & {
    tier: RankingTier;
    /** Once the list's sourced rows are published: the row's number and its sources (see sourced-rankings.ts). */
    sourced?: SourcedRank;
};

export type RankingFAQ = {
    question: string;
    answer: string;
};

/** Static link; the target may be a Content Studio post with no code entry. */
export type RankingBlogLink = {
    slug: string;
    title: string;
    description: string;
};

export type RankingPage = CanonicalContentMetadata & {
    slug: string;
    category: RankingCategory;
    searchIntents: string[];
    quickAnswer: string;
    introduction: string[];
    methodology: string[];
    entries: RankingEntry[];
    breakdown: string[];
    headline?: string;
    seoTitle?: string;
    immediateQuestion?: string;
    rankingFactors?: string[];
    faq?: RankingFAQ[];
    relatedChallengeSlugs?: string[];
    relatedRankingSlugs?: string[];
    blogLinks?: RankingBlogLink[];
    /** Appended "why they need it / how to use it" sections (see ranking-life-lessons.ts). */
    lifeLessons?: RankingLifeLessons;
    systemsSpeciesSlugs?: string[];
    statRankingKey?: RankingStatKey;
    statRankingLimit?: number;
    /**
     * Cap on the expanded table for category lists whose score formula cannot
     * separate species (reproduction, culture…): the auto-filled entries read as
     * templated filler, so the page stops at the curated ones.
     */
    expandedEntryLimit?: number;
    /**
     * Character-trait list ranked from each animal's AnimalDex "best for"
     * qualities instead of a stat formula (see quality-rankings.ts).
     */
    qualityRanking?: QualityRankingConfig;
};

type RankingPageInput = Omit<RankingPage, "publishedAt" | "updatedAt" | "featuredImage"> & {
    /** The day the page's content last changed; lists that say nothing keep their publishing day. */
    updatedAt?: string;
    /** Explicit hero (e.g. a local tierListHeroImage); defaults to the AnimalDex CDN image named after the title. */
    featuredImage?: ContentImage;
};

const RANKING_IMAGE_BASE_URL = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals";
export const RANKING_CANONICAL_BASE_PATH = "/tier-list";
export const MIN_RANKING_TABLE_ENTRIES = 100;
const STAT_RANKING_TABLE_ENTRIES = 250;
/** Quality lists stop here: past ~50 the matches are third-position filler. */
export const QUALITY_RANKING_TABLE_ENTRIES = 50;
export const FEATURED_TIER_LIST_SLUGS = [
    "most-dangerous-animals",
    "smartest-animals",
    "fastest-animals",
    "most-adaptable-animals",
    "strongest-animals",
    "animals-with-strongest-armor",
    "animals-with-best-teamwork",
    "most-agile-animals",
    "most-resilient-animals"
] as const;

function getRankingImageSlug(page: RankingPageInput) {
    return page.title
        .replace(/: Top 10 Ranked$/i, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function createRankingPage(page: RankingPageInput): RankingPage {
    return {
        ...page,
        publishedAt: "2026-04-12",
        updatedAt: page.updatedAt ?? "2026-04-12",
        featuredImage: page.featuredImage ?? {
            src: `${RANKING_IMAGE_BASE_URL}/${getRankingImageSlug(page)}.webp`,
            alt: `${page.title} ranking page on AnimalDex`,
            width: 1672,
            height: 941,
            caption: "Ranking image source: AnimalDex CDN."
        }
    };
}

const rankingPagesData: RankingPage[] = [
    createRankingPage({
        slug: "fastest-animals",
        title: "Fastest Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "fastest-animal-in-the-world",
                title: "Fastest Animal in the World: 15 Fastest Animals Ranked",
                description: "Peregrine falcon, cheetah, sailfish and the rest, and how their speeds were recorded."
            }
        ],
        headline: "100 Fastest Animals in the World",
        seoTitle: "Fastest Animal? Not the Cheetah: Peregrine Falcon Leads 100",
        updatedAt: "2026-12-29",
        immediateQuestion: "What is the fastest animal in the world?",
        rankingFactors: [
            "AnimalDex speed profile score",
            "Measured and estimated speeds marked apart",
            "Air, land and water compared in their own lists"
        ],
        description: "The peregrine falcon dives at about 320 km/h, nearly three times a cheetah's sprint. 100 animals, each with a source. Ask the #1 yourself.",
        category: "speed",
        statRankingKey: "speed",
        statRankingLimit: MIN_RANKING_TABLE_ENTRIES,
        searchIntents: [
            "fastest animals",
            "fastest animals in the world",
            "fastest land animals",
            "top 100 fastest land animals",
            "list of fastest animals",
            "fastest bird in the world",
            "fastest sea animal"
        ],
        quickAnswer: "A hunting dive is the fastest movement of any animal here. On land the cheetah leads, at up to about 112 km/h (70 mph). In the water the answer is less certain: the highest figure here is an estimate of about 80 km/h (50 mph) for the swordfish.",
        introduction: [
            "Every animal is ranked by the highest speed a real source gives for it, whether it dives, flies, runs or swims. A speed timed or tracked with instruments is marked Measured. One that was only reported is marked Estimate."
        ],
        methodology: [
            "The table order uses the AnimalDex speed profile score from species stats, then rarity and name as stable tie-breakers.",
            "A dive, a run and a swim are different tests, so the three short lists above the ranking compare like with like.",
            "Where a source gives a range for the golden eagle, the lower end is used. The old 110 km/h figure for the sailfish is not used, because newer measurements found far less."
        ],
        entries: [
            {rank: 1, speciesSlug: "peregrine-falcon", primaryMetric: "320 km/h dive", shortReason: "An estimate for a hunting dive. A trained bird dropped from a plane was reported at 389 km/h."},
            {rank: 2, speciesSlug: "golden-eagle", primaryMetric: "240 km/h dive", shortReason: "A zoo library gives 240 to 320 km/h for a dive with wings closed. The lower figure is used."},
            {rank: 3, speciesSlug: "red-tailed-hawk", primaryMetric: "193 km/h dive", shortReason: "Said to reach up to 120 mph when diving. Its level flight is far slower."},
            {rank: 4, speciesSlug: "white-throated-needletail", primaryMetric: "170 km/h flight", shortReason: "Reported to be the fastest bird in flapping flight. We found no measurement behind the figure."},
            {rank: 5, speciesSlug: "bald-eagle", primaryMetric: "160 km/h dive", shortReason: "Reaches almost 100 mph when diving for fish."},
            {rank: 6, speciesSlug: "common-loon", primaryMetric: "113 km/h flight", shortReason: "The National Park Service says loons can fly up to 70 mph."},
            {rank: 7, speciesSlug: "common-swift", primaryMetric: "112 km/h flight", shortReason: "Filmed with high-speed cameras while flocks raced around, calling."},
            {rank: 8, speciesSlug: "cheetah", primaryMetric: "112 km/h run", shortReason: "The fastest runner on land. The best timed run was 102 km/h, and wild cheetahs have been recorded at 93 km/h."},
            {rank: 9, speciesSlug: "alpine-swift", primaryMetric: "110 km/h flight", shortReason: "Its source calls it the fastest swift, but two others in this list have higher figures elsewhere."},
            {rank: 10, speciesSlug: "blackbuck", primaryMetric: "105 km/h run", shortReason: "An antelope of the open plains of India, and the fastest hoofed animal here."}
        ],
        breakdown: [
            "The answer has three parts. Fastest of all: the peregrine falcon in a dive. Fastest on land: the cheetah. Fastest in the water: not settled. The swordfish has the highest figure here, but it is an estimate.",
            "The three highest figures in this ranking are all dives, where gravity helps. In flapping flight the highest is a reported 170 km/h for the white-throated needletail."
        ],
        faq: [
            {
                question: "What is the fastest animal in the world overall?",
                answer: "The peregrine falcon, at about 320 km/h (199 mph) in a hunting dive. This is an estimate."
            },
            {
                question: "What is the fastest land animal?",
                answer: "The cheetah, at up to about 112 km/h (70 mph). The best timed run was 102 km/h (64 mph)."
            },
            {
                question: "What is the fastest animal in the ocean?",
                answer: "It is not settled. The swordfish is given up to 80 km/h (50 mph), an estimate. The wahoo has been recorded at up to 75 km/h in short bursts."
            },
            {
                question: "Can a sailfish really swim at 110 km/h?",
                answer: "There is no good evidence for it. The figure comes from a line run off a fishing reel about a century ago. A 2015 study of hunting sailfish found bursts of about 25 km/h and nothing above 36 km/h."
            }
        ],
        relatedChallengeSlugs: [
            "ostrich-vs-cheetah-speed",
            "tiger-vs-cheetah-speed",
            "peregrine-falcon-vs-red-tailed-hawk"
        ],
        relatedRankingSlugs: ["most-agile-animals", "most-dangerous-animals"],
        systemsSpeciesSlugs: ["peregrine-falcon", "cheetah", "bluefin-tuna"]
    }),
    createRankingPage({
        slug: "strongest-animals",
        title: "Strongest Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "strongest-animal-in-the-world",
                title: "Strongest Animal in the World: Raw Power vs Size",
                description: "Elephants, crocodiles, gorillas and the dung beetle: absolute strength versus strength for size, with the numbers."
            }
        ],
        headline: "100 Strongest Animals in the World",
        seoTitle: "Top 100 Strongest Animals, Ranked With Sources",
        updatedAt: "2026-12-29",
        immediateQuestion: "What is the strongest animal in the world?",
        rankingFactors: [
            "Force seen or measured: pushing, pulling and biting",
            "Adult body weight",
            "Adult weight for ranks 11 to 100"
        ],
        description: "The blue whale overall, the African bush elephant on land: 100 strongest animals, each with a number and a source. Ask the #1 yourself.",
        category: "strength",
        searchIntents: [
            "strongest animals",
            "strongest animals in the world",
            "top 100 strongest animals in the world",
            "top 100 strongest animals",
            "most powerful animals",
            "strongest land animals"
        ],
        quickAnswer: "Strength grows with muscle, so the largest animals have the most of it. Almost no wild animal has had its full strength tested, so there is no single measured winner. For their size, tiny mites and a horned dung beetle lead.",
        introduction: [
            "The first ten are not a weight list. They are picked for the force they are known to use: whales, an elephant, a rhino, a hippo, an ape, two big cats, a shark and a crocodile. Ranks 11 to 100 go by adult weight. That is why a gorilla stands ahead of a bowhead whale that weighs hundreds of times more."
        ],
        methodology: [
            "Ranks 1 to 10 are an AnimalDex choice, one or two animals of each body type that are known for using great force. Their order is our judgement, not a measurement.",
            "A bite, a pull and a push are different tests and cannot be added up. Each row shows the number that was found: adult weight, or strength itself where a study measured it.",
            "Ranks 11 to 100 are ordered by adult weight."
        ],
        entries: [
            {rank: 1, speciesSlug: "blue-whale", primaryMetric: "Largest body on Earth", shortReason: "The largest animal that has ever lived. No one has measured its strength, but no animal has more muscle to use."},
            {rank: 2, speciesSlug: "elephant", primaryMetric: "Largest land animal", shortReason: "The African bush elephant is the largest land animal alive, which makes it the strongest choice on land."},
            {rank: 3, speciesSlug: "white-rhinoceros", primaryMetric: "Massive horn-forward power", shortReason: "A very heavy body behind a horn: it can put its whole weight into a charge."},
            {rank: 4, speciesSlug: "hippopotamus", primaryMetric: "Extreme close-range force", shortReason: "Huge jaws on a body that can pass 3,000 kg, used in fights in and beside the water."},
            {rank: 5, speciesSlug: "orca", primaryMetric: "Team-backed marine force", shortReason: "Several tonnes of hunter that also works in groups on prey larger than itself."},
            {rank: 6, speciesSlug: "gorilla", primaryMetric: "Great ape power", shortReason: "The largest living primate, with very strong arms. It is far lighter than most animals on this list."},
            {rank: 7, speciesSlug: "tiger", primaryMetric: "Solo hunting force", shortReason: "It can pull down prey heavier than itself and hold on with its forelimbs while it kills."},
            {rank: 8, speciesSlug: "lion", primaryMetric: "Close-contact power", shortReason: "A big cat built to grapple, hunting and fighting at close range."},
            {rank: 9, speciesSlug: "great-white-shark", primaryMetric: "Large marine hunter", shortReason: "A heavy fish that hits its prey at speed and has a very strong bite."},
            {rank: 10, speciesSlug: "crocodile", primaryMetric: "Strongest measured bite", shortReason: "The saltwater crocodile holds the record for the strongest bite measured in any animal."}
        ],
        breakdown: [
            "Strongest has three answers. Overall it is the blue whale. On land it is the African bush elephant. For its size it is a very small animal, such as a soil mite or a horned dung beetle. The three short lists under the ranking keep them apart.",
            "Small animals win for their size because muscle force grows with the thickness of a muscle, while weight grows with the whole volume of the body."
        ],
        faq: [
            {
                question: "What is the strongest animal in the world overall?",
                answer: "The blue whale. It is the largest animal that has ever lived, at more than 150,000 kg for the biggest, although nobody has been able to measure its full strength."
            },
            {
                question: "What is the strongest land animal?",
                answer: "The African bush elephant, the largest land animal alive. Males weigh up to about 6,100 kg."
            },
            {
                question: "What is the strongest animal for its size?",
                answer: "In lab tests a soil mite held on with 1,180 times its own weight, and a male horned dung beetle pulled 1,141 times its own weight."
            },
            {
                question: "Which animal has the strongest bite?",
                answer: "The strongest bite ever measured is 16,414 newtons, from a saltwater crocodile. A computer model gives a large great white shark more than 17,600 newtons."
            }
        ],
        relatedChallengeSlugs: [
            "elephant-vs-rhino",
            "elephant-vs-hippopotamus",
            "gorilla-vs-tiger"
        ],
        relatedRankingSlugs: ["animals-with-strongest-armor", "most-dangerous-animals", "most-resilient-animals"],
        systemsSpeciesSlugs: ["elephant", "orca", "tiger"]
    }),
    createRankingPage({
        slug: "biggest-animals",
        featuredImage: tierListHeroImage("biggest-animals"),
        title: "Biggest Animals in the World: Top 10 Ranked",
        description: "A structured ranking of the biggest animals in the world, using the AnimalDex size stat to compare body scale across sea, land, and air.",
        category: "size",
        statRankingKey: "size",
        statRankingLimit: STAT_RANKING_TABLE_ENTRIES,
        searchIntents: [
            "biggest animals",
            "largest animals in the world",
            "biggest animal in the world",
            "largest land animals",
            "largest sea animals"
        ],
        quickAnswer: "The blue whale is the biggest animal of all, and the African elephant is the biggest on land. The full AnimalDex table ranks 250 species by the AnimalDex size stat, so large marine animals, megafauna, reptiles, birds, and unusually large invertebrates can be compared in one place.",
        introduction: [
            "Biggest animal can mean overall body mass, length, height, or practical field-guide scale. This page uses the AnimalDex size stat as the shared comparison layer, then keeps habitat context visible so sea giants and land giants are not treated as identical animals.",
            "The table below is built from AnimalDex species stats rather than a hand-picked top 10 only. That makes it useful as a broad index of large animals, not just a short trivia answer."
        ],
        methodology: [
            "The order follows the AnimalDex size stat of each species, a number from 0 to 100.",
            "The size stat is designed for AnimalDex collection and comparison, so it reflects practical body-scale dominance rather than one single measurement such as length or weight alone.",
            "When two species have the same size score, the rarer one comes first, and after that the alphabet decides."
        ],
        entries: [
            {rank: 1, speciesSlug: "blue-whale", primaryMetric: "Top size stat", shortReason: "Blue whale is the clearest overall body-scale leader in any biggest-animal comparison."},
            {rank: 2, speciesSlug: "elephant", primaryMetric: "Elite land size stat", shortReason: "Elephant is the strongest land-based size answer because its mass and height dominate terrestrial comparisons."},
            {rank: 3, speciesSlug: "giraffe", primaryMetric: "Extreme height profile", shortReason: "Giraffe ranks high because vertical scale changes how it feeds, moves, and is recognized in the field."},
            {rank: 4, speciesSlug: "white-rhinoceros", primaryMetric: "Massive megafauna build", shortReason: "White rhinoceros combines heavy body mass with a broad, forceful terrestrial profile."},
            {rank: 5, speciesSlug: "hippopotamus", primaryMetric: "Heavy semi-aquatic body", shortReason: "Hippopotamus earns its place because its compact frame carries enormous mass and close-range force."},
            {rank: 6, speciesSlug: "orca", primaryMetric: "Large marine predator scale", shortReason: "Orca brings high marine size into a fast, intelligent predator body."},
            {rank: 7, speciesSlug: "great-white-shark", primaryMetric: "Large apex fish profile", shortReason: "Great white shark ranks as one of the clearest large-bodied predatory fish in AnimalDex."},
            {rank: 8, speciesSlug: "crocodile", primaryMetric: "Large reptile body scale", shortReason: "Crocodile adds major reptile mass and length to the biggest-animal conversation."},
            {rank: 9, speciesSlug: "ostrich", primaryMetric: "Largest bird body plan", shortReason: "Ostrich stands out as the largest living bird and a major land-speed size outlier."},
            {rank: 10, speciesSlug: "gorilla", primaryMetric: "Large primate build", shortReason: "Gorilla represents heavy primate size, strength, and social presence in one species profile."}
        ],
        breakdown: [
            "Blue whale and elephant are the easy answers. The table shows the whole ladder below them, across every group of animals.",
            "Length, height, and mass all matter, but one shared size score keeps the table easy to read."
        ],
        faq: [
            {
                question: "What is the biggest animal in the world?",
                answer: "Blue whale is the clearest biggest animal overall."
            },
            {
                question: "What is the biggest land animal?",
                answer: "Elephant is the clearest biggest land animal in this ranking."
            }
        ],
        relatedRankingSlugs: ["strongest-animals", "rarest-animals", "most-dangerous-animals"],
        systemsSpeciesSlugs: ["blue-whale", "elephant", "orca"]
    }),
    createRankingPage({
        slug: "smartest-animals",
        title: "Smartest Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "what-is-the-smartest-animal",
                title: "What Is the Smartest Animal? The 10 Smartest Animals",
                description: "Chimpanzees, dolphins, orcas, octopuses and corvids: the research behind each and how animal intelligence is tested."
            }
        ],
        headline: "100 Smartest Animals Ranked",
        seoTitle: "Smartest Animal? Not the Chimp: Dolphin Tops 100 Ranked",
        immediateQuestion: "What are the smartest animals?",
        rankingFactors: [
            "AnimalDex intelligence profile score",
            "Social learning and communication",
            "Problem solving, memory, and tool-linked behavior"
        ],
        description: "The dolphin beats the chimpanzee as the smartest animal, with orca, octopus and raven close behind in 100 ranked by intelligence. Ask the #1 yourself.",
        category: "intelligence",
        statRankingKey: "intelligence",
        statRankingLimit: MIN_RANKING_TABLE_ENTRIES,
        searchIntents: [
            "smartest animals",
            "smartest animals ranked",
            "top 100 smartest animals",
            "animal intelligence ranking",
            "most intelligent animals ranked",
            "animal intelligence tier list",
            "most intelligent animals"
        ],
        quickAnswer: "There is no single scientific intelligence score that covers every animal equally. Dolphins, chimpanzees, orcas, octopuses, ravens, and crows all belong in the top tier, depending on whether you mean social intelligence, tool use, communication, or solitary problem solving.",
        introduction: [
            "Animal intelligence is multidimensional. Social learning, memory, communication, tool use, and solitary puzzle solving are different capabilities, so this ranking does not pretend they collapse into one IQ.",
            "The table is an AnimalDex intelligence ranking: 100 species ordered by the intelligence profile used across the catalog. The write-up explains which kind of smart each top animal is actually demonstrating."
        ],
        methodology: [
            "Table order uses the AnimalDex intelligence profile score, not a published scientific IQ test and not a viral anecdote score.",
            "The editorial notes weigh social intelligence, communication, problem solving, memory, tool-linked behavior, and adaptability so the ranking stays readable when those skills diverge.",
            "That is why there is a top tier here rather than one fake absolute winner."
        ],
        entries: [
            {rank: 1, speciesSlug: "dolphin", primaryMetric: "Elite social cognition", shortReason: "Dolphins combine communication, play, memory, and social learning at a very high level."},
            {rank: 2, speciesSlug: "chimpanzee", primaryMetric: "Tool and social problem solving", shortReason: "Chimpanzees stay near the top because they pair hard-edged manipulation with sophisticated group behavior."},
            {rank: 3, speciesSlug: "orca", primaryMetric: "Pod-scale strategic learning", shortReason: "Orcas convert shared memory and coordinated hunting into one of the ocean's strongest intelligence profiles."},
            {rank: 4, speciesSlug: "octopus", primaryMetric: "Solitary puzzle intelligence", shortReason: "Octopus is one of the best solitary problem-solving animals in the world."},
            {rank: 5, speciesSlug: "raven", primaryMetric: "High-level corvid problem solving", shortReason: "Ravens repeatedly appear in advanced puzzle and planning discussions for a reason."},
            {rank: 6, speciesSlug: "crow", primaryMetric: "Urban and tool-linked intelligence", shortReason: "Crows are elite real-world adapters, especially in human-modified environments."},
            {rank: 7, speciesSlug: "elephant", primaryMetric: "Memory and social awareness", shortReason: "Elephants keep a place near the top because memory, sociality, and environmental reading all run deep in the species."},
            {rank: 8, speciesSlug: "gorilla", primaryMetric: "Calm strategic social intelligence", shortReason: "Gorilla intelligence is less flashy than some species above it, but still substantial and socially rich."},
            {rank: 9, speciesSlug: "cuttlefish", primaryMetric: "Rapid adaptive signaling", shortReason: "Cuttlefish turns perception and body-display control into one of the most impressive adaptive systems in the sea."},
            {rank: 10, speciesSlug: "wolf", primaryMetric: "Pack coordination intelligence", shortReason: "Wolf belongs because social hunting and pressure management still count as serious cognition."}
        ],
        breakdown: [
            "If the question were only social intelligence, dolphin and orca would rise quickly. If it were solitary puzzle solving, octopus would be much harder to displace. If it were avian intelligence, raven and crow would dominate the conversation.",
            "That is why the answer is a top tier rather than one fake absolute. The ranking still helps, as long as you know what it measures."
        ],
        faq: [
            {
                question: "What is the smartest animal in the world?",
                answer: "There is no single clean answer across all kinds of intelligence, but dolphins, chimpanzees, orcas, and octopuses all belong in the top tier."
            },
            {
                question: "What is the smartest bird?",
                answer: "Ravens and crows are both among the smartest birds in the world."
            }
        ],
        relatedChallengeSlugs: [
            "dolphin-vs-octopus-intelligence",
            "bonobo-vs-chimpanzee",
            "raven-vs-crow"
        ],
        relatedRankingSlugs: ["most-adaptable-animals", "animals-with-best-teamwork"],
        systemsSpeciesSlugs: ["dolphin", "orca", "octopus", "raven"]
    }),
    createRankingPage({
        slug: "most-dangerous-animals",
        title: "Most Dangerous Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "what-is-the-most-dangerous-animal",
                title: "What Is the Most Dangerous Animal? Deadliest Animals Ranked",
                description: "Mosquitoes by deaths, crocodiles and hippos by encounter: venomous vs dangerous vs aggressive, with the numbers."
            }
        ],
        headline: "100 Most Dangerous Animals in the World",
        seoTitle: "Most Dangerous Animal? Not the Shark: Crocodile Tops 100",
        immediateQuestion: "What are the most dangerous animals?",
        rankingFactors: [
            "Lethal capability and encounter risk",
            "Willingness to use force",
            "AnimalDex dominance, size, and speed profiles, plus predator and venom signals"
        ],
        description: "The crocodile, not the shark, is the most dangerous animal to meet; hippo, elephant and king cobra follow in 100 ranked by risk. Ask the #1 yourself.",
        category: "danger",
        searchIntents: [
            "dangerous animals list",
            "most dangerous animals",
            "top 100 most dangerous animals",
            "top 100 most dangerous animals in the world",
            "100 most dangerous animals",
            "deadliest animals",
            "dangerous animals to humans"
        ],
        quickAnswer: "In this ranking, dangerous means the chance of a wild encounter turning lethal or severely injuring: crocodile, hippopotamus, elephant, king cobra, black mamba, great white shark, lion, and tiger all sit in the top tier. Disease-vector lists are a different question and are not what this page ranks.",
        introduction: [
            "Danger is not the same as strength, and it is not the same as intelligence. Some animals are dangerous because they are huge and intolerant of close approach. Others because venom or a predator attack finishes the encounter quickly.",
            "This dangerous animals list stays on large-animal and apex-animal threat. The editorial top is pinned, then the rest of the top 100 is filled from AnimalDex dominance, size, and speed profiles with predator and venom signals from species guides."
        ],
        methodology: [
            "Danger here means lethal capability, willingness to use force, and how hard the encounter is to survive once it turns bad — not a single official fatality statistic.",
            "Exact human-fatality data is inconsistent across species and regions, so this is not a CDC-style death-count ranking.",
            "After the editorial top entries, the remaining list uses AnimalDex dominance, size, and speed profiles, boosted when species-guide text points to predators, venom, or ambush hunting."
        ],
        entries: [
            {rank: 1, speciesSlug: "crocodile", primaryMetric: "Ambush lethality", shortReason: "Crocodiles combine stealth, crushing force, and water-edge surprise into one of the harshest large-animal danger profiles."},
            {rank: 2, speciesSlug: "hippopotamus", primaryMetric: "Extreme close-range danger", shortReason: "Hippos are not predators, but they remain one of the most dangerous large animals because of aggression and brute short-range violence."},
            {rank: 3, speciesSlug: "elephant", primaryMetric: "Mass-based lethal force", shortReason: "Elephants are usually calm, but when a conflict turns serious, body scale alone makes the outcome terrifying."},
            {rank: 4, speciesSlug: "king-cobra", primaryMetric: "Lethal venom and control", shortReason: "King cobra belongs near the top because one clean venom-delivery event can decide everything."},
            {rank: 5, speciesSlug: "black-mamba", primaryMetric: "Fast venomous strike", shortReason: "Black mamba stays iconic for exactly the reason you would expect: speed plus extremely dangerous venom."},
            {rank: 6, speciesSlug: "great-white-shark", primaryMetric: "Apex marine attack danger", shortReason: "Great white is not the most likely animal to encounter, but the danger profile is still severe once the attack occurs."},
            {rank: 7, speciesSlug: "lion", primaryMetric: "Predatory finishing danger", shortReason: "Lion remains one of the clearest examples of a large predator that can turn opportunity into fatal force quickly."},
            {rank: 8, speciesSlug: "tiger", primaryMetric: "Heavy ambush danger", shortReason: "Tiger is one of the most dangerous solitary predators on Earth because it combines stealth and finishing power."},
            {rank: 9, speciesSlug: "white-rhinoceros", primaryMetric: "Charge and horn danger", shortReason: "Rhinoceros belongs because one bad encounter with a charging megaherbivore is catastrophically serious."},
            {rank: 10, speciesSlug: "honey-badger", primaryMetric: "Small-body high-friction danger", shortReason: "Honey badger is not here for raw lethality alone, but because its fight tolerance and escalation profile make it extremely dangerous to underestimate."}
        ],
        breakdown: [
            "The most important part is the definition. If you mean dangerous to humans in real-world encounters, crocodile and hippopotamus rise because both can turn ordinary proximity into disaster quickly. If you mean pure predator danger, lion, tiger, and great white shark rise. If you mean venom, king cobra and black mamba matter immediately.",
            "That is why the page uses a blended danger model instead of pretending one single risk metric answers everything."
        ],
        faq: [
            {
                question: "What is the most dangerous animal in the world in this ranking?",
                answer: "Crocodile gets the top spot here because stealth, crushing force, and real encounter danger combine unusually well."
            },
            {
                question: "Why is hippopotamus ranked so high if it is not a predator?",
                answer: "Because danger is about lethal encounter risk, not just hunting behavior."
            }
        ],
        relatedChallengeSlugs: [
            "hippopotamus-vs-crocodile",
            "king-cobra-vs-black-mamba",
            "orca-vs-great-white-shark"
        ],
        relatedRankingSlugs: ["strongest-animals", "animals-with-strongest-armor", "most-resilient-animals"],
        systemsSpeciesSlugs: ["crocodile", "elephant", "tiger"]
    }),
    createRankingPage({
        slug: "animals-with-strongest-bite-force",
        title: "Animals With the Strongest Bite Force: Top 10 Ranked",
        description: "A structured ranking of animals with the strongest bite force, balancing crushing power, jaw design, and real finishing use instead of viral exaggeration.",
        category: "bite_force",
        searchIntents: [
            "strongest bite force animals",
            "animals with strongest bite force",
            "highest bite force animal",
            "which animal has the strongest bite",
            "most powerful jaws in the animal kingdom"
        ],
        quickAnswer: "Crocodiles belong at the top of the bite-force conversation because their jaws are built for crushing control on an extreme level. Hippopotamus, black caiman, great white shark, alligator, tiger, lion, spotted hyena, jaguar, and wolf all remain important depending on whether you value raw force, puncture efficiency, or prey-finishing use.",
        introduction: [
            "Bite force is one of the most overquoted animal metrics on the internet. The strong version of the question is not just who bites hardest in theory, but which jaws combine force with real biological finishing value.",
            "This ranking stays focused on animals whose bite is central to how they dominate prey, rivals, or space."
        ],
        methodology: [
            "The ranking prioritizes crushing jaw force and real-world finishing value, not only isolated lab-style estimates.",
            "A high bite-force position requires a strong case that the animal's jaw system is both powerful and biologically central to what the species does.",
            "Animals with famous bite efficiency but smaller absolute bite force can still rank highly if their bite is unusually effective for their body plan."
        ],
        entries: [
            {rank: 1, speciesSlug: "crocodile", primaryMetric: "Top crushing-jaw tier", shortReason: "Crocodile sits at the top because its entire predatory design is built around devastating jaw control."},
            {rank: 2, speciesSlug: "hippopotamus", primaryMetric: "Extreme short-range jaw power", shortReason: "Hippo is not a predator, but its jaws are still among the most terrifying force-delivery systems in the animal world."},
            {rank: 3, speciesSlug: "black-caiman", primaryMetric: "Heavy crocodilian bite", shortReason: "Black caiman belongs near the top because crocodilian jaw architecture scales brutally well."},
            {rank: 4, speciesSlug: "great-white-shark", primaryMetric: "Apex bite-led finishing", shortReason: "Great white uses jaw power as a primary marine kill tool rather than as a side feature."},
            {rank: 5, speciesSlug: "american-alligator", primaryMetric: "Elite crocodilian bite", shortReason: "Alligator stays high because the crocodilian jaw model remains one of the strongest in the world."},
            {rank: 6, speciesSlug: "tiger", primaryMetric: "Heavy cat bite", shortReason: "Tiger combines jaw force with massive solo-fight and prey-finishing power."},
            {rank: 7, speciesSlug: "lion", primaryMetric: "Large-cat bite strength", shortReason: "Lion keeps its place because big-cat jaws still matter enormously in close finishing contact."},
            {rank: 8, speciesSlug: "spotted-hyena", primaryMetric: "Bone-crushing bite", shortReason: "Hyena is a classic bite-force animal because the jaws are central to how it processes carcass and dominance."},
            {rank: 9, speciesSlug: "jaguar", primaryMetric: "High bite efficiency", shortReason: "Jaguar ranks because its bite is unusually formidable for its body size and hunting style."},
            {rank: 10, speciesSlug: "wolf", primaryMetric: "Predatory bite utility", shortReason: "Wolf rounds out the list as a canid whose jaws are less extreme than crocodilians or big cats, but still critical to real predation."}
        ],
        breakdown: [
            "If readers want one clean answer, crocodile is still the most defensible top spot. But the rest of the list matters because bite force is not only about a single number. A jaguar bite, a hyena bite, and a great white bite all solve different problems with different mechanics.",
            "That is why the methodology emphasizes real finishing use as much as abstract force."
        ],
        faq: [
            {
                question: "Which animal has the strongest bite force?",
                answer: "Crocodiles are the clearest top answer in this ranking."
            },
            {
                question: "Why is jaguar included if larger animals can bite harder?",
                answer: "Because jaguar bite efficiency is exceptional relative to its body size and hunting style."
            }
        ],
        relatedChallengeSlugs: [
            "crocodile-vs-alligator",
            "hippopotamus-vs-crocodile",
            "jaguar-vs-crocodile"
        ],
        relatedRankingSlugs: ["strongest-animals", "most-dangerous-animals"],
        systemsSpeciesSlugs: ["crocodile", "great-white-shark", "jaguar"]
    }),
    createRankingPage({
        slug: "most-agile-animals",
        title: "Most Agile Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "what-is-the-most-agile-animal",
                title: "What Is the Most Agile Animal? 10 Most Agile Animals",
                description: "Octopus, peregrine falcon, dragonfly and cheetah: what agility means, the category winners and how it is measured."
            }
        ],
        headline: "100 Most Agile Animals",
        seoTitle: "Most Agile Animals in the World: Top 100 Ranked",
        immediateQuestion: "What is the most agile animal?",
        rankingFactors: [
            "Directional change and body control",
            "AnimalDex speed and intelligence profiles",
            "Whether agility helps hunting, escape, or close-contact movement"
        ],
        description: "The octopus is the most agile animal on Earth, ahead of the peregrine falcon, dragonfly, dolphin and cheetah. All 100 ranked by turning, braking and control.",
        category: "agility",
        searchIntents: [
            "most agile animal",
            "most agile animals",
            "most agile animal in the world",
            "animals with the best agility",
            "animals that change direction fastest"
        ],
        quickAnswer: "Octopus is the strongest overall agility answer in this ranking because the whole body can redirect in real time. Peregrine falcon, dragonfly, dolphin, and cheetah lead other environments. Fastest is not the same as most agile.",
        introduction: [
            "Agility is control: turning, braking, recovering, and staying effective in chaotic space. A high top speed does not automatically win this list.",
            "The editorial top is pinned to animals with a clear agility case. The rest of the top 100 uses AnimalDex speed and intelligence profiles, with a boost when species-guide text points to fast, darting, or leaping movement."
        ],
        methodology: [
            "This ranking emphasizes directional change, body control, and whether agility improves hunting, escape, or close-contact performance.",
            "Land, air, and water do not reward the same mechanics, so there is a top tier for each of them instead of one winner for everything.",
            "The remaining top 100 is filled from AnimalDex speed and intelligence profiles plus movement-related species-guide signals — not from a separate agility lab score."
        ],
        entries: [
            {rank: 1, speciesSlug: "octopus", primaryMetric: "Extreme body-control flexibility", shortReason: "Octopus may be the clearest overall agility answer because its entire body can redirect, compress, and solve space problems in real time."},
            {rank: 2, speciesSlug: "peregrine-falcon", primaryMetric: "High-speed aerial correction", shortReason: "Peregrine falcon turns extreme velocity into controlled interception instead of pure chaos."},
            {rank: 3, speciesSlug: "dolphin", primaryMetric: "Fast underwater maneuvering", shortReason: "Dolphins blend speed with precision turning and body awareness in three-dimensional water space."},
            {rank: 4, speciesSlug: "dragonfly", primaryMetric: "Multi-axis flight control", shortReason: "Dragonflies stay elite because their flight changes direction with almost absurd efficiency."},
            {rank: 5, speciesSlug: "cheetah", primaryMetric: "High-speed turning stability", shortReason: "Cheetahs are not just fast. Their spine, tail, and limb control help them stay lethal while prey cuts away."},
            {rank: 6, speciesSlug: "jumping-spider", primaryMetric: "Precision leap control", shortReason: "Jumping spiders combine visual targeting with exact body placement in very small space."},
            {rank: 7, speciesSlug: "cuttlefish", primaryMetric: "Rapid vector shifts", shortReason: "Cuttlefish can pivot from stillness to fluid directional change with very little wasted motion."},
            {rank: 8, speciesSlug: "mantis-shrimp", primaryMetric: "Short-range strike control", shortReason: "Mantis shrimp earns a place because its movement and striking system stays precise even in cluttered reef conditions."},
            {rank: 9, speciesSlug: "leopard", primaryMetric: "Tree and ground mobility", shortReason: "Leopard combines quiet footwork, climbing, and close-range body control better than most large predators."},
            {rank: 10, speciesSlug: "secretary-bird", primaryMetric: "Leg-driven evasive control", shortReason: "Secretary bird deserves more credit for how cleanly it manages spacing, timing, and foot placement during snake engagements."}
        ],
        breakdown: [
            "If the question is about pure body freedom and movement control, octopus is extremely hard to beat. If it is about high-speed aerial agility, peregrine falcon and dragonfly dominate the conversation. On land, cheetah and leopard matter more than most generic 'fast animal' lists admit.",
            "That is why the page separates agility from speed. Straight-line velocity is only one part of staying effective in real motion."
        ],
        faq: [
            {
                question: "What is the most agile animal in the world?",
                answer: "Octopus is one of the strongest overall answers, but peregrine falcon, dragonfly, dolphin, and cheetah all belong in the top tier for different environments."
            },
            {
                question: "Is the fastest animal also the most agile?",
                answer: "Not necessarily. Agility is about control and redirection, not just top speed."
            }
        ],
        relatedChallengeSlugs: [
            "leopard-vs-cheetah",
            "octopus-vs-crab",
            "peregrine-falcon-vs-red-tailed-hawk"
        ],
        relatedRankingSlugs: ["fastest-animals", "stealthiest-hunters"],
        systemsSpeciesSlugs: ["octopus", "peregrine-falcon", "cheetah"]
    }),
    createRankingPage({
        slug: "best-hunters",
        title: "Best Hunters in the Animal World: Top 10 Ranked",
        description: "A structured ranking of the best hunters in the animal world, balancing success rate, kill efficiency, tracking ability, coordination, and finishing power.",
        category: "hunting",
        searchIntents: [
            "best hunters in the animal kingdom",
            "best hunting animals",
            "most effective predators",
            "best predator animals",
            "animals with the highest hunting success"
        ],
        quickAnswer: "Orcas, tigers, peregrine falcons, wolves, crocodiles, jaguars, octopuses, and spotted hyenas all belong in the top hunting conversation. The exact winner depends on whether you value solo precision, coordinated strategy, ambush efficiency, or pure finishing reliability.",
        introduction: [
            "Being a great hunter is not identical to being strong, fast, or dangerous. The best hunters convert sensing, timing, movement, and weapon delivery into repeatable success.",
            "This ranking is built around whole hunting systems. It rewards animals that do more than scare prey. They consistently solve the problem of finding, pressuring, and finishing it."
        ],
        methodology: [
            "Ranking balances hunting efficiency, sensory skill, tactical flexibility, finishing ability, and how well the animal converts its design into real prey capture.",
            "Solo hunters and team hunters can both rank highly, but they are not rewarded for the same reasons. The breakdown explains where coordinated strategy changes the answer.",
            "This page avoids cartoon 'who would win' logic. It is about hunting performance, not fantasy combat."
        ],
        entries: [
            {rank: 1, speciesSlug: "orca", primaryMetric: "Pod-level hunting strategy", shortReason: "Orca is the clearest whole-system hunting answer because it combines intelligence, teamwork, memory, and overwhelming execution."},
            {rank: 2, speciesSlug: "tiger", primaryMetric: "Elite solo ambush success", shortReason: "Tiger turns stealth, power, and timing into one of the strongest solitary hunting systems on Earth."},
            {rank: 3, speciesSlug: "peregrine-falcon", primaryMetric: "High-speed aerial interception", shortReason: "Peregrine falcon belongs near the top because its attack system is brutally efficient once the angle is right."},
            {rank: 4, speciesSlug: "wolf", primaryMetric: "Endurance and pack pressure", shortReason: "Wolf earns its place through coordinated pursuit, target management, and sustained pressure."},
            {rank: 5, speciesSlug: "crocodile", primaryMetric: "Ambush lethality at the water edge", shortReason: "Crocodile remains one of the world's harshest hunters because surprise and finishing force arrive at the same instant."},
            {rank: 6, speciesSlug: "jaguar", primaryMetric: "Close-range finishing precision", shortReason: "Jaguar belongs because it turns heavy cat power into unusually efficient finishing at short range."},
            {rank: 7, speciesSlug: "octopus", primaryMetric: "Adaptive problem-solving predation", shortReason: "Octopus hunts like an intelligent system, not just a fast body, especially in complex reef space."},
            {rank: 8, speciesSlug: "spotted-hyena", primaryMetric: "Relentless pressure and opportunism", shortReason: "Spotted hyena is more than a scavenger stereotype. It is a serious predator with strong group pressure."},
            {rank: 9, speciesSlug: "great-white-shark", primaryMetric: "High-impact marine strike", shortReason: "Great white stays relevant because speed, mass, and target selection make its attack lane extremely dangerous."},
            {rank: 10, speciesSlug: "king-cobra", primaryMetric: "Specialized snake predation", shortReason: "King cobra deserves a slot because it is not only venomous. It is a focused hunter built to control dangerous prey."}
        ],
        breakdown: [
            "If you value total-system hunting, orca is the hardest animal to move out of the top spot. If you care about solitary land predation, tiger and jaguar rise. If you emphasize aerial interception, peregrine falcon becomes the clearest answer.",
            "That nuance matters because the phrase 'best hunter' sounds universal while actually hiding several different performance questions."
        ],
        faq: [
            {
                question: "What is the best hunter in the animal kingdom?",
                answer: "Orca is one of the strongest overall answers because it combines intelligence, coordination, and finishing power at a very high level."
            },
            {
                question: "What is the best solo hunter?",
                answer: "Tiger is one of the clearest solo-hunter answers in this ranking."
            }
        ],
        relatedChallengeSlugs: [
            "orca-vs-great-white-shark",
            "wolf-vs-hyena",
            "jaguar-vs-crocodile"
        ],
        relatedRankingSlugs: ["most-dangerous-animals", "stealthiest-hunters"],
        systemsSpeciesSlugs: ["orca", "tiger", "wolf"]
    }),
    createRankingPage({
        slug: "animals-with-best-eyesight",
        title: "Animals with the Best Eyesight: Top 10 Ranked",
        seoTitle: "Best Eyesight in Animals? Eagle Beats the Owl: 100 Ranked",
        description: "The eagle has the best eyesight of any animal, ahead of the peregrine falcon and the barn owl. 100 animals ranked by vision. Ask the #1 yourself.",
        category: "eyesight",
        searchIntents: [
            "animals with the best eyesight",
            "best eyesight in the animal kingdom",
            "which animal has the best vision",
            "best bird eyesight",
            "animals with strongest vision"
        ],
        quickAnswer: "If you mean long-range daytime acuity, eagles and falcons lead the answer. If you mean low-light hunting vision, owls belong near the top. If you mean exotic visual complexity rather than simple acuity, mantis shrimp and dragonflies deserve serious attention.",
        introduction: [
            "Eyesight is easily flattened into one number, but sharp distance vision, night vision, motion detection, and color or polarization processing are not the same capability.",
            "The quick answer keeps those questions apart, and the ranking lists the most visually impressive animals on AnimalDex."
        ],
        methodology: [
            "Ranking balances distance acuity, motion tracking, low-light usefulness, visual field control, and whether the animal's vision directly drives high-level hunting or survival performance.",
            "The page does not pretend there is one universal eye metric. Instead it identifies which animals dominate the main visual subcategories readers actually care about.",
            "Species rise when their vision changes outcomes in the wild, not simply because they have unusual eyes."
        ],
        entries: [
            {rank: 1, speciesSlug: "eagle", primaryMetric: "Long-range daytime acuity", shortReason: "Eagle remains the clearest answer for extreme long-distance daylight vision."},
            {rank: 2, speciesSlug: "peregrine-falcon", primaryMetric: "High-speed visual tracking", shortReason: "Peregrine falcon turns elite eyesight into precision control during a violent aerial intercept."},
            {rank: 3, speciesSlug: "barn-owl", primaryMetric: "Low-light target reading", shortReason: "Barn owl belongs near the top because vision and hearing combine into a formidable night-hunting package."},
            {rank: 4, speciesSlug: "mantis-shrimp", primaryMetric: "Complex color and polarization vision", shortReason: "Mantis shrimp is not the best simple-acuity answer, but its visual system is one of the most unusual on Earth."},
            {rank: 5, speciesSlug: "dragonfly", primaryMetric: "Motion detection and tracking", shortReason: "Dragonfly's visual processing is built for catching moving targets in open air."},
            {rank: 6, speciesSlug: "jumping-spider", primaryMetric: "Precision close-range targeting", shortReason: "Jumping spiders use excellent small-scale vision to judge distance and strike cleanly."},
            {rank: 7, speciesSlug: "chameleon", primaryMetric: "Independent scanning control", shortReason: "Chameleon deserves a place because its turreted eyes solve a very different but very effective visual problem."},
            {rank: 8, speciesSlug: "common-kingfisher", primaryMetric: "Air-to-water strike vision", shortReason: "Common kingfisher earns its place by solving distortion and timing during rapid plunge attacks."},
            {rank: 9, speciesSlug: "secretary-bird", primaryMetric: "Ground target scanning", shortReason: "Secretary bird relies on clear visual judgment to locate and manage dangerous prey in open country."},
            {rank: 10, speciesSlug: "great-blue-heron", primaryMetric: "Water-edge visual precision", shortReason: "Great blue heron stays relevant because patient visual targeting is central to how it hunts."}
        ],
        breakdown: [
            "Ask for the 'best eyesight' and eagle is the simplest answer. But that answer hides important context. Barn owl is better for low-light hunting, while mantis shrimp and dragonfly push visual specialization into very different territory.",
            "That is exactly why the quick answer separates acuity from night performance and visual-system complexity."
        ],
        faq: [
            {
                question: "Which animal has the best eyesight overall?",
                answer: "Eagle is the clearest answer for long-range daylight acuity, but the best answer changes if you mean night vision or unusual visual processing."
            },
            {
                question: "Do owls have better eyesight than eagles?",
                answer: "Owls are stronger in low-light conditions, while eagles are the clearer long-range daytime vision answer."
            }
        ],
        relatedChallengeSlugs: [
            "hawk-vs-eagle",
            "eagle-vs-falcon",
            "peregrine-falcon-vs-owl"
        ],
        relatedRankingSlugs: ["fastest-animals", "stealthiest-hunters"],
        systemsSpeciesSlugs: ["eagle", "peregrine-falcon", "barn-owl"]
    }),
    createRankingPage({
        slug: "most-resilient-animals",
        title: "Most Resilient Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "what-is-the-most-resilient-animal",
                title: "What Is the Most Resilient Animal? 10 Toughest Survivors",
                description: "Tardigrades, crocodiles, polar bears and axolotls: surviving extremes, recovering from damage, and why resilience is not strength."
            }
        ],
        headline: "100 Most Resilient Animals",
        seoTitle: "Most Resilient Animals in the World: Top 100 Ranked",
        immediateQuestion: "What is the most resilient animal?",
        rankingFactors: [
            "Environmental stress tolerance and recovery",
            "Physical toughness without treating this as a combat list",
            "AnimalDex rarity and dominance profiles plus habitat-stress signals"
        ],
        description: "Crocodiles top the most resilient animals; polar bears and wolverines rule harsh climates and axolotls regrow body parts. All 100 ranked, with why.",
        category: "resilience",
        searchIntents: [
            "most resilient animals",
            "toughest animals in the world",
            "animals with the best resilience",
            "hardest animals to kill",
            "animals that survive harsh conditions"
        ],
        quickAnswer: "Crocodile is the strongest overall resilience answer in this ranking. Polar bear and wolverine lead harsh-climate toughness; axolotl and sea cucumber lead recovery and regeneration. Resilience is not the same as strength.",
        introduction: [
            "Resilience is staying viable when the environment gets hard, resources thin out, or the body has to recover and continue. It is broader than raw power.",
            "The editorial top is pinned. The rest of the top 100 uses AnimalDex rarity and dominance profiles, with a boost when species-guide text points to extreme habitats, regeneration, or long-term toughness."
        ],
        methodology: [
            "This ranking balances environmental stress tolerance, physical toughness, recovery, and continued function under heat, cold, scarcity, or injury.",
            "It is not a combat list. Regeneration, climate endurance, and long-term durability can outrank flashy fighters.",
            "The remaining top 100 is filled from AnimalDex rarity and dominance profiles plus resilience-related species-guide signals."
        ],
        entries: [
            {rank: 1, speciesSlug: "crocodile", primaryMetric: "Extreme survival toughness", shortReason: "Crocodile is one of the clearest resilience answers because it pairs brutal durability with long-term ecological staying power."},
            {rank: 2, speciesSlug: "polar-bear", primaryMetric: "Cold-environment stress tolerance", shortReason: "Polar bear belongs near the top because surviving Arctic conditions demands enormous physiological resilience."},
            {rank: 3, speciesSlug: "wolverine", primaryMetric: "Relentless cold-country toughness", shortReason: "Wolverine repeatedly earns a reputation for staying dangerous and functional in harsh conditions for good reason."},
            {rank: 4, speciesSlug: "elephant", primaryMetric: "Large-body environmental durability", shortReason: "Elephants stay resilient through scale, memory, movement efficiency, and the ability to manage hard landscapes over time."},
            {rank: 5, speciesSlug: "red-kangaroo", primaryMetric: "Arid-environment endurance", shortReason: "Red kangaroo belongs because desert life rewards water economy, movement efficiency, and heat tolerance."},
            {rank: 6, speciesSlug: "sea-cucumber", primaryMetric: "Regeneration and defensive recovery", shortReason: "Sea cucumber looks unassuming, but its recovery and defensive biology make it a real resilience answer."},
            {rank: 7, speciesSlug: "axolotl", primaryMetric: "Regenerative capacity", shortReason: "Axolotl earns a place because regeneration is one of the clearest forms of biological resilience."},
            {rank: 8, speciesSlug: "green-sea-turtle", primaryMetric: "Long-term marine endurance", shortReason: "Green sea turtle remains impressive for longevity, migration, and continued function under long-distance ecological pressure."},
            {rank: 9, speciesSlug: "wolf", primaryMetric: "Pack-linked ecological toughness", shortReason: "Wolf belongs because resilience is not only physical. Social structure also helps it persist through hard seasons."},
            {rank: 10, speciesSlug: "octopus", primaryMetric: "Rapid adaptive recovery", shortReason: "Octopus stays relevant because it adapts quickly to changing circumstances even when the environment becomes chaotic."}
        ],
        breakdown: [
            "If readers mean sheer hard-to-stop toughness, crocodile and wolverine rise immediately. If they mean surviving difficult climate conditions, polar bear and red kangaroo matter more. If they mean body recovery, axolotl and sea cucumber become impossible to ignore.",
            "That is why the page treats resilience as a serious biological category rather than a recycled 'dangerous animal' variant."
        ],
        faq: [
            {
                question: "What is the most resilient animal in the world?",
                answer: "Crocodile is one of the strongest overall answers, but axolotl, sea cucumber, polar bear, and wolverine dominate different versions of the resilience question."
            },
            {
                question: "Is resilience the same as strength?",
                answer: "No. Resilience is about enduring, recovering, and staying functional under stress, not just applying force."
            }
        ],
        relatedChallengeSlugs: [
            "bear-vs-tiger",
            "crocodile-vs-alligator",
            "wolf-vs-hyena"
        ],
        relatedRankingSlugs: ["strongest-animals", "most-adaptable-animals"],
        systemsSpeciesSlugs: ["crocodile", "polar-bear", "wolverine"]
    }),
    createRankingPage({
        slug: "animals-with-strongest-armor",
        title: "Animals with the Strongest Armor: Top 10 Ranked",
        headline: "100 Animals with the Strongest Armor",
        seoTitle: "Animals with the Strongest Armor: Top 100 Ranked",
        immediateQuestion: "Which animal has the strongest natural armor?",
        rankingFactors: [
            "Coverage and resistance to crushing or penetration",
            "Whether the armor helps in real encounters",
            "AnimalDex dominance and size profiles plus shell, scale, and exoskeleton signals"
        ],
        description: "Crocodiles wear the toughest armor in nature, with pangolins and sea turtles close behind. All 100 armored animals ranked: shells, scales, hide and plates.",
        category: "armor",
        searchIntents: [
            "animals with the strongest armor",
            "best armored animals",
            "animals with natural armor",
            "strongest shell animals",
            "animals with toughest protection"
        ],
        quickAnswer: "Crocodile is the strongest overall armor answer in this ranking because heavy dermal protection still works in real conflict. Pangolin and green sea turtle are the clearest scale-and-shell answers.",
        introduction: [
            "Natural armor is not one material. Some animals carry shells, others overlapping scales, others thick hide or a hard exoskeleton.",
            "The editorial top is pinned to animals whose protection is biologically effective. The rest of the top 100 uses AnimalDex dominance and size profiles, boosted when species-guide text points to shells, scales, shields, or exoskeletons."
        ],
        methodology: [
            "Ranking balances coverage, resistance to crushing or penetration, and whether the armor helps in a real encounter without making the animal useless.",
            "Thickness alone is not enough. Armor has to be effective under pressure.",
            "The remaining top 100 is filled from AnimalDex dominance and size profiles plus armor-related species-guide signals."
        ],
        entries: [
            {rank: 1, speciesSlug: "crocodile", primaryMetric: "Heavy dermal armor", shortReason: "Crocodile is the clearest top answer because its armored body still remains brutally functional in real conflict."},
            {rank: 2, speciesSlug: "sunda-pangolin", primaryMetric: "Overlapping keratin scales", shortReason: "Pangolin deserves a top slot because its whole defensive system is built around hard, layered protection."},
            {rank: 3, speciesSlug: "green-sea-turtle", primaryMetric: "Protective shell coverage", shortReason: "Green sea turtle remains one of the strongest shell-based armor examples in the animal world."},
            {rank: 4, speciesSlug: "chambered-nautilus", primaryMetric: "Rigid protective shell", shortReason: "Chambered nautilus earns a place because its shell still represents one of nature's clearest armored body plans."},
            {rank: 5, speciesSlug: "american-alligator", primaryMetric: "Heavy armored hide", shortReason: "American alligator sits just below crocodile because its body protection is still exceptional."},
            {rank: 6, speciesSlug: "boxer-crab", primaryMetric: "Compact exoskeletal defense", shortReason: "Boxer crab is small, but its armored body and defensive behavior make it more than a novelty answer."},
            {rank: 7, speciesSlug: "rhinoceros-beetle", primaryMetric: "Reinforced exoskeleton", shortReason: "Rhinoceros beetles are excellent examples of how small-body armor can still be mechanically serious."},
            {rank: 8, speciesSlug: "mantis-shrimp", primaryMetric: "Dense crustacean body protection", shortReason: "Mantis shrimp combines armor with offensive striking power in a very compact system."},
            {rank: 9, speciesSlug: "white-rhinoceros", primaryMetric: "Thick hide and mass buffer", shortReason: "White rhinoceros is not armored like a pangolin, but its protective body build still belongs in the discussion."},
            {rank: 10, speciesSlug: "whale-shark", primaryMetric: "Thick skin and dermal denticles", shortReason: "Whale shark rounds out the list because even gentle giants can carry serious passive protection."}
        ],
        breakdown: [
            "If readers mean classic visible armor, pangolin and turtle are the easiest answers. If they mean the most battle-relevant armored body in a large animal, crocodile is much harder to move out of first place.",
            "That split is exactly why the methodology matters. Nature solves the armor problem with very different materials and body scales."
        ],
        faq: [
            {
                question: "Which animal has the strongest natural armor?",
                answer: "Crocodile is one of the strongest overall answers, while pangolin and green sea turtle are among the clearest shell-and-scale armor answers."
            },
            {
                question: "Is a shell better than scales as armor?",
                answer: "Not automatically. Shells and scales protect in different ways, and their effectiveness depends on the threat and the animal carrying them."
            }
        ],
        relatedChallengeSlugs: [
            "mantis-shrimp-vs-boxer-crab",
            "octopus-vs-crab",
            "jaguar-vs-crocodile"
        ],
        relatedRankingSlugs: ["strongest-animals", "most-resilient-animals"],
        systemsSpeciesSlugs: ["crocodile", "sunda-pangolin", "mantis-shrimp"]
    }),
    createRankingPage({
        slug: "stealthiest-hunters",
        title: "Stealthiest Hunters in the Animal World: Top 10 Ranked",
        description: "A structured ranking of the stealthiest hunters in the animal world, focusing on concealment, approach discipline, ambush control, and the ability to stay unread until the final moment.",
        category: "stealth",
        searchIntents: [
            "stealthiest hunters",
            "stealthiest animals",
            "best ambush predators",
            "animals with the best stealth",
            "most silent hunters"
        ],
        quickAnswer: "Tigers, leopards, crocodiles, octopuses, jaguars, snow leopards, owls, mantises, and king cobras all belong near the top of the stealth conversation. The best answer depends on whether you mean silent approach, camouflage, ambush timing, or concealment in water, forest, or open ground.",
        introduction: [
            "Stealth is a full hunting system, not just camouflage. The best stealth hunters move with discipline, manage spacing, and choose moments that keep prey from recognizing danger until it is too late.",
            "That is why this page focuses on approach quality and ambush control rather than simply listing animals with good coloration."
        ],
        methodology: [
            "Ranking balances concealment, movement quietness, patience, ambush timing, and how consistently the animal gets into striking range without triggering prey escape.",
            "Camouflage helps, but it is not enough by itself. Some animals rank highly because their timing and movement discipline are even more important than their appearance.",
            "Different environments create different stealth champions, so the quick answer highlights a top tier instead of one fake absolute."
        ],
        entries: [
            {rank: 1, speciesSlug: "tiger", primaryMetric: "Heavy-body silent ambush", shortReason: "Tiger is the clearest overall stealth-hunter answer because it stays quiet, patient, and devastating at close range despite its size."},
            {rank: 2, speciesSlug: "leopard", primaryMetric: "Cover-rich stalking control", shortReason: "Leopard is one of the most complete stealth predators alive because it uses terrain, timing, and body control so efficiently."},
            {rank: 3, speciesSlug: "crocodile", primaryMetric: "Water-edge concealment", shortReason: "Crocodile belongs near the top because prey often realizes the threat only when the attack is already happening."},
            {rank: 4, speciesSlug: "octopus", primaryMetric: "Adaptive concealment and approach", shortReason: "Octopus may be the smartest stealth answer in the sea because it changes texture, posture, and angle while closing distance."},
            {rank: 5, speciesSlug: "jaguar", primaryMetric: "Dense-cover ambush strength", shortReason: "Jaguar is especially dangerous where broken cover lets it get close before committing force."},
            {rank: 6, speciesSlug: "snow-leopard", primaryMetric: "Mountain concealment", shortReason: "Snow leopard earns its place because terrain, coloration, and patience work together at high altitude."},
            {rank: 7, speciesSlug: "barn-owl", primaryMetric: "Low-noise night approach", shortReason: "Barn owl remains one of the clearest examples of stealth through silence."},
            {rank: 8, speciesSlug: "orchid-mantis", primaryMetric: "Disguise-led ambush", shortReason: "Orchid mantis turns visual deception into one of the most elegant stealth systems in the insect world."},
            {rank: 9, speciesSlug: "praying-mantis", primaryMetric: "Stillness and strike timing", shortReason: "Praying mantis belongs because stillness plus perfect short-range timing can be as important as body power."},
            {rank: 10, speciesSlug: "king-cobra", primaryMetric: "Measured close-range approach", shortReason: "King cobra rounds out the list because stealth is not only fur and feathers. Controlled approach matters in snake predation too."}
        ],
        breakdown: [
            "If the question is about a large land stealth hunter, tiger is the clearest answer. If it is about general stalking elegance, leopard can challenge it. If it is about water-edge ambush, crocodile becomes far more compelling.",
            "That is why this page overlaps with camouflage and hunting rankings without collapsing into either one."
        ],
        faq: [
            {
                question: "What is the stealthiest hunter in the world?",
                answer: "Tiger is one of the strongest overall answers, but leopard, crocodile, octopus, and barn owl dominate different stealth environments."
            },
            {
                question: "Is camouflage enough to make an animal stealthy?",
                answer: "No. Stealth also depends on timing, movement control, and the ability to close distance without triggering escape."
            }
        ],
        relatedChallengeSlugs: [
            "tiger-vs-leopard",
            "jaguar-vs-crocodile",
            "octopus-vs-crab"
        ],
        relatedRankingSlugs: ["best-hunters", "animals-with-best-camouflage"],
        systemsSpeciesSlugs: ["tiger", "leopard", "octopus"]
    }),
    createRankingPage({
        slug: "animals-with-best-teamwork",
        title: "Animals with the Best Teamwork: Top 10 Ranked",
        headline: "100 Animals with the Best Teamwork",
        seoTitle: "Animals with the Best Teamwork: Top 100 Ranked",
        immediateQuestion: "Which animals have the best teamwork?",
        rankingFactors: [
            "Group hunting, shared labor, and role coordination",
            "AnimalDex intelligence and dominance profiles",
            "Pack, pod, colony, and cooperation signals from species guides"
        ],
        description: "Orcas are nature's best team players, ahead of wolves, African wild dogs, leafcutter ants and honey bees. All 100 ranked by how they hunt and build together.",
        category: "teamwork",
        searchIntents: [
            "animals with the best teamwork",
            "best teamwork in the animal kingdom",
            "most cooperative animals",
            "animals that work together best",
            "best pack hunters"
        ],
        quickAnswer: "Orca is the strongest overall teamwork answer in this ranking because pod strategy and execution scale together. Wolf and African wild dog lead pack hunting; leafcutter ant and honey bee lead collective labor.",
        introduction: [
            "Teamwork is not just living in a group. The animals that rank here turn group structure into hunting success, shared labor, defense, or task specialization.",
            "The editorial top is pinned. The rest of the top 100 uses AnimalDex intelligence and dominance profiles, boosted when species-guide text points to packs, pods, colonies, or cooperation."
        ],
        methodology: [
            "Ranking balances communication, role coordination, and whether the group does things individuals clearly could not do alone.",
            "Vertebrate hunters and social insects both belong, because teamwork does not require mammal-style social intelligence to be impressive.",
            "The remaining top 100 is filled from AnimalDex intelligence and dominance profiles plus cooperation-related species-guide signals."
        ],
        entries: [
            {rank: 1, speciesSlug: "orca", primaryMetric: "Pod-level coordinated strategy", shortReason: "Orca is the clearest top teamwork answer because group intelligence and execution scale together so effectively."},
            {rank: 2, speciesSlug: "wolf", primaryMetric: "Pack pursuit coordination", shortReason: "Wolf remains one of the best vertebrate teamwork models because pack structure directly changes hunting outcomes."},
            {rank: 3, speciesSlug: "african-wild-dog", primaryMetric: "High-efficiency pursuit teamwork", shortReason: "African wild dogs are famous for a reason: their group coordination is fast, functional, and relentless."},
            {rank: 4, speciesSlug: "dolphin", primaryMetric: "Flexible cooperative behavior", shortReason: "Dolphins pair communication with fluid teamwork across hunting and social contexts."},
            {rank: 5, speciesSlug: "lion", primaryMetric: "Pride-based pressure and defense", shortReason: "Lions earn a place because territorial control and hunting improve dramatically when pride structure is working well."},
            {rank: 6, speciesSlug: "spotted-hyena", primaryMetric: "Clan pressure and persistence", shortReason: "Spotted hyenas show that highly effective teamwork does not need polished optics to be real."},
            {rank: 7, speciesSlug: "elephant", primaryMetric: "Social memory and group care", shortReason: "Elephant teamwork matters because coordination is not only about hunting. It also includes movement, defense, and social care."},
            {rank: 8, speciesSlug: "meerkat", primaryMetric: "Shared vigilance system", shortReason: "Meerkats turn lookout behavior into a clear group survival advantage."},
            {rank: 9, speciesSlug: "leafcutter-ant", primaryMetric: "Task specialization at scale", shortReason: "Leafcutter ants show one of the strongest labor-division systems in the animal world."},
            {rank: 10, speciesSlug: "honey-bee", primaryMetric: "Communication-linked collective work", shortReason: "Honey bees deserve a place because communication and colony coordination are central to how they function."}
        ],
        breakdown: [
            "If the ranking focuses on strategic vertebrate teamwork, orca and wolf are hard to beat. If it focuses on collective labor, leafcutter ant and honey bee rise quickly. Both answers are right: teamwork takes more than one form.",
            "The best teamwork answer changes with the kind of teamwork being measured."
        ],
        faq: [
            {
                question: "Which animals have the best teamwork?",
                answer: "Orcas, wolves, African wild dogs, dolphins, and highly organized social insects all belong near the top depending on the teamwork category."
            },
            {
                question: "Are pack hunters always the best teamwork animals?",
                answer: "No. Pack hunters are strong teamwork examples, but social insects often exceed them in division of labor and collective organization."
            }
        ],
        relatedChallengeSlugs: [
            "wolf-vs-hyena",
            "wolf-vs-african-wild-dog",
            "orca-vs-great-white-shark"
        ],
        relatedRankingSlugs: ["smartest-animals", "most-adaptable-animals"],
        systemsSpeciesSlugs: ["orca", "wolf", "african-wild-dog"]
    }),
    createRankingPage({
        slug: "most-adaptable-animals",
        title: "Most Adaptable Animals in the World: Top 10 Ranked",
        blogLinks: [
            {
                slug: "what-is-the-most-adaptable-animal",
                title: "What Is the Most Adaptable Animal? 10 Most Adaptable Animals",
                description: "Red fox, crow, wolf and peregrine: why generalists thrive from tundra to city streets, and how adaptability is measured."
            }
        ],
        headline: "100 Most Adaptable Animals",
        seoTitle: "Most Adaptable Animals in the World: Top 100 Ranked",
        immediateQuestion: "What is the most adaptable animal?",
        rankingFactors: [
            "Habitat and diet flexibility",
            "Behavioral adjustment in changing conditions",
            "AnimalDex intelligence and dominance profiles plus generalist and urban signals"
        ],
        description: "The red fox is the most adaptable animal in our ranking, ahead of crows, wolves, peregrine falcons and leopards: the generalists that thrive anywhere.",
        category: "adaptability",
        searchIntents: [
            "most adaptable animals",
            "most adaptable animal",
            "adaptable animals",
            "what animal is the most adaptable",
            "what animal is the best at adapting",
            "animals that survive in many habitats"
        ],
        quickAnswer: "Red fox ranks #1 in this AnimalDex list because it stays effective across wild, rural, and human-modified landscapes. Crow, wolf, peregrine falcon, and leopard are close behind for learning, range, or hunting flexibility.",
        introduction: [
            "Adaptability is staying effective as conditions change: new habitat, new diet, new pressure, or life next to people.",
            "The editorial top is pinned, starting with red fox. The rest of the top 100 uses AnimalDex intelligence and dominance profiles, boosted when species-guide text points to generalists, urban success, or wide range."
        ],
        methodology: [
            "Ranking balances habitat range, diet or behavior flexibility, problem solving, and evidence the species still works under new conditions.",
            "A specialist can be brilliant and still rank lower here unless it actually adjusts across contexts.",
            "The remaining top 100 is filled from AnimalDex intelligence and dominance profiles plus adaptability-related species-guide signals. Urban success, marine flexibility, and broad ecological range are not identical skills."
        ],
        entries: [
            {rank: 1, speciesSlug: "red-fox", primaryMetric: "Human-edge and habitat flexibility", shortReason: "Red fox is one of the clearest adaptability answers because it thrives across wild, rural, and human-modified landscapes."},
            {rank: 2, speciesSlug: "crow", primaryMetric: "Problem-solving in changing environments", shortReason: "Crows stay near the top because learning and opportunism make them remarkably hard to lock out of new conditions."},
            {rank: 3, speciesSlug: "wolf", primaryMetric: "Behavioral and range flexibility", shortReason: "Wolf belongs because it adjusts strategy, movement, and prey pressure across very different landscapes."},
            {rank: 4, speciesSlug: "peregrine-falcon", primaryMetric: "Urban and wild aerial adaptation", shortReason: "Peregrine falcons adapted exceptionally well to city structures that mimic cliff-based hunting space."},
            {rank: 5, speciesSlug: "leopard", primaryMetric: "Habitat-spanning predatory flexibility", shortReason: "Leopard earns a top-tier slot because it remains effective in forests, rocky ground, and human-edge terrain."},
            {rank: 6, speciesSlug: "octopus", primaryMetric: "Behavioral adjustment under pressure", shortReason: "Octopus belongs because it solves new spatial and tactical problems very quickly."},
            {rank: 7, speciesSlug: "dolphin", primaryMetric: "Social and hunting flexibility", shortReason: "Dolphins adapt through learning, group behavior, and highly responsive movement in changing marine contexts."},
            {rank: 8, speciesSlug: "american-bullfrog", primaryMetric: "Broad environmental tolerance", shortReason: "American bullfrog is a practical adaptability example because it handles a wide range of freshwater conditions."},
            {rank: 9, speciesSlug: "lionfish", primaryMetric: "Expansion into new systems", shortReason: "Lionfish deserves a place because invasive success is one harsh proof of biological adaptability."},
            {rank: 10, speciesSlug: "crocodile", primaryMetric: "Long-term ecological persistence", shortReason: "Crocodile rounds out the list because it remains effective across time and across varied aquatic edge environments."}
        ],
        breakdown: [
            "If the question is about living alongside change, red fox and crow become very persuasive answers. If it is about adaptive problem solving, octopus and dolphin rise. If it is about broad predatory flexibility, leopard and wolf deserve more attention than generic lists usually give them.",
            "There is no single way to be adaptable, which is why such different animals share the top of this list."
        ],
        faq: [
            {
                question: "What is the most adaptable animal in the world?",
                answer: "Red fox and crow are two of the strongest broad adaptability answers, but wolf, leopard, octopus, and peregrine falcon also have very strong cases."
            },
            {
                question: "Does adaptability mean intelligence?",
                answer: "Not always. Intelligence helps, but adaptability also includes habitat tolerance, diet flexibility, and behavioral range."
            }
        ],
        relatedChallengeSlugs: [
            "fox-vs-wolf",
            "crocodile-vs-alligator",
            "wolf-vs-coyote"
        ],
        relatedRankingSlugs: ["smartest-animals", "most-resilient-animals"],
        systemsSpeciesSlugs: ["red-fox", "crow", "octopus"]
    }),
    createRankingPage({
        slug: "animals-with-best-camouflage",
        title: "Animals with the Best Camouflage: Top 10 Ranked",
        description: "A structured ranking of animals with the best camouflage, focusing on concealment quality, background matching, adaptive color change, and how often camouflage changes outcomes.",
        category: "camouflage",
        searchIntents: [
            "animals with the best camouflage",
            "best camouflage animals",
            "animals that blend in the best",
            "best camouflaged animals",
            "which animal has the best camouflage"
        ],
        quickAnswer: "Octopuses, cuttlefish, chameleons, orchid mantises, praying mantises, snow leopards, glass frogs, green anacondas, leopard geckos, and frilled lizards all belong in the camouflage conversation. The strongest answer depends on whether you value rapid active change, stillness-based blending, or terrain-specific concealment.",
        introduction: [
            "Camouflage is one of the easiest animal topics to make viral and useless at the same time. The serious version of the topic is about survival value, not just a cool photo where the animal is hard to spot.",
            "This ranking focuses on concealment that actually changes predation, escape, or approach outcomes."
        ],
        methodology: [
            "Ranking balances how hard the animal is to detect, how flexible its camouflage system is, and how directly that concealment improves survival or hunting success.",
            "Active camouflage and static camouflage are both included, but they are not treated as identical. The methodology gives extra weight to species that can adjust rather than only match one environment well.",
            "The page avoids rewarding novelty alone. The key question is whether the camouflage works in real biological stakes."
        ],
        entries: [
            {rank: 1, speciesSlug: "octopus", primaryMetric: "Rapid adaptive concealment", shortReason: "Octopus is the clearest top answer because it can change color, texture, and posture to solve camouflage in real time."},
            {rank: 2, speciesSlug: "cuttlefish", primaryMetric: "High-speed pattern shifting", shortReason: "Cuttlefish remains near the top because its body-display control is one of nature's most impressive concealment systems."},
            {rank: 3, speciesSlug: "chameleon", primaryMetric: "Targeted color adjustment", shortReason: "Chameleon deserves a top slot because it combines camouflage with exceptional visual control and branch-level positioning."},
            {rank: 4, speciesSlug: "orchid-mantis", primaryMetric: "Mimicry-led concealment", shortReason: "Orchid mantis turns disguise into a hunting strategy, not just passive invisibility."},
            {rank: 5, speciesSlug: "praying-mantis", primaryMetric: "Stillness and shape blending", shortReason: "Praying mantis stays high because posture and stillness make its camouflage functionally strong."},
            {rank: 6, speciesSlug: "snow-leopard", primaryMetric: "Terrain-matched mountain concealment", shortReason: "Snow leopard is a powerful large-animal camouflage answer because its coat truly fits its hunting ground."},
            {rank: 7, speciesSlug: "glass-frog", primaryMetric: "Transparency-linked concealment", shortReason: "Glass frog belongs because transparency is a different and very effective camouflage solution."},
            {rank: 8, speciesSlug: "green-anaconda", primaryMetric: "Murky-water and vegetation blending", shortReason: "Green anaconda earns a place because its concealment is highly effective in the right wet habitat."},
            {rank: 9, speciesSlug: "leopard-gecko", primaryMetric: "Ground-pattern blending", shortReason: "Leopard gecko rounds out the reptile side of the ranking with practical substrate camouflage."},
            {rank: 10, speciesSlug: "frilled-lizard", primaryMetric: "Dry habitat blending", shortReason: "Frilled lizard belongs because when the display is not engaged, its body can disappear into the right rough environment."}
        ],
        breakdown: [
            "If readers want the strongest active camouflage answer, octopus and cuttlefish dominate. If they want a land-based concealment answer, chameleon, orchid mantis, and snow leopard rise quickly. Large-animal camouflage is much harder than insect or cephalopod camouflage, which is why snow leopard stands out.",
            "That context matters more than a simple game of 'spot the animal'."
        ],
        faq: [
            {
                question: "Which animal has the best camouflage?",
                answer: "Octopus is one of the clearest overall answers because it combines rapid color, texture, and posture change in real time."
            },
            {
                question: "Are chameleons better camouflaged than octopuses?",
                answer: "Chameleons are excellent land-camouflage animals, but octopuses and cuttlefish usually have the stronger active-change argument overall."
            }
        ],
        relatedChallengeSlugs: [
            "octopus-vs-crab",
            "green-anaconda-vs-crocodile",
            "tiger-vs-leopard"
        ],
        relatedRankingSlugs: ["stealthiest-hunters", "most-agile-animals"],
        systemsSpeciesSlugs: ["octopus", "cuttlefish", "chameleon"]
    }),
    createRankingPage({
        slug: "animals-with-strongest-kick-or-strike",
        title: "Animals with the Strongest Kick or Strike: Top 10 Ranked",
        description: "A structured ranking of animals with the strongest kick or strike, balancing impact, delivery speed, mechanical efficiency, and how dangerous the blow is in real contact.",
        category: "strike",
        searchIntents: [
            "animals with the strongest kick",
            "animals with the strongest strike",
            "strongest kick in the animal kingdom",
            "hardest hitting animals",
            "strongest animal punch or kick"
        ],
        quickAnswer: "If you want the most explosive compact strike, mantis shrimp is the answer. If you mean the most dangerous large-body kick, red kangaroo, giraffe, secretary bird, plains zebra, and southern cassowary all belong near the top. The page separates those categories because small-body strike speed and large-body impact are different problems.",
        introduction: [
            "This topic becomes misleading fast if it treats a mantis shrimp club, a kangaroo kick, and a giraffe stomp as the same kind of event. They are all strikes, but the mechanics are radically different.",
            "So the ranking rewards real impact systems while being explicit about why compact high-speed strikes and large-animal kicks cannot be collapsed into one shallow metric."
        ],
        methodology: [
            "Ranking balances delivered impact, target damage potential, repeatability, accuracy, and how effectively the strike solves a real biological problem such as defense, prey handling, or territorial conflict.",
            "A tiny animal can outrank a huge one if its strike system is mechanically extraordinary, but the quick answer separates compact strike specialists from large-body kick specialists because the two cannot be compared fairly.",
            "The goal is not to reward flashy motion. It is to rank strikes that clearly matter in the wild."
        ],
        entries: [
            {rank: 1, speciesSlug: "mantis-shrimp", primaryMetric: "Explosive club strike", shortReason: "Mantis shrimp is the clearest overall answer because its strike mechanics are famously extreme relative to body size."},
            {rank: 2, speciesSlug: "red-kangaroo", primaryMetric: "Powerful hind-leg kick", shortReason: "Red kangaroo remains one of the most credible large-animal kick answers because the whole body is built around leg power."},
            {rank: 3, speciesSlug: "giraffe", primaryMetric: "Long-limb impact force", shortReason: "Giraffe deserves more respect here because a committed kick from that frame is a serious event."},
            {rank: 4, speciesSlug: "secretary-bird", primaryMetric: "Precision stomping strike", shortReason: "Secretary bird earns a top-tier slot because its foot strikes are fast, accurate, and built for dangerous prey."},
            {rank: 5, speciesSlug: "plains-zebra", primaryMetric: "Defensive hind kick", shortReason: "Plains zebra stays high because its kick is a legitimate defensive weapon, not just a scare tactic."},
            {rank: 6, speciesSlug: "southern-cassowary", primaryMetric: "Leg-driven slash and kick", shortReason: "Southern cassowary belongs because its legs turn close contact into a real hazard."},
            {rank: 7, speciesSlug: "boxer-crab", primaryMetric: "Close-range punching action", shortReason: "Boxer crab is small, but the way it uses its front end in close space still makes it a worthwhile strike entry."},
            {rank: 8, speciesSlug: "gorilla", primaryMetric: "Heavy arm-driven blow", shortReason: "Gorilla is not a specialist kicker, but its close-range striking power still deserves consideration in a broader strike ranking."},
            {rank: 9, speciesSlug: "tiger", primaryMetric: "Heavy paw strike", shortReason: "Tiger belongs because a committed paw strike carries both mass and violent finishing potential."},
            {rank: 10, speciesSlug: "king-cobra", primaryMetric: "Fast venom-delivery strike", shortReason: "King cobra rounds out the list because its strike matters for what happens immediately after contact, not only for blunt impact."}
        ],
        breakdown: [
            "Mantis shrimp is the easy answer for compact strike performance. Red kangaroo and giraffe are better answers if you mean powerful large-animal kicks. Secretary bird becomes especially compelling when accuracy under dangerous prey pressure matters.",
            "Without that separation this would be a random list of hard-hitting animals."
        ],
        faq: [
            {
                question: "Which animal has the strongest strike?",
                answer: "Mantis shrimp is the clearest answer for explosive compact strikes, while red kangaroo and giraffe are among the strongest large-animal kick answers."
            },
            {
                question: "What animal has the strongest kick?",
                answer: "Red kangaroo is one of the strongest overall answers, with giraffe, zebra, secretary bird, and southern cassowary also ranking highly."
            }
        ],
        relatedChallengeSlugs: [
            "mantis-shrimp-vs-boxer-crab",
            "gorilla-vs-tiger",
            "python-vs-cobra"
        ],
        relatedRankingSlugs: ["most-agile-animals", "best-hunters"],
        systemsSpeciesSlugs: ["mantis-shrimp", "red-kangaroo", "secretary-bird"]
    }),
    createRankingPage({
        slug: "largest-introduced-and-invasive-animals",
        featuredImage: tierListHeroImage("largest-introduced-and-invasive-animals"),
        title: "Largest Introduced and Invasive Animals in the World: Top 10 Ranked",
        description: "A structured ranking of the largest introduced and invasive animals, prioritizing body size first while still accounting for how disruptive those animals can become outside their native range.",
        category: "invasive",
        searchIntents: [
            "largest invasive animals",
            "biggest invasive species",
            "largest introduced animals in the world",
            "largest non native animals",
            "most invasive big animals"
        ],
        quickAnswer: "If the question is specifically about big-bodied invasive or feral animals, dromedary camel is one of the clearest answers. Reticulated python, sika deer, red fox, and other large or mid-sized nonnative animals follow depending on whether you emphasize raw body size or ecological disruption.",
        introduction: [
            "This page answers a more specific question than a normal invasive-species list. It is built for readers who care about the largest nonnative animals first, not just the most notorious small invaders.",
            "That means body scale carries unusual weight here. A feral camel and a lionfish are both invasive stories, but they reshape systems in very different physical ways."
        ],
        methodology: [
            "Ranking prioritizes large body size first, then adjusts for ecological footprint, establishment strength, and how clearly the species is known for nonnative spread or feral pressure.",
            "Because AnimalDex covers far more than invasive species, the back half of the ranking includes animals best understood as introduced or feral pressure species in at least part of their range, not only as universally dominant invaders everywhere.",
            "The goal is to answer the user's likely intent honestly: which invasive or introduced animals feel physically biggest and most system-changing, not which tiny pest spreads fastest."
        ],
        entries: [
            {rank: 1, speciesSlug: "dromedary-camel", primaryMetric: "Massive feral grazer footprint", shortReason: "Dromedary camel is the clearest large-bodied answer because feral populations can impose huge grazing, trampling, and water-use pressure at true megafauna scale."},
            {rank: 2, speciesSlug: "reticulated-python", primaryMetric: "Giant constrictor invasive risk", shortReason: "Reticulated python belongs near the top because its sheer size changes what an introduced predator can do in a warm-climate ecosystem."},
            {rank: 3, speciesSlug: "sika-deer", primaryMetric: "Large introduced browser", shortReason: "Sika deer earns a high slot because introduced populations can reshape vegetation and compete with native herbivores at real mammal scale."},
            {rank: 4, speciesSlug: "red-fox", primaryMetric: "Wide-ranging mesopredator spread", shortReason: "Red fox is not enormous, but it is one of the strongest large-terrestrial invasive conversation pieces because it combines flexibility with predatory pressure."},
            {rank: 5, speciesSlug: "reindeer", primaryMetric: "Introduced grazing pressure", shortReason: "Reindeer matters here because introduced island and managed populations can change fragile northern vegetation systems fast."},
            {rank: 6, speciesSlug: "yak", primaryMetric: "Heavy feral highland grazer", shortReason: "Yak fits the list because feral or introduced herds can impose outsized pressure simply through body mass and hard-environment durability."},
            {rank: 7, speciesSlug: "llama", primaryMetric: "Introduced browsing and grazing pressure", shortReason: "Llama rounds out the large-mammal tier because even domestic-origin animals can become meaningful ecological movers once introduced widely enough."},
            {rank: 8, speciesSlug: "american-bullfrog", primaryMetric: "Large invasive amphibian", shortReason: "American bullfrog is smaller than the mammals above it, but for an amphibian it is a heavyweight invader with major predatory and competitive impact."},
            {rank: 9, speciesSlug: "cane-toad", primaryMetric: "Large toxic colonizer", shortReason: "Cane toad stays high because its body size, toxicity, and disturbance tolerance make it unusually consequential for a toad."},
            {rank: 10, speciesSlug: "lionfish", primaryMetric: "Spiny reef invader", shortReason: "Lionfish closes the list because it is not physically huge, but in marine settings it behaves like a visibly outsized invader relative to reef prey."}
        ],
        breakdown: [
            "For sheer size, dromedary camel is the clearest answer here because it combines huge body size with well-known feral ecosystem pressure. Reticulated python is the strongest predatory alternative if you are thinking of giant invasive hunters instead of grazing animals.",
            "That is why this page is not identical to a general invasive-species list. Size first changes the ordering a lot."
        ],
        faq: [
            {
                question: "What is the largest invasive animal in the world?",
                answer: "In this ranking set, the dromedary camel is the clearest answer among big-bodied invasive or feral animals."
            },
            {
                question: "Why are large invasive animals different from typical invasive species lists?",
                answer: "Because body size changes the kind of damage they do. Trampling, heavy grazing, and large-predator pressure are different problems from the spread of small pests."
            }
        ],
        relatedRankingSlugs: ["most-invasive-species", "most-adaptable-animals"],
        systemsSpeciesSlugs: ["dromedary-camel", "reticulated-python", "sika-deer"]
    }),
    createRankingPage({
        slug: "most-invasive-species",
        featuredImage: tierListHeroImage("most-invasive-species"),
        title: "Most Invasive Species in the World: Top 10 Ranked",
        description: "A structured ranking of the most invasive species in the world, balancing establishment success, ecological disruption, spread potential, and how difficult the species is to remove once it takes hold.",
        category: "invasive",
        searchIntents: [
            "most invasive species",
            "most invasive animals",
            "worst invasive species in the world",
            "most destructive non native animals",
            "top invasive species"
        ],
        quickAnswer: "If you want the clearest invasive animals on this list, lionfish, cane toad, and American bullfrog belong near the top because they combine spread, ecological disruption, and removal difficulty. Red fox, reticulated python, and other introduced vertebrates remain highly relevant depending on region.",
        introduction: [
            "Invasive-species rankings work best when they focus on ecological disruption rather than pure popularity. A species becomes important here because it spreads, establishes, and keeps changing systems after arrival.",
            "That is why some relatively small animals outrank much larger ones. Invasiveness is about footprint and persistence, not only body size."
        ],
        methodology: [
            "Ranking weight comes from establishment success outside native range, documented ecological pressure, predator or prey disruption, competitive effect, and practical difficulty of control.",
            "This page stays animal-focused rather than trying to cover plants, fungi, and microbes. It is also limited to species on AnimalDex, so the list is best read as a strong animal-focused answer rather than a universal invasive-species census.",
            "Where a species is better understood as regionally feral or introduced rather than one uniform global invader, the short reason states that context."
        ],
        entries: [
            {rank: 1, speciesSlug: "lionfish", primaryMetric: "High reef predation pressure", shortReason: "Lionfish leads because it combines fast establishment, broad prey pressure, and stubborn control problems in invaded reef systems."},
            {rank: 2, speciesSlug: "cane-toad", primaryMetric: "Toxic rapid spread", shortReason: "Cane toad stays near the top because its toxicity and disturbance tolerance let it damage food webs far beyond a normal toad footprint."},
            {rank: 3, speciesSlug: "american-bullfrog", primaryMetric: "Aggressive amphibian expansion", shortReason: "American bullfrog belongs in the top tier because it is a broad-eating, hard-to-remove invader in many freshwater systems."},
            {rank: 4, speciesSlug: "red-fox", primaryMetric: "Introduced predator pressure", shortReason: "Red fox ranks highly because it is an unusually effective adaptable predator in regions where native prey evolved without that exact pressure."},
            {rank: 5, speciesSlug: "reticulated-python", primaryMetric: "Large-bodied introduced predator", shortReason: "Reticulated python is a major invasive conversation piece because once large constrictors establish, control gets difficult very quickly."},
            {rank: 6, speciesSlug: "sika-deer", primaryMetric: "Vegetation and competition pressure", shortReason: "Sika deer matters because introduced deer can alter browse patterns, compete with natives, and persist across mixed landscapes."},
            {rank: 7, speciesSlug: "dromedary-camel", primaryMetric: "Feral megaherbivore impact", shortReason: "Dromedary camel stays relevant because feral populations can impose large-scale water and vegetation pressure in arid systems."},
            {rank: 8, speciesSlug: "honey-bee", primaryMetric: "Pollinator competition footprint", shortReason: "Honey bee is not a classic shock-value invader, but introduced populations can still reshape pollination competition in sensitive environments."},
            {rank: 9, speciesSlug: "reindeer", primaryMetric: "Island and tundra grazing pressure", shortReason: "Reindeer earns a late slot because introduced populations can heavily pressure fragile northern vegetation where recovery is slow."},
            {rank: 10, speciesSlug: "yak", primaryMetric: "Feral grazer persistence", shortReason: "Yak rounds out the list as a hard-environment grazer whose introduced presence can matter more than readers expect in thin ecological systems."}
        ],
        breakdown: [
            "Lionfish is the clearest answer here because it disrupts reef systems with a combination of predation pressure, rapid establishment, and frustrating control limits. Cane toad and American bullfrog stay close because they translate adaptability into broad ecosystem consequences.",
            "If a reader mainly cares about large mammals, this ranking is not the best entry point. That is why the related page on the largest introduced and invasive animals exists separately."
        ],
        faq: [
            {
                question: "What is the most invasive animal in the world?",
                answer: "On this list, lionfish is the clearest case because its invaded-range impact is so consistently severe."
            },
            {
                question: "Why do smaller invasive animals often outrank bigger ones?",
                answer: "Because spread speed, reproduction, and ecological disruption usually matter more than raw body size."
            }
        ],
        relatedRankingSlugs: ["largest-introduced-and-invasive-animals", "most-adaptable-animals"],
        systemsSpeciesSlugs: ["lionfish", "cane-toad", "american-bullfrog"]
    }),
    createRankingPage({
        slug: "animals-with-highest-mating-drive",
        featuredImage: tierListHeroImage("animals-with-highest-mating-drive"),
        title: "Animals with the Highest Mating Drive: Top 10 Ranked",
        headline: "Which Animal Has the Most Sex? The Most Sexually Active Animals, Ranked",
        seoTitle: "Which Animal Has the Most Sex? Most Sexually Active Animals Ranked",
        immediateQuestion: "Which animal has the most sex?",
        rankingFactors: [
            "Mating frequency and how often sexual behavior appears outside breeding windows",
            "Intensity of courtship, competition, and breeding-season urgency",
            "How central reproduction is to the species' social life or life cycle"
        ],
        description: "Bonobos, lions and dolphins top our ranking of the most sexually active animals — ranked by mating frequency, intensity and drive, with the reasoning behind each entry.",
        category: "reproduction",
        expandedEntryLimit: 10,
        searchIntents: [
            "which animal has the most sex",
            "most sexually active animal",
            "animal with the highest sex drive",
            "animals with the highest libido",
            "animals with highest mating drive",
            "most sexual animals",
            "animals that mate the most",
            "highest libido in the animal kingdom"
        ],
        quickAnswer: "Bonobos belong near the top because sexual behavior is deeply woven into their social system. Dolphins, chimpanzees, lions, explosive-breeding amphibians, and show-heavy insects all remain strong answers depending on whether you mean frequency, intensity, or how central mating behavior is to daily life.",
        introduction: [
            "This topic gets messy when it treats human libido and animal reproduction as exactly the same thing. The better version asks which animals show the strongest mating drive, most frequent sexual behavior, or most intense breeding-centered behavior.",
            "Some animals rank high because they mate often. Others rank high because the whole life cycle or social structure revolves around reproductive intensity."
        ],
        methodology: [
            "Ranking balances mating frequency, courtship persistence, sexual competition, reproductive urgency, and how strongly breeding behavior shapes the species' social or seasonal life.",
            "This is not a fertility ranking. Large litter size or egg count alone does not automatically mean a stronger mating drive.",
            "Where the answer depends on seasonality versus year-round behavior, that distinction is made explicit in the entry."
        ],
        entries: [
            {rank: 1, speciesSlug: "bonobo", primaryMetric: "Sex central to social life", shortReason: "Bonobo takes the top slot because sexual behavior functions as both bonding system and tension-management tool, not only reproduction."},
            {rank: 2, speciesSlug: "dolphin", primaryMetric: "Frequent social sexual behavior", shortReason: "Dolphin stays near the top because sexual behavior appears often in social play, hierarchy, and bonding rather than only narrow breeding windows."},
            {rank: 3, speciesSlug: "chimpanzee", primaryMetric: "Intense mating competition", shortReason: "Chimpanzees rank highly because mating behavior is frequent, strategic, and deeply tied to social politics."},
            {rank: 4, speciesSlug: "lion", primaryMetric: "Repeated short-cycle mating bouts", shortReason: "Lion earns a top-tier place because mating bouts can be extremely frequent over concentrated breeding windows."},
            {rank: 5, speciesSlug: "red-kangaroo", primaryMetric: "Persistent reproductive opportunism", shortReason: "Red kangaroo belongs here because reproductive timing stays unusually flexible in response to environmental opportunity."},
            {rank: 6, speciesSlug: "american-bullfrog", primaryMetric: "Explosive breeding pressure", shortReason: "American bullfrog rises because breeding season turns the species into a loud, persistent reproductive engine around water."},
            {rank: 7, speciesSlug: "cane-toad", primaryMetric: "High-output breeding strategy", shortReason: "Cane toad is a strong ranking entry because reproduction is one of the main reasons it spreads so effectively."},
            {rank: 8, speciesSlug: "firefly", primaryMetric: "Courtship signaling built around mating", shortReason: "Firefly matters because much of its visible adult life is essentially a mating communication system."},
            {rank: 9, speciesSlug: "cicada", primaryMetric: "Adult stage dominated by reproduction", shortReason: "Cicada makes the list because emergence, signaling, and adult activity are overwhelmingly focused on reproductive success."},
            {rank: 10, speciesSlug: "honey-bee", primaryMetric: "Colony-scale reproductive pressure", shortReason: "Honey bee closes the ranking because mating is not constant at the individual level, but the species' entire social machinery still revolves around reproductive success."}
        ],
        breakdown: [
            "Bonobo is the clearest high-libido answer if the reader means frequent social sexual behavior. Lion is stronger if the reader means repeated intense mating bouts in a compressed window. Bullfrogs and cane toads become more compelling if the question is about breeding urgency at season scale.",
            "That is why there is no single clean metric. Frequency, intensity, and reproductive centrality are related but not identical."
        ],
        faq: [
            {
                question: "Which animal has the most sex?",
                answer: "Bonobos. Sexual behavior runs through bonobo social life as greeting, bonding, and conflict resolution, so they mate far more often than reproduction alone would require. Lions mate the most intensely over a short window, with pairs copulating dozens of times a day for several days while a female is in estrus."
            },
            {
                question: "What is the most sexually active animal?",
                answer: "Bonobos for frequency across everyday life, lions for the most concentrated mating bouts, and dolphins for how often sexual behavior shows up in social play. Which one is 'most active' depends on whether you measure frequency, intensity, or how much of the animal's life revolves around mating."
            },
            {
                question: "Which animal has the highest sex drive?",
                answer: "Bonobo is the strongest single answer, because sexual behavior is unusually central to its social system rather than limited to a breeding season. Among seasonal breeders, lions, bullfrogs, and cane toads show the most relentless drive while the window is open."
            },
            {
                question: "Which animal has the highest libido?",
                answer: "Bonobo is one of the strongest answers because sexual behavior is unusually central to everyday social life."
            },
            {
                question: "Do animals with the highest mating drive always reproduce the most?",
                answer: "No. Mating frequency, fertility, and population growth are related but not the same biological question."
            }
        ],
        relatedRankingSlugs: ["animals-with-best-teamwork", "most-communicative-animals-in-the-wild"],
        blogLinks: [
            {
                slug: "which-animal-has-the-most-sex",
                title: "Which Animal Has the Most Sex?",
                description: "The long-form answer: how bonobos, lions, dolphins and explosive breeders compare on frequency, intensity and drive."
            }
        ],
        systemsSpeciesSlugs: ["bonobo", "dolphin", "lion"]
    }),
    createRankingPage({
        slug: "most-reviled-animals",
        featuredImage: tierListHeroImage("most-reviled-animals"),
        title: "Most Reviled Animals in the World: Top 10 Ranked",
        description: "A structured ranking of the animals people most often treat as the worst, balancing fear, disgust, nuisance reputation, and how strongly the species triggers negative human reactions.",
        category: "reputation",
        searchIntents: [
            "worst animals",
            "most useless animals",
            "most hated animals",
            "animals people hate the most",
            "scariest and most hated animals"
        ],
        quickAnswer: "If you mean the animals humans react to most negatively, venomous snakes, crocodilians, jellyfish, scavengers, skunks, termites, and other fear-or-disgust species usually dominate. This page ranks human revulsion and reputation, not actual ecological worth.",
        introduction: [
            "Calling an animal 'useless' is usually a human emotional reaction, not a biological truth. Even animals people hate often do important ecological work.",
            "So this page reframes the question in a more defensible way. It ranks the animals humans most often revile, fear, or treat as the worst, while keeping the biology honest."
        ],
        methodology: [
            "Ranking emphasizes human fear response, disgust triggers, nuisance reputation, cultural stigma, and how likely the animal is to be described as one of the 'worst' in ordinary conversation.",
            "This is explicitly not a measure of ecological value. A highly ranked animal can still be important or even essential in its ecosystem.",
            "Direct danger matters, but so do smell, appearance, disease association, scavenger stigma, and media reputation."
        ],
        entries: [
            {rank: 1, speciesSlug: "king-cobra", primaryMetric: "Fear and lethal reputation", shortReason: "King cobra takes the top slot because huge venomous snakes trigger one of the strongest fear reactions humans reliably show."},
            {rank: 2, speciesSlug: "black-mamba", primaryMetric: "Extreme danger reputation", shortReason: "Black mamba stays near the top because speed, venom, and mythic fear all compound into a brutally negative public image."},
            {rank: 3, speciesSlug: "crocodile", primaryMetric: "Predatory dread factor", shortReason: "Crocodile ranks highly because ambush power and survival odds in a bad encounter make people fear it in a very direct way."},
            {rank: 4, speciesSlug: "jellyfish", primaryMetric: "Pain and ocean anxiety", shortReason: "Jellyfish belongs here because it turns ordinary swimming space into a place people suddenly do not trust."},
            {rank: 5, speciesSlug: "spotted-hyena", primaryMetric: "Scavenger stigma", shortReason: "Spotted hyena is one of the clearest examples of an animal whose real intelligence is overshadowed by centuries of negative human storytelling."},
            {rank: 6, speciesSlug: "american-alligator", primaryMetric: "Ancient reptile fear", shortReason: "American alligator stays high because crocodilian body design itself tends to trigger strong human unease even where attacks are uncommon."},
            {rank: 7, speciesSlug: "white-headed-vulture", primaryMetric: "Carrion-linked revulsion", shortReason: "Vultures are ecologically useful, but visually and culturally they are still among the easiest birds for humans to treat as ominous or ugly."},
            {rank: 8, speciesSlug: "striped-skunk", primaryMetric: "Nuisance and smell reputation", shortReason: "Striped skunk earns its place because odor alone is enough to make many people rank it among the most disliked animals."},
            {rank: 9, speciesSlug: "termite", primaryMetric: "Property damage reputation", shortReason: "Termite matters because humans often treat home-damaging insects as among the most 'useless' animals on Earth."},
            {rank: 10, speciesSlug: "wolf", primaryMetric: "Historic fear and folklore", shortReason: "Wolf closes the list because folklore and livestock anxiety have made it one of the most overhated mammals in human history."}
        ],
        breakdown: [
            "Venomous snakes and crocodilians dominate because they combine direct danger with unusually deep human fear. The middle of the list shifts toward disgust, nuisance, or stigma: jellyfish for pain, skunks for smell, termites for property damage, and scavengers for reputation.",
            "That mix is why this is a ranking of reviled animals and not of 'useless' ones. Humans hate animals for very different reasons."
        ],
        faq: [
            {
                question: "What is the most hated animal in the world?",
                answer: "There is no universal winner, but giant venomous snakes are among the clearest recurring answers."
            },
            {
                question: "Are these animals actually useless?",
                answer: "No. This page ranks human dislike, not ecological importance."
            }
        ],
        relatedRankingSlugs: ["most-dangerous-animals", "deadliest-animals-to-humans-in-the-wild", "ugliest-animals"],
        systemsSpeciesSlugs: ["king-cobra", "crocodile", "termite"]
    }),
    {
        slug: "ugliest-animals",
        title: "Ugliest Animals in the World: Top 10 Ranked",
        description: "A structured ranking of the animals humans most often call ugly, balancing unusual facial structure, exposed skin, body proportions, and how strongly the species triggers an 'ugly' reaction in popular culture.",
        category: "reputation",
        searchIntents: [
            "ugliest animals",
            "ugliest animal in the world",
            "weirdest looking animals",
            "top 10 ugliest animals",
            "animals people think are ugly"
        ],
        quickAnswer: "Blobfish is the clearest popular-culture answer, but naked mole-rats, goblin sharks, aye-ayes, marabou storks, humpback anglerfish, proboscis monkeys, warthogs, vultures, and other extreme-looking species all belong in the conversation. This page ranks human aesthetic reaction, not biological value.",
        introduction: [
            "Calling an animal ugly is always a human judgment, not a biological flaw. Many of the animals that people rank this way look strange because they are specialized for darkness, scavenging, underground life, or other hard environments.",
            "So this page does not pretend ugliness is an objective scientific trait. It treats the topic as a reputation ranking built around the species people most often describe as ugly or bizarre-looking."
        ],
        methodology: [
            "Ranking emphasizes unusual facial structure, exposed or wrinkled skin, awkward proportions, and how strongly the animal is treated as ugly in ordinary conversation and popular media.",
            "This is not a measure of ecological worth, intelligence, or health. A highly ranked animal can still be highly specialized, successful, and important in its ecosystem.",
            "Public familiarity matters here. An animal can look stranger in strict anatomical terms, but rank lower if it is less commonly recognized as an 'ugly animal' example."
        ],
        entries: [
            {rank: 1, speciesSlug: "blobfish", primaryMetric: "Ultimate ugly-animal meme status", shortReason: "Blobfish takes the top slot because it became the global shorthand for 'ugly animal,' especially when pressure-adapted deep-sea bodies are shown outside their natural environment."},
            {rank: 2, speciesSlug: "naked-mole-rat", primaryMetric: "Hairless wrinkled underground body", shortReason: "Naked mole-rat stays near the top because exposed skin, protruding teeth, and tunnel-life anatomy create one of the strongest ugly-first reactions humans have."},
            {rank: 3, speciesSlug: "goblin-shark", primaryMetric: "Blade snout and projecting jaws", shortReason: "Goblin shark ranks highly because its long rostrum and sudden jaw extension look almost engineered to unsettle people."},
            {rank: 4, speciesSlug: "aye-aye", primaryMetric: "Huge eyes and skeletal probing finger", shortReason: "Aye-aye belongs near the top because its face, teeth, and elongated finger combine into one of the strangest primate silhouettes on Earth."},
            {rank: 5, speciesSlug: "marabou-stork", primaryMetric: "Bare head and hanging throat pouch", shortReason: "Marabou stork earns a high spot because its scavenger build, bald head, and dangling throat sac produce a reliably harsh human reaction."},
            {rank: 6, speciesSlug: "humpback-anglerfish", primaryMetric: "Deep-sea lure and compressed face", shortReason: "Humpback anglerfish looks severe even by deep-sea standards, with a body plan that reads more like a monster sketch than a typical fish."},
            {rank: 7, speciesSlug: "proboscis-monkey", primaryMetric: "Oversized pendulous nose", shortReason: "Proboscis monkey ranks because its nose is so visually dominant that people often describe it as absurd before they notice anything else."},
            {rank: 8, speciesSlug: "common-warthog", primaryMetric: "Tusked face and coarse bristled build", shortReason: "Common warthog belongs in the top 10 because tusks, facial warts, and a rough body outline create a classic ugly-but-effective savannah profile."},
            {rank: 9, speciesSlug: "lappet-faced-vulture", primaryMetric: "Bald carrion-specialist head", shortReason: "Lappet-faced vulture stays high because vultures already trigger strong aesthetic bias, and this species pushes the bare-headed scavenger look even harder."},
            {rank: 10, speciesSlug: "turkey-vulture", primaryMetric: "Bare red scavenger face", shortReason: "Turkey vulture rounds out the list because its red bald head and carrion reputation make it one of the most commonly called ugly birds in the Americas."}
        ],
        breakdown: [
            "Blobfish is the easiest answer because internet culture turned it into the default ugly-animal icon. After that, the list splits into several aesthetic lanes: deep-sea nightmare faces like goblin shark and anglerfish, hairless or wrinkled mammals like naked mole-rat, and bald scavengers like marabou stork and vultures.",
            "That is why this is a ranking of human reactions, not a science claim. Most of these animals look strange because they are built for environments and jobs that humans do not usually think of as beautiful."
        ],
        faq: [
            {
                question: "What is the ugliest animal in the world?",
                answer: "Blobfish is the clearest popular answer, though naked mole-rat and goblin shark are close behind in public ugly-animal rankings."
            },
            {
                question: "Are ugly animals less successful in nature?",
                answer: "No. Many animals people call ugly are highly specialized and very well adapted to their real environments."
            }
        ],
        relatedRankingSlugs: ["most-reviled-animals", "rarest-animals", "animals-with-best-camouflage"],
        publishedAt: "2026-04-12",
        updatedAt: "2026-04-12",
        featuredImage: contentThumb("ugliest-animals")
    },
    createRankingPage({
        slug: "rarest-animals",
        featuredImage: tierListHeroImage("rarest-animals"),
        title: "Rarest Animals in the World: Top 10 Ranked",
        seoTitle: "Rarest Animal? Not the Panda: Black Rhino Tops 250 Ranked",
        description: "The black rhinoceros, not the giant panda, is the rarest animal in our 250 ranked; Sunda pangolin and aye-aye follow. Ask the #1 yourself.",
        category: "rarity",
        statRankingKey: "rarity",
        statRankingLimit: STAT_RANKING_TABLE_ENTRIES,
        searchIntents: [
            "rarest animals in the world",
            "most endangered animals in the world",
            "rarest endangered animals",
            "animals closest to extinction",
            "most rare animals"
        ],
        quickAnswer: "Black rhinoceros, Sunda pangolin, aye-aye, bonobo, harpy eagle, orangutan, snow leopard, giant panda, Tasmanian devil, and other highly pressured species belong near the top. The exact order depends on whether you prioritize tiny range, low numbers, or broader extinction risk.",
        introduction: [
            "Rarity and endangerment overlap heavily, but they are not identical. Some animals are rare because they naturally occupy narrow ranges. Others are rare because human pressure has forced populations down.",
            "This page combines both ideas because that is what most people mean when they ask for the rarest animals in the world."
        ],
        methodology: [
            "Ranking emphasizes small or pressured populations, range restriction, long-term decline, and how exposed the species is to extinction risk under current conditions.",
            "This is not a formal IUCN list. It is a structured rarity ranking of the animals on AnimalDex, so it balances practical recognition with conservation seriousness.",
            "The result is best read as a high-signal rarity page rather than a literal countdown of the ten lowest surviving population estimates on Earth."
        ],
        entries: [
            {rank: 1, speciesSlug: "black-rhinoceros", primaryMetric: "Extreme poaching-driven rarity", shortReason: "Black rhinoceros leads because intense historical poaching and slow recovery make it one of the clearest globally recognized rare-animal answers."},
            {rank: 2, speciesSlug: "sunda-pangolin", primaryMetric: "Heavy trafficking pressure", shortReason: "Sunda pangolin belongs near the top because illegal trade has pushed it into one of the harshest pressure profiles on this list."},
            {rank: 3, speciesSlug: "aye-aye", primaryMetric: "Restricted and persecuted range", shortReason: "Aye-aye ranks highly because it combines limited range with habitat loss and long-standing human persecution."},
            {rank: 4, speciesSlug: "bonobo", primaryMetric: "Narrow range and strong pressure", shortReason: "Bonobo stays in the top tier because it is geographically restricted and vulnerable to habitat disruption and hunting."},
            {rank: 5, speciesSlug: "harpy-eagle", primaryMetric: "Large-range habitat dependence", shortReason: "Harpy eagle earns a high slot because it needs expansive intact forest, making fragmentation especially costly."},
            {rank: 6, speciesSlug: "orangutan", primaryMetric: "Forest-loss vulnerability", shortReason: "Orangutan remains one of the strongest rare-and-endangered icons because habitat loss keeps shrinking safe strongholds."},
            {rank: 7, speciesSlug: "snow-leopard", primaryMetric: "Low-density mountain rarity", shortReason: "Snow leopard belongs here because naturally low densities and hard terrain combine with ongoing human pressure."},
            {rank: 8, speciesSlug: "giant-panda", primaryMetric: "Range-limited specialist dependence", shortReason: "Giant panda still fits the list because recovery progress does not erase how range-limited and habitat-specific the species remains."},
            {rank: 9, speciesSlug: "tasmanian-devil", primaryMetric: "Disease-driven decline", shortReason: "Tasmanian devil stays high because disease pressure has made the species rarer and more fragile than its fierce image suggests."},
            {rank: 10, speciesSlug: "chimpanzee", primaryMetric: "Broad decline across fragmented range", shortReason: "Chimpanzee rounds out the ranking because even a well-known species can become genuinely scarce once fragmentation and hunting accumulate long enough."}
        ],
        breakdown: [
            "Black rhinoceros and Sunda pangolin are the clearest answers here because both rarity and human pressure are central to their story. Aye-aye, bonobo, and harpy eagle rise because restriction and habitat dependence make them unusually vulnerable even before a species disappears completely.",
            "That is why a rarity page needs more than one metric. Tiny numbers, shrinking range, and high pressure each tell a different part of the conservation story."
        ],
        faq: [
            {
                question: "What is the rarest animal in the world?",
                answer: "There is no single permanent answer, but black rhinoceros and Sunda pangolin are among the clearest high-profile rare-animal examples on this list."
            },
            {
                question: "Are the rarest animals always the most endangered?",
                answer: "Often, but not always. Some species are naturally restricted, while others become rare because modern pressure drives them downward."
            }
        ],
        relatedRankingSlugs: ["most-adaptable-animals", "smartest-animals"],
        systemsSpeciesSlugs: ["black-rhinoceros", "sunda-pangolin", "orangutan"]
    }),
    createRankingPage({
        slug: "deadliest-animals-to-humans-in-the-wild",
        featuredImage: tierListHeroImage("deadliest-animals-to-humans-in-the-wild"),
        title: "Deadliest Animals to Humans in the Wild: Top 10 Ranked",
        description: "A structured ranking of the deadliest animals to humans in the wild, focusing on direct encounter lethality rather than disease-vector statistics.",
        category: "fatality",
        searchIntents: [
            "animals with most human deaths",
            "deadliest animals to humans",
            "animals that kill the most humans",
            "most dangerous animals to humans",
            "animals with highest human fatality risk"
        ],
        quickAnswer: "If you exclude disease vectors and focus on direct wild encounters, crocodiles and large venomous snakes are among the clearest top-tier answers. Hippopotamus, elephant, big cats, dangerous jellyfish, and large ambush reptiles also remain highly relevant depending on region and encounter context.",
        introduction: [
            "This page answers a narrower and cleaner question than a generic 'deadliest animals' list. It focuses on direct contact danger in the wild instead of mixing in mosquito-borne disease or other indirect mortality categories.",
            "That matters because the story changes fast once you remove vectors. The top of the ranking shifts toward crocodilians, venomous snakes, and large aggressive animals humans survive only inconsistently."
        ],
        methodology: [
            "Ranking balances documented fatality reputation, direct lethality in wild encounters, speed of outcome once an attack begins, and how difficult the encounter is to survive without immediate help.",
            "This is not a precise annual death-count table. Global numbers vary by region, reporting quality, and whether indirect outcomes are included.",
            "The ranking is best read as a biologically grounded danger order for direct human encounters, not as a legal or public-health database."
        ],
        entries: [
            {rank: 1, speciesSlug: "crocodile", primaryMetric: "High direct-fatality encounter risk", shortReason: "Crocodile leads because ambush success, bite power, and water-edge surprise make a bad encounter extraordinarily hard to survive."},
            {rank: 2, speciesSlug: "king-cobra", primaryMetric: "Massive venom-delivery threat", shortReason: "King cobra stays near the top because large venomous snakes can turn one close-range mistake into a fast medical emergency."},
            {rank: 3, speciesSlug: "black-mamba", primaryMetric: "Rapid lethal venom reputation", shortReason: "Black mamba ranks highly because its venom and speed make it one of the most feared direct-fatality snake encounters."},
            {rank: 4, speciesSlug: "hippopotamus", primaryMetric: "Extreme aggressive force", shortReason: "Hippopotamus belongs in the top tier because it is both huge and unusually dangerous when territory, water access, or young are involved."},
            {rank: 5, speciesSlug: "elephant", primaryMetric: "Massive conflict lethality", shortReason: "Elephant remains a serious human-fatality animal because size alone becomes devastating once a confrontation starts."},
            {rank: 6, speciesSlug: "lion", primaryMetric: "Large predator attack risk", shortReason: "Lion keeps a high rank because large-cat encounters can shift from intimidation to fatal force quickly under the wrong conditions."},
            {rank: 7, speciesSlug: "tiger", primaryMetric: "Heavy ambush-predator threat", shortReason: "Tiger stays close to lion because a committed big-cat attack is an exceptionally difficult event for a human to survive."},
            {rank: 8, speciesSlug: "jellyfish", primaryMetric: "Venomous marine lethality", shortReason: "Jellyfish earns a slot because dangerous stings can turn ordinary swimming into fatal or near-fatal collapse in some regions."},
            {rank: 9, speciesSlug: "american-alligator", primaryMetric: "Powerful ambush reptile", shortReason: "American alligator is not a global fatality leader like crocodiles, but it still belongs in a direct-encounter lethality discussion."},
            {rank: 10, speciesSlug: "reticulated-python", primaryMetric: "Rare but extreme constrictor risk", shortReason: "Reticulated python closes the list because such attacks are less common, but the size ceiling makes the risk biologically real."}
        ],
        breakdown: [
            "Crocodiles and large venomous snakes dominate because they combine lethal hardware with encounters that become catastrophic very quickly. Hippopotamus and elephant stay surprisingly high because raw aggression and body mass can rival predatory danger in the wrong place.",
            "This ranking should not be confused with public-health death tables. It is about what happens when a human and a dangerous wild animal meet directly and the situation goes bad."
        ],
        faq: [
            {
                question: "Which animal kills the most humans in direct wild encounters?",
                answer: "In this animal-only, direct-encounter framing, crocodiles are among the clearest top answers."
            },
            {
                question: "Why are mosquitoes not on this page?",
                answer: "Because this ranking is intentionally limited to direct wild-animal encounters rather than disease-vector mortality."
            }
        ],
        relatedRankingSlugs: ["most-dangerous-animals", "most-reviled-animals"],
        systemsSpeciesSlugs: ["crocodile", "king-cobra", "hippopotamus"]
    }),
    createRankingPage({
        slug: "most-sacred-animals-in-history",
        featuredImage: tierListHeroImage("most-sacred-animals-in-history"),
        title: "Most Sacred Animals in History: Top 10 Ranked",
        description: "A structured ranking of the most sacred animals in history, balancing long-term worship, ritual symbolism, divine association, and cultural persistence across civilizations.",
        category: "culture",
        searchIntents: [
            "most worshipped animals in history",
            "most sacred animals in history",
            "animals worshipped by humans",
            "animals with religious significance",
            "holy animals in ancient history"
        ],
        quickAnswer: "If you ask which animals people have held most sacred, elephant, cobra, lion, eagle, peafowl, crocodile, wolf, dolphin, scarab-like beetles, and tiger all belong near the top. The exact order depends on whether you prioritize direct worship, divine symbolism, or long-term ritual persistence.",
        introduction: [
            "Human history did not only fear animals. In many cultures, animals carried divine power, protective symbolism, royal meaning, or direct ritual importance.",
            "This page ranks that sacred status instead of simple popularity. The key question is not whether the animal was admired, but how deeply it entered worship, myth, and long-lived symbolic systems."
        ],
        methodology: [
            "Ranking emphasizes direct sacred status, religious symbolism, ritual use, long historical persistence, and how widely the animal appears as a divine or semi-divine figure.",
            "This is not a strict count of how many people worshipped each species. It is a structured historical-symbolic ranking built from the AnimalDex dataset.",
            "Some entries rank highly because of direct divine association, while others rise because they stayed sacred across multiple regions and eras."
        ],
        entries: [
            {rank: 1, speciesSlug: "elephant", primaryMetric: "Deep religious and royal symbolism", shortReason: "Elephant leads because it carries one of the strongest long-running sacred profiles in human civilization, especially across South and Southeast Asia."},
            {rank: 2, speciesSlug: "king-cobra", primaryMetric: "Divine serpent symbolism", shortReason: "King cobra ranks near the top because sacred snake traditions and naga symbolism run very deep across major religious histories."},
            {rank: 3, speciesSlug: "lion", primaryMetric: "Royal and divine prestige", shortReason: "Lion stays high because few animals have symbolized kingship, divine protection, and cosmic power as consistently."},
            {rank: 4, speciesSlug: "eagle", primaryMetric: "Sky-power sacred symbol", shortReason: "Eagle belongs in the top tier because it repeatedly appears as a divine messenger, imperial sign, or sacred sky animal across civilizations."},
            {rank: 5, speciesSlug: "indian-peafowl", primaryMetric: "Temple and deity association", shortReason: "Indian peafowl earns a high slot because beauty and sacred symbolism overlap strongly in South Asian religious traditions."},
            {rank: 6, speciesSlug: "crocodile", primaryMetric: "River-power worship history", shortReason: "Crocodile stays prominent because some cultures treated it not only as feared wildlife but as a genuine sacred river force."},
            {rank: 7, speciesSlug: "wolf", primaryMetric: "Mythic ancestor and guardian role", shortReason: "Wolf ranks highly because it repeatedly appears in origin stories, sacred warrior imagery, and protective mythology."},
            {rank: 8, speciesSlug: "dolphin", primaryMetric: "Protective sea symbolism", shortReason: "Dolphin belongs because maritime cultures often treated it as a benevolent, sacred, or divinely favored sea animal."},
            {rank: 9, speciesSlug: "dung-beetle", primaryMetric: "Scarab-style sacred symbolism", shortReason: "Dung beetle makes the list because scarab symbolism gave beetle forms one of history's most durable sacred insect identities."},
            {rank: 10, speciesSlug: "tiger", primaryMetric: "Power and guardian symbolism", shortReason: "Tiger rounds out the ranking because it carried sustained sacred force, guardian symbolism, and ritual prestige across several Asian traditions."}
        ],
        breakdown: [
            "Elephant and cobra are the clearest answers here because their sacred identity remains visible even in the modern world. Lion and eagle follow because rulership, sky power, and divine legitimacy made them enduring symbols across multiple civilizations.",
            "This page works best when read as sacred significance rather than popularity. Some animals were feared, but fear itself often became part of why they were revered."
        ],
        faq: [
            {
                question: "What animal was worshipped the most in history?",
                answer: "There is no single measurable winner, but elephant and sacred serpent traditions are among the strongest recurring answers in this dataset."
            },
            {
                question: "Does sacred mean the same thing as worshipped?",
                answer: "Not always. Some animals were directly worshipped, while others were treated as divine symbols, protectors, or carriers of ritual power."
            }
        ],
        relatedRankingSlugs: ["smartest-animals", "most-communicative-animals-in-the-wild"],
        systemsSpeciesSlugs: ["elephant", "king-cobra", "lion"]
    }),
    createRankingPage({
        slug: "most-communicative-animals-in-the-wild",
        featuredImage: tierListHeroImage("most-communicative-animals-in-the-wild"),
        title: "Most Communicative Animals in the Wild: Top 10 Ranked",
        description: "A structured ranking of the most communicative animals in the wild, balancing vocal range, signal diversity, social coordination, and how heavily the species depends on information exchange.",
        category: "communication",
        searchIntents: [
            "animals which communicate the most in the wild",
            "most communicative animals",
            "animals that communicate the most",
            "best animal communicators",
            "animals with the most complex communication"
        ],
        quickAnswer: "If you ask which animals communicate best, dolphins, orcas, beluga whales, chimpanzees, elephants, wolves, crows, honey bees, and prairie dogs all belong near the top. The order changes depending on whether you emphasize vocal complexity, signal diversity, or coordination value.",
        introduction: [
            "Animal communication is not just about making noise. Some species use calls, posture, touch, chemistry, movement, or location-specific signals as part of a much larger information system.",
            "This page ranks the animals whose lives depend most visibly and consistently on exchanging information with others in the wild."
        ],
        methodology: [
            "Ranking balances signal variety, situational precision, social dependence, long-distance reach, and how much survival or coordination improves when communication succeeds.",
            "No single channel wins automatically. A bee dance, a whale whistle set, and a primate gesture system can all be highly sophisticated in different ways.",
            "The goal is not to crown one universal smartest talker. It is to rank the richest real communication systems among the animals on AnimalDex."
        ],
        entries: [
            {rank: 1, speciesSlug: "dolphin", primaryMetric: "Rich social vocal system", shortReason: "Dolphin takes the top slot because communication is central to coordination, identity, play, and social learning."},
            {rank: 2, speciesSlug: "orca", primaryMetric: "Pod-scale acoustic culture", shortReason: "Orca stays near the top because pods appear to use highly social, learned, and coordinated communication in ways that shape group behavior."},
            {rank: 3, speciesSlug: "beluga-whale", primaryMetric: "Wide acoustic range", shortReason: "Beluga whale belongs here because its famous variety of whistles, clicks, and squeaks makes it one of the strongest vocal specialists in the sea."},
            {rank: 4, speciesSlug: "chimpanzee", primaryMetric: "Calls, gestures, and politics", shortReason: "Chimpanzee ranks highly because social life depends on a layered mix of vocalization, posture, and strategic signaling."},
            {rank: 5, speciesSlug: "elephant", primaryMetric: "Long-range social signaling", shortReason: "Elephant earns a top-tier slot because communication helps hold together memory-rich social systems across distance."},
            {rank: 6, speciesSlug: "bonobo", primaryMetric: "Social tension-management signaling", shortReason: "Bonobo belongs because communication is deeply tied to social stability, bonding, and conflict reduction."},
            {rank: 7, speciesSlug: "wolf", primaryMetric: "Pack coordination signaling", shortReason: "Wolf remains one of the strongest land-based communication answers because pack hunting and spacing rely heavily on information exchange."},
            {rank: 8, speciesSlug: "crow", primaryMetric: "Flexible call-based problem signaling", shortReason: "Crow makes the list because corvids pair vocal communication with social learning and situational awareness."},
            {rank: 9, speciesSlug: "honey-bee", primaryMetric: "Location-sharing dance language", shortReason: "Honey bee deserves a high slot because it translates spatial resource information into one of the most famous nonhuman communication systems."},
            {rank: 10, speciesSlug: "prairie-dog", primaryMetric: "Colony alarm network", shortReason: "Prairie dog closes the list because its colony warning system shows how even small mammals can build serious communication infrastructure."}
        ],
        breakdown: [
            "Dolphin, orca, and beluga dominate if the reader means vocal and acoustic richness. Honey bee becomes unusually strong if the reader means precision information transfer, while prairie dog rises when alarm specificity and colony coordination matter more than raw sound variety.",
            "That is why this page rewards multiple styles of communication instead of pretending language-like vocalization is the only meaningful category."
        ],
        faq: [
            {
                question: "Which animal communicates the most?",
                answer: "Dolphin is one of the clearest answers because complex social life depends heavily on frequent and flexible communication."
            },
            {
                question: "Are vocal animals always the best communicators?",
                answer: "No. Some of the most impressive communication systems rely on movement, gesture, touch, or spatial signaling rather than pure sound."
            }
        ],
        relatedRankingSlugs: ["smartest-animals", "animals-with-best-teamwork"],
        systemsSpeciesSlugs: ["dolphin", "orca", "honey-bee"]
    }),
    ...qualityRankingPages
];

function assertUniqueRankingSlugs(entries: RankingPage[]) {
    const seen = new Set<string>();

    for (const entry of entries) {
        if (seen.has(entry.slug)) {
            throw new Error(`Duplicate ranking slug detected: ${entry.slug}`);
        }

        seen.add(entry.slug);
    }

    return entries;
}

export const rankingPages = assertUniqueRankingSlugs(rankingPagesData);

export function getRankingPage(slug: string) {
    return rankingPages.find((page) => page.slug === slug);
}

export function getRankingTableSize(page: RankingPage) {
    if (page.statRankingKey) {
        return page.statRankingLimit ?? STAT_RANKING_TABLE_ENTRIES;
    }

    if (page.qualityRanking) {
        return getQualityRankingEntries(page, page.qualityRanking).length;
    }

    return page.expandedEntryLimit ?? MIN_RANKING_TABLE_ENTRIES;
}

export function getRankingHeadline(page: RankingPage) {
    return page.headline || page.title.replace(/: Top 10 Ranked$/i, "");
}

export function getRankingSeoTitle(page: RankingPage) {
    if (page.seoTitle) {
        return page.seoTitle;
    }

    return `${getRankingHeadline(page)}: Top ${getRankingTableSize(page)} Ranked`;
}

export function getRankingTierListTitle(page: RankingPage) {
    return getRankingHeadline(page);
}

export function sortRankingPagesForHub(pages: RankingPage[] = rankingPages) {
    const featuredIndex = new Map<string, number>(FEATURED_TIER_LIST_SLUGS.map((slug, index) => [slug, index]));

    return [...pages].sort((left, right) => {
        const leftRank = featuredIndex.get(left.slug) ?? Number.MAX_SAFE_INTEGER;
        const rightRank = featuredIndex.get(right.slug) ?? Number.MAX_SAFE_INTEGER;

        if (leftRank !== rightRank) {
            return leftRank - rightRank;
        }

        return left.title.localeCompare(right.title);
    });
}

function clampScore(value: number) {
    return Math.max(1, Math.min(100, Math.round(value)));
}

/** What the word searches below read, once per animal: every list asks the same animals again. */
const searchedText = new WeakMap<SpeciesEntry, string>();

function textMatches(entry: SpeciesEntry, pattern: RegExp) {
    let text = searchedText.get(entry);
    if (text === undefined) {
        text = [
            entry.name,
            entry.analysis.category,
            entry.analysis.summary,
            entry.analysis.habitat,
            entry.analysis.nativeRange,
            ...entry.analysis.identification
        ].join(" ").toLowerCase();
        searchedText.set(entry, text);
    }
    return pattern.test(text);
}

function keywordBoost(entry: SpeciesEntry, pattern: RegExp, amount: number) {
    return textMatches(entry, pattern) ? amount : 0;
}

function isGentleOrLowThreatSpecies(entry: SpeciesEntry) {
    return textMatches(entry, /herbivore|insectivore|frugivore|granivore|folivore|gentle|shy|timid|docile|peaceful|harmless|filter feed|plankton|browser|browsing|grazer|burrower|flightless parrot|glider|pangolin|bilby|kakapo|anteater|tamandua|aardvark|bandicoot|quenda|muntjac|duiker|tortoise|manatee|dugong|basking shark|whale shark|sloth|koala|deer|antelope|gazelle|rabbit|hare|rodent|squirrel|pigeon|dove|finch|warbler|tarpon|anglerfish|water scorpion|cannibalfly|assassin bug|softshell turtle|mata mata|tiny hunter|lion tamarin|marmoset|tamarin|fruit-and-insect|root-snuff|leaf-litter root|insect-eating drill|armored curling|floating tree-shadow|seed eat|leaf eat|nocturnal forag|bamboo-feed|bamboo stem|bamboo shoot|panda|peafowl|peacock|swan|pelican|condor|stork|butterfly|moth|dragonfly|songbird|whip scorpion|wheel bug|praying mantis|water bug|atlas moth|owl butterfly|flying frog|sea turtle|hawksbill|domestic worldwide|felis catus|home, garden|farmyard|companion|wetland signal|seed-eating|fruit-eating|nectar|pollinat|filter-feed|plankton-feed|algae-feed|herb-feed|plant-feed|low-energy diet|slow deliberate|peaceful simple|soft-footed ambush pouncer|guineafowl|curassow|bird-of-paradise|display bird|ground runner|ground-running|hornbill|basilisk lizard|drill monkey|argus pheasant|leaf-litter camouflage|forest-floor courtship|shape-changing dance|display plumage|ornamental flank|lek behavior/);
}

function hasLethalThreatSignal(entry: SpeciesEntry) {
    return textMatches(entry, /venom|venomous|fatal|deadly|mamba|cobra|viper|rattlesnake|taipan|box jelly|stonefish|lionfish|pufferfish|cone snail|scorpion|stingray|poison|toxic|man-eater|man-eating|apex predator|top predator|ambush predator|saltwater crocodile|nile crocod|komodo|hippopotamus|great white|bull shark|tiger shark|polar bear|grizzly|black bear|brown bear|sloth bear|lion|tiger|leopard|jaguar|hyena|wolverine|orca|gila monster|pit viper|boomslang|bushmaster|anaconda|python|monitor lizard|caiman|alligator|crocodile|rhinoceros|buffalo|bison|charging|gore|crushing bite|ambush hunt|stalks prey|kills prey|predatory attack|snapping turtle/);
}

function getDangerCategoryScore(stats: SpeciesStats, entry: SpeciesEntry) {
    const lethalBoost = keywordBoost(entry, /venom|venomous|fatal|deadly|mamba|cobra|viper|rattlesnake|taipan|box jelly|stonefish|lionfish|pufferfish|scorpion|stingray|poison dart|cone snail|gila monster|boomslang|bushmaster|pit viper/, 20);
    const apexBoost = keywordBoost(entry, /apex|man-eater|man-eating|top predator|ambush predator|great white|saltwater crocodile|nile crocod|komodo dragon|king cobra|black mamba|polar bear|grizzly bear|brown bear|sloth bear|hippopotamus/, 16);
    const largePredatorBoost = keywordBoost(entry, /crocodile|alligator|caiman|gharial|\blion\b|\btiger\b|\bleopard\b|\bjaguar\b|\bcheetah\b|\bhyena\b|\bwolf\b|\bwolverine\b|\bbear\b|\bshark\b|\borca\b|\bkomodo|\bpython\b|\banaconda\b|\bmonitor\b|\beagle\b|\bcondor\b|\bfalcon\b|\bhawk\b|\bviper\b|\bmamba\b|\bcobra\b|boa constrictor|alligator gar|longnose gar|snapping turtle/, 12);
    const aggressionBoost = keywordBoost(entry, /aggressive|attack|charge|gore|ambush|stalk|predator|hunter|kills|bite force|crushing|powerful jaws|deadly strike/, 10);
    const gentlePenalty = isGentleOrLowThreatSpecies(entry) ? -28 : 0;
    const diggingClawPenalty = textMatches(entry, /digging claw|burrowing claw|digging foreclaw|root-snuff|leaf-litter root/) ? -15 : 0;
    const smallPreyPenalty = textMatches(entry, /tiny|small body|pocket-sized|miniature|flightless parrot|insect-eating drill|armored curling/) ? -12 : 0;

    let score = clampScore(
        stats.dominance * 0.30
        + stats.size * 0.26
        + stats.speed * 0.12
        + stats.rarity * 0.04
        + lethalBoost
        + apexBoost
        + largePredatorBoost
        + aggressionBoost
        + gentlePenalty
        + diggingClawPenalty
        + smallPreyPenalty
    );

    if (isGentleOrLowThreatSpecies(entry) && !hasLethalThreatSignal(entry)) {
        score = Math.min(score, 44);
    }

    return score;
}

function matchesDangerTaxon(entry: SpeciesEntry) {
    return textMatches(entry, /\bcrocodile(?! skink)|\balligator|\bcaiman(?! lizard)|\bgharial|\bhippopotamus|\brhinoceros|\blion\b(?!\s*fish|\s*seal)|\btiger\b|\bleopard\b|\bjaguar\b|\bcheetah\b|\bbear\b|\bwolf\b(?! eel|\s*spider|\s*fish)|\bhyena\b|\bwolverine\b|\bshark\b(?! whale|\s*zebra)|\borca\b|\bkomodo|\bpython\b|\banaconda\b|\bboa constrictor|\bviper\b|\bmamba\b|\bcobra\b|\bmonitor\b|\bsnapping turtle|\bbadger\b|\bfossa\b|\bcougar\b|\bpuma\b|\balligator gar|\blongnose gar|\bmantis shrimp|\bstingray\b|\blionfish\b|\bgila monster|\belectric eel|\bbox jelly|\bstonefish\b|\bpufferfish\b|\bscorpion\b|\bbaboon\b|\bgorilla\b|\bkangaroo\b|\bbison\b|\bbuffalo\b|\belephant\b(?! beetle|\s*seal|\s*shrew)|\beagle\b|\bcondor\b|\bfalcon\b|\bhawk\b|\bvulture\b|\bpiranha\b|\bdeath adder|\btaipan\b|\brattlesnake|\bsea snake|\bbull shark|\btiger shark|\bhammerhead|\bmoray\b|\bbarracuda|\bfishing cat|\bclouded leopard|\bsnow leopard|\blynx\b|\bbobcat\b|\bocelot\b|\bserval\b|\bcaracal\b|\bblack mamba|\bking cobra|\bsaltwater crocodile|\bnile crocod/);
}

function qualifiesForDangerRanking(entry: SpeciesEntry, score: number) {
    if (textMatches(entry, /domestic worldwide|felis catus|home, garden, farmyard|house cat|pet cat|wolf eel|sea lion|elephant beetle|crocodile skink|caiman lizard|maned wolf|zebra shark|\bwahoo\b|\bzander\b|guitarfish|fruit-eating canid|rock-crevice pair|wrinkled eel-like/)) {
        return false;
    }

    if (isGentleOrLowThreatSpecies(entry)) {
        return hasLethalThreatSignal(entry);
    }

    if (hasLethalThreatSignal(entry)) {
        return true;
    }

    return matchesDangerTaxon(entry) && score >= 48;
}

function getRankingTier(score: number): RankingTier {
    if (score >= 90) {
        return "S";
    }

    if (score >= 75) {
        return "A";
    }

    if (score >= 60) {
        return "B";
    }

    if (score >= 45) {
        return "C";
    }

    if (score >= 30) {
        return "D";
    }

    return "E";
}

/** An animal's stats are the same in every list. */
const rankingStats = new WeakMap<SpeciesEntry, SpeciesStats>();

function readRankingStats(entry: SpeciesEntry): SpeciesStats {
    let stats = rankingStats.get(entry);
    if (!stats) {
        stats = workOutRankingStats(entry);
        rankingStats.set(entry, stats);
    }
    return stats;
}

function workOutRankingStats(entry: SpeciesEntry): SpeciesStats {
    const databaseStats = entry.databaseSource?.canonicalGameStats;
    const keys: RankingStatKey[] = ["dominance", "speed", "size", "intelligence", "rarity"];

    if (
        databaseStats
        && keys.every((key) => Number.isFinite(Number(databaseStats[key])))
    ) {
        return keys.reduce((stats, key) => ({
            ...stats,
            [key]: clampScore(Number(databaseStats[key]))
        }), {} as SpeciesStats);
    }

    return buildDeterministicCanonicalStats(entry);
}

function formatStatMetric(statKey: RankingStatKey, score: number) {
    return `${score}/100 ${statKey.replace(/_/g, " ")} stat`;
}

function buildStatRankingReason(entry: SpeciesEntry, statKey: RankingStatKey, score: number, tier: RankingTier) {
    const label = statKey.replace(/_/g, " ");
    const context = entry.analysis.summary.split(".")[0].trim();

    return `${score}/100 ${label} profile. ${context || `${entry.name} is a strong fit for this category`}, which places it in ${tier} tier for this list.`;
}

function getRankableSpeciesEntries(entries: SpeciesEntry[]) {
    return entries.filter((entry) => !isLegendaryEarthBeastSpeciesSlug(entry.slug));
}

function getStatRankingEntries(page: RankingPage, entries: SpeciesEntry[]): ResolvedRankingEntry[] {
    const statKey = page.statRankingKey;

    if (!statKey) {
        return [];
    }

    const limit = Math.min(page.statRankingLimit ?? STAT_RANKING_TABLE_ENTRIES, entries.length);
    // The curated top ten leads, as on category lists: sorting by the stat alone
    // put Xantus's Murrelet at #1 of "fastest animals" under a headline that
    // names the peregrine falcon.
    const entriesBySlug = new Map(entries.map((entry) => [entry.slug, entry]));
    const pinned = page.entries
        .filter((entry) => entriesBySlug.has(entry.speciesSlug))
        .map((entry): ResolvedRankingEntry => ({...entry, tier: getCuratedRankingTier(entry.rank)}));
    const pinnedSlugs = new Set(pinned.map((entry) => entry.speciesSlug));

    const generated = entries
        .filter((entry) => !pinnedSlugs.has(entry.slug))
        .map((entry) => {
            const stats = readRankingStats(entry);
            const score = stats[statKey];
            const tier = pinned.length ? capGeneratedRankingTier(getRankingTier(score)) : getRankingTier(score);

            return {entry, stats, score, tier};
        })
        .sort((left, right) =>
            right.score - left.score
            || right.stats.rarity - left.stats.rarity
            || right.stats.dominance - left.stats.dominance
            || left.entry.name.localeCompare(right.entry.name)
        )
        .slice(0, Math.max(0, limit - pinned.length))
        .map((item): ResolvedRankingEntry => ({
            rank: 0,
            speciesSlug: item.entry.slug,
            tier: item.tier,
            primaryMetric: formatStatMetric(statKey, item.score),
            shortReason: buildStatRankingReason(item.entry, statKey, item.score, item.tier)
        }));

    return renumberRankingEntries([...pinned, ...generated].slice(0, limit));
}

/** Ranks are positions in the rendered table: 1..n, no gaps, no repeats. */
function renumberRankingEntries(entries: ResolvedRankingEntry[]): ResolvedRankingEntry[] {
    return entries.map((entry, index) => ({...entry, rank: index + 1}));
}

function getCategoryScore(category: RankingCategory, stats: SpeciesStats, entry: SpeciesEntry) {
    // Each is searched for only by the lists that count it.
    const predatorBoost = () => keywordBoost(entry, /apex|predator|hunter|ambush|venom|fang|claw|talon|stalk|kills|shark|crocodile|snake/, 10);
    const socialBoost = () => keywordBoost(entry, /social|pack|pod|colony|herd|group|coordinat|communicat|signal|call/, 10);
    const fastBoost = () => keywordBoost(entry, /fast|swift|speed|quick|sprint|dart|dive|leap|glide|soar|torpedo|agile/, 10);
    const armorBoost = () => keywordBoost(entry, /armor|armored|shell|scale|shield|fortress|carapace|exoskeleton/, 12);
    const camouflageBoost = () => keywordBoost(entry, /camouflage|blend|hidden|conceal|cryptic|mimic|disguise|pattern/, 14);
    const reproductiveBoost = () => keywordBoost(entry, /breed|breeding|egg|eggs|spawn|litter|colony|reproduct|mating|offspring/, 12);
    const culturalBoost = () => keywordBoost(entry, /sacred|symbol|myth|royal|cultural|temple|divine|legend|revered|feared/, 12);

    switch (category) {
        case "speed":
            return clampScore(stats.speed * 0.82 + stats.dominance * 0.08 + stats.size * 0.04 + stats.intelligence * 0.06 + fastBoost());
        case "strength":
            return clampScore(stats.dominance * 0.36 + stats.size * 0.42 + stats.speed * 0.08 + stats.intelligence * 0.06 + predatorBoost());
        case "intelligence":
            return clampScore(stats.intelligence * 0.78 + stats.dominance * 0.08 + stats.rarity * 0.06 + socialBoost());
        case "danger":
            return getDangerCategoryScore(stats, entry);
        case "agility":
            return clampScore(stats.speed * 0.52 + stats.intelligence * 0.18 + stats.dominance * 0.12 + fastBoost());
        case "bite_force":
            return clampScore(stats.dominance * 0.44 + stats.size * 0.34 + keywordBoost(entry, /crocodile|alligator|shark|hyena|hippo|jaguar|tiger|lion|wolf|bear|snake|fang|jaw|bite/, 18));
        case "endurance":
            return clampScore(stats.speed * 0.30 + stats.dominance * 0.24 + stats.rarity * 0.20 + stats.size * 0.10 + keywordBoost(entry, /migrat|endurance|distance|arctic|desert|ocean|tundra|marathon|persistent/, 14));
        case "hunting":
            return clampScore(stats.dominance * 0.40 + stats.speed * 0.22 + stats.intelligence * 0.18 + predatorBoost());
        case "eyesight":
            return clampScore(stats.speed * 0.22 + stats.intelligence * 0.25 + stats.dominance * 0.18 + keywordBoost(entry, /eagle|falcon|hawk|owl|raptor|eyesight|vision|visual|see|spot|gaze/, 24));
        case "resilience":
            return clampScore(stats.rarity * 0.30 + stats.dominance * 0.24 + stats.size * 0.15 + keywordBoost(entry, /resilien|surviv|tough|extreme|arctic|desert|deep|regenerat|stress|hardy/, 18));
        case "armor":
            return clampScore(stats.dominance * 0.28 + stats.size * 0.22 + stats.rarity * 0.10 + armorBoost());
        case "stealth":
            return clampScore(stats.speed * 0.22 + stats.intelligence * 0.24 + stats.dominance * 0.18 + keywordBoost(entry, /stealth|ambush|stalk|silent|night|hidden|conceal|camouflage|shadow/, 20));
        case "teamwork":
            return clampScore(stats.intelligence * 0.42 + stats.dominance * 0.18 + socialBoost() + keywordBoost(entry, /pack|pod|colony|herd|hive|school|cooperat|team/, 16));
        case "adaptability":
            return clampScore(stats.intelligence * 0.34 + stats.rarity * 0.14 + stats.dominance * 0.18 + keywordBoost(entry, /adapt|urban|generalist|flexible|variable|range|opportun|change|wide/, 18));
        case "camouflage":
            return clampScore(stats.intelligence * 0.22 + stats.speed * 0.10 + camouflageBoost() + keywordBoost(entry, /octopus|cuttlefish|chameleon|gecko|moth|frog|lizard/, 14));
        case "strike":
            return clampScore(stats.dominance * 0.34 + stats.speed * 0.30 + stats.size * 0.16 + keywordBoost(entry, /kick|strike|punch|mantis|cassowary|kangaroo|secretary|talon|sting|snap/, 18));
        case "invasive":
            return clampScore(stats.intelligence * 0.22 + stats.dominance * 0.18 + reproductiveBoost() + keywordBoost(entry, /invasive|introduced|feral|spread|establish|urban|opportun|pest/, 18));
        case "reproduction":
            return clampScore(reproductiveBoost() + stats.rarity * 0.10 + stats.dominance * 0.12 + keywordBoost(entry, /toad|frog|fish|insect|bee|ant|rabbit|rodent|rat|mouse/, 14));
        case "reputation":
            return clampScore(stats.dominance * 0.24 + stats.rarity * 0.16 + predatorBoost() + keywordBoost(entry, /feared|reviled|ugly|nuisance|pest|danger|venom|sting|bite|parasite/, 16));
        case "rarity":
            return clampScore(stats.rarity * 0.86 + keywordBoost(entry, /rare|endangered|threatened|scarce|fragmented|vulnerable|decline/, 14));
        case "fatality":
            return clampScore(stats.dominance * 0.42 + stats.size * 0.18 + stats.speed * 0.12 + predatorBoost() + keywordBoost(entry, /fatal|deadly|venom|attack|aggressive|human|sting|bite/, 16));
        case "culture":
            return clampScore(stats.intelligence * 0.12 + stats.dominance * 0.18 + stats.rarity * 0.14 + culturalBoost());
        case "communication":
            return clampScore(stats.intelligence * 0.44 + socialBoost() + keywordBoost(entry, /vocal|call|song|whistle|click|signal|language|dance|alarm|display/, 18));
        default:
            return clampScore(stats.dominance * 0.30 + stats.speed * 0.15 + stats.size * 0.15 + stats.intelligence * 0.15 + stats.rarity * 0.25);
    }
}

const TIER_ORDER: RankingTier[] = ["S", "A", "B", "C", "D", "E"];

/**
 * Curated entries are tiered by their editorial rank. The category score
 * formulas top out well below the S/A thresholds for some categories, which
 * labelled the hand-picked #1 (Bonobo, mating drive) as E.
 */
function getCuratedRankingTier(rank: number): RankingTier {
    if (rank <= 2) return "S";
    if (rank <= 5) return "A";
    if (rank <= 10) return "B";
    return "C";
}

/** Auto-filled entries sit below the curated ones, so they never out-tier them. */
function capGeneratedRankingTier(tier: RankingTier, ceiling: RankingTier = "C"): RankingTier {
    return TIER_ORDER.indexOf(tier) < TIER_ORDER.indexOf(ceiling) ? ceiling : tier;
}

function buildGeneratedRankingReason(page: RankingPage, entry: SpeciesEntry, tier: RankingTier) {
    const category = page.category.replace(/_/g, " ");
    const context = entry.analysis.summary.split(".")[0].trim();

    return `${context || `${entry.name} has relevant traits for this category`}. AnimalDex profile stats and species-guide signals put it in ${tier} tier for ${category}.`;
}

/** Weak matches (one quality in third place) sit at the bottom of the table. */
function getQualityRankingTier(score: number): RankingTier {
    if (score >= 3) return "C";
    if (score === 2) return "D";
    return "E";
}

/**
 * Quality lists rank the whole published catalog (hand-coded and DB-only
 * species), not the `entries` passed to getExpandedRankingEntries: the trait
 * data for most species lives only in the catalog lesson snapshot. Curated
 * picks lead: the meerkat works together whatever three words its own data
 * has. Every row below them is there for a mapped quality, its metric.
 */
function getQualityRankingEntries(page: RankingPage, config: QualityRankingConfig): ResolvedRankingEntry[] {
    const candidates = getQualityRankingCandidates(config.qualities);
    const candidatesBySlug = new Map(candidates.map((candidate) => [candidate.slug, candidate]));
    const limit = Math.min(page.expandedEntryLimit ?? QUALITY_RANKING_TABLE_ENTRIES, candidates.length);
    const pinned = [...page.entries]
        .sort((left, right) => left.rank - right.rank)
        .flatMap((entry): ResolvedRankingEntry[] => {
            const metric = candidatesBySlug.get(entry.speciesSlug)?.matchedQuality ?? entry.primaryMetric;

            return isPublishedAnimalSlug(entry.speciesSlug)
                ? [{...entry, primaryMetric: metric, tier: getCuratedRankingTier(entry.rank)}]
                : [];
        });
    const pinnedSlugs = new Set(pinned.map((entry) => entry.speciesSlug));
    const generated = candidates
        .filter((candidate) => !pinnedSlugs.has(candidate.slug))
        .slice(0, Math.max(0, limit - pinned.length))
        .map((candidate): ResolvedRankingEntry => ({
            rank: 0,
            speciesSlug: candidate.slug,
            tier: capGeneratedRankingTier(getQualityRankingTier(candidate.score)),
            primaryMetric: candidate.matchedQuality,
            shortReason: candidate.coreLesson || `${candidate.name} lists ${candidate.matchedQuality} among its AnimalDex best-for qualities.`
        }));

    return renumberRankingEntries([...pinned, ...generated].slice(0, limit));
}

/** The curated top ten, each with its number and sources where `top` has them, then the sourced rows in the order they are written. */
export function getSourcedRankingEntries(page: RankingPage, ranks: SourcedRank[], top: SourcedRank[] = []): ResolvedRankingEntry[] {
    const topBySlug = new Map(top.map((sourced) => [sourced.speciesSlug, sourced]));

    return renumberRankingEntries([
        ...page.entries.map((entry): ResolvedRankingEntry => {
            const sourced = topBySlug.get(entry.speciesSlug);

            return {...entry, tier: getCuratedRankingTier(entry.rank), ...(sourced ? {primaryMetric: sourcedRankCopy(sourced, "en").metric, sourced} : {})};
        }),
        ...ranks.map((sourced): ResolvedRankingEntry => {
            const copy = sourcedRankCopy(sourced, "en");

            return {rank: 0, speciesSlug: sourced.speciesSlug, primaryMetric: copy.metric, shortReason: copy.reason, tier: "C", sourced};
        })
    ]);
}

/**
 * A list's rows, worked out once: the animals and their texts do not change while the server runs, and scoring all of
 * them for all lists on every drawing of /tier-list kept the server from answering anybody for ten seconds.
 */
const expandedRankings = new WeakMap<RankingPage, ResolvedRankingEntry[]>();

export function getExpandedRankingEntries(page: RankingPage, minEntries = MIN_RANKING_TABLE_ENTRIES, entries = speciesEntries): ResolvedRankingEntry[] {
    if (entries !== speciesEntries || minEntries !== MIN_RANKING_TABLE_ENTRIES) {
        return expandRanking(page, minEntries, entries);
    }
    let rows = expandedRankings.get(page);
    if (!rows) {
        rows = expandRanking(page, minEntries, entries);
        expandedRankings.set(page, rows);
    }
    // A list of their own for everybody who asks, so that sorting or cutting it changes nobody else's.
    return [...rows];
}

function expandRanking(page: RankingPage, minEntries: number, entries: SpeciesEntry[]): ResolvedRankingEntry[] {
    const rankableEntries = getRankableSpeciesEntries(entries);
    const sourced = getSourcedRanking(page.slug);

    if (sourced) {
        return getSourcedRankingEntries(page, sourced.ranks, sourced.top);
    }

    if (page.statRankingKey) {
        return getStatRankingEntries(page, rankableEntries);
    }

    if (page.qualityRanking) {
        return getQualityRankingEntries(page, page.qualityRanking);
    }

    const pinnedSlugs = new Set(page.entries.map((entry) => entry.speciesSlug));
    const targetCount = Math.min(Math.max(page.entries.length, page.expandedEntryLimit ?? minEntries), rankableEntries.length);
    const scoredSpecies = rankableEntries
        .map((entry) => {
            const stats = readRankingStats(entry);
            const score = getCategoryScore(page.category, stats, entry);

            return {
                entry,
                score,
                tier: getRankingTier(score)
            };
        });
    // Curated picks are editorial, so the danger filter (which dropped the
    // elephant from #3 and left the table with two #9s) only gates auto-fill.
    const scoredBySlug = new Map(scoredSpecies.map((item) => [item.entry.slug, item]));
    const fillableSpecies = scoredSpecies
        .filter((item) => page.category !== "danger" || qualifiesForDangerRanking(item.entry, item.score));
    const pinnedEntries = page.entries
        .map((entry): ResolvedRankingEntry | null => {
            const scored = scoredBySlug.get(entry.speciesSlug);

            if (!scored) {
                return null;
            }

            return {
                ...entry,
                tier: getCuratedRankingTier(entry.rank)
            };
        })
        .filter((entry): entry is ResolvedRankingEntry => Boolean(entry));
    const generatedEntries = fillableSpecies
        .filter((item) => !pinnedSlugs.has(item.entry.slug))
        .sort((left, right) =>
            right.score - left.score
            || right.entry.analysis.rarityScore - left.entry.analysis.rarityScore
            || left.entry.name.localeCompare(right.entry.name)
        )
        .slice(0, Math.max(0, targetCount - pinnedEntries.length))
        .map((item, index): ResolvedRankingEntry => {
            const tier = capGeneratedRankingTier(item.tier);

            return {
                rank: pinnedEntries.length + index + 1,
                speciesSlug: item.entry.slug,
                tier,
                primaryMetric: `${item.score}/100 category fit`,
                shortReason: buildGeneratedRankingReason(page, item.entry, tier)
            };
        });

    return renumberRankingEntries([...pinnedEntries, ...generatedEntries].slice(0, targetCount));
}

export function getRelatedRankings(slug: string, limit = 3) {
    const current = getRankingPage(slug);

    if (!current) {
        return [];
    }

    const explicit = (current.relatedRankingSlugs || [])
        .map((relatedSlug) => getRankingPage(relatedSlug))
        .filter((page): page is RankingPage => Boolean(page));
    const explicitSlugs = new Set(explicit.map((page) => page.slug));

    const scored = rankingPages
        .filter((page) => page.slug !== slug && !explicitSlugs.has(page.slug))
        .map((page) => {
            const sameCategory = page.category === current.category ? 1 : 0;
            const sharedChallenges = (page.relatedChallengeSlugs || [])
                .filter((challengeSlug) => (current.relatedChallengeSlugs || []).includes(challengeSlug))
                .length;

            return {
                page,
                score: sameCategory * 3 + sharedChallenges
            };
        })
        .sort((left, right) =>
            right.score - left.score
            || (right.page.updatedAt || right.page.publishedAt).localeCompare(left.page.updatedAt || left.page.publishedAt)
            || left.page.title.localeCompare(right.page.title)
        )
        .map(({page}) => page);

    return [...explicit, ...scored].slice(0, limit);
}

export function getRankingsForSpecies(speciesSlug: string, limit = 3) {
    return rankingPages
        .map((page) => ({
            page,
            entry: page.entries.find((entry) => entry.speciesSlug === speciesSlug)
        }))
        .filter((item): item is {page: RankingPage; entry: RankingEntry} => Boolean(item.entry))
        .sort((left, right) =>
            left.entry.rank - right.entry.rank
            || left.page.title.localeCompare(right.page.title)
        )
        .map(({page}) => page)
        .slice(0, limit);
}
