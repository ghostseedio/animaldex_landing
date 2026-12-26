/**
 * The bond with an animal (AnimalDex 20261028150000; docs/companion-loop/SPEC.md,
 * phase 2): one progress system, one level per animal. Every card of an
 * animal on your own account shows the same level, the bond's.
 *
 * Decoders for `animal_bond_v1` (the bond screen) and `animal_companions_v1`
 * (the Companions list, and the level each of your cards shows), and the
 * SPEC's words, word for word with iOS and Android. Every field decodes
 * tolerantly: until the migration is live these calls fail, and a screen
 * shows without its bond parts rather than not at all.
 */

import {ARK_EARN_WORDS_EN, ARK_MOMENTS_WORDS_EN, ARK_NEARBY_WORDS_EN, ARK_VIDEOPAGE_WORDS_EN} from "@/lib/ark-phase2-words";
import {ARK_LEVELS_WORDS_EN} from "@/lib/card-level-words";
import {ARK_MISSIONS_WORDS_EN} from "@/lib/missions-words";
import {ARK_SNAP_CAPTION_EN, ARK_SNAP_FILMING_EN, ARK_SNAP_SOUND_EN, ARK_SNAP_TAKING_EN} from "@/lib/ark-snap";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import {ARK_POST_WORDS_EN} from "@/lib/ark-animal-post-words";
import {MATCH_WORDS_EN} from "@/lib/match-words";
import {TALK_KINDS_WORDS_EN} from "@/lib/talk-kinds";
import {ZOO_WAIT_WORDS_EN} from "@/lib/zoo-wait";
import {companionDisplayName} from "@/lib/ask-animaldex/companion-loop";
import type {AnimalPowerRoute} from "@/lib/animal-powers";
import {arkHeartsEscape, arkHeartsVariant, type ArkHeartsRules} from "@/lib/ark-hearts-rules";
import {decodeAnimalStep, type AnimalStep} from "@/lib/your-step";
import {ARK_LIFE_WORDS_EN} from "@/lib/ark-capture-lives";
import {PROFILE_STATS_INFO_EN} from "@/lib/profile-stats-info";
import {PROFILE_34_WORDS_EN} from "@/lib/profile-34";
import {APP_NAV_WORDS_EN} from "@/lib/app-nav-words";

export type BondStrands = {lesson: number; practice: number; life: number};

export type BondPower = {name: string | null; earned: boolean; via: AnimalPowerRoute | null; at: string | null};

/** `animal_bond_v1`. */
export type AnimalBond = {
    speciesProfileId: string | null;
    xp: number;
    level: number;
    levelXp: number;
    nextLevelXp: number | null;
    stage: string;
    stageLabel: string;
    mastered: boolean;
    strands: BondStrands;
    lessonCheckPassed: boolean;
    power: BondPower;
    focus: string | null;
    openTrial: string | null;
    /** The open step as the server holds it (3.2): what the Bond tab's step card acts on. */
    openStep: AnimalStep | null;
    yourTrialsDone: number;
    recentDone: Array<{step: string; doneAt: string | null}>;
};

/** One row of `animal_companions_v1`. */
export type CompanionSummary = {
    speciesProfileId: string;
    captureId: string | null;
    /** The species' icon-art slug (added by /api/app/companions), when known. */
    slug: string | null;
    /** Its chat's slug in the Talk catalog, when the server knows it (companion-cards.ts). */
    talkSlug?: string | null;
    animal: string;
    nickname: string | null;
    level: number;
    stage: string;
    stageLabel: string;
    mastered: boolean;
    strands: BondStrands;
    powerName: string | null;
    powerEarned: boolean;
    focus: string | null;
    openTrial: string | null;
    unread: number;
    referralWaiting: boolean;
    /** The waiting referral's id (iOS 80684c5b), when there is one: the row opens the chat on it. */
    referralId: string | null;
    lastActivity: string | null;
};

/** The chat's `done.bond`: the stage, and since 20261028150000 the level, mastery and strands. */
export type ChatBond = {
    stage: string;
    stageLabel: string;
    level: number | null;
    mastered: boolean;
    strands: BondStrands | null;
};

/** Word for word with iOS and Android (SPEC "Phase 2"). */
export const BOND_COPY = {
    level: "Level {n}",
    xp: "{xp} XP",
    /** The Bond tab's header only (newcomer UX vet, 2026-10-30, P1-2): "Bond level 7 · 12 XP". */
    bondLevel: "Bond level {n}",
    mastered: "Mastered",
    livesItsLesson: "You live its lesson.",
    knowsTheLesson: "Knows the lesson",
    putsItIntoPractice: "Puts it into practice",
    changedYourLife: "Changed something in your life",
    workingOnTitle: "Working on",
    noFocus: "Tell {name} what's going on in your life and it will pick something to work on with you.",
    notThisAnyMore: "Not this any more",
    yourStep: "Your Trial",
    itsPower: "Its lesson",
    talkToIt: "Talk to it"
} as const;

/**
 * AnimalDex 3.2 "Your step" (docs/your-step/SPEC.md, section 2): the step the
 * animal sets, telling it how it went, the Power earned in your own life, the
 * record of what you did together, the Warmup and the Trials. Word for word
 * the same on iOS, Android and the web; the SPEC's `step.eyebrow` is
 * `journey.step.eyebrow` here.
 */
