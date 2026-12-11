/**
 * The Animal Hybrid Lab's own words in the reader's language (Translations 48 web, batch 3): the lab hub
 * and its later card pages, the Fuse tool, the card grid, the fusion explainer, a hybrid's page and a
 * fusion's page. English here, the locale's `pageHybrids` over it, key by key. The hybrid and fusion
 * bodies (summaries, abilities, principles, expressions) and the animal names come from src/data and stay
 * as they are; templated sentences take them through `{animal}`-style placeholders.
 */

export const PAGE_HYBRIDS_WORDS_EN = {
    /** The hub (animal-hybrids/page.tsx and page/[page]): metadata, JSON-LD and the page's own copy. */
    title: "Animal Hybrid Lab",
    description: "Speculative animal hybrids that answer how a cross like zebra + rhino might look and behave, plus AnimalDex fusions: pick any two animals and see what one learns from the other.",
    pageTitle: "{title} — Page {page}",
    pageDescription: "Page {page} of the Animal Hybrid Lab: more imagined animal hybrids and AnimalDex fusions, where one animal learns another's lesson.",
    ogAlt: "Animal hybrids on AnimalDex",
    pagesLabel: "Hybrid pages",
    eyebrow: "Explore",
    pageIntro: "Hybrids imagine two animals as one creature; fusions keep both real, and one learns the other’s lesson. Cards {from}–{to} of {total}.",
    introTitle: "Fictional crosses, biology-first answers",
    introBody: "Every pair of animals here is fictional. Hybrid pages separate real-world viability from the fun design question: what would the cross look like, how would it behave, and what ultimate ability would emerge? Fusions keep both animals real and ask what one would learn from the other.",
    explainedTitle: "Hybrids and fusions, explained",
    explainedHybridTag: "Hybrid · an imagined creature",
    explainedHybridBody: "Each hybrid asks a biology-first question: could these two animals ever breed, and if they did, what would the cross look like, how would it behave, and what ultimate ability would it have? None of the hybrids are real. The reasoning is, and it starts from how each parent actually lives.",
    explainedFusionTag: "Fusion · a lesson learned",
    explainedFusionBody: "In AnimalDex every animal has a lesson: the behaviour that keeps it alive, put into words you can use. Fuse two animals and the first keeps its own lesson and learns the second’s, with a small stat boost. In the app each fused lesson gets its own Training and Trial, so the lesson loop starts again. Here you can fuse any two species, and open every pair someone has already fused.",
    gridTitle: "Hybrids and fusions",
    gridLead: "Hybrids imagine two animals as one creature; fusions are made in the AnimalDex app, where one animal learns a lesson from another.",

    /** The fusion explainer under the intro (src/components/explainers/fusion-explainer.tsx). */
    explainerEyebrow: "How a fusion works",
    explainerTitle: "One animal keeps its lesson and learns another's.",
    explainerDescription: "A hybrid imagines two animals as one creature. A fusion keeps both real: the first animal keeps its own lesson and learns a new one from the second.",
    explainerPause: "Pause",
    explainerPlay: "Play",
    explainerKeeps: "Keeps its lesson",
    explainerTeaches: "Teaches its lesson",
    learnedPower: "Learned lesson",
    seeFusion: "See the fusion",

    /** The five fusion stats (formatFusionStat in src/data/animal-fusions.ts). */
    statSpeed: "Speed",
    statIntelligence: "Intelligence",
    statRarity: "Rarity",
    statDominance: "Dominance",
    statSize: "Size",

    /** The Fuse tool (animal-fuse-tool.tsx). */
    principleFusion: "Principle Fusion",
    fuseTitle: "Fuse any two animals",
    fuseLead: "The same fusion as the AnimalDex app: the first animal keeps its lesson and learns one narrow lesson from the second. Order matters, so swap them for a different result.",
    fuseLearner: "Learner",
    fuseLearnerHint: "Keeps its own lesson",
    fuseTeacher: "Teacher",
    fuseTeacherHint: "Teaches one lesson",
    fuseSwap: "⇄ Swap",
    fuseSwapLabel: "Swap learner and teacher",
    fuseSearchPlaceholder: "Search animals",
    fusePower: "Lesson: {principle}",
    fuseButton: "Fuse",
    fusing: "Fusing…",
    fuseSignInPrompt: "Nobody has fused this pair yet. {link} to create it.",
    fuseSignInLink: "Sign in free",
    fuseOrRead: "Or read the {link}.",
    fuseErrorSameAnimal: "Pick two different animals.",
    fuseErrorUnknownAnimal: "Pick both animals from the suggestions.",
    fuseErrorRateLimited: "You've fused a lot of new pairs this hour. Try again later.",
    fuseErrorUnavailable: "Fusing new pairs is unavailable right now.",
    fuseErrorPrincipleMissing: "One of these animals doesn't have its lesson written yet.",
    fuseErrorGeneric: "That fusion didn't work. Try again.",
    fuseResultLearns: "The {receiver} keeps its {receiverPrinciple} and learns from the {donor}'s {donorPrinciple}.",
    fuseResultNew: "This fusion is new: it gets its own page in the Hybrid Lab after the next site update. Until then, share this page's link.",

    /** The card grid (animal-hybrid-grid.tsx). */
    gridAria: "Animal hybrids",
    gridSearchPlaceholder: "Search hybrids and fusions, e.g. lion or shark",
    gridSearchLabel: "Search hybrids",
    gridSearching: "Searching…",
    gridNoMatch: "No hybrids match. Try the Fuse tool above for any pair.",
    gridFirstMatches: "Showing the first {shown} of {total} matches",
    gridMatchOne: "{count} match",
    gridMatchOther: "{count} matches",
    gridShowing: "Showing {from}–{to} of {total} hybrids and fusions",
    artworkAlt: "{name} artwork",
    fusionBadge: "Fusion",
    readHybrid: "Read the hybrid profile",
    ultimateAbility: "Ultimate ability",

    /** One hybrid's page (animal-hybrids/[slug]/page.tsx). */
    hybridPageTitle: "{title}: How It Might Look and Behave",
    hybridFaqQuestion: "Could a {a} and {b} really hybridize?",
    back: "Back to Animal Hybrid Lab",
    hybridVideoKicker: "See it move",
    hybridVideoBlurb: "What the {name} could look like in the wild, imagined from the anatomy on this page.",
    hybridVideoFootnote: "AI-generated imagery of an imagined animal. It does not exist.",
    hybridArtworkAlt: "{name} artwork for {title}",
    parentBehavior: "Parent behavior",
    viewGuide: "View animal guide",
    viabilityTitle: "Could this hybrid really exist?",
    lookTitle: "How it might look",
    behaveTitle: "How it might behave",
    trigger: "Trigger:",
    roleTitle: "Hybrid ecological role",
    fuseThemTitle: "Fuse these two animals",
    fuseThemBody: "In the AnimalDex app the {a} and {b} stay themselves: fusing them teaches one animal a lesson from the other.",
    fuseThemLearns: "{receiver} learns {name}",
    fuseThemButton: "Fuse {a} + {b}",
    relatedHybrids: "Related animal hybrids",

    /** One fusion's page (animal-hybrids/[slug]/animal-fusion-view.tsx). */
    fusionTitle: "{receiver} + {donor} Fusion: {name}",
    fusionAnswer: "When the {receiver} fuses with the {donor}, its {receiverPrinciple} lesson learns {name} from the {donor}'s {donorPrinciple}. {expression}",
    fusionVideoTitle: "{receiver} learns from the {donor}",
    fusionVideoKicker: "See it in action",
    fusionVideoBlurb: "The {receiver}, imagined using what it learns from the {donor}.",
    fusionVideoFootnote: "AI-generated imagery of an imagined behaviour.",
    learnedSubPrinciple: "Learned sub-principle",
    helpsIn: "Helps in:",
    receiverKeeps: "Receiver keeps",
    donorTeaches: "Donor teaches from",
    animalPower: "Animal lesson:",
    fusionWorksTitle: "How this fusion works",
    fusionWorksBody: "In a fusion nothing is bred: the {receiver} keeps its own body and its main lesson, {principle}, and borrows one narrow lesson from the {donor}. The lesson only helps in situations that reward it, so the fusion is a specialist edge rather than an all-round upgrade.",
    fusionOneWay: "Fusions run one way.",
    fusionReverse: "The reverse pairing teaches something different: {link}.",
    fusionReverseLink: "{donor} learns {name} from the {receiver}",
    fusionNoReverse: "The {donor} learning from the {receiver} would produce a different lesson. {link}.",
    fusionNoReverseLink: "Fuse the reverse pair",
    sameAsHybrid: "Same two animals as a hybrid creature",
    hybridCardTitle: "{title}: {name}",
    relatedFusions: "Related fusions"
};

export type PageHybridsWords = typeof PAGE_HYBRIDS_WORDS_EN;

/** English in code, the locale's `pageHybrids` over it, key by key; a missing or blank key keeps the English. */
export function pageHybridsWords(raw: unknown): PageHybridsWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_HYBRIDS_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageHybridsWords;
}

/** "Cards {from}–{to} of {total}": fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillHybrids(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

/** A sentence with one link in it ("... {link} ..."): the text before and after the link's place. */
export function splitHybridsLink(text: string): [string, string] {
    const at = text.indexOf("{link}");
    return at === -1 ? [text, ""] : [text.slice(0, at), text.slice(at + "{link}".length)];
}

/** A fusion stat ("speed") as the reader's word ("Speed"); a stat with no word is capitalised as before. */
export function hybridsStatLabel(words: PageHybridsWords, stat: string): string {
    const word = (words as Record<string, string>)[`stat${stat.charAt(0).toUpperCase()}${stat.slice(1)}`];
    return typeof word === "string" ? word : stat.charAt(0).toUpperCase() + stat.slice(1);
}
