/**
 * The public profile page (/u/{handle}, and the web app's own Profile, which
 * renders the same body) in the reader's language: the header, the Stats
 * panels, the Shop tab's guides, the follow list, Head to Head, the week card,
 * the share button and the page's own title text. Also the Power Fusion card
 * and sheet of a species page (species-growth-interactive) and the written
 * route to a fused Power (apply-it-your-way). English here, the locale's
 * `pageProfile` over it, key by key (as `appShellWords`).
 *
 * A pure module: both server pages and client components import it.
 * `{name}`-style placeholders are filled with `fillProfileWords`; plurals are
 * separate `...One` / `...Other` keys chosen in code.
 */

export const PAGE_PROFILE_WORDS_EN = {
    /** The page's own text: title, description, share sheet. */
    metaDescription: "{name}'s public AnimalDex card: {captures} captures, {species} species, and a collector score of {score}.",
    metaImageAlt: "{name}'s AnimalDex profile",
    shareTitle: "{name} on AnimalDex",
    shareText: "View @{username}'s AnimalDex collector card.",
    shareProfile: "Share profile",
    shareEmbedDescription: "Paste this embed code on your site to show this AnimalDex profile.",
    shareRepostDescription: "Repost this profile to your AnimalDex activity from the iOS app. You can still copy the link and share it anywhere.",

    /** The header (profile-content). */
    avatarAlt: "{name}'s avatar",
    editProfileAria: "Edit profile",
    messageAria: "Message",
    creditsAria: "{balance} credits. Open credits and unlocks.",
    discoverMyAnimals: "Discover My Animals",
    discoverMyAnimalsDetail: "Take the animal quiz to unlock your Origin, Apex, and Active animals.",
    pets: "Pets",
    sectionsAria: "Profile sections",
    overall: "Overall",
    catalog: "Catalog",
    you: "You",
    close: "Close",
    done: "Done",
    cancel: "Cancel",
    save: "Save",

    /** The Stats tab (profile-content, profile-stats-panels). */
    statIndexed: "Indexed",
    statBindersComplete: "Binders complete",
    statMissionsComplete: "Missions complete",
    statDiscoveryDistance: "Discovery distance",
    /** Upper case on purpose, as the panel title always was. */
    qualitiesOwner: "YOUR QUALITIES",
    /** Set in capitals in code: "@name's qualities" reads "@NAME'S QUALITIES". */
    qualitiesOther: "@{username}'s qualities",
    browseBinders: "Browse collection binders",
    followers: "Followers",
    following: "Following",
    opensList: "Opens the list",
    community: "Community",
    profileViews: "Profile views",
    noViewsThisWeek: "No views this week",
    firstViewsThisWeek: "First views this week",
    sameAsLastWeek: "Same as last week",
    viewsVsLastWeek: "{change}% vs last week",
    noVisitorsYet: "No one has visited your profile yet.",
    thisWeekLower: "this week",
    allTime: "All time",
    comparePromptTitle: "Want to compare against yours?",
    comparePromptDetail: "See your collections head to head",
    comparePromptAction: "Compare",
    sightingsAria: "{count} sightings",
    starsAria: "{n} of {max} stars",
    levelShort: "Lv {level}",
    levelAria: "Level {level}",
    videoAria: "Video",
    publicDebatesEmpty: "{name} hasn't asked the public yet. Private debates never show here.",
    packLine: "{size} cards · {price} credits",
    catalogCaps: "CATALOG",
    overallScore: "Overall Score",
    tradeUnlock: "Trade unlock",
    tradeUnlockProgress: "{current} / {required} Overall Score",
    tierRising: "Rising",
    tierProven: "Proven",
    tierSeasoned: "Seasoned",
    tierAdvanced: "Advanced",
    tierExpert: "Expert",
    tierMaster: "Master",
    tierApex: "Apex",
    tierLegend: "Legend",
    tierMythic: "Mythic",
    wildVsZoo: "WILD VS ZOO VS DOMESTIC VS FARM",
    settingWild: "Wild",
    settingZoo: "Zoo",
    settingDomestic: "Domestic",
    settingFarm: "Farm",
    noneEarnedYet: "None earned yet",
    top25: "Top 25",
    qualitiesEarnedTitle: "Qualities are earned, not collected",
    qualitiesNoPowers: "No animal lessons learned yet",
    qualitiesEarnedBody: "Each animal's lesson carries the qualities it teaches. Talk to the animal, finish one Trial with it in your own life, and those qualities join your profile. Sightings of that animal then build them further.",
    qualitiesOtherBody: "{handle}'s qualities appear here as they learn animal lessons.",
    radarDominance: "DOM",
    radarSpeed: "SPD",
    radarSize: "SIZE",
    radarIntelligence: "INT",
    radarRarity: "RAR",
    averageTraits: "AVERAGE TRAITS",
    notEnoughData: "Not enough data",
    collectionProfile: "Collection profile",
    traitDominance: "Dominance",
    traitSpeed: "Speed",
    traitSize: "Size",
    traitIntelligence: "Intelligence",
    traitRarity: "Rarity",
    keepScanning: "Keep scanning",
    insights: "Insights",
    insightsWild: "Wild",
    wildInsightsAria: "Wild insights",
    insightOverallBest: "Overall best capture",
    insightMostDominant: "Most dominant",
    insightFastest: "Fastest animal",
    insightBiggest: "Biggest animal",
    insightMostIntelligent: "Most intelligent",
    insightRarest: "Rarest animal",
    completedBinders: "Completed binders",
    binderSpecies: "{count} SPECIES",
    binderComplete: "COMPLETE",

    /** Follow, notifications and moderation (profile-social-controls). */
    socialTryAgain: "Something went wrong. Try again.",
    socialWentWrong: "Something went wrong.",
    socialModerationUnavailable: "Moderation tools are unavailable right now.",
    follow: "+ Follow",
    followAria: "Follow",
    unfollowAria: "Unfollow",
    friends: "Friends",
    notifications: "Notifications",
    profileOptions: "Profile options",
    reportProfile: "Report Profile",
    blockUser: "Block User",
    notificationsFrom: "Notifications from {name}",
    notifyAll: "All activity",
    notifyAllDetail: "Get notified when they post a new capture.",
    notifyOff: "Off",
    notifyOffDetail: "Stay following. You just won't be notified.",
    selected: "Selected",
    notifyFootnote: "You’ll still follow {name} and still see their captures in your feed. This only controls notifications about their activity.",
    communitySafety: "Community Safety",
    ok: "OK",

    /** The follow list (profile-follow-list). */
    followListFailed: "Couldn't load this list.",
    collector: "Collector",
    proAria: "Pro",
    noFollowers: "No one is following this profile yet.",
    noFollowing: "This profile isn't following anyone yet.",
    loadMore: "Load more",

    /** Head to Head (profile-head-to-head). */
    h2hTitle: "Head to Head",
    h2hUnavailableLine: "Comparison unavailable.",
    h2hUnavailableTitle: "Comparison unavailable",
    h2hComparing: "Comparing stats…",
    h2hArkScore: "ARK SCORE",
    h2hNotInArk: "Not in the Ark yet",
    h2hYou: "YOU",
    h2hThem: "THEM",
    h2hVs: "VS",
    h2hTied: "TIED",
    h2hLeadsBy: "LEADS BY {count}",
    h2hCollection: "COLLECTION",
    h2hCollectorScore: "Collector score",
    h2hIndexedSpecies: "Indexed species",
    h2hWildCaptures: "Wild captures",
    h2hRareFinds: "Rare finds",
    h2hSets: "SETS",
    h2hPowerSets: "Lesson sets",

    /** The locations map (profile-locations-map). */
    captureCountOne: "{count} capture",
    captureCountOther: "{count} captures",
    mapAria: "Map of {count} approximate capture areas",
    approximateLocations: "Approximate locations",

    /** The week card (profile-weekly-stats-card). */
    weekThis: "THIS WEEK",
    weekVsLastWeek: "{delta} vs last week",
    weekCaptures: "Captures",
    weekNewSpecies: "New species",
    weekPerDayAria: "Captures per day this week",
    weekDayOne: "{day}: {count} capture",
    weekDayOther: "{day}: {count} captures",
    weekCollectorPoints: "+{count} collector points from this week’s captures",
    weekNothing: "Nothing captured this week yet.",

    /** The Shop tab's guides (profile-shop-guides). */
    guideMakeFailed: "The guide couldn't be made. Try again.",
    guideTitleLength: "The title needs 5 to 100 characters.",
    guideRenameFailed: "The name couldn't be saved. Try again.",
    guideDeleteFailed: "The guide couldn't be deleted. Try again.",
    guideNameLabel: "Guide name",
    guideNameHint: "Buyers see this name first, and Ask AnimalDex uses it to know which guide you mean.",
    guideDeleteQuestion: "Delete “{title}”?",
    guideDeleteNote: "It disappears for everyone. You can bring it back later from Add a guide, with your edits.",
    guideDelete: "Delete guide",
    guideRename: "Rename",
    guideEdit: "Edit guide",
    guideOptionsFor: "Options for {title}",
    guideAddHeader: "Add a guide",
    guideAddNote: "Any place where you logged wild animals can be a guide. AnimalDex writes a first draft from your sightings in a few minutes; then rename it, add a banner and your own photos, and write notes for buyers.",
    guideDeletedHeader: "Deleted guides",
    guideComesBack: "{species} · comes back with your edits",
    guideAddPhotos: "{species} · add your own photos",
    guideBringBack: "Bring back",
    guideMake: "Make guide",
    guideYourSales: "Your sales",
    guideBought: "Guides you bought",
    guideRefunded: "Refunded",
    guideBy: "By",
    guideABuyer: "A buyer",
    guideMessageBuyer: "Message",
    guideTermsHeld: "{amount} is waiting for you.",

    /** Power Fusion on a species page (species-growth-interactive). */
    fusePrinciplesTitle: "Fuse Principles",
    fusePrinciplesButton: "Fuse Principles",
    fuse: "Fuse",
    fusing: "Fusing...",
    fusionEarnToUnlock: "Learn {power} to unlock Fusion for this animal.",
    fusionChooseTeacherFirst: "Choose a teacher first.",
    fusionTeacherNoPrinciple: "That teacher does not have an Animal Principle yet.",
    fusionNeedCredits: "You need {cost} credits to fuse these principles.",
    fusionSubPrincipleLearned: "Sub-principle learned",
    fusionSituational: "Situational",
    fusionReceiver: "Receiver",
    fusionReceiverNote: "The receiver keeps its own lesson. Fusion adds one narrow lesson learned from the other animal.",
    fusionCredits: "{count} credits",
    fusionLearnedCount: "{count} learned",
    fusionLocked: "Fusion is locked",
    fusionTalkToIt: "Talk to it ›",
    fusionLearnedHeader: "SUB-PRINCIPLE LEARNED",
    fusionSpent: "{count} credits spent",
    fusionBalance: "{count} balance",
    fusionTaught: "{receiver} learned from {teacher}. The teacher was not consumed.",
    fusionSearchTeachers: "Search teachers",
    fusionChooseTeacher: "Choose a teacher",
    fusionNoTeachers: "No eligible owned animals are available. A teacher needs a lesson and at least 1 heart.",
    fusionLoadingPrinciple: "Loading Animal Principle",
    fusionPath: "Fusion path",
    fusionPathReceiver: "RECEIVER",
    fusionPathTeacher: "TEACHER",
    fusionChooseOne: "Choose one",
    fusionWaiting: "Waiting",
    fusionLearnsFrom: "{power} learns from {principle}",
    fusionTeacherNote: "{animal} is the teacher. The teacher is not used up, and the learned lesson fits the situations in its tags.",
    fusionPickTeacher: "Pick a teacher to preview the principle pairing.",
    fusionUnavailable: "Principle Fusion is unavailable right now.",
    fuseRowTitle: "Fuse lessons",
    fuseRowHint: "Combine two animals to learn something neither teaches alone.",
    lessonsLearnedOne: "{count} extra lesson learned",
    lessonsLearnedOther: "{count} extra lessons learned",
    powerFusionEyebrow: "Lesson fusion",
    whatElseLearned: "What else can be learned from {power}?",
    fusePowersDetail: "Fuse animal lessons together to see what else can be gained.",
    fusePowersButton: "Fuse lessons",
    bestFor: "Best For",
    learnedFrom: "Learned from {name}",

    /** Apply It Your Way (apply-it-your-way). */
    applyTitle: "Apply It Your Way",
    applyWriteInstead: "Write what you did, instead of doing the Trial.",
    applyAlreadyEarned: "Already learned",
    applyAlreadyEarnedBody: "You have already learned this lesson. Another write-up is not accepted.",
    applyPowerEarned: "Lesson learned",
    applyDiscovered: "You discovered it from the {animal}. Now you have used it.",
    applyWhere: "Where did you use this lesson?",
    applyShowAll: "Show all areas",
    applyMore: "More",
    applyAskEyebrow: "Ask AnimalDex",
    applyAskHow: "Ask how to write this…",
    applyWhatDidYouDo: "What did you do?",
    applyOneThing: "One thing you actually did, and what changed after.",
    applyCharacters: "{count} characters",
    applyAtLeast: "At least {count} characters",
    applyPosts: "📡 Accepted or rejected, this posts to Discover",
    applyAddMedia: "Add a photo or video",
    applyAddMediaBody: "Show what you did, what you did it to, or how it turned out. A screenshot works if it happened on a screen.",
    applyAlmost: "Almost",
    applyNotYet: "Not yet",
    applyEditFree: "↺ Editing and sending again costs nothing.",
    applyAddMediaHint: "Add a photo or video to submit.",
    applySendFailed: "Could not send that for review. Try again in a moment.",
    applyActionDone: "DONE",
    applyActionPick: "PICK AN AREA",
    applyActionAgain: "SEND AGAIN",
    applyActionSend: "SEND FOR REVIEW",

    /** Your own page of your animals in the Ark (/u/{handle}/ark): the stories' heading (`ark.founders.founder.storiesTitle` is somebody else's). */
    arkStoriesSelf: "How my animals got aboard"
};