export const YOUR_STEP_COPY = {
    step: {
        eyebrow: "Your Trial with {name}",
        accept: "I'll do it",
        /** Was "Something else" (newcomer UX vet, 2026-10-30): says what it does. */
        other: "A different Trial",
        didIt: "I've done it",
        otherMessage: "Can I have a different Trial?",
        pinnedLabel: "Your Trial"
    },
    report: {
        title: "What happened?",
        placeholder: "Tell {name} how it went",
        attach: "Add a photo or video",
        attachNote: "Optional. It's kept in your record with {name}, and only you can see it.",
        /** Proof bonus (owner, 2026-10-31): report mode's attach caption. Optional, and it says so (owner, 2026-11-09); a step counts without it. */
        attachBonus: "Optional: add a photo or video of you doing it for +5 XP",
        send: "Tell {name}",
        /** The step's first button once a report is attached: it opens report mode again. */
        more: "Tell {name} more",
        /** docs/your-step/INLINE.md: the message bar's report mode, the strip above the field. */
        strip: "Telling {name} how your Trial went"
    },
    earned: {
        title: "{power}",
        subtitle: "{name}'s lesson is yours",
        via: "Learned in your own life",
        continue: "Continue"
    },
    done: {
        chip: "Done together",
        /** How it went, when it did not quite work (2026-11-03): the attempt still counts, so its XP stays. */
        partly: "Partly worked",
        didntWork: "Didn't work this time",
        xp: "+{xp} XP",
        /** Under the done label when the photo or video showed the step: "+5 XP for your proof". */
        proofBonus: "+{n} XP for your proof"
    },
    record: {
        title: "Your record with {name}",
        empty: "Trials you finish with {name} are kept here.",
        /** A record row whose photo or video showed the step. */
        proof: "Proof"
    },
    steps: {
        sectionTitle: "Your Trials",
        row: "{name}: {step}"
    },
    warmup: {
        title: "Warmup",
        offer: "Two quick questions on {power}.",
        offerCount: "{n} quick questions on {power}.",
        take: "Take the warmup (+5 XP)",
        skip: "Skip",
        passed: "Warmup done",
        missed: "Not quite. {name} will tell you how its kind sees it.",
        resultMessage: "I got {right} of {n} on your warmup.",
        /** docs/your-step/INLINE.md: a Warmup question in the thread, shown in capitals. */
        questionLabel: "Warmup · {n} of {total}"
    },
    trial: {
        sectionTitle: "{name}'s Trials",
        easy: "Easy",
        medium: "Medium",
        hard: "Hard",
        makeStep: "Make this my Trial",
        pickedMessage: "I'll try your {difficulty} Trial."
    },
    power: {
        notEarnedLine: "Finish one Trial with {name} to learn it."
    },
    /**
     * What the chat can do, said where you act (newcomer UX vet, 2026-10-30,
     * P0-2): UI captions, never the animal's words.
     */
    chat: {
        /** The owner's field while no step is open. */
        placeholder: "Tell {name} what's on your mind…",
        /** Under the animal's header in the owner's chat, until the first done step with it. */
        caption: "Bring it something real. It answers from how its kind lives and sets you one Trial. Do it, and its lesson is yours.",
        /** Above the field in a visitor's chat, before their first message. */
        visitorHint: "Ask it about something in your own life."
    },
    /**
     * Web only: the step RPCs' refusals (docs/your-step/SERVER.md), said
     * calmly. Nothing here is a lock or a "tomorrow".
     */
    problems: {
        signIn: "Sign in to keep going with your Trial.",
        stepGone: "That Trial isn't open any more.",
        catchFirst: "Capture this animal first to make one of its Trials yours.",
        trialGone: "That Trial isn't available any more.",
        tooShort: "Write a little more: a few words on what happened.",
        oneMedia: "Add one photo or video at most.",
        mediaFailed: "That photo or video didn't upload. Try another, or send it without one.",
        generic: "That didn't go through. Try again in a moment."
    }
} as const;

/**
 * AnimalDex 3.2 Debates (docs/debates/SPEC.md, section 2), replacing
 * Comparison Battles: word for word the same on iOS, Android and the web. The
 * SPEC's `debate.offer` is `debate.offer` here, `roster.optIn` is
 * `roster.optIn`, `heal.one` is `heal.one` and `debates.tab` is
 * `debates.tab`.
 */
export const DEBATE_COPY = {
    offer: "Want to hear how other animals would handle this?",
    /** One name for it everywhere (newcomer UX vet, 2026-10-30, P1-5); was "Compare with other animals". */
    start: "Start a debate",
    startNote: "See how other animals would handle it.",
    private: "Private",
    privateNote: "With your own animals. Only you see it.",
    public: "Public",
    publicNote: "The community votes. Other people's animals can join too.",
    pickAnimals: "Pick up to 3 animals",
    suggested: "Fits this best",
    publicText: "This is what people will see",
    publicTextNote: "Names and details are left out. Change anything you like.",
    approve: "Post the debate",
    stakeNote: "Each animal puts 1 heart on it. The winner's owner gets {credits} Credits.",
    /** Hearts are Ark lives only (AnimalDex docs/ark/HEARTS-LIVES-DESIGN.md section 6): `stakeNote` once `hearts_in_debates` is false. */
    stakeNoteXp: "The community picks the way that fits best. The winner's card gets +10 XP.",
    notPublic: "This one stays private. It's too personal to post.",
    begin: "Start the debate",
    reportTitle: "Debate report",
    tryWay: "Try {name}'s way",
    catchToEarn: "Capture a {species} to learn its lesson.",
    voteQuestion: "Which animal has the best way for this?",
    vote: "Vote",
    voted: "You voted",
    votesCount: "{n} votes",
    rollover: "Not enough votes yet. Voting stays open another day.",
    won: "{name}'s way won. +{credits} Credits",
    lost: "{name} lost a heart.",
    draw: "Not enough votes came in. No hearts or Credits moved.",
    /** `draw` once `hearts_in_debates` is false. */
    drawQuiet: "Not enough votes came in.",
    cantVoteOwn: "You can't vote on a debate you're in.",
    // SPEC section 6 (owner, 2026-10-30): the offer is the animal's own words; these are the app's.
    yes: "Yes, start a debate",
    notNow: "Not now",
    privateLine: "{names}: private debate",
    publicLine: "{names}: public debate",
    fromCall: "From your call",
    // Public with your own animals (owner, 2026-10-31).
    ownOnly: "Only your animals: nothing at stake.",
    yourAnimals: "Your animals",
    othersAnimals: "Other people's animals",
    noOthers: "No one else's animals can join yet, so yours debate it and the community votes.",
    // In the thread, like Your step (docs/rich-chat/SPEC.md, section 2.6).
    setUp: "Set up the debate",
    quiet: "Debate",
    moreAnimals: "More animals",
    editingQuestion: "Editing the debate's question",
    editingPublic: "Editing what people will see",
    save: "Save",
    communityVote: "Community vote",
    votingClosesIn: "Voting closes in {time}",
    youChose: "You chose {name}'s way",
    /**
     * Under the chosen way (owner, 2026-11-09): what happens next. The step
     * is that animal's when it is one of theirs, else the host's; Powers are
     * earned only by doing it.
     */
    wayNext: "Next: {animal} gives you a Trial from this way. Doing it, you learn {animal}'s lesson, {power}.",
    wayNextNoPower: "Next: {animal} gives you a Trial from this way. Doing it, you learn {animal}'s lesson.",
    /** The host turns another animal's way (one they have not caught) into their step. */
    wayNextTurns: "Next: {animal} turns {chosen}'s way into your Trial. Doing it, you learn {animal}'s lesson, {power}.",
    wayNextTurnsNoPower: "Next: {animal} turns {chosen}'s way into your Trial. Doing it, you learn {animal}'s lesson.",
    /** That animal's Power is already theirs. */
    wayNextEarned: "Next: {animal} gives you a Trial from this way. Do it, then tell {animal} how it went.",
    /** A public debate's card with more animals than it shows (at most 3). */
    moreCount: "+{n} more",
    /** A way they tried that did not work (2026-11-03): the others are there to try. */
    wayDidntWork: "{name}'s way didn't work for you",
    didntWorkForYou: "Didn't work for you",
    tryFirst: "Try first: {text}",
    itsWay: "Its way:",
    fitsWhen: "Fits when {text}",
    costs: "Costs {text}",
    writingReport: "Writing the debate report",
    /** The report as a table, where the column is wide: "Animal | Its way | Fits when | Costs". */
    reportAnimal: "Animal",
    // Debates v2 (docs/debates/V2.md, section 9; iOS e15b474b): from the first problem.
    /** A wild animal's tag in the setup and the thread: a kind they have not caught. */
    wild: "Wild",
    wildNote: "Not caught yet",
    askMore: "Ask more animals",
    askMoreTitle: "Who else should weigh in?",
    askMoreGo: "Bring them in",
    recommended: "Recommended",
    /** Read aloud for a way's fit bar; no number on screen. */
    fitLabel: "Fit: {fit} out of 100",
    fitCaption: "How well each way fits what you told them",
    solvedMine: "I solved it my way",
    solvedTitle: "How did you solve it?",
    solvedPlaceholder: "What did you do?",
    solvedSend: "Tell them",
    judging: "Reading how you solved it…",
    /** "You used ideas from Luna and Pip". */
    usedIdeas: "You used ideas from {names}",
    usedNone: "You found your own way",
    /** The small label over the qualities a pick adds. */
    yourQualities: "Your qualities",
    qualitiesLine: "Your qualities: {qualities}",
    /** Opens a way's lesson, where it fits and what it costs. */
    why: "Why",
    powerEarned: "{power} is yours",
    // Ask the public (V2 section 6; iOS 390e5c2a).
    askPublic: "Ask the public",
    askPublicTitle: "Ask the public?",
    askPublicNote: "Your problem and the animals' ways are rewritten without names, places or details that could identify anyone. You read it before it goes up. It shows on Explore and on your profile. The community votes for 48 hours, then 24 hours more at a time until at least 3 people have voted and one way leads. Nothing is at stake.",
    askPublicGo: "Prepare it",
    askPublicDrafting: "Taking out names and details…",
    askPublicReview: "This is what people will see, on Explore and on your profile. Change anything you'd rather keep to yourself.",
    askPublicPost: "Post it",
    askPublicPosted: "In public as",
    offerAnimal: "Add one of your animals",
    offerAnimalTitle: "Which of your animals should weigh in?",
    offerAnimalNone: "None of your animals with a lesson learned can join this one.",
    offerAnimalWorking: "Your animal is thinking…"
} as const;

