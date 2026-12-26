/**
 * The Ark's words (`ark` in the locale file): the /ark page, its population
 * HUD and tap card, and the capture page's Ark band. Read on the server
 * (`loaders/ark-words`), English key by key where a locale lacks one, and
 * handed to the client components as a prop.
 */

import type {ArkRegion, ArkZone} from "@/ark-scene/types";
import type {ArkLiveWords} from "@/lib/ark-live-words";
import type {ArkActivityWords, ArkCardWords} from "@/lib/ark-animal-status";
import type {ArkLoaderWords} from "@/lib/ark-loading";
import type {ArkLostWords} from "@/lib/ark-extinct";
import type {ArkAloneWords} from "@/lib/ark-mate-wanted";
import type {ArkEndangeredWords} from "@/lib/ark-crises";
import type {ArkHuntWords} from "@/lib/ark-live-hunt";
import type {ArkHeartsWords} from "@/lib/ark-hearts";
import type {ArkTimeLeftWords} from "@/lib/ark-time-left";
import type {ArkGraphWords} from "@/lib/ark-graph-words";
import type {ArkRankingsWords} from "@/lib/ark-rankings-words";
import type {ArkRelationsWords} from "@/lib/ark-relations";
import type {ArkLifeSoFarWords} from "@/lib/ark-life-so-far";

export type ArkHudWords = {
    label: string;
    title: string;
    show: string;
    hide: string;
    statAnimals: string;
    statSpecies: string;
    statFounders: string;
    pairsLine: string;
    single: string;
    pair: string;
    more: string;
    crowded: string;
    yours: string;
    flyTo: string;
    rowLabel: string;
    showAll: string;
    showFewer: string;
    earlyTitle: string;
    earlyBody: string;
    bring: string;
    /** A species drawn as a herd (A14), beside its count. */
    herdTag: string;
    /** A kind's breeds aboard (A1), e.g. "breeds: Labrador 3, Poodle 2". */
    breeds: string;
    /** "12 · crowded": a count and its pair status. */
    countStatus: string;
    /** The population overlay (decision 239): "3,152 aboard", its folded chip and its heading. */
    chip: string;
    /** A row's accessible name: "Plains Zebra: 12" (its 24-hour change follows when there is one). */
    rowCount: string;
    /** "+12% in the last 24 hours": a count's change, as a tooltip and for a screen reader. */
    change24h: string;
    /** The window beside the total's change ("24 h"). */
    changeWindow: string;
    /** About's compact list of every species: "All 953 species aboard", what it is, and the link up to the overlay. */
    allSpecies: string;
    listIntro: string;
    openList: string;
    /** The overlay's list, for a screen reader. */
    listLabel: string;
};

/** `generic`: an animal a step brought (before captures did); `capture`: one a capture brought (captures + thrive). */
export type ArkStoryWords = {generic: string; capture: string; debate: string; openDebate: string};

/** How an animal rests now (`sleep.ts` restStatus), in plain words: "Asleep in its den", "Keeping watch". */
export type ArkRestWords = {
    asleep: string;
    asleepDen: string;
    asleepBurrow: string;
    asleepPerch: string;
    asleepHanging: string;
    asleepStanding: string;
    asleepOneLeg: string;
    asleepWater: string;
    asleepHuddle: string;
    asleepBuried: string;
    resting: string;
    restingDen: string;
    dozingSun: string;
    basking: string;
    onWatch: string;
};

