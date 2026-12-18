/**
 * The web app's frame in the reader's language (UX pass): its tabs, its
 * drawer, the capture button and the error lines every screen shares
 * (`user-facing-error.ts`). English here, the locale's `appShell` over it.
 */

export const APP_SHELL_WORDS_EN = {
    /** 3.4 Companions D1: the menu's five, in order: Discover · Talk · Capture · Collection · Profile. */
    discover: "Discover",
    talk: "Talk",
    companions: "Companions",
    collection: "Collection",
    explore: "Explore",
    profile: "Profile",
    /** The act, a verb (DECISIONS section 1): one label for the round button and the desktop one. */
    capture: "Capture",
    more: "More",
    messages: "Messages",
    notifications: "Notifications",
    missions: "Missions",
    credits: "Credits",
    earnings: "Earnings",
    shop: "Shop",
    locations: "Locations",
    guides: "Wildlife Guides",
    trades: "Trades",
    /** Sponsored campaigns (DECISIONS section 1; JRN-1). */
    events: "Events",
    instagram: "Instagram import",
    settings: "Settings",
    signIn: "Sign in",
    signOut: "Sign out",
    webApp: "Web app",
    openProfile: "Open profile",
    viewProfile: "View profile",
    search: "Search",
    closeMenu: "Close menu",
    collector: "Collector",
    /** Missions › Events: sponsored and AnimalDex campaigns (DECISIONS section 1). */
    eventsDetail: "Live and upcoming events with clear rules, sponsor disclosure and set rewards.",
    eventsNoneLive: "No live events right now.",
    eventsNone: "No events right now. They appear here when one starts.",
    eventEnded: "This event has ended.",
    eventByAnimalDex: "AnimalDex event",
    eventSponsored: "Sponsored",
    eventPresentedBy: "Presented by {name}",
    eventAppleDisclaimer: "Apple is not a sponsor of this event and is not involved in any way.",
    pastEvents: "Past events",
    pastEventsDetail: "Events whose window has closed.",
    /** UserFacingError (DECISIONS section 4). */
    errorOffline: "You're offline. We'll try again when you're back.",
    errorServer: "Something went wrong on our side. Try again in a moment.",
    tryAgain: "Try again",
    /** The /app error boundary (app/error.tsx), then Send a Gift (capture-gift-sheet, capture-gifts-panel, lib/capture-gifts). */
    errorTitle: "Something went wrong",
    errorBody: "This page could not be shown. Try again, or open another place from the menu.",
    close: "Close",
    giftSend: "Send a Gift",
    giftSendButton: "Send",
    giftSending: "Sending",
    giftGetCredits: "Get Credits",
    giftGifts: "Gifts",
    giftCreditsWord: "Credits",
    giftOption: "{name}, {cost} Credits",
    giftBalanceLink: "Credits, {balance} available",
    giftSent: "Gift sent!",
    giftCost: "−{cost} Credits",
    giftBalance: "Balance",
    giftPanelNote: "For this animal on the Ark. Gifts do not change stats or Grade.",
    giftPanelNoteBattle: "For this animal on the Ark. Gifts do not change stats or Grade or battle power.",
    giftsOnCapture: "Gifts on this capture",
    giftCountOne: "1 Gift",
    giftCountOther: "{count} Gifts",
    giftsComingTitle: "Gifts are coming to the Ark",
    giftsComingBody: "Soon, gifts will bring food, shelter and nesting help to animals living on the Ark.",
    giftErrorCredits: "You need more Credits to send this Gift.",
    giftErrorDisabled: "Gifts are turned off right now.",
    giftErrorSelf: "You cannot send a Gift to your own capture.",
    giftErrorRate: "You have sent the maximum Gifts for now. Try again later.",
    giftErrorBlocked: "Gifts are not available between these accounts.",
    giftErrorUnavailable: "This Gift isn't available right now.",
    giftErrorGeneric: "Unable to send this Gift right now.",
    /** The Discover card's chip for an animal living on the Ark (components/ark/ark-aboard-chip). */
    arkAboard: "Aboard the Ark",
    arkAboardLabel: "Aboard the Ark. Opens the Ark on this animal.",
    /** The Discover post's grey Ark glyph, once the server says the animal is not aboard. */
    arkNotAboard: "Not aboard",
    /** "You need more Credits" (purchase-choice): Credits packs and Pro. */
    purchaseNeed: "You need {needed} to continue. Balance: {balance}.",
    purchaseNeedMore: "You need {needed} to continue. Balance: {balance} · {deficit} more needed.",
    creditOne: "1 Credit",
    creditMany: "{n} Credits",
    openingCheckout: "Opening checkout…",
    buyPack: "Buy {pack}",
    seePack: "See {pack}",
    seeProPlans: "See Pro plans",
    goPro: "Go Pro",
    notOnSale: "Credits and Pro aren’t on sale on the website right now. You can get them in the AnimalDex app.",
    proIncludes: "Pro includes unlimited captures, no zoo upkeep for your animals, and 100 messages a day with any animal.",
    refreshBalance: "Refresh balance",
    /** A capture's Grade chip and its explanation sheet (capture-grade-badge). */
    gradeLabel: "Grade",
    gradeTitle: "Grade {grade}",
    gradeOpen: "Grade {grade}. View grading specifics.",
    gradeClose: "Close grade details",
    gradeIntro: "The grade AnimalDex gave this photo. Only the photo and its analysis count: endorsements and community star ratings never change a grade.",
    gradeChecklist: "Perfect 10 checklist",
    gradeChecklistNote: "Top grades prioritize ID confidence, natural habitat, sharp focus, healthy appearance, centered framing, full body visibility, and an unobstructed view.",
    gradeMadeOf: "What a grade is made of",
    gradeWeight: "{weight}% weight",
    gradeFactorId: "Identification confidence",
    gradeFactorClarity: "Clarity and focus",
    gradeFactorFraming: "Centering, proximity and framing",
    gradeFactorShot: "Shot quality",
    gradeFactorBody: "Body detail",
    gradeFactorCondition: "The animal's condition",
    gradeFactorHabitat: "Habitat and setting",
    gradeDeductions: "Deductions apply for a likely photo of a screen, poster or print (capped at grade 2), for heavy obstruction, and for an animal that could not be identified. A photo with no animal in it is grade 1.",
    /** Explore (discover-home): its top bar, featured captures and empty states. */
    exploreBackToTimeline: "Back to timeline",
    exploreCollectors: "Collectors",
    exploreShowPosts: "Show posts",
    exploreLessonVideos: "Animal lesson videos",
    scanAnimal: "Scan an animal",
    recentTopCaptures: "Recent top captures",
    selectTopCapture: "Select a top capture",
    topEndorsed: "Top endorsed",
    rareCapture: "Rare capture",
    noFeatured: "No featured captures yet.",
    loadingPosts: "Loading more posts",
    loadingCollectors: "Loading more collectors",
    bestFind: "Best find",
    timelineQuiet: "Timeline is quiet",
    timelineQuietDetail: "Check back soon, or make one of your animals public.",
    noCollectors: "No collectors yet",
    noCollectorsDetail: "Public collector profiles will appear here as the community grows."
};

export type AppShellWords = typeof APP_SHELL_WORDS_EN;

export function appShellWords(raw: unknown): AppShellWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(APP_SHELL_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as AppShellWords;
}