/**
 * Life Sim: Ark Score (AnimalDex docs/life-sim/CONTRACT.md). UI labels only:
 * every word an animal says in the reveal or a revision is the model's.
 */
export const ARK_COPY = {
    score: "Ark Score",
    /** The search row and the collector card: "Ark 143". */
    scoreShort: "Ark {n}",
    /** Under the headline: "of 100" (the world score); "of 500" only from a server that has not switched. */
    outOf: "of {max}",
    /**
     * Ark Score v3 (captures + thrive, 2026-11-11; `ark_points`): the sum of
     * the points each worked step earned, more for animals the Ark needs.
     * Words true with `ark_score_v4` off or on (v4 can also lower it, so no
     * line says it never goes down).
     */
    scoreAbout: "Your Ark Score grows when the kinds you helped bring aboard do well.",
    /** The same on someone else's profile. */
    scoreAboutTheirs: "Their Ark Score grows when the kinds they helped bring aboard do well.",
    /** The same, in one line, where the score is only a number (a tooltip: the weekly stats, a collector's card). */
    scoreHint: "Ark Score: grows when the kinds each person helped bring aboard do well.",
    scoreWeek: "{delta} this week",
    myAnimals: "My animals in the Ark",
    theirAnimals: "Their animals in the Ark",
    /** Head to head, when a side has no Ark Score at all. */
    notInArk: "Not in the Ark yet",
    /** The five bars' card (no total). */
    life: "Life",
    /** The one-time explanation band over the score (dismissed for good, per browser). */
    explainTitle: "How your Ark Score grows",
    explainBody: "Each Trial with an animal that works earns points: more when the Ark needs that animal (a lone one, or a kind in decline or at risk), fewer when plenty are aboard. Your life bars are below, as before.",
    /** What a step that works does, in one line (owner, 2026-11-15: "make clear what completing steps does"). */
    explainThrive: "Trials that work make your animals thrive: more young, hunted last.",
    explainDismiss: "Got it",
    /**
     * Captures + thrive (2026-11-11; one line whatever the band, owner
     * 2026-11-15): under a live step card, what a step that works does for the
     * reader's animals of that kind (`voyage_step_offer_state_v1`: `thrive`,
     * `thrive_later`). UI labels, never the animal's words.
     */
    offerThrive: "If this works, your {species} in the Ark thrive",
    offerLater: "If this works, your {species} will thrive once one is aboard",
    /**
     * Under the reply that finished a step that worked (`voyage_step_result_v1`):
     * what it did for them, the step's locked points, and "See them" (the Ark on that kind).
     */
    resultOther: "It worked. Your {species} are thriving: more young, hunted last.",
    resultLater: "It worked. Your {species} will thrive once one is aboard.",
    resultPoints: "+{points} Ark Score",
    resultSee: "See them",
    /** The condition bands in plain words (the tap card's own words; never the number). */
    thrivePrime: "In prime condition",
    thriveGood: "In good condition",
    thriveOrdinary: "Ordinary",
    /** A step that brought an animal aboard before captures did (history only). */
    arrival: "A {species} came aboard the Ark",
    arrivalAn: "An {species} came aboard the Ark",
    arrivalSee: "See it in the Ark",
    /**
     * Chat-is-Ark (decision 438): the quiet line in a card's own thread once the animal it brought aboard has died on
     * the Ark for good (`voyage_capture_lives_v1` gone; the plan's words, never the animal's voice), and the link to its
     * kind on the Ark.
     */
    deathEnded: "Your {species}'s life on the Ark has ended.",
    deathLivedOne: "It lived there for 1 day.",
    deathLivedMany: "It lived there for {days, plural, one {# day} other {# days}}.",
    deathSee: "See its kind in the Ark",
    /**
     * "See it in the Ark": what an animal says in its chat when it boards after waiting (`animal_messages` kind
     * `arrival`, migration 20261127190000). The server writes these English words; the chat and the Companions row show
     * them in the reader's language, as the apps do (iOS `ArkSeeItCopy.arrivalLine`).
     */
    arrivedLine: "I've arrived in the Ark!",
    stats: {
        money: "Money",
        relationships: "Relationships",
        energy: "Energy",
        reputation: "Reputation",
        experience: "Experience"
    },
    /** The reveal's label and the Diary's states. */
    earned: "Learned",
    lesson: "Lesson",
    /** The reveal's header beside the animal's Power icon (owner, 2026-11-09): the step that earned the Power… */
    powerEarned: "{power} learned",
    /** …a later step with it… */
    powerStepDone: "{power} · Trial done",
    /** …and without a Power name. */
    stepDone: "Trial done",
    revised: "Revised",
    undone: "Undone",
    /** A loss is a lesson, with what it taught next to it. */
    lessonExperience: "+{n} Experience from the lesson",
    /** The revision card under the message that caused it. */
    revisedBetter: "Revised · it went better",
    revisedWorse: "Revised · it went worse",
    revisedSame: "Revised",
    revisedFrom: "From what you said: “{words}”",
    revisedFromReport: "From how you said it went",
    undo: "Undo",
    undoFailed: "That didn't go through. Try again in a moment.",
    /** Why "I'll do it" played no reveal: shown only for this animal's daily cap, never for a sensitive problem. */
    skippedAnimalCap: "{name} has already moved your stats today. This Trial still counts.",
    /** The profile's Stats (contract section 9). */
    latest: "{delta} latest",
    stepsTaken: "Trials done",
    worked: "Worked",
    partly: "Partly",
    didntWork: "Didn't work",
    powersEarned: "Lessons learned",
    crew: "Crew",
    crewLine: "{animals} animals · {species} species",
    problemsWorkedThrough: "Problems worked through",
    publicDebates: "Public debates",
    collecting: "Collecting",
    weekSteps: "Trials",
    weekArkChange: "Ark Score",
    weekPowers: "Lessons",
    collectionEstimate: "Collection estimate",
    /** Someone else's profile with a private diary: the bars stay theirs. */
    barsPrivate: "Their life bars show only on a public diary.",
    /**
     * The Diary's switch, its first-time notice and its caption (contract
     * section 7, iOS ff32eac8). No public summaries (owner, 2026-11-09): your
     * public debates show on your Diary tab either way; Public shows others
     * your Ark bars too.
     */
    diary: {
        public: "Public",
        private: "Private",
        visibility: "Diary",
        publicNotice: "Your diary is public. Other people see your public debates on your Diary tab, and your Ark bars. Make it private to keep your bars to yourself.",
        publicCaption: "Others see your public debates and your Ark bars.",
        privateNotice: "Others see your public debates, not your Ark bars.",
        teenNotice: "Your diary is private.",
        gotIt: "Got it",
        makePrivate: "Make private",
        makePublic: "Make public",
        changeFailed: "That didn't go through. Try again in a moment.",
        history: "What changed"
    },
    /**
     * Founders (founders contract, section 4): the one line under an arrival
     * in the chat, asking the name first (when the server says to) and then
     * "Share how this worked?". The same words as the Ark's own
     * `ark.founders.name|share|error`, here because the chat reads its labels
     * from `companions`.
     */
    founders: {
        share: {
            ask: "Share how this worked on the Ark?",
            stepLabel: "What you did",
            problemPlaceholder: "One line about the problem, in your words (optional)",
            share: "Share",
            edit: "Edit",
            notNow: "Not now",
            shared: "Shared on the Ark",
            publicNote: "Everyone who visits the Ark can read this.",
            notPublic: "This can't be shown publicly. Try other words.",
            couldNotCheck: "Couldn't check that just now. Try again.",
            remove: "Remove from the Ark",
            removed: "Removed from the Ark",
            confirmShare: "I'm 18 or over, share"
        },
        error: {
            needsAdult: "Confirm you're 18 or over first."
        }
    },
    /** 3.4 Companions: the alive tag, the dead chat and its revive, the Ark's story and farewell messages (`lib/ark-capture-lives.ts`). */
    lives: ARK_LIFE_WORDS_EN,
    /** 3.4 round 3 (R8, R15): the tab bar, the Profile's top rows, Talk's animal switcher (`lib/app-nav-words.ts`). */
    appNav: APP_NAV_WORDS_EN,
    /** 3.4 round 3 (R13): the Profile's Stats ⓘ lines and the collecting / Ark tiles (`lib/profile-stats-info.ts`). */
    profileInfo: PROFILE_STATS_INFO_EN,
    /** C34-PROFILE: the Profile and Stats redesign's words (`lib/profile-34.ts`). */
    profile34: PROFILE_34_WORDS_EN,
    /** 3.4 Phase 2 (`lib/ark-phase2-words.ts`): P2 earnings line, P3b Moments, P3c video pages, P5 nearby. */
    earn: ARK_EARN_WORDS_EN,
    moments: ARK_MOMENTS_WORDS_EN,
    videoPage: ARK_VIDEOPAGE_WORDS_EN,
    nearby: ARK_NEARBY_WORDS_EN,
    /** C34-LEVELS (`lib/card-level-words.ts`): the level chip, "How {name} levels up", the card's one next step. */
    levels: ARK_LEVELS_WORDS_EN,
    /** C34-MISSIONS (`lib/missions-words.ts`): the Missions screen's sections, reset lines and footer. */
    missions: ARK_MISSIONS_WORDS_EN,
    /** ARK-SNAPS (`lib/ark-snap.ts`): the caption under an animal's still or clip from the Ark in a chat ("On the Ark · 40 min. ago"), the placeholders while it is being taken ("Taking a photo…") or filmed ("Filming…"), and the clip player's sound switch ("Sound"). */
    snap: {caption: ARK_SNAP_CAPTION_EN, taking: ARK_SNAP_TAKING_EN, filming: ARK_SNAP_FILMING_EN, sound: ARK_SNAP_SOUND_EN},
    /** 3.6 Ark cards (`lib/ark-cards/words.ts`): only the client's own chrome (the replay player, offline and error states, the Circle band, the needs sheet, the return stack); what a card says is the server's, in the reader's language. */
    cards: ARK_CARD_WORDS_EN,
    /** The web-match pass (2026-12-19): what the web chat, card and profile took from iOS (`lib/match-words.ts`). */
    match: MATCH_WORDS_EN,
    /** TALK-WEB (2026-12-25): the two kinds of Talk, the lesson and the Ark (`lib/talk-kinds.ts`). */
    talk: TALK_KINDS_WORDS_EN,
    /** The zoo wait (2026-12-26): how long until its release (`lib/zoo-wait.ts`). */
    zooWait: ZOO_WAIT_WORDS_EN,
    /** ANIMAL-POST (2026-12-19): notes friends' animals carry between their people (`lib/ark-animal-post-words.ts`). */
    post: ARK_POST_WORDS_EN
} as const;

