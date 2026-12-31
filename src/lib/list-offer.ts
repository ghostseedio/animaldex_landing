import {arkWeekIsOn} from "@/lib/ark-week/on";

/** The words of the one app offer on list, matchup and video pages (SEO plan, Dec 2026). Another language shows the app's name instead. */
export const LIST_OFFER_TITLE: Record<string, string> = {
    en: "Catch a real animal. Keep it alive.",
    id: "Tangkap hewan sungguhan. Jaga agar tetap hidup.",
    /** For the Portuguese overview and the Portuguese dangerous list: the app's own words. */
    pt: "Capture um animal de verdade. Mantenha-o vivo."
};

/** The same since the weekly Ark, where nobody has to be kept alive any more: its lesson helps an animal last. */
const LIST_OFFER_TITLE_WEEK: Record<string, string> = {
    en: "Catch a real animal. Help it last.",
    id: "Tangkap hewan sungguhan. Bantu ia bertahan.",
    pt: "Capture um animal de verdade. Ajude-o a aguentar mais."
};

/** Asked for on the server only. */
export const listOfferTitle = (language: string): string => (arkWeekIsOn() ? LIST_OFFER_TITLE_WEEK : LIST_OFFER_TITLE)[language] ?? "AnimalDex";

export const LIST_OFFER_STORES = {appStore: "App Store", googlePlay: "Google Play"};
