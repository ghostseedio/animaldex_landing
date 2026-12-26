import type {CaptureGradeBreakdown} from "@/lib/capture-grade";
import type {CardStatGains} from "@/lib/ark-stat-gains";
import type {ArkMomentFeedEntry} from "@/lib/ark-moments";

/** What Discover shows: its cards, and where a reader is in the feed. (Types alone, so that a component in the browser may name them.) */

export type DiscoverCollectorRef = {
    userId: string;
    name: string;
    username: string | null;
    avatarUrl: string | null;
    href: string | null;
    /**
     * How many species they have indexed: the number their profile shows as Indexed (`user_profile_stats.indexed_species_count`),
     * read by `discover_feed_items_v2` in the same call as the post (`profile_indexed_species_count`, AnimalDex migration
     * 20270223100000). Null before that migration, on a post that did not carry it, or for a peer.
     */
    indexedCount?: number | null;
};

export type DiscoverMediaAsset = {
    id: string;
    kind: "photo" | "loop" | "video";
    url: string;
    posterUrl: string | null;
    mimeType: string | null;
    durationMs: number | null;
    sortOrder: number;
    /**
     * Set only on the owner's own card, where media can be managed: the
     * `capture_images` row, whether the shot has its own analysis, and when it
     * was added. A feed card carries none of them.
     */
    mediaRowId?: string;
    hasIndependentAnalysis?: boolean;
    createdAt?: string | null;
    /** Set only on somebody else's opened card: its owner added this photo or film, nobody analysed it, and the tag says so. */
    addedByOwner?: true;
};

/** A capture post in the feed. A person is a capture like any animal (identified as Human); nothing here filters them out. */
export type DiscoverCaptureItem = {
    kind: "capture";
    id: string;
    captureId: string;
    date: string;
    capturedAt: string;
    sortRank: 2;
    activityBadge: string;
    activityLine: string | null;
    title: string | null;
    notes: string | null;
    cardStyle: string | null;
    animalName: string;
    headlineSupportingName: string | null;
    lifeStageChip: string | null;
    sameSpeciesHelper: string | null;
    speciesSlug: string | null;
    speciesProfileId: string | null;
    normalizedIdentityKey: string | null;
    identityKind: string | null;
    identityKindLabel: string | null;
    identityExplanation: string | null;
    identityEvidenceGuidance: string | null;
    battleTier: "E" | "D" | "C" | "B" | "A" | "S";
    isEligibleCapture: boolean;
    hasUncertaintyFallback: boolean;
    /** Something to name it by: the badge shows only without one. */
    hasUsableIdentityGuess: boolean;
    isZooComparisonBanned: boolean;
    isChallengeAnalysisEligible: boolean;
    hasChallengeGameStats: boolean;
    score: number;
    /** The server's stored capture grade (1-10); null when the payload carries none. */
    captureGrade: number | null;
    gradeBreakdown: CaptureGradeBreakdown | null;
    isUncertain: boolean;
    endorsementCount: number;
    viewerEndorsementStat: string | null;
    rarity: number;
    contextLabel: string | null;
    settingTag: string | null;
    humanContext: string | null;
    locationLabel: string | null;
    locationLat: number | null;
    locationLng: number | null;
    lifeStage: string | null;
    genderGuess: string | null;
    confidence: number | null;
    typeTags: string[];
    collector: DiscoverCollectorRef;
    imageSrc: string;
    /** Timeline order: moving media, then the newest extra photo, the analysis still last. */
    mediaAssets: DiscoverMediaAsset[];
    /**
     * Detail order, with the persisted cover as the first page. Present only
     * when it differs from `mediaAssets`, which for most captures it does not.
     */
    coverFirstMediaAssets?: DiscoverMediaAsset[];
    href: string;
    scientificName: string | null;
    breedGuess: string | null;
    conservationTier: string | null;
    totalProgressionXP: number;
    level: number;
    recentProgressionSource: string | null;
    animalDexNumber: number | null;
    mediaCount: number;
    hasVideoMedia: boolean;
    isMediaRefreshActivity: boolean;
    isChallengeReady: boolean;
    isChallengeAvailable: boolean;
    challengeHealth: number;
    challengeStake: number;
    learnedPrinciple: string | null;
    coreLesson: string | null;
    learnedExpression: string | null;
    bestForTags: string[];
    statBoosts: Record<string, number>;
    comparisonBoosts: Record<string, number>;
    endorsementBonuses: Record<string, number>;
    gameStats: Record<string, number>;
    effectiveGameStats: Record<string, number>;
    statDeltas: Record<string, number>;
    /** STATS-GROW: the points its own Ark animal earned aboard (the feed's `ark_stat_gains`; in effectiveGameStats), or null. */
    arkStatGains?: CardStatGains | null;
};

export type DiscoverAlignmentItem = {
    kind: "alignment";
    id: string;
    proofId: string;
    date: string;
    sortRank: 0;
    summary: string | null;
    moveTodayText: string | null;
    statBoostStat: string | null;
    rewardedCaptureId: string;
    rewardedAnimalName: string;
    collector: DiscoverCollectorRef;
    imageSrc: string;
    href: string;
};