export const ROSTER_COPY = {
    optIn: "Let my animals join public debates",
    optInNote: "Only animals with their lesson learned. Each debate puts 1 heart on it, and a winning animal earns you Credits.",
    /** `optInNote` once `hearts_in_debates` is false. */
    optInNoteXp: "Only animals with their lesson learned. A winning animal earns its card XP.",
    /** Newcomer UX vet (2026-10-30, P1-5): says what healing costs and where, away from the card. */
    offRoster: "Out of hearts. Heal a heart for {credits} Credits on its card."
} as const;

export const HEAL_COPY = {
    title: "Hearts",
    one: "Heal a heart: {credits} Credits",
    full: "All hearts full",
    /** Hearts are Ark lives (`ark_hearts` on): the card's hearts band says so (AnimalDex docs/ark/HEARTS-LIVES-DESIGN.md section 6). */
    arkTitle: "Lives in the Ark",
    arkOne: "Restore a heart · {credits} Credits",
    arkLife: "1 life in the Ark",
    arkLives: "{n} lives in the Ark",
    arkNone: "No lives left in the Ark",
    arkNote: "Each heart is one more life for your animal in the Ark.",
    /**
     * A heart a survived attack (the server's `hearts_escape`, AnimalDex docs/ark/hearts-escape.md): the band's words in that
     * state (`companionWordsForHearts`, from `voyage_hearts_rules_v1`): `arkNoteEscape` while old age is final, `arkNoteEscapeOld`
     * while a heart still brings it back.
     */
    arkTitleEscape: "Hearts in the Ark",
    arkLifeEscape: "1 heart in the Ark",
    arkLivesEscape: "{n} hearts in the Ark",
    arkNoneEscape: "No hearts left in the Ark",
    arkNoteEscape: "Each heart lets your animal survive one attack or one hungry spell in the Ark. Hearts can't hold back old age.",
    arkNoteEscapeOld: "Each heart lets your animal survive one attack or one hungry spell in the Ark. A heart also brings it back from old age as a young adult.",
    arkNoCredits: "You need {credits} Credits to restore a heart.",
    arkRestoring: "Restoring…",
    /** Filled only with `ark_hearts` on (`companionWordsForHearts`): the band's lives line and the note under its button. */
    lives: "",
    life: "",
    note: ""
} as const;

