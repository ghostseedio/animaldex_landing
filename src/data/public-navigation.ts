export type PublicNavLink = {
    href: string;
    labelKey: string;
    /**
     * The scene a desktop dropdown shows in its preview pane while this row is
     * hovered or focused (see header-nav-preview). Decorative: the row label
     * names the page.
     */
    preview?: NavPreviewId;
};

export type NavPreviewId =
    | "browse" | "compare" | "tiers" | "hybrid" | "locations" | "experiences"
    | "ask" | "lessons" | "powers" | "behaviours" | "challenge" | "whatAmI"
    | "symbolism" | "support" | "contact" | "sponsor" | "brand";

export type PublicNavSection = {
    id: string;
    titleKey: string;
    links: PublicNavLink[];
    /**
     * Presentational only: the dropdown draws a hairline after this href so a
     * long list reads as two deliberate groups instead of one undifferentiated
     * column. It never changes which links a section contains.
     */
    ruleAfterHref?: string;
};

export const START_COLLECTION_HREF = "/#download";
/**
 * The full-screen chat (docs/rich-chat/SPEC.md §4): the header's primary
 * button on every page, and the home hero's. Anyone can talk there, with no
 * account and no capture.
 */
export const TALK_HREF = "/talk";
/** The signed-in web app (header button, owner 12-11). */
export const WEB_APP_HREF = "/app";
export const HOW_IT_WORKS_HREF = "/how-it-works";
export const ADVICE_FATIGUE_HREF = "/advice-fatigue";
export const BLOG_HREF = "/blog";
export const LOCATIONS_HREF = "/locations";
/** Every location guide on one world map, as an animal or a dot, with all the animals of each place (Dec 2026). */
export const ANIMAL_MAP_HREF = "/animal-map";
export const INSTAGRAM_WILDLIFE_ARCHIVE_HREF = "/use-cases/import-instagram-wildlife-photos";
export const EARN_ON_ANIMALDEX_HREF = "/earn-on-animaldex";
export const ANIMAL_FREQUENCIES_HREF = "/animal-frequencies";
export const ANIMAL_TRIALS_HREF = "/animal-trials";
export const WILDLIFE_GUIDES_HREF = "/wildlife-guides";
/** The header's "Browse animals" link: the animal catalog (owner, 2026-11-27; it pointed at the quiz before). */
export const FIND_YOUR_ANIMALS_HREF = "/animals";
/** The questionnaire that finds the animals who see the world like you. */
export const WHAT_ANIMAL_AM_I_HREF = "/what-animal-am-i";
/** AI disclosure, crisis protocol, teen mode and what reaches AI providers (SPEC 3.1). */
export const AI_AND_SAFETY_HREF = "/legal/ai-and-safety";
/** The shared 3D world, and the pages that explain it (SEO lane S3, 2026-11-12). */
export const ARK_HREF = "/ark";
export const ARK_HOW_IT_WORKS_HREF = "/ark/how-it-works";
export const ARK_FOOD_CHAIN_HREF = "/ark/food-chain";
export const ABOUT_HREF = "/about";

/**
 * 01 — AnimalDex: what the product is, and the ways in. Exactly How it works ·
 * Talk to an animal · Get the app (R7, owner 2026-12-09: "say what the app
 * does, first"). The header shows them as its How it works link and its two
 * buttons; advice fatigue, who it's for, the Instagram archive and Earn stay
 * live by URL, in search and in internal links.
 */
export const productLinks: PublicNavLink[] = [
    {href: HOW_IT_WORKS_HREF, labelKey: "howItWorks"},
    {href: WEB_APP_HREF, labelKey: "webApp"},
    {href: START_COLLECTION_HREF, labelKey: "getTheApp"}
];

/**
 * 02 — Explore Animals: the catalog and the places to use it. The footer
 * carries the whole column, including the search-traffic hubs (side by side,
 * tier lists, hybrids); the header's Animals menu keeps only the pages a
 * newcomer to the talking animals needs (DECISIONS §8, JRN-35).
 */