export type DiscoverFusionItem = {
    kind: "fusion";
    id: string;
    fusionId: string;
    date: string;
    sortRank: 1;
    receiverAnimalName: string;
    donorAnimalName: string;
    receiverCaptureId: string;
    donorCaptureId: string | null;
    learnedPrinciple: string | null;
    learnedExpression: string | null;
    collector: DiscoverCollectorRef;
    receiverImageSrc: string;
    donorImageSrc: string | null;
    href: string;
};

/**
 * One row of `discover_animal_trial_timeline_v1`: a completed Animal Trial,
 * evidence that failed both checks, or a written "Apply It Your Way" account.
 * The id is the view's deterministic `post_id`, so a history tap on the phone
 * and a share link here both land on the same card.
 */
export type DiscoverAnimalTrialItem = {
    kind: "animal-trial";
    id: string;
    postId: string;
    date: string;
    sortRank: 5;
    speciesProfileId: string;
    title: string;
    speciesName: string;
    principleName: string;
    /** `LOW` / `MID` / `HIGH`, or `APPLICATION` for the written route. */
    frequency: string;
    /** `photo` / `screenshot` / `video` / `text` / `application`. */
    proofType: string;
    rewardXP: number;
    rewardCredits: number;
    /** Both evidence checks were used and the Trial was not accepted. */
    isFailed: boolean;
    collector: DiscoverCollectorRef;
    /** Route serving the submitted still (or a frame of the recording). Null for a written answer. */
    evidenceSrc: string | null;
    href: string;
};

export type DiscoverChallengeParticipant = {
    userId: string;
    captureId: string;
    animalName: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    imageSrc: string;
    battleTier: string | null;
    battlePower: number | null;
    href: string | null;
};

export type DiscoverChallengeItem = {
    kind: "challenge";
    id: string;
    date: string;
    sortRank: 3;
    scenarioTitle: string | null;
    scenarioDomain: string | null;
    scenarioFamily: string | null;
    scenarioDescription: string | null;
    chosenStat: string | null;
    decidingEdgeLabel: string | null;
    winnerUserId: string | null;
    winnerCaptureId: string | null;
    payoutAmount: number;
    attackerContextScore: number | null;
    defenderContextScore: number | null;
    challengeFormat: string | null;
    battleStatus: string | null;
    requiredVotes: number;
    votesCount: number;
    round1WinnerCaptureId: string | null;
    round2WinnerCaptureId: string | null;
    round3WinnerCaptureId: string | null;
    overallWinnerCaptureId: string | null;
    roundsWonAttacker: number;
    roundsWonDefender: number;
    speciesComparisonSlug: string | null;
    votingDeadlineAt: string | null;
    settlementReason: string | null;
    /** The Round 2 vote finished level, so nobody scored that round. */
    round2Draw: boolean;
    /** Settled 1–1: no winner, no payout, each stake returned. */
    overallDraw: boolean;
    stakeAmount: number;
    winnerExplanation: string | null;
    strategicInsight: string | null;
    outcomeLine: string;
    winningsLine: string | null;
    activitySummary: string;
    attacker: DiscoverChallengeParticipant;
    defender: DiscoverChallengeParticipant;
};

export type DiscoverTradeItem = {
    kind: "trade";
    id: string;
    date: string;
    sortRank: 4;
    offerer: {userId: string; name: string; username: string | null; animalName: string; imageSrc: string; href: string | null};
    receiver: {userId: string; name: string; username: string | null; animalName: string; imageSrc: string; href: string | null};
};

export type DiscoverTimelineItem =
    | DiscoverCaptureItem
    | DiscoverAlignmentItem
    | DiscoverFusionItem
    | DiscoverChallengeItem
    | DiscoverTradeItem
    | DiscoverAnimalTrialItem;

export type DiscoverFeaturedItem = {
    captureId: string;
    animalName: string;
    imageSrc: string;
    href: string;
    kind: "endorsed" | "rare";
    endorsementCount: number;
    rarity: number;
};

export type DiscoverTimelineCursor = {
    date: string;
    sortRank: number;
    id: string;
    /**
     * The last capture already delivered. The capture feed is keyset-paged in
     * the database from here, so a deep scroll reads the next captures instead
     * of re-reading the newest ones and discarding them. In the ranked feed from
     * `discover_feed_items_v2` it is the last ITEM the page ended on: a moment's id
     * when the page ended on an Ark moment, so that moment is not served again at
     * the top of the next page.
     */
    afterCaptureId?: string | null;
    /**
     * The feed session (`discover_feed_ranked_v1`'s `p_as_of`): every page of one session
     * asks the server for the same ranked list. A first page starts a new session.
     */
    asOf?: string | null;
};

/**
 * A page of the Discover feed. `arkMoments` / `arkMomentsFromFeed` are present only when `discover_feed_items_v2`
 * answered (3.4 P3c): the Ark moments the server ranked into this page, each with the post it follows, and the flag that
 * tells the client not to read moments the old way. A server without v2 sends neither.
 */
export type DiscoverTimelineBundle = {
    timeline: DiscoverTimelineItem[];
    featured: DiscoverFeaturedItem[];
    nextCursor: DiscoverTimelineCursor | null;
    arkMoments?: ArkMomentFeedEntry[];
    arkMomentsFromFeed?: boolean;
};
