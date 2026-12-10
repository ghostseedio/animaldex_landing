/**
 * The public earning and brand pages in the reader's language: /branding,
 * /earn-on-animaldex, /creator-rewards and /sponsor-a-challenge. English here,
 * the locale's `pageEarn` over it, key by key (same pattern as app-shell-words).
 *
 * Copy the pages share with the blog and the Help Center (`data/earn-economy`:
 * the status labels, the Credits-are-not-cash line, the page titles and
 * descriptions, the guide steps, the challenge objectives, the audiences) is
 * read from that file for its English, so those callers keep their words and
 * these pages cannot drift from them. Each of its values has a key here that a
 * locale can override.
 */
import {
    challengeObjectives,
    creditsAreNotCash,
    earnProductPageMeta,
    earnStatus,
    guideEarnSteps,
    sponsorAudiences
} from "@/data/earn-economy";

export const PAGE_EARN_WORDS_EN = {
    // ---- Shared by the three earn pages: breadcrumbs, status pills, the firewall line
    breadcrumbHome: "Home",
    breadcrumbWaysToEarn: "Ways to earn",
    statusGuides: earnStatus.guides,
    statusCreatorRewards: earnStatus.creatorRewards,
    statusSponsored: earnStatus.sponsoredChallenges,
    statusPlanned: "PLANNED",
    statusChallengeAchievements: earnStatus.challengeAchievements,
    statusChallengeCash: earnStatus.challengeCash,
    creditsAreNotCash,

    // ---- /earn-on-animaldex
    earnMetaTitle: earnProductPageMeta.earn.title,
    earnMetaDescription: earnProductPageMeta.earn.description,
    earnKicker: "Earn on AnimalDex",
    earnTitle: "Ways to earn on AnimalDex",
    earnIntro: "AnimalDex has two separate economies. Credits power the collection. Earnings is the real-money ledger. They never mix.",
    earnCreditsSectionLabel: "Credits are not cash",
    earnCreditsNote: "Score, Capture XP, Grade, Gifts, Packs, debate wins, and Credit Offers stay inside Credits. None of them become a bank transfer.",
    earnLedgerTitle: "Real-money Earnings",
    earnLedgerNote: "Fiat recorded on the Earnings tab. Only these product areas may ever post money.",
    earnRowGuidesTitle: "Wildlife Guides",
    earnRowGuidesDetail: "Virtual guides AnimalDex builds from your wild sightings, one per place. Buyers pay a small real-money fee; your share is released to Earnings 8 days after the purchase.",
    earnRowCreatorTitle: "Creator Rewards",
    earnRowCreatorDetail: "A company-funded pool for eligible live wildlife contribution during open reward periods. Not currently paying.",
    earnRowSponsorTitle: "Sponsored Challenge cash",
    earnRowSponsorDetail: "Deterministic cash grants may come later. Joining and achievement rewards are already live. Cash is not marketed as live.",
    earnCreditsTitle: "Credits",
    earnCreditsLead: "Virtual currency you spend in the app. Useful. Not withdrawable.",
    earnCreditFactStarter: "Starter grant: {credits} Credits",
    earnCreditFactMissions: "Missions: 2–40 Credits",
    earnCreditFactReferrals: "Referrals: +{inviter} / +{invitee} after a friend’s first qualifying capture",
    earnCreditFactFirstWild: "First wild species: +{credits} Credit each",
    earnCreditFactPacks: "Sealed Packs: Credits after a {percent}% platform fee",
    earnCreditFactDebates: "Public debates: the winning animal’s owner earns Credits, never cash",
    earnCreditFactOffers: "Credit Offers: user-to-user Credit escrow",
    earnCreditFactGifts: "Gifts: sender spends Credits; the recipient gets Capture XP, not cash",
    earnCreditsLink: "What are AnimalDex Credits? →",
    earnGuideStepsTitle: "How Wildlife Guides earn",
    earnGuideStepsIntro: "A Wildlife Guide is virtual: advice from someone who has been there, not a tour. Buyers get your notes on every animal, a chat with you, and introductions to local people you met.",
    guideStep1Title: guideEarnSteps[0].title,
    guideStep1Detail: guideEarnSteps[0].detail,
    guideStep2Title: guideEarnSteps[1].title,
    guideStep2Detail: guideEarnSteps[1].detail,
    guideStep3Title: guideEarnSteps[2].title,
    guideStep3Detail: guideEarnSteps[2].detail,
    guideStep4Title: guideEarnSteps[3].title,
    guideStep4Detail: guideEarnSteps[3].detail,
    guideStep5Title: guideEarnSteps[4].title,
    guideStep5Detail: guideEarnSteps[4].detail,
    earnChooseTitle: "Choose a path",
    earnPathGuidesKicker: "Coming soon",
    earnPathGuidesTitle: "Wildlife Guides",
    earnPathGuidesBody: "Log wild animals with location on. Each place with 3 or more species becomes a virtual guide you can check, price and share.",
    earnPathCreatorKicker: "Paused",
    earnPathCreatorTitle: "Creator Rewards",
    earnPathCreatorBody: "Join and keep making genuine live captures. Reward periods are not open right now.",
    earnPathSponsorKicker: "For businesses",
    earnPathSponsorTitle: "Sponsor a Challenge",
    earnPathSponsorBody: "Zoos, parks, and destinations can run a free-to-join Challenge. Enquire with the team.",
    earnFaqTitle: "Common questions",
    earnFaqSchemaName: "Ways to earn on AnimalDex",
    earnFaq1Question: "Can I cash out AnimalDex Credits?",
    earnFaq1Answer: "No. Credits are a closed virtual currency for scans, unlocks, Packs, and in-app actions. They cannot be withdrawn or converted into Earnings.",
    earnFaq2Question: "What can actually become real money?",
    earnFaq2Answer: "Virtual Wildlife Guides: when someone buys a guide AnimalDex built from your wild sightings, your share is released to Earnings 8 days after the purchase. Buying guides is coming soon. Creator Rewards and Sponsored Challenge cash are not currently paying.",
    earnFaq3Question: "Do I need payouts set up to start?",
    earnFaq3Answer: "No. You can build a collection, check the Wildlife Guides made from your sightings, and join Sponsored Challenges without a payout method. Payouts are reviewed when Earnings become Available — they are not instant.",
    earnFooterNote: "Read the Help Center articles, or open the app and start building a live wild collection.",
    earnCtaDownload: "Get the app",
    earnCtaSupport: "Support: How earning works",
    earnRelated: "Related:",
    earnRelatedGenuine: "How AnimalDex rewards genuine wildlife contribution",
    earnRelatedBecomeGuide: "How to become a Wildlife Guide",

    // ---- /creator-rewards
    creatorMetaTitle: earnProductPageMeta.creatorRewards.title,
    creatorMetaDescription: earnProductPageMeta.creatorRewards.description,
    creatorName: "Creator Rewards",
    creatorTitle: "Your wildlife contribution should matter.",
    creatorIntro: "Creator Rewards is designed to reward eligible wildlife contribution when reward periods are open. It is a company-funded program — not a tip jar, not Score redemption, and not Credits turned into cash.",
    creatorStatusSectionLabel: "Current status",
    creatorStatusTitle: "Not currently open for payouts",
    creatorStatusBody: "You can still join AnimalDex, build a live wild collection, and keep contributing. There is no open period to allocate against, and there is no Withdraw action for Creator Rewards today.",
    creatorMeansTitle: "What contribution means",
    creatorSignal1Title: "Original live captures",
    creatorSignal1Body: "Wildlife you actually photographed in the moment. Imports do not add wildlife contribution.",
    creatorSignal2Title: "Diversity",
    creatorSignal2Body: "A broader wild collection matters more than repeating the same easy animal.",
    creatorSignal3Title: "Quality",
    creatorSignal3Body: "Clear, honest captures. Weak grades do not help a contribution review.",
    creatorSignal4Title: "Consistency",
    creatorSignal4Body: "Showing up across a period, not a one-day spike.",
    creatorSignal5Title: "Limited community support",
    creatorSignal5Body: "Genuine Gift activity may count as a capped signal. The Credit price of a Gift does not.",
    creatorNotTitle: "What does not determine Earnings",
    creatorNot1: "Credits you bought or were granted",
    creatorNot2: "AnimalDex Score",
    creatorNot3: "Capture XP or Capture Level",
    creatorNot4: "The Credit price of Gifts you sent or received",
    creatorNot5: "Imported or gallery photos treated as live wildlife",
    creatorNot6: "Low-quality captures that fail a quality threshold",
    creatorFaqTitle: "Straight answers",
    creatorFaqSchemaName: "AnimalDex Creator Rewards",
    creatorFaq1Question: "Is Creator Rewards paying right now?",
    creatorFaq1Answer: "No. The program is built, but it is currently paused and not open for payouts. Eligible contribution can still be built in the app.",
    creatorFaq2Question: "If I buy Credits and send Gifts, do I earn more cash?",
    creatorFaq2Answer: "No. Gift Credit prices never determine Creator Rewards. A future period may count limited genuine Gift events as one community-support signal — never the Credit amount spent.",
    creatorFaq3Question: "Does a high AnimalDex Score mean I get paid?",
    creatorFaq3Answer: "No. Score is public reputation. Creator Rewards, when a period is open, uses its own contribution review. Score is not redeemed for money.",
    creatorCtaTitle: "Start building your AnimalDex",
    creatorCtaBody: "The useful move now is the same move the program is designed to reward later: original live wildlife, photographed carefully, over time.",
    creatorCtaDownload: "Start building your AnimalDex",
    creatorCtaSupport: "Creator Rewards help",
    creatorLinkGenuine: "How AnimalDex rewards genuine wildlife contribution",
    creatorLinkCollection: "Build a digital species collection",
    creatorLinkCreditsVsEarnings: "Credits vs Earnings",

    // ---- /sponsor-a-challenge
    sponsorMetaTitle: earnProductPageMeta.sponsor.title,
    sponsorMetaDescription: earnProductPageMeta.sponsor.description,
    sponsorKicker: "Sponsored Challenges",
    sponsorTitle: "Sponsor a Challenge.",
    sponsorBreadcrumb: "Sponsor a Challenge",
    sponsorIntro: "Turn real-world wildlife discovery into a branded experience people can actually take part in. Businesses can sponsor free-to-join AnimalDex Challenges.",
    sponsorWhatTitle: "What an AnimalDex Challenge is",
    sponsorWhatBody: "In the app, a Sponsored Challenge is a time-boxed campaign. Collectors join at no cost, follow published rules, and complete an objective. Apple is not a sponsor of these Challenges.",
    sponsorWhatNot: "This is not the public website’s animal-versus-animal comparison pages, and it is not the app’s debates.",
    sponsorObjectivesTitle: "Possible objectives",
    sponsorObjective1Title: challengeObjectives[0].title,
    sponsorObjective1Detail: challengeObjectives[0].detail,
    sponsorObjective2Title: challengeObjectives[1].title,
    sponsorObjective2Detail: challengeObjectives[1].detail,
    sponsorObjective3Title: challengeObjectives[2].title,
    sponsorObjective3Detail: challengeObjectives[2].detail,
    sponsorRulesNote: "A campaign can also require live camera captures, block imports, set a minimum Grade, lock to a species type or setting, or bind to a venue and discovery radius.",
    sponsorWhoTitle: "Who is this for?",
    sponsorAudience1Title: sponsorAudiences[0].title,
    sponsorAudience1Detail: sponsorAudiences[0].detail,
    sponsorAudience2Title: sponsorAudiences[1].title,
    sponsorAudience2Detail: sponsorAudiences[1].detail,
    sponsorAudience3Title: sponsorAudiences[2].title,
    sponsorAudience3Detail: sponsorAudiences[2].detail,
    sponsorAudience4Title: sponsorAudiences[3].title,
    sponsorAudience4Detail: sponsorAudiences[3].detail,
    sponsorAudience5Title: sponsorAudiences[4].title,
    sponsorAudience5Detail: sponsorAudiences[4].detail,
    sponsorAudience6Title: sponsorAudiences[5].title,
    sponsorAudience6Detail: sponsorAudiences[5].detail,
    sponsorHowTitle: "How it works",
    sponsorStep1Title: "Tell us the goal",
    sponsorStep1Detail: "A zoo launch, an exhibition, a destination season, or a conservation week — what should people actually do?",
    sponsorStep2Title: "Define place, dates, and objective",
    sponsorStep2Detail: "Venue or radius, start and end, and whether the goal is unique animals, capture count, or active days.",
    sponsorStep3Title: "AnimalDex configures the Challenge",
    sponsorStep3Detail: "Rules, eligibility, and presentation are set with the team. You do not publish this yourself yet.",
    sponsorStep4Title: "Collectors participate free",
    sponsorStep4Detail: "They join in AnimalDex, capture under the rules, and can earn the achievement when they finish.",
    sponsorStep5Title: "Review what happened",
    sponsorStep5Detail: "We can discuss participation after the window. We do not claim a live sponsor analytics suite that is not in product.",
    sponsorFaqTitle: "Before you enquire",
    sponsorFaqSchemaName: "Sponsor an AnimalDex Challenge",
    sponsorFaq1Question: "Is this a sweepstake or prize draw?",
    sponsorFaq1Answer: "No. Collectors join free. There is no paid entry, no random winner, and no prize pool. Completion follows published objectives.",
    sponsorFaq2Question: "Can we launch a Challenge from a dashboard today?",
    sponsorFaq2Answer: "Not yet. There is no self-serve sponsor portal. AnimalDex configures the Challenge with you after an enquiry.",
    sponsorFaq3Question: "Do people win cash today?",
    sponsorFaq3Answer: "Achievement rewards are available today. Deterministic cash rewards may exist later. They are not live and should not be promised to visitors.",
    sponsorCtaTitle: "Talk to us about a Challenge",
    sponsorCtaBody: "Send the organisation name, campaign purpose, venue or region, dates, intended objective, and whether you want an achievement, a later cash conversation, or both. We reply from the same contact route used for partnerships.",
    sponsorCtaButton: "Sponsor a Challenge",
    sponsorCtaContact: "Other contact routes",
    sponsorLinkWhat: "What is a sponsored wildlife challenge?",
    sponsorLinkBusiness: "How Sponsored Challenges work for businesses",
    sponsorLinkSupport: "Support: how to sponsor",

    // ---- /branding
    brandingMetaTitle: "AnimalDex Logo, Brand Assets & Usage Guidelines",
    brandingMetaDescription: "Download the official AnimalDex logo system: horizontal and stacked lockups, brandmark, favicon, app icons and the full brand kit, with colors, typography and usage guidelines.",
    brandingOgAlt: "AnimalDex brand identity",
    brandingSchemaName: "AnimalDex Brand Guidelines",
    brandingSchemaDescription: "Official AnimalDex logo files, brand colors, typography, and usage guidance.",
    brandingSchemaCaption: "Official AnimalDex spiral paw logo",
    brandingEyebrow: "AnimalDex brand resources",
    brandingTitle: "Meet the mark behind the animal world.",
    brandingIntro: "Official AnimalDex logos, colors, typography, and practical guidance for presenting our brand clearly and consistently.",
    brandingDownloadKit: "Download the full brand kit (.zip)",
    brandingKitNote: "About 2 MB: every logo in SVG and PNG, the favicons, app icons, social images and the construction notes.",
    brandingDownloadPrimary: "Download primary logo",
    brandingAssetsEyebrow: "01 · Official assets",
    brandingAssetsTitle: "The AnimalDex logo system",
    brandingAssetsIntro: "One mark, four variations. Start with the primary lockup, then step down to the stacked lockup, the brandmark and the favicon as the space gets smaller. Every file is shown on its dark ground and downloads as SVG and PNG.",
    brandingVarPrimary: "Primary",
    brandingVarPrimaryTitle: "Horizontal lockup",
    brandingVarPrimaryNote: "The spiral-paw mark, then AnimalDex in Barlow Condensed ExtraBold: “Animal” in ink, “Dex” in lime. The mark is the capital height × 1.35, set 0.35 × the capital height from the word. Use it first, wherever there is room.",
    brandingVarSecondary: "Secondary",
    brandingVarSecondaryTitle: "Stacked lockup",
    brandingVarSecondaryNote: "The same mark and word, one above the other, for square and tall spaces: profile pictures, posters, slides and covers.",
    brandingVarBrandmark: "Brandmark",
    brandingVarBrandmarkTitle: "The mark alone",
    brandingVarBrandmarkNote: "For when the name is already on the page: stickers, badges, watermarks and small corners of a layout.",
    brandingVarFavicon: "Favicon",
    brandingVarFaviconTitle: "Simplified mark",
    brandingVarFaviconNote: "Fewer, bolder shapes with lime toes on a rounded Deep Forest tile, so it stays readable at 16 px in a browser tab. Use it for favicons and very small icons only.",
    brandingDownloadSvg: "SVG",
    brandingDownloadPng: "PNG",
    brandingDownloadIco: "ICO",
    brandingVersionsTitle: "Color versions",
    brandingVersionsNote: "Pick the version with the strongest contrast against your background. The mono versions are for one-color print, stamps and embossing. The transparent version has no background at all, for dark grounds.",
    brandingVersionDark: "Dark",
    brandingVersionForest: "Deep Forest",
    brandingVersionLight: "Light",
    brandingVersionLime: "Lime",
    brandingVersionMonoWhite: "Mono white",
    brandingVersionMonoBlack: "Mono black",
    brandingVersionTransparent: "Transparent",
    brandingKitCardTitle: "Need everything?",
    brandingKitCardBody: "All seven color versions of every logo, in one download.",
    brandingAppIconsTitle: "App icons",
    brandingAppIconsNote: "iOS icons are square 1024 px artwork: the system rounds the corners. On Android the foreground sits on the Deep Forest background, and the monochrome layer is used for themed icons.",
    brandingIconIosDark: "iOS · dark",
    brandingIconIosForest: "iOS · Deep Forest",
    brandingIconIosLime: "iOS · lime",
    brandingIconAndroidForeground: "Android · foreground",
    brandingIconAndroidMono: "Android · monochrome",
    brandingSocialTitle: "Social",
    brandingSocialNote: "A profile picture and a link-preview card, ready to upload.",
    brandingSocialAvatar: "Profile picture · 1080 × 1080",
    brandingSocialOg: "Link preview · 1200 × 630",
    brandingGeoEyebrow: "02 · Construction",
    brandingGeoTitle: "Built from 16 circles on the golden ratio",
    brandingGeoBody1: "Every circle in the mark has a radius that is a power of φ, the golden ratio, so each one is a fixed step larger or smaller than the next.",
    brandingGeoBody2: "Their centers sit on a golden lattice around the center dot, one 7.5° step at a time.",
    brandingGeoBody3: "The four toes are mirrored ellipses whose width is their height divided by √φ.",
    brandingGeoAlt: "Construction drawing of the AnimalDex mark: sixteen circles and four ellipses on a golden lattice",
    brandingRetiredLabel: "Retired",
    brandingRetiredNote: "The earlier gradient spiral paw and the chrome, bevelled AnimalDex wordmark are retired: please don’t use them in new work. The old logo addresses now serve the new mark, so existing links keep working.",
    brandingUsageEyebrow: "03 · Usage",
    brandingUsageTitle: "Give it room to breathe.",
    brandingUsageIntro: "Keep clear space around the mark equal to at least one outer paw pad. At small sizes, use the brandmark or the favicon rather than forcing the full lockup into limited space.",
    brandingDoTitle: "Do",
    brandingDo1: "Use the supplied artwork",
    brandingDo2: "Maintain the original proportions",
    brandingDo3: "Use a calm, high-contrast background",
    brandingDo4: "Keep the mark legible and unobstructed",
    brandingAvoidTitle: "Avoid",
    brandingAvoid1: "Stretching, skewing, or rotating",
    brandingAvoid2: "Recoloring individual parts",
    brandingAvoid3: "Adding shadows, outlines, or effects",
    brandingAvoid4: "Placing it over visually busy imagery",
    brandingColorEyebrow: "04 · Color",
    brandingColorTitle: "Wild, vivid, grounded.",
    brandingColorLime: "AnimalDex Lime",
    brandingColorGreen: "Primary Green",
    brandingColorForest: "Deep Forest",
    brandingColorBlack: "Near Black",
    brandingColorWhite: "White",
    brandingColorMuted: "Muted Text",
    brandingColorNote: "AnimalDex lime is the fill for primary buttons and accents. Use primary green for supporting states and maps, near black for canvas, and muted text for supporting copy. Pair foreground and background colors with sufficient contrast.",
    brandingTypeEyebrow: "05 · Typography",
    brandingTypeTitle: "Compact headlines. Clean reading.",
    brandingTypeDisplayLabel: "Barlow Condensed · Titles, hooks, subtitles",
    brandingTypeDisplayNote: "SemiBold, Bold, and ExtraBold. Compact, tall, and adventurous without becoming messy.",
    brandingTypeDisplaySample: "Talk to animals.",
    brandingTypeDisplaySubSample: "Every animal has a lesson.",
    brandingTypeBodyLabel: "Inter · Body and UI",
    brandingTypeBodyNote: "Medium and SemiBold. Clean, modern, and aligned with the AnimalDex app UI.",
    brandingTypeBodySample: "Inter keeps field guides, animal profiles, and product interfaces readable across screen sizes.",
    brandingTypeBodySubSample: "Buttons, navigation, and supporting copy stay in Inter so the condensed display type can do the work of the hook.",
    brandingHelpTitle: "Need a different format?",
    brandingHelpBody: "For press, partnerships, co-branding, or a format not provided here, contact us before recreating or modifying the logo.",
    brandingHelpButton: "Request brand assets"
};

