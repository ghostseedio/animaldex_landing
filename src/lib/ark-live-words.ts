/**
 * The live HUD's words (`ark.live` in the locale files): the on-screen log and the population bars. The type
 * lives here, beside its English, so the embed can say its lines before (or without) the words read.
 */
export type ArkLiveWords = {
    /** The log's chip: "Live". */
    title: string;
    show: string;
    hide: string;
    /** The log's accessible name. */
    logLabel: string;
    /** The tag on a line seen near the camera (not the Ark's record). */
    seen: string;
    seenNote: string;
    /** What a bar's length means (its tooltip). */
    barsNote: string;
    /** The arrow beside a count that changed. */
    up: string;
    down: string;
    /** A burst bigger than the log: "+{count} more". */
    more: string;
    arrivalOne: string;
    arrivalOther: string;
    birthOne: string;
    birthOther: string;
    hatchedOne: string;
    hatchedOther: string;
    deathOther: string;
    /** Humans (decision 442): "{count} {animals} died peacefully of old age". */
    deathPeacefulOther?: string;
    courting: string;
    contest: string;
    fishing: string;
    nest: string;
    alarm: string;
    /** A pair bred (the server's `mated`): "Two Plains Zebras mated". */
    matedOne: string;
    matedOther: string;
    /** Hearts are lives (behind `ark_hearts`): a death's hearts left ("{line} · 2 ♥ left"), a return, a final end. */
    heartsLeftOne: string;
    heartsLeftOther: string;
    heartsLeftNone: string;
    withHearts: string;
    eatenBy: string;
    /** A kind's dormant season (decision 370): "{animals} have gone into their winter sleep" / "{animals} are awake again". */
    dormant?: string;
    woke?: string;
    /** A prey animal that got away from a predator's attempt (decision 373): "{aPrey} got away from {aPredator}". */
    escaped?: string;
    /**
     * A heart is a survived attack (behind `hearts_escape`, docs/ark/hearts-escape.md; `src/ark-scene/live/escape-lines.ts`,
     * `hearts-lines.ts`, `forest-lines.ts`): a wounded escape ("{aPrey} got away from {aPredator}, wounded, and is lying up"), a
     * rescue from starving ("{aAnimal} was found starving and taken into care") and a logging recovery said as a lost home
     * ("{aAnimal} lost its home: its forest was cut down"). Each takes "· 2 ♥ left" after it, as a death's line does.
     */
    escapedWounded?: string;
    /** Orders (lane orders-scene, `src/ark-scene/live/hunt-abandoned-lines.ts`): a hunter that gave up on a herd on the alert. */
    huntAbandoned?: string;
    huntAbandonedAlone?: string;
    rescued?: string;
    lostHome?: string;
    /**
     * AGE-RISK (AnimalDex docs/ark/age-risk.md, behind `age_risk`): several deaths whose cause the Ark does not know ("{count}
     * {animals} died, cause not known"), and a survived close call ("{aAnimal} came close to dying. The cause is not known. It
     * pulled through"), which takes "· 2 ♥ left" after it as a death's line does.
     */
    deathUnknownOther?: string;
    /** Half hearts: "{count} {animals} died of their wounds". */
    deathWoundsOther?: string;
    closeCall?: string;
    /** STRUGGLE (`court-lines.ts`): a pair bred before courting again; a contest's winner by its system; several rivals. */
    courtingAgain?: string;
    /** BLOOD MEALS (`live/bite-lines.ts`): "A Yellow Fever Mosquito bit a Human". */
    bloodMeal?: string;
    contestWon?: string;
    contestRut?: string;
    contestLek?: string;
    contestHarem?: string;
    contestRivals?: string;
    /** SIG-EVENTS signature_caches: a corvid moved the cache it was watched making; another found and took a cache. */
    cacheRehidden?: string;
    cacheStolen?: string;
    /** POWERS IN THE ARK (`power-moments.ts`): "{aAnimal} shows its lesson: {power}" (English says the kind's own "how"). */
    powerShown?: string;
    /** A meal that ends a hunt seen setting out: "A Lion caught a Plains Zebra". */
    caught?: string;
    /** ARK-WEBS: a meal the engine says was caught in the hunter's web: "A Common House Spider caught a House Fly in its web". */
    webCaught?: string;
    /** A mosquito killed by the host it came to bite (the server's `swatted`): "A Human swatted a Yellow Fever Mosquito"; with no host named, "A Yellow Fever Mosquito was swatted". */
    swatted?: string;
    swattedAlone?: string;
    /** Release to the Wild (AnimalDex P1-8): "{aAnimal} was released into the wild" (`release-lines.ts`). */
    released?: string;
    /** MATE-FINDING (AnimalDex decision 432): "{aAnimal} travelled {distance} m to find a mate" (`mate-lines.ts`). */
    mateFound?: string;
    /** WILD-SURVIVE-2 (AnimalDex decision 691): a journey row (`journey`): hungry, "{aAnimal} was hungry and moved {distance} m to where its food is"; any other reason, "{aAnimal} moved {distance} m to a new home" (`mate-lines.ts`). */
    foodJourney?: string;
    homeJourney?: string;
    revived: string;
    revivedYoung: string;
    gone: string;
    /**
     * The crisis layer's lines (AnimalDex E4): the kind, a colon, then what happened, each with no verb that agrees with
     * the animal's sex or number (so they hold in every language, whether or not the language has a plural for a name).
     * `crisis`: only a few left in the wild; `saved`: out of danger; `wildGone`: none left in the wild; `toCare`: a
     * recovering animal now in the zoo's care.
     */
    crisis?: string;
    saved?: string;
    wildGone?: string;
    toCare?: string;
    /** Rich events (decision 434, `src/ark-scene/live/rich-lines.ts`). */
    grownUp?: string;
    grewOld?: string;
    breedingSeason?: string;
    carerLeft?: string;
    newCarer?: string;
    grazedBare?: string;
    regrown?: string;
    matedFirst?: string;
    foundMate?: string;
    foundDung?: string;
    /** Gifts as Ark care (GIFTS-CARE, decision 387, `src/ark-scene/live/care-lines.ts`): never who gave it. */
    giftMeal?: string;
    giftShelter?: string;
    giftNest?: string;
    /**
     * REAL-REPRODUCTION (AnimalDex decision 440): a breeding said its kind's own way, each "{animal}: ..." with no verb that
     * agrees with a number. `spawnNight`: a mass spawning (corals, sea cucumbers); `spawnPair`: a pair of fish spawning,
     * the male fertilising the laid eggs; `amplexus`: frogs and toads; `pouchFry` ({count}): young from a seahorse's
     * pouch; `split`: a young split or budded off its one parent.
     */
    spawnNight?: string;
    spawnPair?: string;
    amplexus?: string;
    pouchFry?: string;
    split?: string;
    /**
     * Ant colonies (lane ARK-ANTS, `src/ark-scene/live/ant-lines.ts`): seen near the camera, only about real food (a
     * body the record says died, real sap-sucking Ark animals) or the colony's own way of foraging on a fed day.
     * `{animals}` the kind, `{other}` / `{aOther}` the food's name.
     */
    antTrailFound?: string;
    antTend?: string;
    antLeaves?: string;
    antSeeds?: string;
    antRaid?: string;
    antBivouac?: string;
    antWeave?: string;
    /**
     * The environment layer (lane ark-env-scene, `src/ark-scene/live/drought-lines.ts`, behind `ark_environment`): a zone's rains
     * failed, and they are back. `{zone}` is the zone's name (`ark.zones`); the zone, a colon, then what happened, with no
     * verb that agrees with the zone's gender or number. (Their English is `drought-lines.ts`'s, with the scene: the Ark page's
     * static JavaScript is at its budget.)
     */
    droughtBegan?: string;
    droughtEnded?: string;
    /** Wildfire (`src/ark-scene/live/fire-lines.ts`, behind `ark_environment`): a zone's fire lit, spreading, out; an animal it caught. */
    fireStarted?: string;
    fireSpread?: string;
    fireOut?: string;
    fireBurned?: string;
    /**
     * Fire parity (lane SIM-EVENTS, engine switch fire_warning): the smoke before a zone's flames (`fire_warning`); a carded
     * animal the front reached that got away (`lived_through_fire`).
     */
    fireWarning?: string;
    fireLived?: string;
    /**
     * Mast years, blooms and emergences (`src/ark-scene/live/bloom-lines.ts`, behind `ark_environment`): a zone's crop began
     * (by its type: a mast year, a forest's general flowering, a desert's superbloom) and ended; a night's swarm (termite
     * alates, mayflies). `{zone}` as the drought's.
     */
    mastBegan?: string;
    bloomBegan?: string;
    superbloomBegan?: string;
    mastEnded?: string;
    bloomEnded?: string;
    superbloomEnded?: string;
    alatesFlew?: string;
    mayfliesRose?: string;
};