/** The tap card's life story (life v2). */
export type ArkLifeWords = {
    /** Kept populations (decision 444): the card's "Kept" row and its lines, and how an animal left alive. */
    kept: string;
    bornZoo: string;
    bornHome: string;
    bornFarm: string;
    neutered: string;
    eggsCollected: string;
    left: string;
    endedRehomed: string;
    endedMarket: string;
    endedMovedZoo: string;
    bornAboard: string;
    /** The capture's setting chip (`ark-card-setting.tsx`; the capture card's words). Absent: no chip. */
    /** Practise its Power (owner 12-04, ARK-FOOD's step_skill on): `{animal}` its name, `{n}` the boost. Absent: English. */
    practise?: {line: string; hunter: string; prey: string; boost: string; button: string};
    setting?: {wild: string; zoo: string; domestic: string; farm: string; freeRanging: string; whyItSays: string; wildIntro: string; zooIntro: string; domesticIntro: string; farmIntro: string; done: string};
    bornTo: string;
    bornToValue: string;
    born: string;
    generation: string;
    generationArrived: string;
    generationBorn: string;
    generationShort: string;
    age: string;
    ageYears: string;
    ageYear: string;
    ageDays: string;
    ageDay: string;
    meals: string;
    lastMeal: string;
    dietSays: string;
    young: string;
    noYoung: string;
    milestones: string;
    milestonesValue: string;
    condition: string;
    well_fed: string;
    hungry: string;
    old: string;
    asleep: string;
    /** How it rests now (the sleep lane's `restStatus`), in plain words: the card's state chip. */
    rest: ArkRestWords;
    ended: string;
    endedEaten: string;
    endedOld: string;
    /** A human's old-age death (decision 442): gentle, it is someone's own photo. */
    endedOldPeaceful?: string;
    /** AGE-RISK (docs/ark/age-risk.md): the Ark does not know what ended it (`died.unknown`): "Died, cause not known". */
    endedUnknown?: string;
    /** Half hearts: "Died of its wounds" (`died.wounds`). */
    endedWounds?: string;
    /** Life v2: a predator dead of long hunger. */
    starved: string;
    /** A mosquito swatted by the host it came to bite (`died.kind` swatted): "Swatted". Optional: an older bundle lacks it and English is said. */
    endedSwatted?: string;
    breeding: string;
    breedingEstimated: string;
    breedingPartial: string;
    line: string;
    lineValue: string;
    showStory: string;
    hideStory: string;
    follow: string;
    followHint: string;
    /** Hatched from an egg (A9). */
    hatchedAboard: string;
    hatched: string;
    /** A species with no Ark model yet (A13): the stand-in figure, said so. */
    placeholder: string;
    /** The last of its kind aboard (`last_of_kind`): it has no mate and will age out ("catch another to give it a mate"). */
    lastOfKind: string;
    /**
     * V1 (the read's `lone`): the only one of its kind in the wild, which came aboard alone ("Lone founder"). A noun
     * phrase in every language (no adjective that agrees with the animal's sex). Optional: an older bundle lacks it.
     */
    lone?: string;
    /** A3: the step that brought it was revised after it arrived (it stays aboard). */
    revised: string;
    revisedWorked: string;
    revisedNot: string;
    /** The label of its hunger and age now (`condition`: Well-fed, Hungry, Old); "Condition" is its thrive band's. */
    now: string;
    /** Powers you can see (decision 420): its Power's line on the card (`ark-card-power.tsx`). Optional: an older bundle lacks it. */
    power?: Partial<ArkPowerWords>;
    /** Captures + thrive: how well kept it is (`thrive`), in plain words. */
    thrivePrime: string;
    thriveGood: string;
    thriveOrdinary: string;
    /** Its family line (`lineage`): "2 young, 1 grandchild · 2 alive now". */
    lineage: string;
    lineageYoungOne: string;
    lineageYoungOther: string;
    lineageGrandOne: string;
    lineageGrandOther: string;
    lineageLaterOne: string;
    lineageLaterOther: string;
    lineageLiving: string;
    /** Vegetation (decision 417 (1)): the grass where it lives or where the ground was tapped. Optional: older bundles. */
    grassPlenty?: string;
    grassThinning?: string;
    grassBare?: string;
};