export const exploreAnimalLinks: PublicNavLink[] = [
    {href: "/animals", labelKey: "browseAnimals", preview: "browse"},
    {href: "/comparisons", labelKey: "compareAnimals", preview: "compare"},
    {href: "/tier-list", labelKey: "animalTierLists", preview: "tiers"},
    {href: "/animal-hybrids", labelKey: "animalHybrids", preview: "hybrid"},
    {href: LOCATIONS_HREF, labelKey: "locations", preview: "locations"},
    {href: ANIMAL_MAP_HREF, labelKey: "animalMap", preview: "locations"},
    // Oct 2026: back in navigation now that guides are virtual and the list page is public.
    {href: WILDLIFE_GUIDES_HREF, labelKey: "wildlifeGuides", preview: "experiences"}
];

/**
 * 03 — Animal Wisdom: what an animal teaches, rather than what it is.
 *
 * The Oct 2026 rename (Lessons → Powers, Traits → Qualities, Behaviours →
 * Frequencies, Challenge Yourself → Trials) moved every URL here;
 * next.config.js 301s the old ones. `/talk-to-animals` (a search landing that
 * points to /talk) is no longer listed beside the real Talk page, and
 * `/what-animal-am-i` keeps its URL under its new name.
 */
export const animalWisdomLinks: PublicNavLink[] = [
    {href: "/animal-wisdom", labelKey: "discoverAnimalWisdom", preview: "ask"},
    {href: "/animal-powers", labelKey: "animalPowers", preview: "lessons"},
    {href: "/qualities", labelKey: "animalQualities", preview: "powers"},
    {href: ANIMAL_FREQUENCIES_HREF, labelKey: "animalFrequencies", preview: "behaviours"},
    {href: ANIMAL_TRIALS_HREF, labelKey: "animalTrials", preview: "challenge"},
    {href: "/what-animal-am-i", labelKey: "whatAnimalAmI", preview: "whatAmI"}
];

/** 04 — Resources: reading, help, and the things partners ask for. */
export const resourceLinks: PublicNavLink[] = [
    {href: BLOG_HREF, labelKey: "blog"},
    {href: "/animal-symbolism", labelKey: "animalSymbolism", preview: "symbolism"},
    {href: "/support", labelKey: "support", preview: "support"},
    {href: "/contact", labelKey: "contact", preview: "contact"},
    {href: "/sponsor-a-challenge", labelKey: "sponsorAChallenge", preview: "sponsor"},
    {href: "/branding", labelKey: "brandAssets", preview: "brand"}
];

/** How it works' own link: the header's product link (R7) and the footer's. */
export const howItWorksNavLink: PublicNavLink = {href: HOW_IT_WORKS_HREF, labelKey: "howItWorks"};

/**
 * The header (Nov 2026 front door, R7 2026-12-09): The Ark · Browse animals,
 * then the product menu (`productLinks`): How it works as a link, Talk to an
 * animal the lime button and Get the app the outline beside it. Every other
 * page stays live, in the sitemap, search and internal links, just not in the
 * header.
 */
export const findYourAnimalsNavLink: PublicNavLink = {href: FIND_YOUR_ANIMALS_HREF, labelKey: "findYourAnimals"};
/** The Ark leads the header's links (S1's audit, 2026-11-12: the world the product is about was in no navigation). */
export const arkNavLink: PublicNavLink = {href: ARK_HREF, labelKey: "theArk"};
/** The T-shirt shop (owner 12-11: "I don't see the shop page"). */
export const shopNavLink: PublicNavLink = {href: "/shop", labelKey: "shop"};
export const headerNavLinks: PublicNavLink[] = [arkNavLink, findYourAnimalsNavLink, howItWorksNavLink, shopNavLink];

/** The drawer keeps its accordion for sections; the slim header has none. */
export const DEFAULT_MOBILE_ACCORDION_ID = "explore";