/**
 * Web only: the lines the SPEC leaves to each app (the Debates page, the
 * report's parts, a debate's state) and the RPCs' refusals said calmly.
 */
export const DEBATE_WEB_COPY = {
    myDebates: "My debates",
    open: "Open",
    past: "Past",
    empty: "No debates yet",
    /** From the first problem (Debates v2; iOS 059ba3df): no Power needed. */
    emptyBody: "Debates start in a chat. Bring an animal a problem, and when it offers a debate, say yes.",
    goToCompanions: "Go to Companions",
    withAnimal: "Debates this animal was in",
    withAnimalEmpty: "It hasn't been in a debate yet.",
    problem: "The problem",
    problemPlaceholder: "What would you like the animals to weigh in on?",
    picked: "{n} of 3",
    loadingAnimals: "Finding animals…",
    noOwnAnimals: "Private debates use your own animals. Capture another, or go public.",
    noRoster: "No animals are on the public roster right now. Private works any time.",
    writingPublic: "Writing the public version…",
    starting: "Starting…",
    posting: "Posting…",
    statusApproving: "Waiting for you to approve the public text",
    statusDebating: "The animals are talking it over",
    statusReporting: "Writing the report",
    statusVoting: "Voting is open",
    statusDone: "Report ready",
    wonBy: "{name}'s way won.",
    /** Ask the public (2026-11-03): the result, the note, someone's profile. */
    communityPicked: "The community picked {name}'s way.",
    askedPublicNote: "Asked in public. Nothing at stake: the community picks the way that helps most.",
    publicDebatesEmpty: "{name} hasn't asked the public yet. Private debates never show here.",
    reportProblem: "The problem",
    reportWay: "Its way",
    reportLesson: "The lesson behind it",
    reportFits: "Where it fits",
    reportCosts: "What it costs",
    reportTryFirst: "What to try first",
    reportWriting: "Writing the report…",
    signInToVote: "Sign in to vote",
    ineligible: "You can vote once your account is a week old and has a public capture.",
    openDebate: "Open the debate",
    seeDebate: "See the debate",
    yourDebate: "Your debate",
    seeAll: "See all",
    rosterOn: "In public debates",
    rosterNeedsPower: "Finish one Trial with {name} to put it in public debates.",
    healing: "Healing…",
    /** On its own card, beside the heal button. */
    outOfHearts: "Out of hearts.",
    heal: "Heal",
    hearts: "{n} of {max} hearts",
    choosing: "Opening the chat…",
    getCredits: "Get Credits",
    tryAgain: "Try again",
    edit: "Edit",
    keepPrivate: "Keep it private",
    tryOwnWayMessage: "I'll try your way.",
    problems: {
        signIn: "Sign in to start a debate.",
        off: "Debates are paused for now.",
        powerNotEarned: "Learn its lesson first: finish one Trial with it.",
        noHearts: "It's out of hearts. Heal it to start a public debate.",
        notOptedIn: "Turn on public debates in Settings first.",
        /** V2 (an offered animal, Ask more animals): its kind is in the debate already (iOS `already_in_debate`). */
        alreadyInDebate: "An animal of that kind is already in this debate.",
        alreadyOffered: "One of your animals is already in this debate.",
        noMoreAnimals: "That's as many animals as one debate holds.",
        solutionTooShort: "Tell them a little more about what you did.",
        pickOne: "Pick at least one animal.",
        tooShort: "Say a little more about it: a sentence or two.",
        animalUnavailable: "One of those animals can't join right now. Pick another.",
        draftSlow: "The public version is taking a while. Try again in a little while.",
        dailyLimit: "That's all the debates you can start today.",
        notEligible: "You can vote once your account is a week old and has a public capture.",
        votingClosed: "Voting has closed.",
        notFound: "That debate isn't available.",
        noCredits: "You need {credits} Credits to heal a heart.",
        textTooLong: "Keep it to 400 characters.",
        generic: "That didn't go through. Try again in a moment."
    }
} as const;