/** "While you were away": the replay's captions and its summary line. */
export type ArkReplayWords = {
    title: string;
    skip: string;
    progress: string;
    arrival: string;
    birthOne: string;
    birthOther: string;
    meal: string;
    mealPhrase: string;
    death: string;
    /** A human's old-age death (decision 442). */
    deathPeaceful?: string;
    /** AGE-RISK (docs/ark/age-risk.md, behind `age_risk`): a clock death the Ark cannot call old age, and its counts ("1 death, cause not known"). */
    deathUnknown?: string;
    deathsUnknownOne?: string;
    deathsUnknownOther?: string;
    /** Half hearts: a death by wounds, and its counts ("1 death from wounds"). */
    deathWounds?: string;
    deathsWoundsOne?: string;
    deathsWoundsOther?: string;
    starved: string;
    /** A mosquito swatted by the host it came to bite: "The {animal} was swatted", and the replay summary's count. Optional: an older bundle lacks them and English is said. */
    swatted?: string;
    swattedOne?: string;
    swattedOther?: string;
    lastGone: string;
    extinction: string;
    /**
     * A lone life (the server's `lone_life`: the only one of its kind ever aboard, a lone capture that lived out its life, never
     * a population): its own line, and the tail on the death or meal it rode on. Optional: an older bundle lacks them and English
     * is said (`ARK_REPLAY_LONE_ENGLISH`). The summary counts them by `ark.lost.loneLivesOne` / `loneLivesOther`.
     */
    extinctionLone?: string;
    lastGoneLone?: string;
    summary: string;
    arrivalsOne: string;
    arrivalsOther: string;
    birthsOne: string;
    birthsOther: string;
    mealsOne: string;
    mealsOther: string;
    deathsOne: string;
    deathsOther: string;
    starvedOne: string;
    starvedOther: string;
    extinctionsOne: string;
    extinctionsOther: string;
    today: string;
    yesterday: string;
    weekday: string;
    date: string;
    a: string;
    an: string;
    dismiss: string;
    /** Eggs (A9): a clutch laid, and the young that hatch from it. */
    laidOne: string;
    laidOther: string;
    laidSome: string;
    hatchedOne: string;
    hatchedOther: string;
    laidCountOne: string;
    laidCountOther: string;
    hatchedCountOne: string;
    hatchedCountOther: string;
};

/** A very popular species, drawn as a herd (A14): its badge and its species card. */
export type ArkHerdWords = {
    badge: string;
    title: string;
    count: string;
    mineOne: string;
    mineOther: string;
    meet: string;
    meetAnother: string;
    note: string;
};

/** The lighter view (A18): fewer details, for a slower device. */
export type ArkLiteWords = {
    label: string;
    auto: string;
    hint: string;
};

/** Sound (liveliness): the toggle, and the Sounds panel's credits for every recording heard. */
export type ArkSoundWords = {
    label: string;
    hint: string;
    credits: string;
    empty: string;
};

/** What a screen reader hears (A18). */
export type ArkA11yWords = {
    scene: string;
    list: string;
    regionCount: string;
    selected: string;
    herdSelected: string;
    closed: string;
    motionReduced: string;
    skipToList: string;
    /** The world's reset button (runtime lane): fly back to the whole island. */
    resetView: string;
};

/** Share buttons and the share cards (Part 4c). */
export type ArkShareWords = {
    share: string;
    shareArk: string;
    shareAnimal: string;
    copied: string;
    textArk: string;
    textAnimal: string;
    cardStatArk: string;
    cardStatSpecies: string;
    cardNotAboard: string;
    cardSoon: string;
    cardSubtitle: string;
    cardSpeciesSubtitle: string;
    cardNotAboardSubtitle: string;
    countAboard: string;
};

/** /ark's metadata and its server-rendered words for search (Part 4d). */
export type ArkSeoWords = {
    metaTitle: string;
    metaDescription: string;
    metaFocusTitle: string;
    metaFocusDescription: string;
    aboutEyebrow: string;
    aboutTitle: string;
    aboutBody: string;
    liveCounts: string;
    arriveTitle: string;
    arriveBody: string;
    lifeTitle: string;
    lifeBody: string;
    lifeRules: string;
    lifeNote: string;
    /**
     * Behaviour flows (docs/ark/behaviour-flows.md 4.4; owner 2026-11-23 "yes use them with credit"): the words before
     * the credited datasets' names. Optional: English fills (`ARK_DATA_CREDITS`) until its locale has it.
     */
    dataCredits?: string;
    listTitle: string;
    listIntro: string;
    listAboard: string;
    breadcrumbHome: string;
};

/** A species page's "In the Ark" (Part 4d). */
export type ArkSpeciesWords = {
    title: string;
    body: string;
    aboardOne: string;
    aboardOther: string;
    notAboard: string;
    notAboardPlain: string;
    eats: string;
    eatenBy: string;
    see: string;
    seeArk: string;
};

/**
 * The capture page's band. The species' band (from the public snapshot): `aboardOne` … `seeArk`.
 * Captures + thrive (`voyage_capture_state_v1`): what this capture did, `aboardTitle` … `thrive`.
 */