/** The drawer pins these at its foot: Talk to an animal, then Get the app beside the account. */
export const PINNED_DRAWER_HREFS = [WEB_APP_HREF, START_COLLECTION_HREF];

/** Kept for the footer and older callers: Articles' own link. */
export const blogNavLink: PublicNavLink = {href: BLOG_HREF, labelKey: "blog"};

/**
 * The footer, cut to essentials (Nov 2026): the product's three ways in and
 * How it works; the search hubs most people arrive through; and help. The
 * legal row under it carries Privacy, Terms, Refunds and AI & safety.
 */
export const footerProductLinks: PublicNavLink[] = [
    {href: TALK_HREF, labelKey: "talkToAnAnimal"},
    {href: WHAT_ANIMAL_AM_I_HREF, labelKey: "whatAnimalAmI"},
    {href: START_COLLECTION_HREF, labelKey: "getTheApp"},
    howItWorksNavLink,
    shopNavLink
];

/** The Ark: the world, how it works, who eats whom, and what AnimalDex is (SEO lane S3). */
export const footerArkLinks: PublicNavLink[] = [
    // The full name in the footer (2026-11-14): the crawlable anchor for people searching "AnimalDex Ark"; the header keeps "The Ark".
    {href: ARK_HREF, labelKey: "animalDexArk"},
    {href: ARK_HOW_IT_WORKS_HREF, labelKey: "howTheArkWorks"},
    {href: ARK_FOOD_CHAIN_HREF, labelKey: "arkFoodChain"},
    {href: ABOUT_HREF, labelKey: "aboutAnimalDex"}
];

export const footerExploreLinks: PublicNavLink[] = [
    {href: "/animals", labelKey: "browseAnimals"},
    // The way into all 640 location guides from every page: "Locations" itself is not in the footer.
    {href: ANIMAL_MAP_HREF, labelKey: "animalMap"},
    // The lessons index (owner 12-14: "I can't find the lessons / powers index in the footer anymore").
    {href: "/animal-powers", labelKey: "animalPowers"},
    {href: "/comparisons", labelKey: "compareAnimals"},
    {href: "/tier-list", labelKey: "animalTierLists"},
    {href: "/animal-hybrids", labelKey: "animalHybrids"}
];

/**
 * The phone menu's second group, under the header's own four links (owner 2026-12-29): a few of the footer's pages, not
 * all of them. The animal map is the way to the location guides.
 */
export const drawerExploreLinks: PublicNavLink[] = [
    {href: ANIMAL_MAP_HREF, labelKey: "animalMap"},
    {href: "/comparisons", labelKey: "compareAnimals"},
    {href: "/animal-powers", labelKey: "animalPowers"},
    {href: "/tier-list", labelKey: "animalTierLists"}
];

/** Its heading. Indonesian has one phrase for "Browse animals", the link above it, and "Explore animals". */
export function drawerExploreTitleKey(locale: string) {
    return locale === "id" ? "discover" : "footerGroups.explore";
}

export const footerHelpLinks: PublicNavLink[] = [
    {href: "/support", labelKey: "support"},
    {href: "/contact", labelKey: "contact"},
    blogNavLink
];

export const footerColumns: Array<{
    titleKey: string;
    links?: PublicNavLink[];
    groups?: PublicNavLink[][];
}> = [
    {titleKey: "footerGroups.product", links: footerProductLinks},
    {titleKey: "footerGroups.ark", links: footerArkLinks},
    {titleKey: "footerGroups.explore", links: footerExploreLinks},
    {titleKey: "footerGroups.help", links: footerHelpLinks}
];

export const footerLegalLinks: PublicNavLink[] = [
    {href: "/legal/privacy", labelKey: "privacy"},
    {href: "/legal/terms", labelKey: "terms"},
    {href: "/legal/refunds", labelKey: "refunds"},
    {href: AI_AND_SAFETY_HREF, labelKey: "aiAndSafety"}
];