export type PageProfileWords = typeof PAGE_PROFILE_WORDS_EN;

/** The locale's `pageProfile` over the English, key by key (a missing or blank key falls back to English). */
export function pageProfileWords(raw: unknown): PageProfileWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_PROFILE_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageProfileWords;
}

/** "{name}" and the like filled with the values given. */
export function fillProfileWords(text: string, values: Record<string, string | number>) {
    return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/** The server's English insight title ("Fastest animal", ...) in the reader's words; anything else as it came. */
export function profileInsightTitle(words: PageProfileWords, title: string) {
    switch (title) {
        case "Overall best capture": return words.insightOverallBest;
        case "Most dominant": return words.insightMostDominant;
        case "Fastest animal": return words.insightFastest;
        case "Biggest animal": return words.insightBiggest;
        case "Most intelligent": return words.insightMostIntelligent;
        case "Rarest animal": return words.insightRarest;
        default: return title;
    }
}

/** A collector-score tier ("Rising", ..., "Mythic") in the reader's words; anything else as it came. */
export function profileTierLabel(words: PageProfileWords, label: string) {
    switch (label) {
        case "Rising": return words.tierRising;
        case "Proven": return words.tierProven;
        case "Seasoned": return words.tierSeasoned;
        case "Advanced": return words.tierAdvanced;
        case "Expert": return words.tierExpert;
        case "Master": return words.tierMaster;
        case "Apex": return words.tierApex;
        case "Legend": return words.tierLegend;
        case "Mythic": return words.tierMythic;
        default: return label;
    }
}