export type ArkCaptureWords = {
    aboardOne: string;
    aboardOther: string;
    mineOnly: string;
    mineOne: string;
    mineOther: string;
    needsMate: string;
    see: string;
    bringMate: string;
    notAboardTitle: string;
    notAboardBody: string;
    start: string;
    seeArk: string;
    aboardTitle: string;
    aboardBody: string;
    aboardPair: string;
    alreadyBody: string;
    comingTitle: string;
    comingBody: string;
    waitingBody: string;
    pairFullTitle: string;
    pairFullBody: string;
    /** The second of a pair from the first's day (`not_on_ark`, reason `pair_same_day`; DECISIONS 608). */
    pairSameDayTitle: string;
    pairSameDayBody: string;
    /** New blood (`new_blood`; DECISIONS 609): the title; the body before the young are born ("stronger" only with inbreeding on), and after. */
    newBloodTitle: string;
    newBloodBody: string;
    newBloodStrongerBody: string;
    newBloodUsedBody: string;
    wasAboardTitle: string;
    wasAboardBody: string;
    notOnArkTitle: string;
    notOnArkBody: string;
    /** "Steps with it keep your {animal} thriving." */
    thrive: string;
};

/**
 * Founders (founders contract, section 6): the tap card's "Brought by {name}"
 * and "How it got aboard", a founder's page, the name question and share line
 * under an arrival in the chat, and the "Show my name on my Ark animals" setting.
 */
export type ArkFoundersWords = {
    /** "Show my name on my Ark animals": an opt-out, on by default, no 18+ step (owner, 2026-11-11). */
    settings: {title: string; note: string; under18: string; noHandle: string};
    share: {
        ask: string;
        stepLabel: string;
        problemPlaceholder: string;
        share: string;
        edit: string;
        notNow: string;
        shared: string;
        publicNote: string;
        notPublic: string;
        couldNotCheck: string;
        remove: string;
        removed: string;
        /** The Share button when the one-tap 18+ confirmation is still needed. */
        confirmShare: string;
    };
    /** `howThriving` (D6): the story on an animal a capture brought, of a step that keeps it thriving. */
    card: {howAboard: string; howThriving: string; broughtBy: string};
    founder: {storiesTitle: string; noStories: string};
    error: {needsAdult: string};
};

/** "Name now, ask age after": the age check's own words, asked once on the Ark or the profile (`ArkAgeAsk`). */
export type ArkAgeAskWords = {title: string; body: string; yearLabel: string; continue: string; notNow: string; note: string; failed: string};

/** /ark's band over the world (2026-11-14): the name, one line, the live figures, the newest arrivals. */
export type ArkIntroWords = {
    /** "AnimalDex Ark": the page's heading in every language (what people search for). */
    title: string;
    tagline: string;
    /** The figures' labels (How it works shows the live counts; the band no longer does). */
    animals: string;
    species: string;
    people: string;
    how: string;
};