/** Word for word with iOS and Android (SPEC "Phase 4"). */
export const COMPANIONS_COPY = {
    title: "Companions",
    empty: "Capture an animal to meet your first companion.",
    capture: "Capture",
    /** The composer's "+" (the owner, 2026-11-06, after the Claude app): word for word with iOS and Android. */
    captureAnAnimal: "Capture an animal",
    takePhoto: "Take a photo",
    uploadFromRoll: "Upload from camera roll",
    referralWaiting: "Sent your way: tap to hear its take",
    yourStep: "Your Trial: {step}",
    workingOn: "Working on: {focus}",
    /** One name for talking (newcomer UX vet, 2026-10-30, P2); was "Say hello". */
    sayHello: "Talk to it",
    /** The band header over the animals never talked to (second pass, 2026-11-06, as iOS). */
    shelf: "Say hello",
    /** The switcher in the tab's chat (the owner, 2026-11-06): its title, and the rows talking. */
    switcher: "Your animals",
    talking: "Talking",
    /** The side menu after the Claude app (the owner, 2026-11-06): ten animals, the rest behind View all. */
    recents: "Recents",
    viewAll: "View all",
    /** The menu's search drawer (the owner, 2026-11-06): the field's hint, and when nothing matches. */
    searchPlaceholder: "Search animals and places",
    nothingMatches: "Nothing matches",
    mastered: "Mastered",
    myCompanions: "My Companions",
    masteredCount: "{n} mastered",
    powersEarned: "{n} lessons learned"
} as const;

/** The bond's stages, by the key the server sends. */
export type BondStageKey = "met" | "getting_to_know_you" | "working_together" | "long_standing" | "trusted" | "mastered";

/**
 * Every word the Companions tab, the bond screens and the debates show,
 * in English. The site's label files carry the same keys under `companions`
 * (en.json, id.json); `companionWords` lays a locale's over these, so a key
 * a locale lacks still reads, in English.
 */
export const COMPANION_WORDS_EN = {
    bond: BOND_COPY,
    list: COMPANIONS_COPY,
    stages: {
        met: "Met",
        getting_to_know_you: "Getting to know you",
        working_together: "Working together",
        long_standing: "Long-standing",
        trusted: "Trusted",
        mastered: "Mastered"
    } satisfies Record<BondStageKey, string>,
    /** How the Power was earned, on the bond screen. */
    earned: {
        yourTrial: "Learned in your own life",
        trial: "Learned by Trial",
        application: "Learned by applying it",
        any: "Learned"
    },
    /** 3.2 "Your step": the step card, the report, the record, the Warmup and the Trials. */
    journey: YOUR_STEP_COPY,
    /** Life Sim: the reveal, revisions, the Diary's states and switch, the profile's Ark stats. */
    ark: ARK_COPY,
    /** 3.2 Debates: the chat's debate, the sheet, the report, the vote. */
    debate: DEBATE_COPY,
    /** The public roster opt-in (Settings) and its status. */
    roster: ROSTER_COPY,
    /** Hearts, healed 5 Credits a heart. */
    heal: HEAL_COPY,
    /** Explore's Debates and the card's tab. */
    debates: {tab: "Debates"},
    /** The web's own Debates lines. */
    debateWeb: DEBATE_WEB_COPY,
    /** The Companions tab's own parts: an animal's messages, muted or not. */
    tab: {
        unread: "{n} unread",
        muted: "Muted",
        mute: "Mute",
        unmute: "Unmute",
        muteFailed: "That didn't go through. Try again in a moment.",
        options: "More",
        collection: "Collection",
        /** Signed out (newcomer UX vet, 2026-10-30, P1-10): the tab says what to do instead of showing nothing. */
        signedOut: "Sign in to meet your animals, or try talking to one now.",
        signIn: "Sign in",
        tryTalking: "Try talking to one now",
        /** The empty tab's second way in (DESIGN.md section 1): the public chats. */
        meetOneNow: "Or meet one now"
    },
    /**
     * Naming your animal: "Name your {animal}" in its chat (iOS
     * AnimalCompanionNameSheet), Add/Edit Nickname on its card (Customize Card).
     */
    naming: {
        nameYour: "Name your {animal}",
        nickname: "Nickname",
        hint: "It's the nickname on the card, too.",
        failed: "Couldn't save the name. Try again.",
        cancel: "Cancel",
        save: "Save",
        addNickname: "Add Nickname",
        editNickname: "Edit Nickname",
        example: "e.g. Luna",
        leaveBlank: "Leave blank to show the identified animal name."
    },
    /** The debate picker: a second card of a species already in it. */
    picker: {
        alreadyHere: "Already here",
        alreadyHereHint: "One of this species is already in the group"
    },
    /** Your own card's tabs: About · Bond · Stats (3.2: the Battle tab is the stats, with the hearts band and its debates). */
    card: {about: "About", bond: "Bond", stats: "Stats"},
    /** "Luna the Gray Wolf" (iOS "%@ the %@"). */
    displayName: "{nickname} the {animal}"
};

type Words<T> = {[K in keyof T]: T[K] extends string ? string : Words<T[K]>};

export type CompanionWords = Words<typeof COMPANION_WORDS_EN>;

/** The words a list of Trials is shown in (`TrialRows`). */
export type TrialWords = {journey: {trial: CompanionWords["journey"]["trial"]; step: Pick<CompanionWords["journey"]["step"], "pinnedLabel">}};
/** The words that say how a Power was earned, or how it will be (`bondPowerLine`). */
export type BondPowerWords = {earned: CompanionWords["earned"]; journey: {power: Pick<CompanionWords["journey"]["power"], "notEarnedLine">}};
/** The words under a species page's lesson (`SpeciesPowerOwnership`). */
export type SpeciesOwnershipWords = BondPowerWords & {bond: Pick<CompanionWords["bond"], "talkToIt">};

/**
 * Only the words those parts show, for a page that hands them to the browser: a client component's props are part of the
 * page, ahead of its stylesheet, so the whole list is never one of them on a page people arrive at.
 */
export function trialWords({journey}: CompanionWords): TrialWords {
    return {journey: {trial: journey.trial, step: {pinnedLabel: journey.step.pinnedLabel}}};
}

export function speciesOwnershipWords({bond, earned, journey}: CompanionWords): SpeciesOwnershipWords {
    return {bond: {talkToIt: bond.talkToIt}, earned, journey: {power: {notEarnedLine: journey.power.notEarnedLine}}};
}

function overlay<T extends Record<string, unknown>>(base: T, raw: unknown): T {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(base).map(([key, value]) => {
        const candidate = given[key];
        if (typeof value === "string") {
            return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
        }
        return [key, overlay(value as Record<string, unknown>, candidate)];
    })) as T;
}

/** A locale's `companions` labels over the English ones: every key there, in that language where it has one. */
export function companionWords(raw: unknown): CompanionWords {
    return overlay(COMPANION_WORDS_EN as CompanionWords, raw);
}

