/**
 * 3.4 round 3 (R8, R15): the web app's one way to navigate, in all 45 languages (`companions.ark.appNav`, the only
 * namespace every bundle carries): the phone tab bar (D1 order: Discover · Talk · Capture · Collection · Profile), the
 * Profile's top rows that took over from the side menu (Messages, Notifications, the Ark, Missions) and Talk's animal
 * switcher. Tab labels are nouns (contract notes, round 2).
 */
export const APP_NAV_WORDS_EN = {
    /** The tab bar's name for a screen reader. */
    tabs: "Main navigation",
    /** Discover's feed scope in the header pill (the apps' "For You"; the web has no Following). */
    forYou: "For you",
    discover: "Discover",
    talk: "Talk",
    capture: "Capture",
    collection: "Collection",
    profile: "Profile",
    messages: "Messages",
    notifications: "Notifications",
    ark: "The Ark",
    missions: "Missions",
    /** Talk's header button and the switcher's title. */
    yourAnimals: "Your animals",
    close: "Close",
    searchAnimals: "Search your animals",
    nothingMatches: "Nothing matches",
    /** Under the recent chats: ten more of them. */
    showMore: "Show more"
};

export type AppNavWords = typeof APP_NAV_WORDS_EN;