export type ArkWords = {
    /** 12-04 (coordinator 70): photo mode (`ark-photo-mode.tsx` ARK_PHOTO_WORDS_EN), the Clip button
     * (`ARK_MOMENT_CLIP_ENGLISH`), the Pro offer (`ARK_PRO_OFFER_ENGLISH`) and the steering HUD and steered cards
     * (`control/hud.ts` HUD_WORDS, `scene-watch.ts` REMOTE_WORDS) in the reader's language; optional: an older bundle
     * lacks them, and English is said. */
    photoMode?: import("@/app/[locale]/(composited)/ark/ark-photo-mode").ArkPhotoWordsIn;
    /** Full screen (owner via coordinator 70, 12-05): the toolbar's button, and on an iPhone the Add to Home Screen hint. */
    fullscreen?: {label: string; hint: string; exit: string};
    clip?: Partial<import("@/app/[locale]/(composited)/ark/ark-moment-clip-button").ArkMomentClipWords>;
    proOffer?: Partial<Record<string, string>>;
    steer?: Record<string, unknown>;
    /** GUIDE-MERGE: the one "Guide {name}" button and guide mode (`lib/ark-guide-words.ts`), English key by key where a bundle lacks one. */
    guide?: Partial<import("@/lib/ark-guide-words").ArkGuideWords>;
    /** Life so far on the card (lane BIO, `lib/ark-life-so-far.ts`), English key by key where a locale lacks one. */
    lifeSoFar?: Partial<ArkLifeSoFarWords>;
    /** GATHER-LIVE: the live log's line for a gathering ("Live · {names} are gathering to talk") and its "and". */
    gatheringLive?: Partial<{logLine: string; and: string}>;
    /** ARK-TV-APP: Ark TV's words (`lib/ark-tv.ts` ARK_TV_WORDS_EN): the "Watch Ark TV" entries and the player, English key by key where a bundle lacks one. */
    tv?: Partial<import("@/lib/ark-tv").ArkTvWords>;
    metaTitle: string;
    metaDescription: string;
    eyebrow: string;
    intro: ArkIntroWords;
    title: string;
    beginning: string;
    aboard: string;
    empty: string;
    unavailable: string;
    animalsOne: string;
    animalsOther: string;
    speciesOne: string;
    speciesOther: string;
    foundersOne: string;
    foundersOther: string;
    myAnimals: string;
    /** Part C: the two islands (the switch, My animals' groups). Optional: an older bundle lacks them. */
    islands?: {label: string; wild: string; town: string; both: string; atHome: string; onFarm: string; inTown: string; zoo: string; places?: Record<"homes" | "farms" | "gardens" | "water" | "roofs" | "walls" | "streets", string>};
    hint: string;
    loading: string;
    /** The loading screen (`lib/ark-loading.ts`): its stages in a few calm words, and the newest arrival's label. */
    loader: ArkLoaderWords;
    noWebgl: string;
    newArrival: string;
    showMe: string;
    lives: string;
    broughtBy: string;
    arrived: string;
    close: string;
    wholeWorld: string;
    regionsLabel: string;
    howTitle: string;
    howBody: string;
    /** What a step that works does, in one line under `howBody` (owner, 2026-11-15). */
    howThrive: string;
    howCta: string;
    /** A deleted account's animals (A5): the server's "Former voyager", in the reader's language. */
    formerVoyager: string;
    zones: Record<ArkZone, string>;
    regions: Record<ArkRegion, string>;
    /** Islands mode (decision 148): the wild island's region names where they differ from `regions` (the former home area). */
    wildIslandRegions?: Partial<Record<ArkRegion, string>>;
    hud: ArkHudWords;
    /** Male and female (`ark.sex`, `lib/ark-sex.ts`); optional: an older bundle lacks it, and nothing is said. */
    sex?: import("@/lib/ark-sex").ArkSexWords;
    /** The population graphs (`lib/ark-graph-words.ts`); optional: an older bundle lacks it, and the graphs read English. */
    graph?: ArkGraphWords;
    story: ArkStoryWords;
    life: ArkLifeWords;
    replay: ArkReplayWords;
    capture: ArkCaptureWords;
    herd: ArkHerdWords;
    lite: ArkLiteWords;
    /** Ark Lite, the Ark without the 3D world (decision 358, `lib/ark-lite.ts`); optional: an older bundle lacks it. */
    liteView?: import("@/lib/ark-lite").ArkLiteViewWords;
    /** The live log over the world and the population bars (owner, 2026-11-11). */
    live: ArkLiveWords;
    /** The tap card's "Now" and "Next", its log and bars (decision 240). */
    card: ArkCardWords;
    /** Stats grow from Ark life (STATS-GROW, `lib/ark-stat-gains.ts`); optional: an older bundle lacks it, and English is said. */
    grew?: Partial<import("@/lib/ark-stat-gains").ArkGrewWords>;
    /** What an animal is doing, in plain words, and the live log's lines of the schedule's moments (decision 240). */
    activity: ArkActivityWords;
    /** Behaviour flows' card lines (`ark.flow`; `flows.ts` FLOW_WORDS_EN), for the pilot's scene switch. */
    flow?: Record<string, string>;
    /** The live hunt marker (lane ark-kills-real); optional: an older bundle lacks it. */
    hunt?: ArkHuntWords;
    /** WATCH, the camera director's toggle (`ark.watch`); optional: an older bundle lacks it, and English is said. */
    watch?: {start?: string; stop?: string};
    /** The toolbar's More menu (`ark.more`, the owner's UI clean-up, 12-05): its button and the View group's heading. */
    more?: {label?: string; view?: string};
    sound: ArkSoundWords;
    a11y: ArkA11yWords;
    person: ArkPersonWords;
    share: ArkShareWords;
    seo: ArkSeoWords;
    species: ArkSpeciesWords;
    founders: ArkFoundersWords;
    age: ArkAgeAskWords;
    /** Lost from the Ark (`lib/ark-extinct.ts`, read through `arkLostWords`). Optional: an older bundle lacks them. */
    lost?: Partial<ArkLostWords>;
    /** Mate wanted (`lib/ark-mate-wanted.ts`, read through `arkAloneWords`). Optional: an older bundle lacks them. */
    alone?: Partial<ArkAloneWords>;
    /** Endangered now (`lib/ark-crises.ts`, `/ark/endangered`; read through `arkEndangeredWords`). Optional: an older bundle lacks them. */
    endangered?: Partial<ArkEndangeredWords>;
    /**
     * The photo that brought it aboard, on the tap card (docs/ark/CAPTURE-MEDIA-CONTRACT.md): its alt text ({species}),
     * open and close. For an animal born on the Ark the photo is its recorded ancestor's (section 2.6), and the line
     * beside it says so after "Born on the Ark ·": `fromParent` / `fromGrandparent` / `fromGreatGrandparent`, each with
     * `{name}` = the ancestor's bringer ("Photo of its parent, brought aboard by @ada"). The Ark records no sex, so
     * nothing here says mother or father. Optional: an older bundle lacks them (English is the fallback).
     */
    photo: {alt: string; open: string; close: string; fromParent?: string; fromGrandparent?: string; fromGreatGrandparent?: string; fromAncestor?: string};
    /** Hearts are lives (behind the server's `ark_hearts`): the card's lives row, recovering, the restore. */
    hearts?: Partial<ArkHeartsWords>;
    /** Care from visitors on the tap card (GIFTS-CARE, decision 387, `lib/ark-care-gifts.ts`). Optional: English fills. */
    care?: Partial<import("@/lib/ark-care-gifts").ArkCareWords>;
    /**
     * V1 (`src/ark-scene/seen/hooks.ts`): what the public read says an animal is doing now, one short line in its
     * selection box and Ark Lite's list (E6's read, `animal.state`; said only when the read sends one). `{aPrey}` is filled as the live log's.
     * Optional: an older bundle lacks them (English is the fallback).
     */
    seen?: Partial<Record<"searching" | "stalking" | "stalkingNoTarget" | "mateSeeking" | "wounded" | "replayAgo" | "justNow" | "minutesAgo" | "hoursAgo" | "skip" | "replayAgain", string>>;
    /**
     * MATE-FINDING (AnimalDex decision 432): the selection box's line for one looking for a far mate ("Looking for a mate ·
     * the nearest is {distance} m away") and for one that travelled to its mate ("Travelled {distance} m to find a mate").
     * Optional: English fills.
     */
    mate?: Partial<Record<"nearest" | "found", string>>;
    /**
     * ARK-MATING-SHOWN (owner 2026-11-20): a clutch on its mother's selection box: "Eggs in the nest", and under its bar
     * "Hatches in about {time} · if all goes well" (`{time}`: `minutes`, `hours` or `days` with `{n}`). Optional: English fills.
     */
    eggs?: Partial<Record<"eggsInNest" | "hatchesIn" | "ifAllGoesWell" | "minutes" | "hours" | "days", string>>;
    /** BROODS (`ark.broods`, `lib/ark-broods.ts` ARK_BROOD_ENGLISH): a parent's brood line on its card and the live log's brood lines; optional: an older bundle lacks it, and English is said. */
    broods?: import("@/lib/ark-broods").ArkBroodWords;
    /** "Estimated time left" on an animal at risk (`lib/ark-time-left.ts`); English fills any key a bundle lacks. */
    timeLeft?: Partial<ArkTimeLeftWords>;
    /** The two Ark ranking pages (`/tier-list/ark-survival`, `/tier-list/ark-fastest-breeders`; `lib/ark-rankings-words.ts`). Optional: an older bundle lacks them (English is the fallback). */
    rankings?: ArkRankingsWords;
    /** Who could hunt it, what it eats, its possible mates, and the lines' switch (lane ark-relation-lines); English fills any key a bundle lacks. */
    relations?: Partial<ArkRelationsWords>;
    /** SPEECH-BUBBLES (2026-12-19): the setting, its hint, the chat's Hide / Open, the hidden chat's line ({name}) and Send. */
    bubbles?: Partial<{label: string; hint: string; hide: string; open: string; placeholder: string; send: string; /** REFOCUS (2026-12-20): the chip that brings the camera back to the animal ({name}). */ back: string; /** WEB-ARK-VOICE: the bar's waveform ("Talk to {name} by voice"), its cross and its grip, and the voice call's words. */ voice: string; closeBar: string; move: string; call: Record<string, string>}>;
    /**
     * The simpler card and panel (lane ARK-SIMPLE, owner 2026-11-20): the Animal Power tile's label, the index number's
     * name, the life row's "{time} left". Optional: English fills.
     */
    simple?: Partial<ArkSimpleWords>;
    /** The life row's "?" (owner 2026-11-21): what the bar, the tick, the striped end and the heart say. Optional: English fills. */
    lifeHelp?: Partial<ArkLifeHelpWords>;
    /** /ark/how-it-works, the visual page (lane ARK-SIMPLE): short captions in every Ark language. Optional: English fills. */
    how?: Partial<Record<string, string>>;
};