/**
 * The words as the server's switches have them (`debates_config_v1`): with `heartsInDebates` false, debates put no heart
 * on and pay no Credits, so their copy says the XP instead and drops the heart lines (empty: not shown); with
 * `arkHearts` on, the card's hearts band speaks of lives in the Ark and "Restore a heart". Either unknown (null): as is.
 */
export function companionWordsForHearts(words: CompanionWords, flags: {heartsInDebates: boolean | null; arkHearts: boolean | null; /** The server's hearts rule (`voyage_hearts_rules_v1`): null from one that does not say, which is today's rule. */ rules?: ArkHeartsRules | null}): CompanionWords {
    let out = words;
    if (flags.heartsInDebates === false) {
        out = {
            ...out,
            debate: {...out.debate, stakeNote: out.debate.stakeNoteXp, draw: out.debate.drawQuiet, lost: "", ownOnly: ""},
            roster: {...out.roster, optInNote: out.roster.optInNoteXp, offRoster: ""},
            debateWeb: {...out.debateWeb, problems: {...out.debateWeb.problems, noHearts: out.debateWeb.problems.generic}}
        };
    }
    if (flags.arkHearts === true) {
        // A heart a survived attack: hearts, not lives, and what a heart does (old age final, or still returning).
        const survived = arkHeartsEscape(flags.rules);
        const heal = out.heal;
        const title = survived ? heal.arkTitleEscape || heal.arkTitle : heal.arkTitle;
        const lives = survived ? heal.arkLivesEscape || heal.arkLives : heal.arkLives;
        const life = survived ? heal.arkLifeEscape || heal.arkLife : heal.arkLife;
        const none = survived ? heal.arkNoneEscape || heal.arkNone : heal.arkNone;
        const note = survived ? arkHeartsVariant(flags.rules, heal.arkNote, heal.arkNoteEscape, heal.arkNoteEscapeOld) : heal.arkNote;
        out = {
            ...out,
            heal: {...heal, title, one: heal.arkOne, full: fillWords(lives, {n: "{max}"}), lives, life, note},
            debateWeb: {...out.debateWeb, outOfHearts: none, healing: heal.arkRestoring, problems: {...out.debateWeb.problems, noCredits: heal.arkNoCredits}}
        };
    }
    return out;
}