export type PageEarnWords = {[K in keyof typeof PAGE_EARN_WORDS_EN]: string};

export function pageEarnWords(raw: unknown): PageEarnWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_EARN_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageEarnWords;
}

/** `{name}` placeholders filled from `values`; an unknown name stays as written. */
export function fillEarnWords(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/** The five Wildlife Guide steps, in order (`data/earn-economy` `guideEarnSteps`). */
export function earnGuideSteps(words: PageEarnWords) {
    return [
        {title: words.guideStep1Title, detail: words.guideStep1Detail},
        {title: words.guideStep2Title, detail: words.guideStep2Detail},
        {title: words.guideStep3Title, detail: words.guideStep3Detail},
        {title: words.guideStep4Title, detail: words.guideStep4Detail},
        {title: words.guideStep5Title, detail: words.guideStep5Detail}
    ];
}

/** The three Challenge objectives, with their data ids as list keys (`challengeObjectives`). */
export function earnChallengeObjectives(words: PageEarnWords) {
    return [
        {id: challengeObjectives[0].id, title: words.sponsorObjective1Title, detail: words.sponsorObjective1Detail},
        {id: challengeObjectives[1].id, title: words.sponsorObjective2Title, detail: words.sponsorObjective2Detail},
        {id: challengeObjectives[2].id, title: words.sponsorObjective3Title, detail: words.sponsorObjective3Detail}
    ];
}

/** The six sponsor audiences (`sponsorAudiences`). */
export function earnSponsorAudiences(words: PageEarnWords) {
    return [
        {title: words.sponsorAudience1Title, detail: words.sponsorAudience1Detail},
        {title: words.sponsorAudience2Title, detail: words.sponsorAudience2Detail},
        {title: words.sponsorAudience3Title, detail: words.sponsorAudience3Detail},
        {title: words.sponsorAudience4Title, detail: words.sponsorAudience4Detail},
        {title: words.sponsorAudience5Title, detail: words.sponsorAudience5Detail},
        {title: words.sponsorAudience6Title, detail: words.sponsorAudience6Detail}
    ];
}

/** The Creator Rewards signals, in order. */
export function earnCreatorSignals(words: PageEarnWords) {
    return [
        {title: words.creatorSignal1Title, body: words.creatorSignal1Body},
        {title: words.creatorSignal2Title, body: words.creatorSignal2Body},
        {title: words.creatorSignal3Title, body: words.creatorSignal3Body},
        {title: words.creatorSignal4Title, body: words.creatorSignal4Body},
        {title: words.creatorSignal5Title, body: words.creatorSignal5Body}
    ];
}

/** The Sponsor a Challenge steps, in order. */
export function earnSponsorSteps(words: PageEarnWords) {
    return [
        {title: words.sponsorStep1Title, detail: words.sponsorStep1Detail},
        {title: words.sponsorStep2Title, detail: words.sponsorStep2Detail},
        {title: words.sponsorStep3Title, detail: words.sponsorStep3Detail},
        {title: words.sponsorStep4Title, detail: words.sponsorStep4Detail},
        {title: words.sponsorStep5Title, detail: words.sponsorStep5Detail}
    ];
}