/** `tier` / `tierHint`: the card's battle tier chip (owner 2026-11-21), `{tier}` its letter. */
export type ArkSimpleWords = {power: string; /** POWERS IN THE ARK: the card's label over its Power, "Its lesson". */ itsPower: string; number: string; age: string; left: string; talk: string; tier: string; tierHint: string};
/** The replay's lone-life lines in English (`ark.replay.extinctionLone`, `lastGoneLone`), the fallback under a language without them. */
export const ARK_REPLAY_LONE_ENGLISH = {
    extinctionLone: "The {animal} has died, the last of its kind aboard. It was the only one ever here.",
    lastGoneLone: "the last {animal} aboard, the only one ever here"
};

export const ARK_SIMPLE_ENGLISH: ArkSimpleWords = {power: "Animal lesson", itsPower: "Its lesson", number: "AnimalDex number", age: "Age", left: "{time} left", talk: "Talk", tier: "Tier", tierHint: "Tier {tier}: battle power grade of the photo that brought it aboard"};

export type ArkLifeHelpWords = {button: string; bar: string; now: string; end: string; /** AGE-RISK: the striped end while a free animal's end is a risk, not a date (`ageRisk`). */ endRisk?: string; heart: string};
export const ARK_LIFE_HELP_ENGLISH: ArkLifeHelpWords = {
    button: "What the life bar means",
    bar: "Solid bar: life lived so far, coloured by how it's doing (green well, amber old or at risk, red hungry)",
    now: "White tick: now",
    end: "Striped end: when it's likely to die of old age, as a range, not a promise",
    endRisk: "Striped end: its typical lifespan. A wild animal can die sooner, or live on past it",
    heart: "Heart %: its chance of surviving the next Ark year (about 2 weeks real time), counting predators nearby, hunger, age and release"
};