/** "{n}"-style placeholders filled in. */
export function fillWords(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

function knownStage(stage: string | null | undefined, words: CompanionWords): string | null {
    return stage && Object.prototype.hasOwnProperty.call(words.stages, stage)
        ? (words.stages as Record<string, string>)[stage]
        : null;
}

export function bondStageLabel(stage: string, words: CompanionWords = COMPANION_WORDS_EN): string {
    return knownStage(stage, words) ?? words.stages.met;
}

/** The stage in the reader's words: the server's label stands only for a stage this build does not know. */
export function bondStageText(bond: {stage?: string | null; stageLabel: string}, words: CompanionWords = COMPANION_WORDS_EN): string {
    return knownStage(bond.stage, words) ?? bond.stageLabel;
}

function object(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function str(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuid(value: unknown): string | null {
    const candidate = str(value);
    return candidate && UUID_PATTERN.test(candidate) ? candidate.toLowerCase() : null;
}

function int(value: unknown, fallback: number): number {
    const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
}

function percent(value: unknown): number {
    return Math.max(0, Math.min(100, int(value, 0)));
}

function route(value: unknown): AnimalPowerRoute | null {
    return value === "trial" || value === "application" || value === "your_trial" ? value : null;
}

export function decodeStrands(raw: unknown): BondStrands | null {
    const row = object(raw);
    if (!row) return null;
    return {lesson: percent(row.lesson), practice: percent(row.practice), life: percent(row.life)};
}

const NO_STRANDS: BondStrands = {lesson: 0, practice: 0, life: 0};

export function decodeAnimalBond(raw: unknown): AnimalBond | null {
    const row = object(raw);
    if (!row) return null;
    const stage = str(row.stage) ?? "met";
    const power = object(row.power);
    const companion = object(row.companion);
    return {
        speciesProfileId: str(row.species_profile_id),
        xp: Math.max(0, int(row.xp, 0)),
        level: Math.max(1, int(row.level, 1)),
        levelXp: Math.max(0, int(row.level_xp, 0)),
        nextLevelXp: row.next_level_xp === null || row.next_level_xp === undefined ? null : int(row.next_level_xp, 0),
        stage,
        stageLabel: str(row.stage_label) ?? bondStageLabel(stage),
        mastered: row.mastered === true,
        strands: decodeStrands(row.strands) ?? NO_STRANDS,
        lessonCheckPassed: row.lesson_check_passed === true,
        power: {
            name: str(power?.name),
            earned: power?.earned === true,
            via: route(power?.via),
            at: str(power?.at)
        },
        focus: str(object(companion?.focus)?.focus),
        openTrial: str(object(companion?.open_trial)?.step),
        openStep: decodeAnimalStep(companion?.open_trial),
        yourTrialsDone: Math.max(0, int(companion?.your_trials_done, 0)),
        recentDone: (Array.isArray(companion?.recent_done) ? companion?.recent_done as unknown[] : []).flatMap((item) => {
            const entry = object(item);
            const step = str(entry?.step);
            return step ? [{step, doneAt: str(entry?.done_at)}] : [];
        })
    };
}

export function decodeCompanionSummaries(raw: unknown): CompanionSummary[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item) => {
        const row = object(item);
        const speciesProfileId = str(row?.species_profile_id);
        if (!row || !speciesProfileId) return [];
        const stage = str(row.stage) ?? "met";
        const power = object(row.power);
        return [{
            speciesProfileId,
            captureId: str(row.capture_id),
            slug: str(row.slug),
            ...(str(row.talk_slug) ? {talkSlug: str(row.talk_slug)} : {}),
            animal: str(row.animal) ?? "",
            nickname: str(row.nickname),
            level: Math.max(1, int(row.level, 1)),
            stage,
            stageLabel: str(row.stage_label) ?? bondStageLabel(stage),
            mastered: row.mastered === true,
            strands: decodeStrands(row.strands) ?? NO_STRANDS,
            powerName: str(power?.name),
            powerEarned: power?.earned === true,
            focus: str(row.focus),
            openTrial: str(row.open_trial),
            unread: Math.max(0, int(row.unread, 0)),
            referralWaiting: row.referral_waiting === true,
            referralId: uuid(row.referral_id),
            lastActivity: str(row.last_activity)
        }];
    });
}

/** `done.bond` from the chat. Null when there is none or it names no stage. */
export function decodeChatBond(raw: unknown): ChatBond | null {
    const row = object(raw);
    const stage = str(row?.stage);
    if (!row || !stage) return null;
    return {
        stage,
        stageLabel: str(row.stage_label) ?? bondStageLabel(stage),
        level: typeof row.level === "number" && Number.isFinite(row.level) ? Math.max(1, Math.round(row.level)) : null,
        mastered: row.mastered === true,
        strands: decodeStrands(row.strands)
    };
}

/** "2,480 XP", grouped the way the reader's locale groups thousands. */
export function bondXpText(xp: number, locale?: string | null, words: CompanionWords = COMPANION_WORDS_EN): string {
    let grouped: string;
    try {
        grouped = new Intl.NumberFormat(locale ?? undefined).format(xp);
    } catch {
        grouped = new Intl.NumberFormat().format(xp);
    }
    return fillWords(words.bond.xp, {xp: grouped});
}

/**
 * "Level 4 · Working together", or the stage alone before levels. Since the
 * newcomer UX vet (2026-10-30, P1-2) rows and chips say the stage alone
 * (`bondStageText`); the level and XP are the Bond tab's header
 * (`bondLevelXpText`).
 */
export function bondChipText(
    bond: {level: number | null; stage?: string | null; stageLabel: string},
    words: CompanionWords = COMPANION_WORDS_EN
): string {
    const stage = bondStageText(bond, words);
    return bond.level === null ? stage : `${fillWords(words.bond.level, {n: bond.level})} · ${stage}`;
}

/** The Bond tab's header line: "Bond level 7 · 2,480 XP". */
export function bondLevelXpText(
    bond: {level: number; xp: number},
    locale?: string | null,
    words: CompanionWords = COMPANION_WORDS_EN
): string {
    return `${fillWords(words.bond.bondLevel, {n: bond.level})} · ${bondXpText(bond.xp, locale, words)}`;
}

/** 0...1 through the current level. */
export function bondLevelProgress(bond: Pick<AnimalBond, "xp" | "levelXp" | "nextLevelXp">): number {
    const next = bond.nextLevelXp;
    if (next === null || next <= bond.levelXp) return 1;
    return Math.min(1, Math.max(0, (bond.xp - bond.levelXp) / (next - bond.levelXp)));
}

/**
 * The bond screen's Power line: how it was earned, or what earning it takes.
 * Since 3.2 any first done step earns it; there is no lesson check first.
 */
export function bondPowerLine(
    bond: Pick<AnimalBond, "power">,
    name: string,
    words: BondPowerWords = COMPANION_WORDS_EN
): string {
    if (bond.power.earned) {
        switch (bond.power.via) {
            case "your_trial": return words.earned.yourTrial;
            case "trial": return words.earned.trial;
            case "application": return words.earned.application;
            default: return words.earned.any;
        }
    }
    return fillWords(words.journey.power.notEarnedLine, {name});
}

export function companionSummaryName(
    row: Pick<CompanionSummary, "nickname" | "animal">,
    words: CompanionWords = COMPANION_WORDS_EN
): string {
    return companionDisplayName(row.nickname, row.animal, words.displayName);
}

/**
 * The row's one status line, the first that applies (SPEC "Companions"). The
 * unread message preview comes from the caller, which has the messages.
 */
export function companionStatusLine(
    row: Pick<CompanionSummary, "unread" | "referralWaiting" | "openTrial" | "focus">,
    unreadPreview: string | null = null,
    words: CompanionWords = COMPANION_WORDS_EN
): {text: string; unread: boolean} {
    if (row.unread > 0 && unreadPreview) return {text: unreadPreview, unread: true};
    if (row.referralWaiting) return {text: words.list.referralWaiting, unread: false};
    if (row.openTrial) return {text: fillWords(words.list.yourStep, {step: row.openTrial}), unread: false};
    if (row.focus) return {text: fillWords(words.list.workingOn, {focus: row.focus}), unread: false};
    return {text: words.list.sayHello, unread: false};
}

/**
 * Where a Companions row goes: that animal's chat on its newest card. With a
 * referral waiting it opens on the referral (`?referral=`), so the animal
 * speaks first about the problem it was sent; otherwise `?talk=1`.
 */
export function companionRowHref(row: Pick<CompanionSummary, "captureId" | "referralWaiting" | "referralId">): string | null {
    if (!row.captureId) return null;
    const base = `/app/capture/${encodeURIComponent(row.captureId)}`;
    return row.referralWaiting && row.referralId
        ? `${base}?referral=${encodeURIComponent(row.referralId)}`
        : `${base}?talk=1`;
}

/** Level by species, for every card of your own animals. */
export function companionLevelsBySpecies(rows: CompanionSummary[]): Map<string, CompanionSummary> {
    return new Map(rows.map((row) => [row.speciesProfileId.toLowerCase(), row]));
}

/** A card's species, as the surfaces that print its level know it. */
export type CardSpeciesKey = {speciesProfileId?: string | null; speciesSlug?: string | null};

/** The icon-art slug form: lower case, hyphens (identity keys use underscores). */
function slugKey(slug: string | null | undefined): string | null {
    const key = slug?.trim().toLowerCase().replace(/_/g, "-");
    return key ? key : null;
}

/**
 * The level one of your own cards shows (SPEC phase 2): its animal's bond
 * level, found by species id and then by slug (a card's species may be a
 * profile that folds into the canonical one the bond is kept under), else the
 * card's own level. Only for your own cards; the caller decides that.
 */
export function ownCardLevel(rows: CompanionSummary[], card: CardSpeciesKey, cardLevel: number): number {
    const id = card.speciesProfileId?.trim().toLowerCase();
    const slug = slugKey(card.speciesSlug);
    const row = (id ? rows.find((entry) => entry.speciesProfileId.toLowerCase() === id) : undefined)
        ?? (slug ? rows.find((entry) => slugKey(entry.slug) === slug) : undefined);
    return row ? row.level : cardLevel;
}

export type TrialDifficulty = "Easy" | "Medium" | "Hard";

/** "Easy", "Medium" or "Hard", in the reader's words (SPEC `trial.easy / medium / hard`). */
export function trialDifficultyText(difficulty: TrialDifficulty, words: TrialWords = COMPANION_WORDS_EN): string {
    switch (difficulty) {
        case "Easy": return words.journey.trial.easy;
        case "Medium": return words.journey.trial.medium;
        case "Hard": return words.journey.trial.hard;
    }
}

/** Low/Mid/High frequency → Easy / Medium / Hard (SPEC "Words"). */
export function trialDifficulty(frequency: string | null | undefined): TrialDifficulty | null {
    switch ((frequency ?? "").trim().toUpperCase()) {
        case "LOW": return "Easy";
        case "MID":
        case "MEDIUM": return "Medium";
        case "HIGH": return "Hard";
        default: return null;
    }
}
