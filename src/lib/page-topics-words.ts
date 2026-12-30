/**
 * The topic pages' own words in the reader's language (Translations 48 web, batch 2): the Legendary
 * Earth Beasts hub and its beast pages, the Pokemon Animal Counterparts index (and the table it shares
 * with the English-only detail pages), the Use Cases index and its use-case pages. English here, the
 * locale's `pageTopics` over it, key by key. The per-item bodies (a beast's story, a use case's
 * sections and FAQ, the Pokemon notes) are data and stay as they are.
 */

export const PAGE_TOPICS_WORDS_EN = {
    faq: "FAQ",

    /** Legendary Earth Beasts hub (legendary-earth-beasts/page.tsx). The title, description and FAQ copy the hub's data constants. */
    legendaryName: "Legendary Earth Beasts",
    legendaryHubTitle: "Legendary Earth Beasts: Animal-Shaped Rocks and Mythic Places",
    legendaryHubDescription: "Explore AnimalDex Legendary Earth Beasts: real animals inspired by Naga Cave, Sinai Dragon Head Mountain, Elephant Rock, Sigiriya, Devils Tower, and other mythic animal-shaped places.",
    legendaryHubLead: "Real animal species awakened by mythic landforms. Visit places where caves, mountains, cliffs, and coastlines look like dragons, serpents, elephants, bears, whales, and more—then capture the real species behind each legendary form.",
    legendaryHubRealTitleTier: "Real species. Mythic places. S-tier captures.",
    legendaryHubRealTitle: "Real species. Mythic places. Legendary captures.",
    legendaryHubRealBodyOne: "Legendary Earth Beasts are not fantasy-only monsters. Each entry pairs a real scientific species with a real-world formation or cultural site—from Naka Cave and Dragon Head Mountain to Elephant Rock, Sigiriya, Devils Tower, and Hin Sam Wan.",
    legendaryHubRealBodyTwo: "The goal in AnimalDex is simple: travel to the formation, capture respectfully from a public viewpoint, and unlock the real animal with its legendary form and lesson.",
    legendaryHubAllTitle: "All 20 Legendary Earth Beasts",
    legendaryHubAllNote: "Filter by legendary type, respectful-capture sites, dragons and serpents, mammal titans, or ocean beasts.",
    legendaryHubPicksTitle: "Where to start",
    legendaryHubStartTitle: "Start capturing in AnimalDex",
    legendaryHubStartBody: "Legendary Earth Beasts add places to what you can collect: identify wildlife, collect species, and learn from real landmarks, not just from pets, zoos, and backyard animals.",
    legendaryHubCaptureApp: "Capture animals app",
    legendaryHubIdApp: "Animal identification app",
    legendaryHubSpeciesTitle: "The real animals behind them",
    legendaryHubSpeciesBody: "Every Legendary Earth Beast stands for a real species with its own page: its biology, its lesson, and its field guide.",
    legendaryHubFaq1Q: "What is a Legendary Earth Beast?",
    legendaryHubFaq1A: "A Legendary Earth Beast is a real animal species tied to a real place where rock, mountain, cliff, cave, or coastline resembles that creature or carries a strong animal story.",
    legendaryHubFaq2Q: "Are Legendary Earth Beasts real animals?",
    legendaryHubFaq2A: "Yes. Each legendary form is tied to a real species with a scientific name. The mythic style comes from the landform and story, not from inventing a fantasy-only creature.",
    legendaryHubFaq3Q: "Are these rocks actual fossilized animals?",
    legendaryHubFaq3A: "No. Most are natural formations shaped by erosion, volcanic activity, wind, waves, or pareidolia—not literal petrified animals.",
    legendaryHubFaq4Q: "Which Legendary Earth Beast should I visit first?",
    legendaryHubFaq4A: "Naga Snake at Naka Cave is the strongest first pick: the rock looks like serpent scales, and the Naga stories around it run deep. Sinai Dragon, AlUla Sand Elephant, and Great Bear Claw Guardian are great picks too.",
    legendaryHubFaq5Q: "How does AnimalDex handle sacred sites?",
    legendaryHubFaq5A: "For places like Devils Tower and the Den of Nargun, AnimalDex asks for respectful photos from public viewpoints only, and it does not treat sacred stories like loot or challenges.",
    legendaryHubFaq6Q: "Can I capture Legendary Earth Beasts in AnimalDex?",
    legendaryHubFaq6A: "Yes. Visit the real formation, photograph it respectfully from a safe public viewpoint, and the real species unlocks with its legendary form.",

    /** The hub's filter chips and cards (legendary-earth-beasts-hub-grid.tsx). */
    legendaryFilterAll: "All beasts",
    legendaryFilterMythic: "Mythic Legendary",
    legendaryFilterGeo: "Geo-Legendary",
    legendaryFilterCultural: "Cultural Legendary",
    legendaryFilterSacred: "Sacred / Respectful Capture",
    legendaryFilterDragonSerpent: "Dragon & Serpent",
    legendaryFilterMammalTitans: "Mammal Titans",
    legendaryFilterOceanBeasts: "Ocean Beasts",
    legendaryGridShowing: "Showing {shown} of {total} Legendary Earth Beasts",
    legendaryRespectful: "Respectful capture",
    legendaryGridPower: "Lesson:",

    /** One beast's page (legendary-earth-beasts/[slug]/page.tsx). */
    legendaryTypeTier: "{type} · Tier {tier}",
    legendaryFactTier: "Tier",
    legendaryFactType: "Type",
    legendaryFactScientific: "Scientific name",
    legendaryFactLandmark: "Capture landmark",
    legendaryPower: "Legendary lesson",
    legendaryLandmarkOnly: "Landmark-only capture",
    legendaryRespectfulTitle: "Handle this place with care",
    legendaryAnimalEyebrow: "The legendary animal",
    legendaryArtworkAlt: "{name} artwork",
    legendarySpeciesLink: "Open full species page — stats, field guide, and lessons",
    legendaryBiology: "Biology inspired by {name} ({scientific}).",
    legendaryStatsTitle: "{name} stat profile",
    legendaryStatsLabelDescription: "Each Legendary Earth Beast has its own stats, tied to the place where it can be captured.",
    legendaryStatsDominance: "Dominance",
    legendaryStatsSpeed: "Speed",
    legendaryStatsSize: "Size",
    legendaryStatsIntelligence: "Intelligence",
    legendaryStatsRarity: "Rarity",
    legendaryFieldGuideTitle: "Habitat, traits, and ecology",
    legendaryHabitat: "Habitat:",
    legendaryTraits: "Signature traits",
    legendaryFacts: "Interesting facts",
    legendaryDiet: "Diet:",
    legendaryPredators: "Predators:",
    legendarySleep: "Sleep pattern:",
    legendaryLifespan: "Lifespan:",
    legendaryLesson: "Lesson:",
    legendaryBestFor: "Best for:",
    legendaryPetrifiedTitle: "Are these really petrified animals?",
    legendaryPetrifiedOne: "No. {form} is inspired by a real place where natural rock, erosion, and human imagination overlap—not by a literal fossilized animal frozen in stone.",
    legendaryPetrifiedTwo: "In AnimalDex, {form} is an animal of its own with its own stats and field guide. Its biology is that of the {display} ({scientific}), so the lesson stays true to a real animal.",
    legendarySources: "Sources and further reading",
    legendaryRelated: "Related Legendary Earth Beasts",
    legendaryUpdated: "Updated {date}",
    legendaryPillarNote: "Explore all twenty Legendary Earth Beasts, the real animals behind them, and the places where they can be captured.",
    legendaryPillarLink: "Read the full Legendary Earth Beasts guide",

    /** Pokemon Animal Counterparts index (pokemon-animals/page.tsx) and the table it shares with the detail pages. */
    pokemonTitle: "Pokemon Animal Counterparts",
    pokemonDescription: "The real animal that each Pokemon most closely resembles, generation by generation: see which animal Pikachu, Eevee, and all the others come closest to.",
    pokemonOgAlt: "Pokémon and their real animals on AnimalDex",
    pokemonTotal: "Total",
    pokemonStrong: "Strong",
    pokemonMedium: "Medium",
    pokemonBroad: "Broad",
    pokemonHowTitle: "How to read this directory",
    pokemonHowBodyOne: "Each row names one real species as the closest counterpart and links to its AnimalDex field guide. That is a resemblance, not a claim that the Pokemon was officially designed from only that animal. Many designs mix animals with mythology, objects, plants, machines, fossils, or original fantasy traits; those rows are marked broad and name the real animal that comes nearest.",
    pokemonHowBodyTwo: "The directory uses English names, National Dex order, generation data, and official category text from PokeAPI data, then adds AnimalDex editorial comparison labels for animal resemblance.",
    pokemonGenerationsLabel: "Pokemon generations",
    pokemonGenerationCount: "{count} Pokemon",
    pokemonAllTitle: "All Pokemon Animal Counterparts by Generation",
    pokemonAllNote: "Browse the full list here, or open a generation page for a cleaner table.",
    pokemonOpenGeneration: "Open generation page",
    pokemonColNumber: "No.",
    pokemonColPokemon: "Pokemon",
    pokemonColAnimal: "Closest animal",
    pokemonColBasis: "Basis",
    pokemonBasisStrong: "strong",
    pokemonBasisMedium: "medium",
    pokemonBasisBroad: "broad",

    /** Use Cases index (use-cases/page.tsx). Its title, eyebrow, button and closing call already come from the `useCases` words. */
    useCasesOgAlt: "AnimalDex use cases",
    useCasesIndexHeroTitle: "One app, many reasons to open it",
    useCasesIndexHeroBody: "AnimalDex works differently depending on what you bring to it — a pet to log, a bird you just spotted, or a collection you're building. Find the path that matches what you're actually trying to do.",
    useCasesIndexFree: "Free to start",
    useCasesIndexPlatforms: "iOS & Android",
    useCasesIndexPathsTitle: "What brings you here?",
    useCasesIndexPathsBody: "Pick the path closest to what you're trying to do. Each page covers what AnimalDex does for that case, who it's for, and how to get started.",
    useCasesIndexBestFor: "Best for",
    useCasesIndexUpdated: "Updated {date}",
    useCasesIndexGuidesTitle: "Collector & discovery guides",
    useCasesIndexGuidesBody: "Deeper reading on scanning, pricing, and building a collection in AnimalDex.",

    /** One use case's page (use-cases/[slug]/page.tsx). */
    useCaseHome: "Home",
    useCaseImportHow: "How Instagram import works",
    useCaseImportCta: "Check my Instagram",
    useCaseWebFirstTitle: "No app download required to get started",
    useCaseWebFirstBody: "Import on the web. Sign in to review eligible posts, then download the app when you capture new animals in the field.",
    useCaseOnThisPage: "On this page",
    useCaseOverview: "Overview",
    useCaseNavActions: "What you can do",
    useCaseNavDifference: "Why it is different",
    useCaseNavRelated: "Related paths",
    useCaseBuiltTitle: "Built for this journey",
    useCasePastNewHeading: "Past encounters and new encounters",
    useCasePastTitle: "Past encounters",
    useCasePastBody: "Bring eligible wildlife posts from Instagram into AnimalDex after review.",
    useCaseNewTitle: "New encounters",
    useCaseNewBody: "Use AnimalDex mobile capture for new encounters in the wild, zoo, aquarium, and the field.",
    useCaseImportAudiencesHeading: "Who Instagram import is for",

    /** The Instagram import intro on that use case (use-cases/_components/instagram-import-intro.tsx). */
    igIntroHeroTitle: "How many animals have you already seen?",
    igIntroHeroBody: "Connect a compatible Instagram account. AnimalDex can scan your past wildlife posts, find animals, and help build a record of what you have already encountered.",
    igIntroNoSearch: "No need to manually search years of posts. First screening allowance included.",
    igIntroWebStart: "No app download required to get started. Sign in on the web to start reviewing. Download the app when you are ready to capture new animals in the field.",
    igIntroLimits: "Not every post is detected. Not every animal can be identified to species. Location is not inferred automatically. Instagram personal accounts are not guaranteed to connect.",
    igIntroHowTitle: "How it works",
    igIntroStep1Label: "Connect Instagram",
    igIntroStep1Detail: "Link a compatible professional account",
    igIntroStep2Label: "AnimalDex finds wildlife",
    igIntroStep2Detail: "Posts are scanned for animal encounters",
    igIntroStep3Label: "You review each one",
    igIntroStep3Detail: "Confirm identity, location, and details",
    igIntroStep4Label: "They join your Dex",
    igIntroStep4Detail: "Eligible captures become collection entries"
};

export type PageTopicsWords = typeof PAGE_TOPICS_WORDS_EN;

export function pageTopicsWords(raw: unknown): PageTopicsWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_TOPICS_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageTopicsWords;
}

/** "Launch pick {number}": fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillTopics(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}