/** `/u/{handle}/ark` (Ark 3.3, Part 3): one person's animals aboard, as privacy allows. */
export type ArkPersonWords = {
    metaTitle: string;
    title: string;
    titleSelf: string;
    scoreAbout: string;
    scoreAboutSelf: string;
    outOf: string;
    summary: string;
    anonymousTitle: string;
    anonymousBody: string;
    selfPrivate: string;
    selfNamed: string;
    noneSelf: string;
    since: string;
    see: string;
    arkLine: string;
    openArk: string;
    back: string;
};

/** "{count} animals" and the like: every `{key}` filled from `values`, unknown keys left as they are. */
/** Powers you can see (decision 420): the card's line and the mechanisms' names (`power-table.ts`). */
export type ArkPowerWords = {
    /** Prime: "Its lesson: {power} — working". */
    working: string;
    /** Good: "Its lesson: {power} — partly working". */
    partly: string;
    /** Ordinary: "Learn its lesson to make it work". */
    earn: string;
    camouflage: string;
    speed: string;
    armour: string;
    warning: string;
    vigilance: string;
    group: string;
    hiding: string;
    climb: string;
    mimicry: string;
};

export const ARK_POWER_ENGLISH: ArkPowerWords = {
    working: "Its lesson: {power} — working",
    partly: "Its lesson: {power} — partly working",
    earn: "Learn its lesson to make it work",
    camouflage: "camouflage",
    speed: "speed",
    armour: "armour",
    warning: "warning colours",
    vigilance: "vigilance",
    group: "group defence",
    hiding: "hiding",
    climb: "escape upward",
    mimicry: "mimicry"
};

export function fillArkWords(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
