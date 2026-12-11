/**
 * The Animal Trials and Animal Frequencies hubs in the reader's language (Translations 48 web, batch 3):
 * /animal-trials and /animal-frequencies, their paged lists, their cards, their metadata, their FAQ and
 * the FAQ's JSON-LD. English here, the locale's `pageTrials` over it, key by key (same pattern as
 * app-shell-words). Trial names, animal names, archetypes, waveform captions and every other body that
 * comes from the data (`data/animal-behaviours`) stay as they are.
 */

export const PAGE_TRIALS_WORDS_EN = {
    /** Shared by both hubs. */
    faqTitle: "Common questions",
    /** The closing "Next: ..." line: link text and the joins between the links. */
    nextPowers: "animal lessons",
    nextEncyclopedia: "browse the encyclopedia",
    nextOr: ", or",
    nextEnd: ".",

    /** /animal-trials: metadata (page 1, then pages 2..n). */
    trialsTitle: "Animal Trials: Biomimicry Challenges Drawn From Animal Behaviour",
    trialsDescription: "What humans and animals genuinely have in common, and what you can borrow. {count} Animal Trials, each one a strategy a real species uses, turned into something you can run yourself.",
    trialsPageTitle: "Every Animal Trial – Page {page} of {total}",
    trialsPageDescription: "Animal Trials {from}–{to} of {total}. {description}",
    trialsOgAlt: "Animal trials on AnimalDex",

    /** /animal-trials: the FAQ (also the page's FAQPage JSON-LD). */
    trialsFaq1Q: "What is biomimicry?",
    trialsFaq1A: "Biomimicry is solving a human problem by copying a strategy that evolution already tested. Velcro came from burdock hooks, bullet train noses from the kingfisher's bill, and building ventilation from termite mounds. The useful part is rarely the animal's shape — it is the rule the animal follows, which is what these Trials isolate.",
    trialsFaq2Q: "What do humans and animals have in common?",
    trialsFaq2A: "More than anatomy. Humans face the same underlying problems every animal faces: when to commit energy, when to wait, how much risk to accept for a given reward, and when to abandon an attempt. Animals have been solving those problems under real consequences for far longer than we have, which is why their strategies transfer even when their bodies do not.",
    trialsFaq3Q: "Can you actually copy animal behaviour?",
    trialsFaq3A: "You cannot copy the body, but you can copy the rule. An Arctic Tern's migration is not reproducible; committing to a direction before verifying it is. Each Trial names the animal's mechanism, then states the rule in a form a person can follow in about ten minutes.",
    trialsFaq4Q: "Do I need an account to read a Trial?",
    trialsFaq4A: "No. Every Trial here is readable without signing in — you can see what it asks and what the animal does before deciding. Making one your Trial with the animal, and telling it how it went, needs an AnimalDex account.",
    trialsFaq5Q: "Are these challenges safe?",
    trialsFaq5A: "Trials are designed to be done in ordinary, safe conditions and carry a safety note where one applies. Nothing asks you to approach, handle, bait or disturb a wild animal. Use your judgement about your own conditions, and stop if a Trial stops being sensible where you are.",

    /** /animal-trials: the hub's opening (page 1) and its four numbers. */
    trialsEyebrow: "Animal Trials",
    trialsHeroTitle: "Take on the trials real animals face",
    trialsHeroLeadOne: "You cannot copy a kingfisher’s bill or a tern’s migration. You can copy the rule each one follows — commit before you verify, spend nothing on the attempts that do not matter, hold position until the moment is actually there. That is biomimicry: borrowing a strategy evolution already tested, rather than the body that carries it.",
    trialsHeroLeadTwo: "Each Trial below names what a real species does, then states that strategy as something you can run in about ten minutes.",
    trialsStatTrials: "Trials",
    trialsStatSpecies: "Species",
    trialsStatSlow: "Slow and steady",
    trialsStatFast: "Fast and intense",

    /** /animal-trials: the header of pages 2..n and the paged list. */
    trialsPagedTitle: "Every Animal Trial — page {page} of {total}",
    trialsPagedLead: "Each Trial is a strategy a real species uses, turned into something you can run yourself in about ten minutes. Each card says what to do and why it helps.",
    trialsListTitle: "Trials drawn from real behaviour",
    trialsListIntro: "What each Trial asks you to do, and what it does for you. Reading a Trial needs no account.",
    trialsListCount: "{count} Trials across {species} species. Showing {from}–{to}.",
    trialsPaginationLabel: "Trial pages",
    trialsNextLead: "Next: read",
    trialsNextFrequencies: "the animal frequencies",
    trialsNextSep: ", the",

    /** One Trial's card. */
    cardTheTrial: "The Trial",
    cardWhyItHelps: "Why it helps",
    cardMinutes: "{minutes} min",
    cardDifficulty: "Difficulty {difficulty}",
    cardCompleted: "{count} completed",

    /** /animal-frequencies: metadata (page 1, then pages 2..n). */
    freqTitle: "Animal Frequencies: Behaviour Rhythms and Signatures",
    freqDescription: "Animal frequencies explained — the tempo an animal runs at, the rhythm its body commits to, and what \"animal frequency\" means when you measure behaviour instead of guessing at it. Frequency signatures for {count} species.",
    freqPageTitle: "Animal Frequency Signatures – Page {page} of {total}",
    freqPageDescription: "Frequency signatures for {first} to {last}: the archetype, frequency and waveform rhythm of each species. Page {page} of {total}.",
    freqOgAlt: "Animal frequencies on AnimalDex",

    /** /animal-frequencies: the FAQ (also the page's FAQPage JSON-LD). */
    freqFaq1Q: "What is an animal's frequency?",
    freqFaq1A: "In AnimalDex, an animal's frequency is the tempo its behaviour runs at: how often it commits effort, and how long each commitment lasts. Low frequency means rare, sustained commitment. High frequency means many cheap, repeated attempts. It is a description of observable behaviour — feeding rate, hunting pattern, movement rhythm — not a vibration, an energy field or a spiritual property.",
    freqFaq2Q: "Is animal frequency the same as spiritual animal frequency?",
    freqFaq2A: "No. Spiritual and new-age writing uses \"frequency\" to mean a vibrational or energetic quality, which is not a measurable physical property of an animal. The frequency used here is a behavioural one: it comes from how a species actually feeds, hunts, moves and rests. If you arrived looking for the spiritual meaning of an animal, that is a separate tradition, and our animal symbolism articles cover it as symbolism rather than as science.",
    freqFaq3Q: "What is the science behind animal behaviour?",
    freqFaq3A: "Behavioural ecology explains animal behaviour as the result of trade-offs: energy spent against energy gained, risk taken against food secured, time invested against opportunity lost. An animal's body sets the limits, and its behaviour is the strategy that gets the most out of those limits. That is why behaviour is predictable enough to model — a body built for one tempo rarely succeeds at another.",
    freqFaq4Q: "Why do different animals repeat behaviours at such different rates?",
    freqFaq4A: "Because the cost of one attempt differs enormously between species. A hummingbird's wingbeat costs almost nothing per repetition, so a high repetition rate is efficient. A crocodile's ambush costs a great deal in stored energy and exposure, so it is used rarely and held for a long time. Repetition rate follows the cost of a single try.",
    freqFaq5Q: "How are these frequency signatures produced?",
    freqFaq5A: "Each signature is generated from a species' documented behaviour and anatomy, then reduced to an archetype, a frequency profile and a waveform that traces the rhythm. They are summaries of published natural history, not measurements taken from an individual animal, and they describe typical behaviour for a species rather than predicting what one animal will do.",
    freqFaq6Q: "What does an animal's frequency mean for its lesson?",
    freqFaq6A: "In AnimalDex every animal has a lesson, and its frequency says how to live it. A low-frequency animal's lesson is patience: commit rarely and hold it long. A mid-frequency animal's works by steady repetition. A high-frequency animal's rewards many quick, cheap attempts. A two-speed animal, like a crocodile that waits and then strikes, teaches timing. Each animal page shows its wave and where the same pattern turns up in business, history, sport and everyday life.",

    /** /animal-frequencies: the hub's opening (page 1). */
    freqEyebrow: "Animal Frequencies",
    freqHeroTitle: "The tempo behind animal behaviour",
    freqHeroLeadOne: "Every animal runs at a tempo. Some commit rarely and hold it for a long time; some make hundreds of cheap attempts an hour. That tempo is set by the animal’s body and by what one attempt costs it — which is why behaviour is predictable enough to model, and why an animal built for one rhythm rarely succeeds at another.",
    freqHeroLeadTwo: "Below is that tempo for {count} species: an archetype, a frequency, and a waveform tracing the rhythm.",
    freqHeroLeadThree: "In AnimalDex, every animal has a lesson, and its frequency tells you how to live it: patiently, steadily, quickly, or by waiting for the moment.",

    /** "What frequency means here" and the three frequencies (the data's FREQUENCY_COPY). */
    freqMeansTitle: "What frequency means here",
    freqMeansBody: "Frequency in AnimalDex is behavioural, not vibrational. It describes how often an animal commits effort and how long each commitment lasts — something you can watch and count. It is not an energy field or a spiritual property; if that is what you came for, our",
    freqMeansLink: "animal symbolism articles",
    freqMeansBodyEnd: "treat that tradition as symbolism rather than as science.",
    freqLowTitle: "Low frequency",
    freqLowTempo: "Slow, sustained, infrequent",
    freqLowMeaning: "The animal commits rarely and holds the commitment for a long time. Energy goes into duration, mass or waiting rather than into repetition.",
    freqMidTitle: "Mid frequency",
    freqMidTempo: "Rhythmic, repeatable, paced",
    freqMidMeaning: "A working rhythm the animal can keep up. Effort repeats at a steady rate, and the result comes from accumulation rather than from any single attempt.",
    freqHighTitle: "High frequency",
    freqHighTempo: "Fast, repeated, short-burst",
    freqHighMeaning: "Many attempts, each one cheap. The animal accepts a low success rate per try because trying again costs almost nothing.",

    /** "How frequency shapes an animal's lesson": the four examples (the data's FREQUENCY_LESSONS; they also feed the explainer above). */
    freqLessonsTitle: "How frequency shapes an animal’s lesson",
    freqLessonsBody: "Every AnimalDex animal has a lesson: the behaviour that keeps it alive, put into words you can use. Its frequency is how that lesson is meant to be lived. On each animal page you can see the wave, and the places the same pattern turns up in business, history, sport and everyday life.",
    freqLessonSee: "See the {name}’s frequency",
    freqLessonLowSublabel: "Low frequency",
    freqLessonLowTitle: "Commit rarely, hold it long.",
    freqLessonLowBody: "A low-frequency animal's lesson is patience and endurance: choose the moment, then stay with it. Measure it by how long you hold, not by how often you act.",
    freqLessonMidSublabel: "Mid frequency",
    freqLessonMidTitle: "Keep a rhythm you can sustain.",
    freqLessonMidBody: "A mid-frequency animal's lesson works by repetition: show up at a steady pace and let the results build. No single attempt has to be the big one.",
    freqLessonHighSublabel: "High frequency",
    freqLessonHighTitle: "Try fast, try often.",
    freqLessonHighBody: "A high-frequency animal's lesson rewards many cheap attempts: a miss costs little, so take the next try. Then rest hard, the way a hummingbird drops into torpor every night.",
    freqLessonTwoSublabel: "Two speeds",
    freqLessonTwoTitle: "Wait, then strike.",
    freqLessonTwoBody: "A two-speed animal's lesson is timing: stay low and still while the moment builds, then go all out when it arrives.",
    freqSeenStars: "A quiet magnetar, then a giant flare.",
    freqSeenFood: "Low-and-slow smoking, then a final high-heat sear.",
    freqSeenSport: "The fullback holds the line, then sprints on the counter.",

    /** /animal-frequencies: the header of pages 2..n, the signature grid and its A-Z row. */
    freqPagedTitle: "Frequency signatures: {first} to {last}",
    freqPagedLead: "Each card gives a species’ behavioural archetype, its frequency — how often it commits effort and how long each commitment lasts — and a waveform tracing that rhythm.",
    freqSigTitle: "Frequency signatures",
    freqSigIntro: "Each waveform traces one species’ working rhythm — where it spends effort, and where it waits.",
    freqSigCount: "{count} species, A–Z; showing {from}–{to}.",
    freqJumpLabel: "Jump to a letter",
    freqJumpLetter: "Species starting with {letter}, page {page}",
    freqPaginationLabel: "Frequency signature pages",
    /** A signature card's waveform, when the data gives it no description. */
    freqCardWaveLabel: "{name} behaviour rhythm",
    freqNextLead: "Next:",
    freqNextTrials: "take on the animal trials",
    freqNextSep: ", discover the",
    /** The opening explainer (components/explainers/frequency-explainer.tsx): its chrome; the lessons are the data's. */
    freqExplainerEyebrow: "Frequency, read as a lesson",
    freqExplainerTitle: "Every animal runs at a tempo. The tempo tells you how to live its lesson.",
    freqExplainerDescription: "How often an animal commits effort, and how long each commitment lasts, is its frequency. Here are four, each traced from a real species' behaviour.",
    freqExplainerPause: "Pause",
    freqExplainerPlay: "Play",
    freqExplainerSeenIn: "Seen in {domain}"
};

export type PageTrialsWords = typeof PAGE_TRIALS_WORDS_EN;

export function pageTrialsWords(raw: unknown): PageTrialsWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_TRIALS_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageTrialsWords;
}

/** "Page {page} of {total}": fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillTrials(text: string, values: Record<string, string | number | undefined>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}
