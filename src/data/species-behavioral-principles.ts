import {SpeciesEntry, speciesEntries} from "@/data/species";
import {SystemsIntelligenceEntry} from "@/data/content-schema";

export type BehavioralPrincipleProfile = {
    principle: string;
    principleSlug: string;
    browseCluster: string;
    browseClusterSlug: string;
    motto: string;
    principleExpression?: string;
    coreLesson: string;
    biologicalBasis: string;
    applicationExample?: string;
    bestFor: string[];
    relatedSpeciesSlugs: string[];
    source: "manual" | "systems_intelligence" | "inferred" | "fallback" | "catalog_db";
};

type BaseBehavioralPrincipleProfile = Omit<
    BehavioralPrincipleProfile,
    "relatedSpeciesSlugs" | "source" | "principleSlug" | "browseCluster" | "browseClusterSlug"
>;
type CuratedBehavioralPrincipleProfile = BaseBehavioralPrincipleProfile;

const PRINCIPLE_BEST_FOR_MAP: Record<string, string[]> = {
    Memory: ["Strategy", "Discipline", "Long-Term Thinking"],
    Observation: ["Focus", "Pattern Recognition", "Decision Quality"],
    Teamwork: ["Coordination", "Communication", "Execution"],
    Adaptability: ["Resilience", "Creativity", "Uncertain Environments"],
    Endurance: ["Consistency", "Pacing", "Deep Work"],
    Precision: ["Timing", "High-Stakes Decisions", "Craft"],
    Stealth: ["Patience", "Signal Control", "Preparation"],
    Communication: ["Leadership", "Collaboration", "Clarity"],
    Resilience: ["Recovery", "Stress Management", "Persistence"],
    Efficiency: ["Energy Management", "Prioritization", "Sustainable Output"]
};