/** English, as `en.json` has it: the fallback when a reader's words lack `live`. */
export const ARK_LIVE_ENGLISH: ArkLiveWords = {
    title: "Live",
    show: "Show what is happening",
    hide: "Hide what is happening",
    logLabel: "What is happening on the Ark",
    seen: "Seen",
    seenNote: "Seen near you, happening now. Everything else is the Ark’s record.",
    barsNote: "Each bar compares a kind with the most numerous in its region",
    up: "{count} more",
    down: "{count} fewer",
    more: "+{count} more",
    arrivalOne: "{aAnimal} came aboard",
    arrivalOther: "{count} {animals} came aboard",
    birthOne: "{aAnimal} was born",
    birthOther: "{count} {animal} young were born",
    hatchedOne: "{aAnimal} hatched",
    hatchedOther: "{count} {animal} young hatched",
    deathOther: "{count} {animals} died of old age",
    deathPeacefulOther: "{count} {animals} died peacefully of old age",
    courting: "{aAnimal} is courting",
    contest: "{animal} rivals are clashing",
    fishing: "{aAnimal} caught a fish",
    nest: "{aAnimal} is building a nest",
    alarm: "{aAnimal} gave an alarm call",
    matedOne: "Two {animals} mated",
    matedOther: "{count} pairs of {animals} mated",
    heartsLeftOne: "1 ♥ left",
    heartsLeftOther: "{n} ♥ left",
    heartsLeftNone: "no ♥ left",
    withHearts: "{line} · {hearts}",
    eatenBy: "{animal} was eaten by {aPredator}",
    caught: "{aPredator} caught {aPrey}",
    webCaught: "{aPredator} caught {aPrey} in its web",
    swatted: "{aHost} swatted {aAnimal}",
    swattedAlone: "{aAnimal} was swatted",
    dormant: "{animals} have gone into their winter sleep",
    woke: "{animals} are awake again",
    escaped: "{aPrey} got away from {aPredator}",
    escapedWounded: "{aPrey} got away from {aPredator}, wounded, and is lying up",
    rescued: "{aAnimal} was found starving and taken into care",
    lostHome: "{aAnimal} lost its home: its forest was cut down",
    deathUnknownOther: "{count} {animals} died, cause not known",
    deathWoundsOther: "{count} {animals} died of their wounds",
    closeCall: "{aAnimal} came close to dying. The cause is not known. It pulled through",
    courtingAgain: "{aAnimal} is courting its mate again",
    bloodMeal: "{aAnimal} bit {aOther}",
    contestWon: "{aAnimal} won a contest with a rival",
    contestRut: "{aAnimal} won a rut contest",
    contestLek: "{aAnimal} won the lek",
    contestHarem: "{aAnimal} won a fight over a harem",
    contestRivals: "{line} against {n} rivals",
    cacheRehidden: "{aAnimal} is re-hiding its food after being watched",
    cacheStolen: "{aThief} dug up food that {aOwner} had hidden",
    powerShown: "{aAnimal} shows its lesson: {power}",
    revived: "{animal} is back",
    revivedYoung: "{animal} is back, a young adult again",
    released: "{aAnimal} was released into the wild",
    mateFound: "{aAnimal} travelled {distance} m to find a mate",
    foodJourney: "{aAnimal} was hungry and moved {distance} m to where its food is",
    homeJourney: "{aAnimal} moved {distance} m to a new home",
    gone: "{animal} is gone from the Ark",
    crisis: "{animal}: only a few left in the wild",
    saved: "{animal}: out of danger in the wild",
    wildGone: "{animal}: none left in the wild",
    toCare: "{animal}: now cared for in the zoo",
    grownUp: "{aAnimal} born aboard is now grown up",
    grewOld: "{aAnimal} is growing old",
    breedingSeason: "{animals}: the breeding season has begun",
    carerLeft: "{aAnimal} is without its carer for a few days",
    newCarer: "{aAnimal} has a new carer",
    grazedBare: "{animals}: their grazing ground is bare",
    regrown: "{animals}: their grazing ground is green again",
    matedFirst: "{aAnimal} mated for the first time",
    foundMate: "{aAnimal} found a mate after {days} days",
    foundDung: "{aAnimal} found fresh dung",
    giftMeal: "{aAnimal} was given a meal by a visitor",
    giftShelter: "{aPrey} was safe from {aPredator} in a visitor's shelter",
    giftNest: "{aAnimal} mated, with a visitor's nesting help",
    spawnNight: "The reef spawned tonight: {animal}",
    spawnPair: "{animal}: eggs laid, and the male fertilised them",
    amplexus: "{animal}: a pair in amplexus, and spawn laid",
    pouchFry: "{animal}: {count} young released from the father's pouch",
    split: "{animal}: a new one split off its parent",
    antTrailFound: "A trail of {animals} found a dead {other}",
    antTend: "{animals} are collecting honeydew from the {other}",
    antLeaves: "{animals} are carrying leaves along their highway",
    antSeeds: "{animals} are carrying seeds home",
    antRaid: "{animals} are raiding in a broad swarm",
    antBivouac: "{animals} are moving their bivouac",
    antWeave: "{animals} are pulling leaves together for their nest"
};