const CURATED_PROFILES: Record<string, CuratedBehavioralPrincipleProfile> = {
    elephant: {
        principle: "Living Archive",
        principleExpression: "Remember what matters. Move with wisdom.",
        motto: "Remember what matters.",
        coreLesson: "Memory becomes wisdom when it protects the future.",
        biologicalBasis:
            "Elephants remember migration routes, water sources, social bonds, threats, and lost companions across long periods, turning experience into survival guidance for the herd.",
        bestFor: ["Long-Term Thinking", "Family", "Strategy", "Emotional Intelligence"]
    },
    dolphin: {
        principle: "Echo Social Intelligence",
        principleExpression: "Find your people. Share the signal.",
        motto: "Find your pod. Share the signal.",
        coreLesson: "Clear communication becomes power when the environment is noisy.",
        biologicalBasis:
            "Dolphins combine echolocation, whistles, social learning, and coordinated movement to navigate murky water, hunt together, and maintain group bonds across distance.",
        bestFor: ["Communication", "Leadership", "Collaboration", "Emotional Intelligence"]
    },
    octopus: {
        principle: "Distributed Nervous Intelligence",
        principleExpression: "Think with the whole body.",
        motto: "Think with the whole body.",
        coreLesson: "Flexible awareness beats rigid control when conditions change fast.",
        biologicalBasis:
            "Octopuses use a highly distributed nervous system, flexible arms, camouflage, problem-solving, and escape behavior to respond quickly without relying on one rigid command center.",
        bestFor: ["Creativity", "Adaptability", "Nervous System Awareness", "Uncertain Environments"]
    },
    snake: {
        principle: "Clear-Eyed Renewal",
        principleExpression: "First the fog, then the clear view, then out of the old skin.",
        motto: "Don't leave in the fog. Wait until it clears, then go.",
        coreLesson: "When you feel unclear, wait with big decisions until you see clearly again.",
        biologicalBasis:
            "A clear scale covers each snake eye like a small window. Before a shed it turns cloudy for days, then clears, and only then does the old skin come off.",
        applicationExample: "Your first week at a new school is a blur, so you do not decide yet that you hate it. One morning you know the way, and you walk in.",
        bestFor: ["Renewal", "Patience", "Decision Quality"]
    },
    fox: {
        principle: "Clever Adaptation",
        principleExpression: "Change route before the trap closes.",
        motto: "Change route early.",
        coreLesson: "Survival favors the one who reads the edge and adjusts early.",
        biologicalBasis:
            "Foxes use quiet movement, sharp hearing, opportunistic diet, denning behavior, and comfort at forest, field, and urban edges to survive through strategy rather than force.",
        bestFor: ["Strategy", "Adaptability", "Cunning", "Uncertain Environments"]
    },
    cat: {
        principle: "Threshold Independence",
        principleExpression: "Stay soft. Keep your claws.",
        motto: "Stay soft. Keep your claws.",
        coreLesson: "Independence works best when comfort and readiness exist together.",
        biologicalBasis:
            "Cats combine retractable claws, night-adapted eyes, flexible bodies, stalking behavior, grooming rituals, and home-threshold living to move between affection, solitude, play, and predation.",
        bestFor: ["Independence", "Boundaries", "Sensitivity", "Self-Trust"]
    },
    owl: {
        principle: "Silent Night Vision",
        principleExpression: "See what moves in the dark.",
        motto: "See in the dark.",
        coreLesson: "Wisdom begins where ordinary visibility ends.",
        biologicalBasis:
            "Owls combine forward-facing eyes, silent flight feathers, facial disks, night hearing, and patient perching to detect hidden movement with minimal noise.",
        bestFor: ["Wisdom", "Observation", "Intuition", "Night Work"]
    },
    raven: {
        principle: "Pattern Messenger",
        principleExpression: "Remember the pattern. Speak from the shadow.",
        motto: "Speak from the shadow.",
        coreLesson: "Intelligence becomes power when memory, timing, and communication meet.",
        biologicalBasis:
            "Ravens use problem-solving, social memory, vocal mimicry, caching, carrion tracking, and bold black presence to operate as intelligent scavengers and symbolic messengers.",
        bestFor: ["Intelligence", "Mystery", "Memory", "Communication"]
    },
    dragonfly: {
        principle: "Transformation Precision",
        principleExpression: "Change form. Strike clean.",
        motto: "Change form. Strike clean.",
        coreLesson: "Transformation becomes power when new vision creates new movement.",
        biologicalBasis:
            "Dragonflies begin life as aquatic nymphs, then emerge into agile aerial predators with independent wings and near-360-degree vision, symbolizing transformation plus precision.",
        bestFor: ["Transformation", "Focus", "Timing", "New Identity"]
    },
    rhino: {
        principle: "Sovereign Endurance",
        principleExpression: "Do not be moved. Keep applying pressure.",
        motto: "Do not be moved.",
        coreLesson: "True power is not always explosive; sometimes it is the refusal to stop until reality bends.",
        biologicalBasis:
            "Rhinos are massive herbivores with thick skin, few natural predators as adults, solitary habits, forward-facing horn force, and grounded movement that symbolize persistence, protection, wealth, and self-contained power.",
        bestFor: ["Endurance", "Protection", "Wealth", "Persistence"]
    },
    "white-rhinoceros": {
        principle: "Sovereign Endurance",
        principleExpression: "Do not be moved. Keep applying pressure.",
        motto: "Do not be moved.",
        coreLesson: "True power is not always explosive; sometimes it is the refusal to stop until reality bends.",
        biologicalBasis:
            "White rhinoceroses are large grazing herbivores with massive bodies, broad mouths, thick skin, horns, and few natural predators as adults, symbolizing grounded force, protection, wealth, and persistence.",
        bestFor: ["Endurance", "Protection", "Wealth", "Persistence"]
    },
    "black-rhinoceros": {
        principle: "Armored Direction",
        principleExpression: "Choose the path. Push through it.",
        motto: "Push through.",
        coreLesson: "Focused direction becomes power when the whole body commits to one point.",
        biologicalBasis:
            "Black rhinoceroses are browsers with hooked lips, thick skin, strong bodies, horns, solitary habits, and intense territorial behavior, symbolizing concentrated force, self-direction, protection, and persistence.",
        bestFor: ["Direction", "Protection", "Persistence", "Self-Command"]
    },
    "barn-owl": {
        principle: "Observation",
        motto: "Listen before you move.",
        coreLesson: "Quiet observation often reveals opportunities that noise hides.",
        biologicalBasis: "Barn owls use asymmetrical ears, a facial sound-disc, and near-silent flight to locate prey precisely in low-light conditions.",
        bestFor: PRINCIPLE_BEST_FOR_MAP.Observation
    },
    crow: {
        principle: "Adaptability",
        motto: "Experiment fast. Keep what works.",
        coreLesson: "Flexible thinking compounds when you keep learning from feedback.",
        biologicalBasis: "Crows combine memory, social learning, and tool use to solve new problems in rapidly changing environments.",
        bestFor: PRINCIPLE_BEST_FOR_MAP.Adaptability
    },
    orangutan: {
        principle: "Memory",
        motto: "Learn slowly. Retain deeply.",
        coreLesson: "Slow learning can outperform fast reacting in complex environments.",
        biologicalBasis: "Orangutans rely on long learning windows, strong spatial memory, and deliberate movement to navigate changing canopy routes.",
        bestFor: PRINCIPLE_BEST_FOR_MAP.Memory
    },
    cheetah: {
        principle: "Precision",
        motto: "Commit only when setup is clean.",
        coreLesson: "Use full speed only when setup, timing, and odds are aligned.",
        biologicalBasis: "Cheetahs spend large energy on short accelerations, so successful hunts depend on careful setup and highly selective commitment.",
        bestFor: PRINCIPLE_BEST_FOR_MAP.Precision
    },
    "polar-bear": {
        principle: "Adaptability",
        motto: "Track the platform, not just output.",
        coreLesson: "Track platform changes early, because strategy fails when the environment shifts.",
        biologicalBasis: "Polar bears depend on sea-ice structure for hunting, making environmental tracking essential to survival performance.",
        bestFor: PRINCIPLE_BEST_FOR_MAP.Adaptability
    },
    "komodo-dragon": {
        principle: "Efficiency",
        motto: "Spend energy where leverage is highest.",
        coreLesson: "Conserve energy, then commit decisively when leverage is high.",
        biologicalBasis: "Komodo dragons are the largest living lizards. Young ones live mostly in trees and move around for small prey. In a field study, dragons above about 20 kilos moved less and changed to sitting and waiting for large prey such as deer.",
        bestFor: PRINCIPLE_BEST_FOR_MAP.Efficiency
    },
    "common-brush-tailed-possum": {
        principle: "Any Hollow",
        principleExpression: "Make a home of what is there.",
        motto: "Any hollow will do.",
        coreLesson: "You settle faster when you ask what a place can be used for, not what it lacks.",
        biologicalBasis:
            "Common brushtail possums sleep by day in tree hollows and, in towns, in roof spaces, and eat leaves, flowers, fruit and now and then eggs or insects, so forests and suburbs both suit them.",
        applicationExample: "A student in a tiny rented room lays a plank across two boxes and has a desk by the evening.",
        bestFor: ["Adaptability", "Creativity", "Uncertain Environments"]
    },
    cormorant: {
        principle: "Dive and Dry",
        principleExpression: "Work hard, then open your wings.",
        motto: "Dive, then dry.",
        coreLesson: "What makes you good at the work also needs looking after when the work is done.",
        biologicalBasis:
            "A cormorant's outer feathers let water in, which makes it less buoyant and a better diver; after fishing it often stands with its wings spread to dry.",
        applicationExample: "A swimmer writes the ten minutes of stretching after training into the diary, and stops skipping them.",
        bestFor: ["Recovery", "Energy Management", "Pacing"]
    },
    deer: {
        principle: "Early Notice",
        principleExpression: "Lift your head often.",
        motto: "Ears up, then eat.",
        coreLesson: "If you notice early, you rarely have to run far.",
        biologicalBasis:
            "Deer have eyes at the sides of the head and ears that turn on their own, so they can feed and keep watch at once, and a snort or a stamped foot tells the others.",
        applicationExample: "A shopkeeper looks over the accounts every Friday and sees a small gap while it is still small.",
        bestFor: ["Observation", "Signal Control", "Timing"]
    },
    finch: {
        principle: "Fitted Beak",
        principleExpression: "Pick the seed your beak can open.",
        motto: "Know your beak.",
        coreLesson: "Hard work gets easier when you choose the work your tools were made for.",
        biologicalBasis:
            "Finches have short, strong beaks that fit what they eat: crossbills pry open cones, goldfinches reach into thistle heads and hawfinches crack cherry stones.",
        applicationExample: "A gardener stops fighting the shady lawn and grows tomatoes on the sunny wall.",
        bestFor: ["Craft", "Precision", "Focus"]
    },
    "giant-tortoise": {
        principle: "Long Patience",
        principleExpression: "Go slowly enough to keep going.",
        motto: "Slow keeps going.",
        coreLesson: "What you build slowly can carry you for a very long time.",
        biologicalBasis:
            "Giant tortoises grow slowly, can live for more than a hundred years, and store enough fat and water to last for months without food or drink.",
        applicationExample: "A carver makes one chair a month, and after twenty years a whole village sits on them.",
        bestFor: ["Patience", "Long-Term Thinking", "Endurance"]
    },
    goose: {
        principle: "Shared Wind",
        principleExpression: "Lead for a while, then drop back.",
        motto: "Take your turn in front.",
        coreLesson: "A long way gets shorter when the hardest place goes around.",
        biologicalBasis:
            "Migrating geese fly in a V, where each bird behind saves effort in the air rising off the wingtip ahead, and the birds change places on the way.",
        applicationExample: "Three neighbours take turns driving the children to school, and by summer nobody is tired of it.",
        bestFor: ["Teamwork", "Leadership", "Coordination"]
    },
    grasshopper: {
        principle: "Stored Leap",
        principleExpression: "Bend first. Then let go.",
        motto: "Bend, then leap.",
        coreLesson: "A big jump is mostly the quiet loading before it.",
        biologicalBasis:
            "Before it jumps, a grasshopper folds its hind legs and slowly loads a springy part of the knee; then it lets the energy go within a few hundredths of a second.",
        applicationExample: "A singer practises one hard line for a month, and on the night it takes four seconds.",
        bestFor: ["Preparation", "Timing", "Precision"]
    },
    kangal: {
        principle: "Standing Guard",
        principleExpression: "Be seen before you have to act.",
        motto: "Stand in front.",
        coreLesson: "Stand where you can be seen, and most trouble turns around by itself.",
        biologicalBasis:
            "The Kangal stays with its flock day and night and watches from high ground; it barks and stands its ground first, and attacks only if the predator keeps coming.",
        applicationExample: "A caretaker who walks the corridor at every break has not had to settle a fight in years.",
        bestFor: ["Protection", "Boundaries", "Self-Command"]
    },
    lizard: {
        principle: "Letting Go",
        principleExpression: "Drop the tail, keep the lizard.",
        motto: "Let go of the tail.",
        coreLesson: "Losing one part on purpose can be how you keep the rest.",
        biologicalBasis:
            "Many lizards can shed their tail when something grabs it: the tail keeps twitching while the lizard gets away, and a new one grows over the following weeks or months.",
        applicationExample: "A café closes its evening kitchen, keeps its breakfasts, and is still there a year later.",
        bestFor: ["Resilience", "Recovery", "Prioritization"]
    },
    "norwegian-forest-cat": {
        principle: "Winter Coat",
        principleExpression: "Get ready while it is still mild.",
        motto: "Grow your winter coat.",
        coreLesson: "The cold is easier when you dressed for it in autumn.",
        biologicalBasis:
            "Before winter the Norwegian Forest Cat grows a thick double coat with an outer layer that sheds water, and it loses much of it in spring.",
        applicationExample: "A family writes the plumber's number on a card in a quiet month, and has it on the fridge when the pipe bursts.",
        bestFor: ["Preparation", "Resilience", "Independence"]
    },
    otter: {
        principle: "Playful Practice",
        principleExpression: "Play until the skill is yours.",
        motto: "Play, then dive.",
        coreLesson: "What you practise for fun is ready when you need it.",
        biologicalBasis:
            "Young otters stay with their mother for months; they chase, wrestle and play with prey she brings, and so learn to swim and to catch fish.",
        applicationExample: "A nurse does crosswords in Spanish on the bus, and one night it calms a frightened patient.",
        bestFor: ["Creativity", "Craft", "Adaptability"]
    },
    penguin: {
        principle: "Shared Warmth",
        principleExpression: "Give up the warm place when it is your turn.",
        motto: "Share the warm middle.",
        coreLesson: "When everyone takes a turn in the cold, everyone gets through the winter.",
        biologicalBasis:
            "Male emperor penguins huddle through the Antarctic winter and keep shuffling, so that each bird passes from the windy edge to the warm middle and back.",
        applicationExample: "Four colleagues swap the early shift every week, and nobody has it all winter.",
        bestFor: ["Teamwork", "Endurance", "Family"]
    },
    pigeon: {
        principle: "Way Home",
        principleExpression: "Find the way back first.",
        motto: "Keep home in mind.",
        coreLesson: "When you know where home is, you can start from almost anywhere.",
        biologicalBasis:
            "Homing pigeons find their loft from hundreds of kilometres away, using the sun, the Earth's magnetic field, smells and landmarks such as roads.",
        applicationExample: "Someone in a new city finds one bench, one baker and one way back, and the rest of the map follows.",
        bestFor: ["Memory", "Direction", "Long-Term Thinking"]
    },
    robin: {
        principle: "Sung Boundary",
        principleExpression: "Say it in song first.",
        motto: "Sing the line.",
        coreLesson: "A boundary said clearly, and kindly, saves most of the fights.",
        biologicalBasis:
            "European robins hold a territory all year and both sexes sing in winter; most disputes end with song and a show of the red breast, not with a fight.",
        applicationExample: "A flatmate puts up a note, \"quiet after ten, please\", with a small drawing, and no door is slammed.",
        bestFor: ["Boundaries", "Communication", "Clarity"]
    },
    "sea-turtle": {
        principle: "Long Return",
        principleExpression: "Some beaches are worth the whole sea.",
        motto: "Find the beach again.",
        coreLesson: "Go far, and remember the place you started from.",
        biologicalBasis:
            "Female sea turtles come back to nest near the beach where they hatched, often after decades at sea, guided in part by the Earth's magnetic field.",
        applicationExample: "An engineer who left at eighteen comes back each spring to teach for a week at the old school.",
        bestFor: ["Memory", "Long-Term Thinking", "Endurance"]
    },
    seal: {
        principle: "One Breath",
        principleExpression: "Slow down to stay under.",
        motto: "Slow the heart, stay under.",
        coreLesson: "Slow down inside, and one breath takes you much further.",
        biologicalBasis:
            "When a seal dives, its heart slows and its blood goes mainly to the brain and heart, while its muscles live on oxygen they have stored.",
        applicationExample: "A speaker breathes out once before the first word, and the whole talk comes out calmer.",
        bestFor: ["Pacing", "Energy Management", "Deep Work"]
    },
    shark: {
        principle: "Faint Signal",
        principleExpression: "Feel what the sand is hiding.",
        motto: "Trust the faint signal.",
        coreLesson: "The answer is often a small signal that others swim past.",
        biologicalBasis:
            "Sharks sense the weak electric fields of living animals through jelly-filled pores on the snout, and some find fish buried in the sand that way.",
        applicationExample: "A mechanic hears one odd tick in an engine and finds the loose bolt before the long drive.",
        bestFor: ["Observation", "Instinct", "Pattern Recognition"]
    },
    "siberian-cat": {
        principle: "Soft Strength",
        principleExpression: "Gentle inside, ready outside.",
        motto: "Soft coat, strong frame.",
        coreLesson: "You can be soft to live with and still be built for hard weather.",
        biologicalBasis:
            "The Siberian is a large, strong cat that developed among the farm and forest cats of Russia, with a dense, water-resistant coat and powerful hindquarters for jumping and climbing.",
        applicationExample: "A foster parent keeps every rule, and every bedtime story.",
        bestFor: ["Resilience", "Self-Trust", "Sensitivity"]
    }
};

const CURATED_RELATED_SPECIES: Record<string, string[]> = {
    elephant: ["crow", "dolphin", "orangutan"],
    dolphin: ["elephant", "crow", "gorilla"],
    octopus: ["crow", "chameleon", "cuttlefish"],
    fox: ["crow", "cat", "coyote"],
    cat: ["fox", "lynx", "tiger"],
    owl: ["barn-owl", "snowy-owl", "great-horned-owl"],
    raven: ["crow", "magpie", "jackdaw"],
    snake: ["king-cobra", "python", "rattlesnake"],
    dragonfly: ["damselfly", "praying-mantis", "jumping-spider"],
    "barn-owl": ["snowy-owl", "great-horned-owl", "lynx"]
};

type BehavioralPrincipleIndexEntry = {
    principle: string;
    principleSlug: string;
    speciesCount: number;
    speciesSlugs: string[];
    sampleMotto: string;
};

const profileMapCache = new WeakMap<Record<string, SystemsIntelligenceEntry>, Map<string, BehavioralPrincipleProfile>>();
const principleIndexCache = new WeakMap<Record<string, SystemsIntelligenceEntry>, BehavioralPrincipleIndexEntry[]>();

function normalizeSentence(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
        return "";
    }
    return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function toPrincipleSlug(principle: string) {
    return principle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function buildMotto(principle: string) {
    const defaults: Record<string, string> = {
        Memory: "Remember patterns. Move with intent.",
        Observation: "See clearly before acting.",
        Teamwork: "Coordinate roles. Compound outcomes.",
        Adaptability: "Adjust early. Stay effective.",
        Endurance: "Sustain effort. Win over time.",
        Precision: "Target what matters most.",
        Stealth: "Lower signal. Increase leverage.",
        Communication: "Share clean signals fast.",
        Resilience: "Recover quickly. Continue forward.",
        Efficiency: "Preserve energy for decisive moves."
    };
    return defaults[principle] ?? defaults.Efficiency;
}

function inferPrincipleFromSystemsEntry(entry: SystemsIntelligenceEntry): string | null {
    const source = `${entry.roleTitle} ${entry.systemsScript} ${entry.strategicInsight}`.toLowerCase();
    if (/(memory|remember|route|long-term)/.test(source)) return "Memory";
    if (/(quiet|observe|observation|signal|scan|acoustic)/.test(source)) return "Observation";
    if (/(team|pack|coordination|cooperative|shared)/.test(source)) return "Teamwork";
    if (/(adapt|flex|generalist|changing|volatile)/.test(source)) return "Adaptability";
    if (/(endurance|stamina|long-range|distance)/.test(source)) return "Endurance";
    if (/(stealth|ambush|silent|camouflage)/.test(source)) return "Stealth";
    if (/(precis|target|timing|accuracy)/.test(source)) return "Precision";
    if (/(communicat|signal|protocol|waggle|echolocation)/.test(source)) return "Communication";
    if (/(resilien|durable|recovery|stress)/.test(source)) return "Resilience";
    return null;
}

function inferPrincipleFromAnalysis(entry: SpeciesEntry): string | null {
    const source = [
        entry.analysis.summary,
        entry.analysis.category,
        entry.analysis.habitat,
        entry.analysis.nativeRange,
        entry.analysis.rarityReason,
        ...entry.analysis.identification,
        ...entry.premiumDetails.behaviorTraits
    ].join(" ").toLowerCase();
    if (/(memory|remember|route|migration|long-term|tradition)/.test(source)) return "Memory";
    if (/(observe|watch|scan|signal|detect|vision|hearing|acoustic)/.test(source)) return "Observation";
    if (/(pack|team|group|colony|cooperative|social)/.test(source)) return "Teamwork";
    if (/(adapt|flexib|generalist|changing|urban|variable)/.test(source)) return "Adaptability";
    if (/(endurance|stamina|long-distance|migrate|travel far)/.test(source)) return "Endurance";
    if (/(stealth|ambush|silent|camouflage|hidden)/.test(source)) return "Stealth";
    if (/(precise|accuracy|target|timing|sprint|strike)/.test(source)) return "Precision";
    if (/(communicat|calls|vocal|display|courtship)/.test(source)) return "Communication";
    if (/(resilien|recover|hardy|extreme|tolerant)/.test(source)) return "Resilience";
    return null;
}

function buildFallbackProfileFromSystems(systemsEntry: SystemsIntelligenceEntry): BaseBehavioralPrincipleProfile {
    const principle = inferPrincipleFromSystemsEntry(systemsEntry) ?? "Efficiency";
    return {
        principle,
        motto: buildMotto(principle),
        coreLesson: normalizeSentence(systemsEntry.strategicInsight),
        biologicalBasis: normalizeSentence(`${systemsEntry.specializedHardware} ${systemsEntry.systemsScript}`),
        bestFor: PRINCIPLE_BEST_FOR_MAP[principle] ?? PRINCIPLE_BEST_FOR_MAP.Efficiency
    };
}

function buildFallbackProfileFromAnalysis(entry: SpeciesEntry): BaseBehavioralPrincipleProfile {
    const principle = inferPrincipleFromAnalysis(entry) ?? "Efficiency";
    return {
        principle,
        motto: buildMotto(principle),
        coreLesson: normalizeSentence(`In ${entry.name}, ${principle.toLowerCase()} creates a repeatable survival edge when conditions are uncertain.`),
        biologicalBasis: normalizeSentence(`${entry.analysis.summary} ${entry.analysis.habitat} ${entry.analysis.rarityReason}`),
        bestFor: PRINCIPLE_BEST_FOR_MAP[principle] ?? PRINCIPLE_BEST_FOR_MAP.Efficiency
    };
}

function resolveBrowseClusterForSpecies(entry: SpeciesEntry, systemsMap: Record<string, SystemsIntelligenceEntry>) {
    const systemsEntry = systemsMap[entry.slug];
    if (systemsEntry) {
        return inferPrincipleFromSystemsEntry(systemsEntry) ?? "Efficiency";
    }
    return inferPrincipleFromAnalysis(entry) ?? "Efficiency";
}

function buildPrincipleBuckets(systemsMap: Record<string, SystemsIntelligenceEntry>) {
    const speciesSlugsByPrinciple = new Map<string, string[]>();

    for (const entry of speciesEntries) {
        const browseCluster = resolveBrowseClusterForSpecies(entry, systemsMap);
        speciesSlugsByPrinciple.set(
            browseCluster,
            [...(speciesSlugsByPrinciple.get(browseCluster) ?? []), entry.slug]
        );
    }

    return {
        speciesSlugsByPrinciple
    };
}

function buildRelatedSpeciesSlugs(
    currentSlug: string,
    principle: string,
    speciesSlugsByPrinciple: Map<string, string[]>
) {
    return (speciesSlugsByPrinciple.get(principle) ?? [])
        .filter((slug) => slug !== currentSlug)
        .slice(0, 3);
}

function getProfileMap(systemsMap: Record<string, SystemsIntelligenceEntry>) {
    const cached = profileMapCache.get(systemsMap);

    if (cached) {
        return cached;
    }

    const {speciesSlugsByPrinciple} = buildPrincipleBuckets(systemsMap);
    const profileMap = new Map<string, BehavioralPrincipleProfile>();

    for (const speciesEntry of speciesEntries) {
        const systemsEntry = systemsMap[speciesEntry.slug];
        const browseCluster = resolveBrowseClusterForSpecies(speciesEntry, systemsMap);
        const curated = CURATED_PROFILES[speciesEntry.slug];
        const profile = curated
            ? {...curated, source: "manual" as const}
            : systemsEntry
                ? {
                    ...buildFallbackProfileFromSystems(systemsEntry),
                    source: "systems_intelligence" as const
                }
                : {
                    ...buildFallbackProfileFromAnalysis(speciesEntry),
                    source: inferPrincipleFromAnalysis(speciesEntry) ? "inferred" as const : "fallback" as const
                };
        const curatedRelated = CURATED_RELATED_SPECIES[speciesEntry.slug] ?? [];
        const inferredRelated = buildRelatedSpeciesSlugs(speciesEntry.slug, browseCluster, speciesSlugsByPrinciple);
        const relatedSpeciesSlugs = Array.from(new Set([...curatedRelated, ...inferredRelated])).slice(0, 4);

        profileMap.set(speciesEntry.slug, {
            ...profile,
            principleSlug: toPrincipleSlug(profile.principle),
            browseCluster,
            browseClusterSlug: toPrincipleSlug(browseCluster),
            relatedSpeciesSlugs
        });
    }

    profileMapCache.set(systemsMap, profileMap);

    return profileMap;
}

export function getBehavioralPrincipleProfile(
    speciesSlug: string,
    systemsEntry: SystemsIntelligenceEntry | null | undefined,
    systemsMap: Record<string, SystemsIntelligenceEntry>
): BehavioralPrincipleProfile | null {
    return getProfileMap(systemsMap).get(speciesSlug) ?? null;
}

export function getBehavioralPrinciplesIndex(systemsMap: Record<string, SystemsIntelligenceEntry>) {
    const cached = principleIndexCache.get(systemsMap);

    if (cached) {
        return cached;
    }

    const grouped = new Map<string, BehavioralPrincipleIndexEntry>();

    for (const entry of speciesEntries) {
        const profile = getBehavioralPrincipleProfile(entry.slug, systemsMap[entry.slug], systemsMap);
        if (!profile) {
            continue;
        }
        const current = grouped.get(profile.browseClusterSlug) ?? {
            principle: profile.browseCluster,
            principleSlug: profile.browseClusterSlug,
            speciesCount: 0,
            speciesSlugs: [],
            sampleMotto: buildMotto(profile.browseCluster)
        };
        current.speciesCount += 1;
        current.speciesSlugs.push(entry.slug);
        grouped.set(profile.browseClusterSlug, current);
    }

    const index = Array.from(grouped.values()).sort((a, b) => b.speciesCount - a.speciesCount);
    principleIndexCache.set(systemsMap, index);

    return index;
}
