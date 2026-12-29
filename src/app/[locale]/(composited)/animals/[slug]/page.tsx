import {Metadata} from "next";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {notFound, permanentRedirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import AnimalDexNumberBadge from "@/app/[locale]/(composited)/animals/animaldex-number-badge";
import LegendaryEarthBeastBadge from "@/app/[locale]/(composited)/animals/legendary-earth-beast-badge";
import {nativeRangeFacts} from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-card";
import SpeciesArkSection, {loadSpeciesArk} from "@/app/[locale]/(composited)/animals/[slug]/species-ark-section";
import SpeciesGroupMembers from "@/app/[locale]/(composited)/animals/[slug]/species-group-members";
import {
    AnimalStatsPanel,
    AnimalStoryCard,
    AppDownloadLink,
    AskSubjectBridge,
    IdentityKindChip,
    Image,
    IntentCtaCard,
    NativeRangeMapView,
    RelatedSpeciesSection,
    SpeciesAnimalPowerGuide,
    SpeciesAskAnimalDex,
    SpeciesAtAGlanceCard,
    SpeciesCardRow,
    SpeciesCompareCards,
    SpeciesDetailTabs,
    SpeciesEncyclopediaAnalytics,
    SpeciesEncyclopediaNav,
    SpeciesPlaces,
    SpeciesPlayPower,
    SpeciesPowerOwnership,
    SpeciesQuickFacts,
    SpeciesRankingsSection,
    SpeciesStatMeters,
    SpeciesStoryMediaSection,
    SpeciesTalkOnArrival,
    SpeciesUnderstandGuide,
    StoryPlayer,
    StoryVideo,
    SystemDynamicsSection
} from "@/app/[locale]/(composited)/animals/[slug]/species-client-parts";
import type {GuideBlock, UnderstandGuideSection} from "@/app/[locale]/(composited)/animals/[slug]/species-understand-guide";
import {getLocationsFeaturingSpecies} from "@/data/species-ask-grounding";
import {placeAnimalsSource} from "@/data/place-animals";
import {buildSpeciesAskSuggestions, SPECIES_ASK_DAILY_LIMITS, type SpeciesAskGrounding} from "@/lib/species-ask";
import {buildSpeciesAtAGlance} from "@/lib/species-field-guide";
import {habitatInSentence, habitatLead} from "@/lib/species-habitat-lead";
import {isSpeciesPageIndexable} from "@/lib/species-indexability";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {INSTAGRAM_IMPORT_PATH} from "@/lib/instagram-import";
import {comparisonPairHref} from "@/data/species-comparisons";
import {speciesOwnershipWords, trialWords} from "@/lib/companion-bond";
import {getCompanionWords} from "@/loaders/companion-words";
import {getBlogPostsForSpecies} from "@/data/blog";
import {getChallengesForSpecies} from "@/data/challenges";
import {getRankingTierListTitle, getRankingsForSpecies} from "@/data/rankings";
import {getSpeciesDietContent} from "@/data/species-diet";
import {getSpeciesPageData} from "@/data/database-species-pages";
import {getPublicSpeciesSightings, getPublicWildlifeGuides, type SpeciesSightings} from "@/data/virtual-wildlife-guides";
import {formatGuidePrice, guidePath} from "@/lib/virtual-wildlife-guides";
import {ogContentImage} from "@/lib/og/og-image";
import {getSpeciesArtworkDirectUrl, getSpeciesPictureName, speciesPictureSrc} from "@/data/species-artwork-index";
import {speciesImageUrl} from "@/lib/species-image-path";
import {getSpeciesImageAltText} from "@/data/species-images";
import {getMiniSystemsBySpeciesSlug} from "@/data/species-mini-systems";
import {getSpeciesSpottingContent} from "@/data/species-spotting";
import {resolveLocalSpeciesStats} from "@/data/species-stats";
import {getRelatedSpecies, getSpeciesBySlug, rarityLabel, speciesEntries} from "@/data/species";
import type {SpeciesEntry} from "@/data/species";
import {getQualityPageNeighbours, resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import {buildAnimalDreamReading, isKeptAnimal} from "@/lib/animal-dream-reading";
import {buildAnimalMeaningSections} from "@/lib/animal-meaning-sections";
import {getSystemsIntelligenceBySpeciesSlug} from "@/data/species-systems-intelligence";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {qualityPageSlug} from "@/lib/quality-pages";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {createEmptyPublicSpeciesGrowthContext} from "@/data/species-growth";
import {getSpeciesDescriptorBySlug} from "@/data/species-descriptors";
import {getSpeciesSubtitleStoryBySlug} from "@/data/species-subtitle-stories";
import {getLegendaryEarthBeastSubtitle} from "@/data/legendary-earth-beasts-species";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {
    getLegendaryEarthBeast,
    getRelatedLegendaryEarthBeasts,
    LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH
} from "@/data/legendary-earth-beasts";
import {getLegendaryCatalogSeedByBeastSlug} from "@/data/legendary-earth-beasts-catalog-seed";
import {getLegendaryCaptureRequirementMessage} from "@/lib/legendary-earth-beast-capture";
import {getScopedTranslator} from "@/loaders/translation";
import {getPublishedEnglishAnimalStaticParams, getSnapshotSpeciesBySlug} from "@/lib/published-seo-page-data";
import {getAbsoluteUrl, getLocalePath} from "@/lib/site";
import {jsonLdHtml, ogCardImageUrl} from "@/lib/seo/structured-data";
import {speciesGbifUrl} from "@/lib/seo/species-gbif";
import {isOneSpeciesPage} from "@/lib/seo/species-gbif-match";
import {buildSpeciesGraph} from "@/lib/seo/species-graph";
import {buildSpeciesFaq} from "@/lib/species-faq";
import {speciesDescription} from "@/lib/species-name-lead";
import {animalInSentence, cardLine, entryForSpotting, habitatAndRange, ownRarityReason, titleAsSentence, withArticle, writtenText} from "@/lib/species-page-text";
import {packPlaces} from "@/lib/species-places";
import {getOtherPlaceGuides, getSpeciesPlaces} from "@/lib/species-places-server";
import {fillPlacesWords, speciesPlacesWords} from "@/lib/species-places-words";
import {buildSpeciesTextLinks, createSpeciesLinkMatcher, markSpeciesLinks, markSpeciesListItem} from "@/lib/species-text-links";
import {speciesContentModifiedAt} from "@/lib/static-species-overlay";
import {STORY_MEDIA_REVALIDATE_SECONDS, getSpeciesStoryMedia} from "@/lib/species-story-media";
import {buildSpeciesVideoSchemas, collectSpeciesVideoUrls} from "@/lib/species-video-schema";
import {fetchAnimalPowerIconIndex, resolveAnimalPowerIcon} from "@/lib/animal-power-icons-server";
import {getStaticSpeciesGroupMembers} from "@/lib/static-species-profiles";
import {isBreedSpeciesEntry, speciesDisplayCategory} from "@/lib/species-breed";

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    return getPublishedEnglishAnimalStaticParams();
}

type SpeciesPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

/**
 * "Gray Wolf: Facts, Meaning & Symbolism" (≤ 60 chars), shorter when the name is long.
 * Searches name the animal ("xeme", "tenkile", "bobcat") far more than its meaning,
 * so the facts come first and the meaning stays (Oct 2026: the meaning-only titles
 * drew impressions at position ~7 but almost no clicks).
 */
function buildSpeciesTitle(name: string) {
    for (const title of [`${name}: Facts, Meaning & Symbolism`, `${name}: Facts & Meaning`]) {
        if (title.length <= 60) return title;
    }
    return name;
}

/** Every animal the page's texts can link to, by name and plural. Built once: there are thousands. */
const SPECIES_TEXT_LINKS = buildSpeciesTextLinks([
    ...speciesEntries.map((item) => ({text: item.name, slug: item.slug})),
    {text: "Alligator", slug: "american-alligator"}
]);

/** The page's title and description: for search results, and for the page's own structured data. */
function speciesPageMeta(entry: SpeciesEntry) {
    // People search the animal itself first, then its meaning; the page answers
    // both and lets them talk to it. /animal-powers owns "what can we learn".
    const lesson = resolveSpeciesBehaviorProfileForPage(entry.slug);
    return {
        title: buildSpeciesTitle(entry.name),
        description: speciesDescription(entry, lesson?.principle ?? null)
    };
}

export async function generateMetadata({params}: SpeciesPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const entry = await getSpeciesPageData(slug);

    if (!entry) {
        return {};
    }

    const {title, description} = speciesPageMeta(entry);
    const metadata = buildContentMetadata({
        locale,
        pathname: `/animals/${originalAnimalSlug(entry.slug)}`,
        title,
        description,
        keywords: Array.from(new Set([
            ...entry.searchIntents,
            entry.name,
            entry.analysis.scientificName,
            ...["meaning", "symbolism", "lesson"].map((topic) => `${entry.name.toLowerCase()} ${topic}`)
        ])),
        featuredImage: ogContentImage(getSpeciesImageAltText(entry, "metadata"), "species", entry.slug),
        publishedAt: entry.publishedAt,
        updatedAt: entry.updatedAt,
        tags: entry.searchIntents
    });

    const indexable = isSpeciesPageIndexable(entry, slug);

    // Surface the story videos to social scrapers (og:video). The underlying
    // fetch is deduped with the page body's own getSpeciesStoryMedia call.
    const videoUrls = indexable ? collectSpeciesVideoUrls(await getSpeciesStoryMedia(entry.slug, locale)) : [];
    const withVideo = videoUrls.length > 0
        ? {...metadata, openGraph: {...metadata.openGraph, videos: videoUrls.map((url) => ({url}))}}
        : metadata;

    return indexable ? withVideo : {...metadata, robots: {index: false, follow: true}};
}

export default async function SpeciesPage({params}: SpeciesPageProps) {
    const {locale, slug} = params;
    const t = await getScopedTranslator(locale, "animals");
    const rankingsT = await getScopedTranslator(locale, "rankings");
    // The Play tab's Power line, its Trials and "Talk to it", in the reader's language.
    const companionWords = await getCompanionWords(locale);
    const entry = await getSpeciesPageData(slug);

    if (!entry) {
        notFound();
    }

    if (entry.slug !== slug.trim().toLowerCase()) {
        permanentRedirect(getLocalePath(locale, `/animals/${entry.slug}`));
    }

    // Daily ISR: these fetches' revalidate lowers the route's `revalidate = false`.
    // The Power icons share the story media's window, so they add no extra rebuilds.
    const [storyMedia, powerIconIndex, sightings, speciesGuides, heroArtSrc, speciesArk] = await Promise.all([
        getSpeciesStoryMedia(entry.slug, locale),
        fetchAnimalPowerIconIndex({revalidate: STORY_MEDIA_REVALIDATE_SECONDS}),
        // Where explorers saw it, and the guides that cover it: both daily, like the page.
        entry.speciesProfileId ? getPublicSpeciesSightings(entry.speciesProfileId) : Promise.resolve(null),
        entry.speciesProfileId
            ? getPublicWildlifeGuides({speciesProfileId: entry.speciesProfileId, limit: 3, revalidate: 86400})
            : Promise.resolve([]),
        // The hero's species art as the storage file itself (the committed
        // snapshot during the static build), so it skips the artwork route's 307.
        getSpeciesArtworkDirectUrl(entry.slug),
        // "In the Ark" (Part 4d): daily, like the page; null hides the section.
        loadSpeciesArk({slug: entry.slug, speciesProfileId: entry.speciesProfileId ?? null}).catch(() => null)
    ]);
    const sightingPlaces = describeSightingPlaces(sightings, locale);
    const legendaryBeast = getLegendaryEarthBeast(entry.slug);
    // "the lion", as a sentence says it; a named rock keeps its name.
    const animal = legendaryBeast ? entry.name : animalInSentence(entry.name);
    const theAnimal = legendaryBeast ? animal : `the ${animal}`;
    const anAnimal = legendaryBeast ? animal : withArticle(animal);
    const legendaryCatalogSeed = legendaryBeast ? getLegendaryCatalogSeedByBeastSlug(legendaryBeast.slug) : null;
    const legendaryCaptureNote = legendaryBeast ? getLegendaryCaptureRequirementMessage(legendaryBeast.slug) : null;
    const relatedBlogPosts = getBlogPostsForSpecies(entry.slug, 3);
    const relatedChallenges = getChallengesForSpecies(entry.slug, 4);
    const featuredRankings = getRankingsForSpecies(entry.slug, 3);
    // Local profile, else the catalog lesson snapshot: DB-only species get
    // their principle (and the dream reading built from it) too.
    const principleProfile = resolveSpeciesBehaviorProfileForPage(entry.slug);
    // Matched to the Power name this page shows (the snapshot can lag a rename),
    // then to the species.
    const powerIconSvg = resolveAnimalPowerIcon(powerIconIndex, {
        principleName: principleProfile?.principle,
        speciesProfileId: entry.speciesProfileId
    });
    const systemsEntry = getSystemsIntelligenceBySpeciesSlug(entry.slug);
    const expressionInText = titleAsSentence(principleProfile?.principleExpression ?? "");
    const meaningSections = principleProfile ? buildAnimalMeaningSections({
        animal,
        principle: principleProfile.principle,
        principleExpression: expressionInText,
        coreLesson: principleProfile.coreLesson,
        motto: principleProfile.motto,
        biologicalBasis: principleProfile.biologicalBasis,
        applicationExample: principleProfile.applicationExample,
        bestFor: principleProfile.bestFor,
        systems: systemsEntry ?? null
    }) : null;
    // Nobody meets a rock formation in a dream "in the wild".
    const dreamReading = principleProfile && !legendaryBeast ? buildAnimalDreamReading({
        slug: entry.slug,
        name: entry.name,
        principle: principleProfile.principle,
        principleExpression: expressionInText,
        coreLesson: principleProfile.coreLesson,
        motto: principleProfile.motto,
        bestFor: principleProfile.bestFor,
        domesticated: isKeptAnimal(entry)
    }) : null;
    // Catalog lessons name qualities that have no /qualities page: the first of the animal's that has one.
    const primaryQuality = principleProfile?.bestFor.find((name) => qualityPageSlug(name)) ?? null;
    const primaryQualitySlug = primaryQuality ? qualityPageSlug(primaryQuality) : null;
    const relatedSlugs = Array.from(new Set(
        legendaryBeast
            ? getRelatedLegendaryEarthBeasts(entry.slug, 3).map((beast) => beast.slug)
            : getRelatedSpecies(entry.slug, 3).map((item) => item.slug)
    )).filter((relatedSlug) => relatedSlug !== entry.slug).slice(0, 3);
    const related = relatedSlugs
        .map((relatedSlug) => getSpeciesBySlug(relatedSlug))
        .filter((item): item is SpeciesEntry => Boolean(item));
    // Animals of the quality's own page, minus the ones the section above already
    // showed; the catalog's animals too, which few other pages lead to.
    const relatedPowerSpecies = (primaryQualitySlug ? getQualityPageNeighbours(primaryQualitySlug, entry.slug) : [])
        .filter((powerSlug) => isPublishedAnimalSlug(powerSlug) && !relatedSlugs.includes(powerSlug))
        .slice(0, 3)
        .map((powerSlug) => getSpeciesBySlug(powerSlug) ?? getSnapshotSpeciesBySlug(powerSlug))
        .filter((item): item is SpeciesEntry => Boolean(item));
    const dietContent = getSpeciesDietContent(entry);
    const databaseFieldGuide = entry.databaseSource?.fieldGuide;
    const dietSummary = databaseFieldGuide?.dietSummary ?? dietContent.summary;
    // Without the catalogue's "habitat data is maintained in the live field guide" lines, which say nothing.
    const {habitat, range: nativeRange} = habitatAndRange(entry.analysis);
    const spottingContent = getSpeciesSpottingContent(entryForSpotting(entry));
    // Where it has been recorded (open sighting records), and places whose guide shows it without a record: zoos above all.
    const recordedPlaces = getSpeciesPlaces(entry.slug);
    const otherPlaceGuides = getOtherPlaceGuides(entry.slug);
    const gbifUrl = speciesGbifUrl(entry.slug);
    const subtitleStory = getLegendaryEarthBeastSubtitle(entry.slug)?.subtitleStory
        ?? getSpeciesSubtitleStoryBySlug(entry.slug)
        ?? getSpeciesDescriptorBySlug(entry.slug)
        ?? null;
    const miniSystemsSummary = getMiniSystemsBySpeciesSlug(entry.slug);
    const statsResult = resolveLocalSpeciesStats(entry);
    const stats = statsResult.stats;
    // Nobody is signed in on this page: the reader's own progress comes from the app, never from the server.
    const growthContext = createEmptyPublicSpeciesGrowthContext();
    const resolvedRarityScore = stats ? stats.rarity : entry.analysis.rarityScore;
    const resolvedRarityLabel = rarityLabel(resolvedRarityScore);
    const isBreed = isBreedSpeciesEntry(entry);
    const identityKind = entry.databaseSource?.identityKind ?? null;
    const displayCategory = speciesDisplayCategory(entry);
    const animalDexNumber = getAnimalDexNumberFromEntry(entry);
    const compareWithLinks = Array.from(
        new Map(
            relatedChallenges.map((challenge) => {
                const otherSlug = challenge.animalASlug === entry.slug ? challenge.animalBSlug : challenge.animalASlug;
                const otherSpecies = getSpeciesBySlug(otherSlug);

                if (!otherSpecies) {
                    return null;
                }

                return [otherSlug, {
                    challengeSlug: challenge.slug,
                    otherSlug,
                    otherName: otherSpecies.name
                }] as const;
            }).filter((item): item is readonly [string, {challengeSlug: string; otherSlug: string; otherName: string}] => Boolean(item))
        ).values()
    ).slice(0, 4);
    // Built-in matchups first; otherwise related animals, linked to their static
    // comparison when one exists, else to the on-demand /compare route.
    const compareCards = compareWithLinks.length > 0
        ? compareWithLinks.slice(0, 3).map((item) => ({href: `/comparisons/${item.challengeSlug}`, published: true, slug: item.otherSlug, name: item.otherName}))
        : related.slice(0, 3).map((item) => ({...comparisonPairHref(entry.slug, item.slug), slug: item.slug, name: item.name}));
    // A group page with no indexed group profile (octopus, fox…) lists the
    // indexed species it covers in the Play tab, each with its own Trial.
    const groupMembers = entry.speciesProfileId ? [] : getStaticSpeciesGroupMembers(entry.slug);
    const storyText = subtitleStory ?? ([entry.analysis.summary, miniSystemsSummary].filter(Boolean).join(" ") || null);
    const linkMatcher = createSpeciesLinkMatcher(SPECIES_TEXT_LINKS, entry.slug);
    /** A text with the other animals it names marked as links. */
    const linked = (text: string) => markSpeciesLinks(text, linkMatcher);
    const habitatShort = habitat && habitatLead(habitat);
    // An Earth Beast's is the name of its rock.
    const habitatWords = habitatShort && (legendaryBeast ? habitatShort : habitatInSentence(habitatShort));
    const heroImageAlt = getSpeciesImageAltText(entry, "thumbnail");

    // The structured data: one graph of the page, the animal, its picture and the questions the page answers.
    const pagePath = `/animals/${originalAnimalSlug(entry.slug)}`;
    // The animal's drawing from animaldex.app (/img/species, no robots header), when there is one of it.
    const pictureName = getSpeciesPictureName(entry.slug);
    const pictureUrl = pictureName && speciesImageUrl(pictureName);
    const structuredData = buildSpeciesGraph({
        locale,
        path: pagePath,
        name: entry.name,
        // A breed carries its species' scientific name, which is not a name of the breed.
        scientificName: isBreed || legendaryBeast ? null : entry.analysis.scientificName,
        subject: legendaryBeast ? "place" : isOneSpeciesPage({scientificName: entry.analysis.scientificName, kind: identityKind, breed: isBreed}) ? "species" : "other",
        address: legendaryCatalogSeed?.captureSite ?? legendaryBeast?.captureSite,
        gbifUrl,
        ...speciesPageMeta(entry),
        headline: entry.heroTitle,
        summary: writtenText(entry.analysis.summary),
        // The share card: robots.txt allows /api/og/, while the artwork route
        // (/api/species-artwork, a redirect) sits under the disallowed /api/.
        image: [ogCardImageUrl("species", entry.slug), ...(pictureUrl ? [pictureUrl] : [])],
        imageCaption: heroImageAlt,
        publishedAt: entry.publishedAt,
        // The field guide's own date, or the catalogue snapshot it was last refreshed from when that is later.
        modifiedAt: speciesContentModifiedAt(entry),
        sections: principleProfile ? ["Animal Principle", "Animal Symbolism & Meaning", "Field Guide"] : ["Field Guide"],
        keywords: principleProfile ? ["meaning", "symbolism", "lesson", "behavior meaning"].map((topic) => `${entry.name} ${topic}`) : [],
        faq: buildSpeciesFaq({
            animal,
            words: speciesPlacesWords(locale),
            places: recordedPlaces,
            // A rock does not eat, and its "habitat" is the ground it stands on.
            facts: legendaryBeast ? null : {
                habitat,
                range: nativeRange,
                // Only the field guide's own words: the page's fallback is a guess from the animal's category.
                diet: databaseFieldGuide?.dietSummary,
                lifespan: databaseFieldGuide?.lifespanEstimate
            },
            meaning: meaningSections?.faq ?? [],
            dream: dreamReading ? {question: dreamReading.question, answer: `${dreamReading.answer} ${dreamReading.goodOrBad}`} : null
        }),
        // One VideoObject per story video (narrated story, hook loop, Trial scenes),
        // each with a unique `#anchor` @id so Google can index them individually.
        videos: buildSpeciesVideoSchemas(storyMedia, {
            pageUrl: getAbsoluteUrl(locale, pagePath),
            speciesName: entry.name,
            speciesSummary: entry.analysis.summary,
            fallbackUploadDate: entry.publishedAt
        })
    });

    const askGrounding: SpeciesAskGrounding = {
        slug: entry.slug,
        name: entry.name,
        scientificName: entry.analysis.scientificName,
        category: displayCategory,
        summary: entry.analysis.summary,
        identification: entry.analysis.identification,
        habitat: entry.analysis.habitat,
        nativeRange: entry.analysis.nativeRange,
        diet: dietSummary,
        predators: databaseFieldGuide?.predatorsSummary ?? null,
        sleepPattern: databaseFieldGuide?.sleepPattern ?? null,
        lifespan: databaseFieldGuide?.lifespanEstimate ?? null,
        reproduction: databaseFieldGuide?.femaleOffspringNotes ?? null,
        sexDifference: databaseFieldGuide?.sexDifferenceNotes ?? null,
        interestingFacts: entry.premiumDetails.whyInteresting,
        behaviorTraits: entry.premiumDetails.behaviorTraits,
        spottingTips: spottingContent.tips,
        principleName: principleProfile?.principle ?? null,
        principleExpression: principleProfile?.principleExpression ?? null,
        coreLesson: principleProfile?.coreLesson ?? null,
        corePattern: null,
        biologicalBasis: principleProfile?.biologicalBasis ?? null,
        shortMotto: principleProfile?.motto ?? null,
        relatedSpecies: (compareWithLinks.length > 0
            ? compareWithLinks.map((item) => ({slug: item.otherSlug, name: item.otherName}))
            : related.slice(0, 4).map((item) => ({slug: item.slug, name: item.name}))
        ),
        relatedLocations: getLocationsFeaturingSpecies(entry.slug)
    };
    const askSuggestions = buildSpeciesAskSuggestions(askGrounding);
    const encyclopediaNav = [
        ...(principleProfile ? [{id: "animal-power", label: t("animalPowerLabel")}] : []),
        {id: "understand", label: t("understandNav")},
        {id: "ask", label: t("askNav")},
        {id: "compare", label: t("compareNav")},
        {id: "where", label: t("whereNav")}
    ];

    const rangeFacts = nativeRangeFacts(entry);
    const rangeMapLabels = {
        title: t("nativeRangeCardTitle"),
        description: t("nativeRangeCardDescription"),
        missingAssets: t("nativeRangeMissingAssets")
    };
    const paragraphs = (...texts: (string | null | undefined)[]): GuideBlock[] => texts.flatMap((text) => (text ? [{p: linked(text)}] : []));
    // Not `list`: animal-meaning-sections.ts has a function of that name, and the build merges its code into this page without
    // renaming either, so it called this one.
    const bulletBlocks = (items: string[], title?: string): GuideBlock[] => (items.length > 0 ? [{list: items.map(linked), title}] : []);
    // What people ask about an animal's life. A rock formation neither lives nor eats.
    const plainQuestion = (kind: "live" | "eat" | "age") => (
        legendaryBeast ? undefined : fillPlacesWords(speciesPlacesWords(locale).faq[kind], {animal})
    );
    const understandSections = ([
        {
            id: "overview",
            navLabel: t("understandOverview"),
            title: t("fieldGuideIntroductionTitle", {animal: theAnimal}),
            whyQuestion: `Why is ${theAnimal} built this way?`,
            blocks: [
                ...paragraphs(entry.analysis.summary),
                ...bulletBlocks(entry.analysis.identification, t("identifyTitle", {animal: anAnimal})),
                ...bulletBlocks(entry.premiumDetails.whyInteresting, t("interestingTitle", {animal: theAnimal}))
            ]
        },
        // Previously this rendered `analysis.identification` — the same array the
        // overview already shows under "How to identify", so the page repeated itself
        // verbatim. The canonical stats are the distinct thing this section can say,
        // and they are present for every catalogued species.
        {
            id: "abilities",
            navLabel: t("understandAbilities"),
            title: t("understandAbilitiesTitle", {animal: entry.name}),
            whyQuestion: `What biological abilities make ${theAnimal} successful?`,
            blocks: stats ? [{node: <SpeciesStatMeters stats={stats} />}] : []
        },
        {
            id: "behavior",
            navLabel: t("understandBehavior"),
            title: t("fieldGuideBehaviorTitle", {animal: theAnimal}),
            whyQuestion: `Why does ${theAnimal} behave this way?`,
            blocks: [...bulletBlocks(entry.premiumDetails.behaviorTraits), ...paragraphs(databaseFieldGuide?.sleepPattern)]
        },
        {
            id: "habitat",
            navLabel: t("understandHabitat"),
            title: habitatWords ? t("fieldGuideEnvironmentTitle", {habitat: habitatWords}) : t("understandHabitat"),
            question: plainQuestion("live"),
            whyQuestion: habitatWords ? `Why does ${theAnimal} live in ${habitatWords}?` : `Where does ${theAnimal} live, and why there?`,
            blocks: [
                ...(habitat ? [{label: t("habitatLabel"), p: linked(habitat)}] : []),
                ...(nativeRange ? [{label: t("nativeRangeLabel"), p: linked(nativeRange)}] : []),
                ...(rangeFacts ? [{node: <NativeRangeMapView facts={rangeFacts} labels={rangeMapLabels} />}] : [])
            ]
        },
        {
            id: "diet",
            navLabel: t("understandDiet"),
            title: t("fieldGuideDietTitle"),
            question: plainQuestion("eat"),
            whyQuestion: `Why does ${theAnimal} eat this way?`,
            blocks: [
                ...paragraphs(dietSummary),
                ...(databaseFieldGuide?.dietSummary ? [] : [...bulletBlocks(dietContent.foods), {p: linked(dietContent.note), quiet: true}])
            ]
        },
        {
            id: "life-cycle",
            navLabel: t("understandLifeCycle"),
            title: t("understandLifeCycleTitle"),
            question: writtenText(databaseFieldGuide?.lifespanEstimate) ? plainQuestion("age") : undefined,
            whyQuestion: `Why does ${theAnimal} live this life cycle?`,
            blocks: paragraphs(databaseFieldGuide?.sleepPattern, databaseFieldGuide?.lifespanEstimate)
        },
        {
            id: "reproduction",
            navLabel: t("understandReproduction"),
            title: t("understandReproductionTitle", {animal: entry.name}),
            whyQuestion: `Why does ${theAnimal} reproduce this way?`,
            blocks: paragraphs(databaseFieldGuide?.femaleOffspringNotes, databaseFieldGuide?.sexDifferenceNotes)
        },
        {
            id: "predators",
            navLabel: t("understandPredators"),
            title: t("understandPredatorsTitle"),
            whyQuestion: `Why do these predators and threats matter for ${theAnimal}?`,
            blocks: paragraphs(databaseFieldGuide?.predatorsSummary)
        },
        {
            id: "lookalikes",
            navLabel: t("understandLookalikes"),
            title: t("fieldGuideLookalikesTitle"),
            whyQuestion: `Why do these lookalikes matter for identifying ${theAnimal}?`,
            blocks: entry.premiumDetails.lookalikes.length > 0
                ? [{list: entry.premiumDetails.lookalikes.map((item) => markSpeciesListItem(item, entry.slug, SPECIES_TEXT_LINKS, linkMatcher))}]
                : []
        },
        {
            id: "conservation",
            navLabel: t("understandConservation"),
            title: t("understandConservationTitle"),
            whyQuestion: `What conservation pressure shapes ${theAnimal}?`,
            blocks: [
                {label: t("rarityLabel"), p: `${resolvedRarityLabel} · ${resolvedRarityScore}/100. ${linked(ownRarityReason(entry.analysis.rarityReason) ?? "")}`.trim()},
                ...bulletBlocks(entry.premiumDetails.respectfulSpotting)
            ]
        }
    ] satisfies UnderstandGuideSection[]).filter((section) => section.blocks.length > 0);

    // The hero shows the animal itself, in its full-colour species art (WEB-6),
    // not a locked silhouette. Under a story video it is the video's fallback.
    const heroArt = (
        <div className="relative mx-auto flex aspect-square w-full max-w-[13rem] items-center justify-center overflow-hidden rounded-[2rem] border border-primary-400/15 bg-[radial-gradient(circle_at_50%_42%,rgba(167,244,50,0.16),transparent_62%)] sm:max-w-xs lg:max-w-sm light:border-line-200 light:bg-[radial-gradient(circle_at_50%_42%,rgba(63,122,10,0.12),transparent_62%)]">
            {/* Through the image optimizer when the storage file is known: a small,
                same-origin WebP is the page's LCP image on a phone. */}
            <Image
                src={heroArtSrc}
                alt={heroImageAlt}
                fill
                unoptimized={!heroArtSrc.startsWith("http")}
                priority
                sizes="(min-width: 1024px) 24rem, (min-width: 640px) 20rem, 13rem"
                className="object-contain p-[10%] drop-shadow-[0_18px_40px_rgba(0,0,0,0.35)]"
            />
        </div>
    );

    // Capturing your own comes after the Power (WEB-6): what the app adds.
    const captureYourOwn = (
        <section aria-labelledby="capture-your-own" className="flex flex-col items-start gap-5 border-y border-line-200 py-8 md:flex-row md:items-center md:justify-between md:gap-10">
            <div className="flex items-center gap-5">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-primary-400/20 bg-primary-400/[0.06]">
                    <Image src={heroArtSrc} alt="" aria-hidden="true" fill unoptimized={!heroArtSrc.startsWith("http")} sizes="80px" className="object-contain p-2" />
                </div>
                <div className="flex max-w-2xl flex-col gap-1.5">
                    <h2 id="capture-your-own" className="font-display text-2xl font-bold text-white md:text-3xl">{t("unlockCardTitle", {animal: entry.name})}</h2>
                    <p className="text-base leading-7 text-ink-200">{t("unlockCardDescription", {animal: entry.name})}</p>
                </div>
            </div>
            <AppDownloadLink placement="species_card" className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full border border-primary-400/40 px-6 font-bold text-primary-100 transition-colors hover:border-primary-300 hover:text-white">
                {t("getAnimalDex")}
            </AppDownloadLink>
        </section>
    );

    return (
        <article className="mx-auto flex w-full max-w-[88rem] flex-col gap-16 px-4 py-6 md:gap-24 md:px-8 md:py-10">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(structuredData)}} />

            <div className="flex flex-col gap-4 md:gap-5">
                <Link
                    href="/animals"
                    className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary-200 transition-colors hover:text-primary-100"
                >
                    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M12.5 4.5 7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M7.5 10H16" strokeLinecap="round" />
                    </svg>
                    {t("back")}
                </Link>

                <section className="relative overflow-hidden border border-amber-200/15 light:border-line-200 light:bg-none light:bg-surface-900 bg-[radial-gradient(circle_at_15%_10%,rgba(180,139,72,0.16),transparent_34%),linear-gradient(135deg,rgba(26,34,28,0.96),rgba(12,17,14,0.98))] p-5 md:p-10 lg:p-12">
                <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
                    <div className="order-2 flex flex-col items-start gap-6 lg:order-1">
                        <div className="flex flex-wrap gap-2">
                            {animalDexNumber ? <AnimalDexNumberBadge number={animalDexNumber} /> : null}
                            {legendaryBeast ? <LegendaryEarthBeastBadge compact /> : null}
                            <IdentityKindChip identityKind={identityKind} animalName={entry.name} />
                            <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1.5 text-sm font-semibold text-amber-100">
                                {resolvedRarityLabel}
                            </span>
                            {isBreed && identityKind?.toLowerCase() !== "breed" && identityKind?.toLowerCase() !== "variant" ? (
                                <span className="rounded-full border border-violet-300/25 bg-violet-300/10 px-3 py-1.5 text-sm font-semibold text-violet-100">
                                    {t("breedLabel")}
                                </span>
                            ) : null}
                            <span className="rounded-full border border-primary-400/20 bg-primary-400/[0.08] px-3 py-1.5 text-sm font-semibold text-primary-100">
                                {displayCategory}
                            </span>
                            {habitatShort ? (
                                <span className="rounded-full border border-cyan-300/20 bg-cyan-400/[0.08] px-3 py-1.5 text-sm font-semibold text-cyan-100">
                                    {habitatShort}
                                </span>
                            ) : null}
                        </div>
                        <div className="flex max-w-3xl flex-col gap-4">
                            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-100/80">{t("fieldGuideLabel")}</p>
                            <h1 className="font-display text-5xl font-bold tracking-tight text-white md:text-6xl lg:text-7xl">{entry.name}</h1>
                            <p className="text-lg italic text-ink-300 md:text-xl">{entry.analysis.scientificName}</p>
                            <p className="max-w-2xl text-lg leading-8 text-ink-200 md:text-xl">{entry.analysis.summary}</p>
                        </div>
                        {/* Talking to this animal first (JRN-5, DECISIONS §8); the app second. */}
                        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                            <Link href={`/talk/${entry.slug}`} className="inline-flex min-h-[3.5rem] items-center justify-center gap-2.5 rounded-full bg-primary-400 px-7 font-bold text-canvas-950 transition-colors duration-200 hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300">
                                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M4 5.5h16v10H9.5L5 19.5v-4H4z" /></svg>
                                {t("collectCta", {animal: entry.name})}
                            </Link>
                            <AppDownloadLink placement="species_hero" className="inline-flex min-h-[3.5rem] items-center justify-center rounded-full border border-white/15 px-7 font-bold text-white transition-colors duration-200 hover:border-primary-400 hover:text-primary-100">
                                {t("getTheApp")}
                            </AppDownloadLink>
                        </div>
                    </div>

                    <div className="order-1 lg:order-2">
                        {storyMedia?.storyVideo ? (
                            <div className="mx-auto w-full max-w-[15rem] overflow-hidden border border-amber-200/20 shadow-2xl shadow-black/30 sm:max-w-xs">
                                <StoryPlayer
                                    src={storyMedia.storyVideo.stable_url}
                                    poster={storyMedia.stills[0]?.stable_url}
                                    label={t("storyMediaStoryVideoLabel", {animal: entry.name})}
                                    fallback={heroArt}
                                />
                            </div>
                        ) : storyMedia?.hook ? (
                            <div className="mx-auto w-full max-w-[15rem] overflow-hidden border border-amber-200/20 shadow-2xl shadow-black/30 sm:max-w-xs">
                                <StoryVideo
                                    src={storyMedia.hook.stable_url}
                                    poster={storyMedia.stills[0]?.stable_url}
                                    label={t("storyMediaHookLabel", {animal: anAnimal})}
                                    eager
                                    fallback={heroArt}
                                />
                            </div>
                        ) : heroArt}
                    </div>
                </div>
            </section>
            </div>

            <SpeciesEncyclopediaAnalytics slug={entry.slug} />

            <SpeciesAtAGlanceCard
                glance={buildSpeciesAtAGlance({
                    category: displayCategory,
                    habitat: habitatShort ?? "",
                    nativeRange: nativeRange ?? "",
                    rarityLabel: resolvedRarityLabel,
                    identification: entry.analysis.identification,
                    behaviorTraits: entry.premiumDetails.behaviorTraits,
                    principleName: principleProfile?.principle ?? null
                })}
                labels={{
                    title: t("glanceTitle", {animal: entry.name}),
                    knownFor: t("glanceKnownFor")
                }}
            />

            {storyMedia ? (
                <SpeciesStoryMediaSection
                    scene={storyMedia.trialScenes[0]?.stable_url ?? null}
                    stills={storyMedia.stills.map((still) => still.stable_url)}
                    labels={{
                        eyebrow: t("storyMediaEyebrow"),
                        title: t("storyMediaTitle", {animal: entry.name}),
                        description: t("storyMediaDescription", {animal: entry.name}),
                        trialScene: t("storyMediaTrialSceneLabel", {animal: entry.name}),
                        still: t("storyMediaStillLabel", {animal: entry.name})
                    }}
                />
            ) : null}

            {legendaryBeast ? (
                <section className=" border border-amber-400/25 bg-amber-400/[0.06] p-6 md:p-8">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">Legendary Earth Beast{SHOWS_BATTLE_TIER ? ` · Tier ${legendaryBeast.tier}` : ""}</p>
                    <h2 className="mt-2 font-display text-3xl font-bold text-white">
                        {legendaryCatalogSeed?.captureSite ?? legendaryBeast.captureSite}
                    </h2>
                    <p className="mt-3 max-w-3xl text-base leading-7 text-ink-200 md:text-lg">
                        {legendaryBeast.lesson}
                    </p>
                    {legendaryCaptureNote ? (
                        <p className="mt-3 max-w-3xl text-sm leading-6 text-amber-100/90">{legendaryCaptureNote}</p>
                    ) : null}
                    <Link
                        href={`${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${legendaryBeast.slug}`}
                        className="mt-5 inline-flex rounded-2xl border border-amber-300/35 px-5 py-3 text-sm font-bold text-amber-100 transition hover:border-amber-200 hover:text-white"
                    >
                        Read the {legendaryBeast.legendaryFormName} travel guide
                    </Link>
                </section>
            ) : null}

            <SpeciesEncyclopediaNav items={encyclopediaNav} />

            {/* The page's one Power block (newcomer UX vet, 2026-10-30, P0-3). */}
            {principleProfile ? (
                <SpeciesAnimalPowerGuide
                    animalName={entry.name}
                    artwork={{slug: entry.slug, alt: heroImageAlt, src: speciesPictureSrc(entry.slug)}}
                    power={{
                        name: principleProfile.principle,
                        expression: principleProfile.principleExpression ?? null,
                        lesson: principleProfile.coreLesson,
                        motto: principleProfile.motto,
                        basis: principleProfile.biologicalBasis,
                        example: principleProfile.applicationExample ?? null
                    }}
                    iconSvg={powerIconSvg}
                    dream={dreamReading}
                    meaning={meaningSections && {
                        symbolism: meaningSections.symbolism,
                        spiritAnimal: meaningSections.spiritAnimal,
                        lifeAreas: meaningSections.lifeAreas,
                        biomimicry: meaningSections.biomimicry,
                        basisQuestion: meaningSections.basisQuestion
                    }}
                    lessonHref={isPublishedLessonSlug(entry.slug) ? `/animal-powers/${entry.slug}` : null}
                    ownership={(
                        <SpeciesPowerOwnership
                            speciesProfileId={entry.speciesProfileId}
                            animalName={entry.name}
                            words={speciesOwnershipWords(companionWords)}
                            labels={{visitor: t("powerYoursVisitor", {animal: anAnimal}), owner: t("powerYoursOwner")}}
                        />
                    )}
                    labels={{
                        eyebrow: t("itsPowerLabel"),
                        basis: t("biologicalBasisLabel"),
                        example: t("applicationExampleLabel")
                    }}
                />
            ) : null}

            {captureYourOwn}

            <SpeciesDetailTabs
                defaultTab="learn"
                eyebrow={t("fieldGuideLabel")}
                title={entry.name}
                labels={{
                    story: t("tabStory"),
                    progress: t("tabProgress"),
                    play: t("tabPlay")
                }}
                learn={(
                    <div
                        id="story"
                        className="flex scroll-mt-40 flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start lg:gap-6"
                    >
                        <div className="flex min-w-0 flex-col gap-5">
                            <div className="-mx-5 lg:mx-0">
                                {/* The story alone: its Power is the page's "Its lesson" block, not repeated here. */}
                                <AnimalStoryCard
                                    layout="wide"
                                    contentKey={statsResult.species_profile_id ?? entry.normalizedIdentityKey ?? entry.slug}
                                    story={storyText}
                                    settingTag={null}
                                    principle={null}
                                />
                            </div>

                            <SystemDynamicsSection
                                speciesProfileId={entry.speciesProfileId}
                                animalName={entry.name}
                            />
                        </div>

                        <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-24">
                            <div className="-mx-5 lg:mx-0">
                                {rangeFacts ? <NativeRangeMapView facts={rangeFacts} variant="animal-card" layout="wide" labels={rangeMapLabels} /> : null}
                            </div>
                        </div>
                    </div>
                )}
                stats={(
                    <div className="flex flex-col gap-5">
                        {stats ? (
                            <AnimalStatsPanel
                                layout="wide"
                                speciesName={entry.name}
                                speciesSlug={entry.slug}
                                baseStats={stats}
                                effectiveStats={stats}
                                totalProgressionXP={growthContext.progress?.totalProgressionXP}
                                captureGrade={null}
                                settingTag={null}
                            />
                        ) : null}

                        <SpeciesRankingsSection
                            speciesSlug={entry.slug}
                            speciesName={entry.name}
                            currentCaptureId={null}
                            currentCaptureGrade={null}
                            labels={{
                                title: t("rankingsTitle", {animal: entry.name}),
                                description: t("rankingsDescription"),
                                empty: t("rankingsEmpty"),
                                rankLabel: t("rankingsRankLabel"),
                                scoreLabel: t("rankingsScoreLabel"),
                                byPhotographer: t("rankingsByPhotographer"),
                                tier: t("rankingsTier"),
                                unrated: t("rankingsUnrated")
                            }}
                        />
                    </div>
                )}
                play={(
                    <div className="flex flex-col gap-5">
                    <div className="-mx-5 lg:mx-0">
                        {/* Its Trials with their loops (3.2). The Power and "Talk to it"
                            are the "Its lesson" block above, said once. */}
                        <SpeciesPlayPower
                            speciesProfileId={entry.speciesProfileId}
                            animalName={entry.name}
                            words={trialWords(companionWords)}
                        />
                    </div>
                    {/* The group's other animals, after this one's Trials. */}
                    <SpeciesGroupMembers
                        members={groupMembers}
                        labels={{
                            eyebrow: t("groupMembersEyebrow"),
                            title: t("groupMembersTitle", {animal: entry.name}),
                            description: t("groupMembersDescription", {animal: entry.name}),
                            trial: t("groupMembersTrial", {title: "{title}"}),
                            openPlay: t("groupMembersOpenPlay")
                        }}
                    />
                    </div>
                )}
            />

            <SpeciesUnderstandGuide
                title={t("understandTitle", {animal: entry.name})}
                slug={entry.slug}
                eyebrow={t("understandEyebrow")}
                description={t("understandDescription")}
                whyLabel={t("askWhy")}
                sections={understandSections}
            />

            {/* Tells the site-wide assistant which animal this page is about. */}
            <AskSubjectBridge
                scope="species"
                slug={entry.slug}
                name={entry.name}
                title={entry.name}
                summary={entry.analysis.summary}
                avatarUrl={speciesPictureSrc(entry.slug)}
            />
            {/* "Try talking to one now" (home, signed-out web app): ?talk=1 opens its chat. */}
            <SpeciesTalkOnArrival />

            <SpeciesAskAnimalDex
                slug={entry.slug}
                animalName={entry.name}
                suggestions={askSuggestions}
                labels={{
                    eyebrow: t("askEyebrow"),
                    title: t("askTitle"),
                    description: t("askDescription"),
                    placeholder: t("askPlaceholder"),
                    submit: t("askSubmit"),
                    quota: t("askQuota", {
                        anonymous: String(SPECIES_ASK_DAILY_LIMITS.anonymous),
                        signedIn: String(SPECIES_ASK_DAILY_LIMITS.signedIn),
                        pro: String(SPECIES_ASK_DAILY_LIMITS.pro)
                    }),
                    noscript: t("askNoscript"),
                    layers: {
                        biology: {title: t("askLayerBiology"), caption: t("askLayerBiologyCaption")},
                        why: {title: t("askLayerWhy"), caption: t("askLayerWhyCaption")},
                        lesson: {title: t("askLayerLesson"), caption: t("askLayerLessonCaption")},
                        symbolism: {title: t("askLayerSymbolism"), caption: t("askLayerSymbolismCaption")}
                    }
                }}
            />

            <section id="compare" className="scroll-mt-28 flex flex-col gap-5">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-300">{t("compareEyebrow")}</p>
                    <h2 className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">
                        {t("compareTitle", {animal: entry.name})}
                    </h2>
                </div>
                {compareCards.length === 0 ? (
                    <p className="max-w-3xl text-base text-ink-200">
                        {t("compareCardsEmpty", {animal: entry.name})}{" "}
                        <Link href="/comparisons" className="font-semibold text-primary-200 hover:underline">
                            {t("compareAnyAnimal")} →
                        </Link>
                    </p>
                ) : null}
                <SpeciesCompareCards
                    eyebrow={t("compareEyebrow")}
                    cards={compareCards.map((card) => ({...card, picture: speciesPictureSrc(card.slug), label: t("compareWithLink", {animal: card.name})}))}
                />
            </section>

            <section id="where" className="scroll-mt-28 border border-white/10 bg-surface-900/55 p-5 md:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">{t("whereEyebrow")}</p>
                <h2 className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">
                    {t("whereTitle", {animal: theAnimal})}
                </h2>
                {/* Real places first: the question behind the heading. */}
                {recordedPlaces || otherPlaceGuides.length > 0 ? (
                    <SpeciesPlaces
                        locale={locale}
                        slug={entry.slug}
                        animal={animal}
                        places={packPlaces(recordedPlaces?.groups ?? [])}
                        shown={recordedPlaces?.shown ?? 0}
                        total={recordedPlaces?.total ?? 0}
                        byHand={recordedPlaces?.byHand ?? 0}
                        source={{name: placeAnimalsSource.name, url: gbifUrl ?? placeAnimalsSource.url, licence: placeAnimalsSource.licence}}
                        guides={otherPlaceGuides.length > 0 ? packPlaces([{region: "", places: otherPlaceGuides}]) : ""}
                    />
                ) : null}
                {recordedPlaces && !spottingContent.kept ? (
                    <h3 className="mt-7 font-display text-xl font-bold text-white">{t("wildSpottingTitle", {animal: anAnimal})}</h3>
                ) : null}
                <p className="mt-3 max-w-3xl text-lg leading-8 text-ink-200">{spottingContent.summary}</p>
                {spottingContent.locations.length > 0 ? (
                    <ul className="mt-5 flex list-disc flex-col gap-2 pl-5 text-lg leading-8 text-ink-200">
                        {spottingContent.locations.map((item) => <li key={item}>{item.charAt(0).toUpperCase() + item.slice(1)}</li>)}
                    </ul>
                ) : null}
                {sightingPlaces.length > 0 ? (
                    <div className="mt-6">
                        <h3 className="font-display text-xl font-bold text-white">{t("whereSightingsTitle")}</h3>
                        {sightings?.threatened ? (
                            <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-300">{t("whereSightingsThreatened", {animal: entry.name})}</p>
                        ) : null}
                        <ul className="mt-3 divide-y divide-white/[0.07] border-y border-white/[0.07]">
                            {sightingPlaces.map((item) => (
                                <li key={item.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                                    <span className="text-base font-semibold text-white">{item.label}</span>
                                    <span className="text-sm text-ink-300">
                                        {[item.months, item.sightings === 1 ? t("whereSightingOne") : t("whereSightingMany", {count: item.sightings})].filter(Boolean).join(" · ")}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
                {speciesGuides.length > 0 ? (
                    <div className="mt-6">
                        <h3 className="font-display text-xl font-bold text-white">{t("whereGuidesTitle", {animal: entry.name})}</h3>
                        <ul className="mt-3 divide-y divide-white/[0.07] border-y border-white/[0.07]">
                            {speciesGuides.map((guide) => (
                                <li key={guide.id}>
                                    <Link href={guidePath(guide)} className="flex items-baseline justify-between gap-4 py-3 hover:text-primary-100">
                                        <span className="min-w-0">
                                            <span className="block text-base font-semibold text-white">{guide.title}</span>
                                            <span className="block text-sm text-ink-300">{guide.areaLabel}</span>
                                        </span>
                                        <span className="shrink-0 text-sm font-bold text-white">{formatGuidePrice(guide.amountMinor, guide.currencyCode, locale)}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
                <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                        href="/wildlife-guides"
                        className="rounded-2xl border border-primary-400/30 px-5 py-3 text-sm font-bold text-primary-100 hover:border-primary-200 hover:text-white"
                    >
                        {t("whereExperiencesCta")}
                    </Link>
                    <Link
                        href={INSTAGRAM_IMPORT_PATH}
                        className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-bold text-white hover:border-primary-300"
                    >
                        {t("whereInstagramCta")}
                    </Link>
                </div>
            </section>

            {/* The shared Ark (Part 4d): how many are aboard, its stored diet links, and the way there. */}
            <SpeciesArkSection slug={entry.slug} speciesProfileId={entry.speciesProfileId ?? null} name={entry.name} ark={speciesArk} />

            <SpeciesQuickFacts
                label={t("quickFactsTitle")}
                facts={[
                    [t("scientificName"), entry.analysis.scientificName],
                    [t("category"), displayCategory],
                    [t("habitatLabel"), habitat],
                    [t("rarityLabel"), `${resolvedRarityLabel} · ${resolvedRarityScore}/100`],
                    [t("nativeRangeLabel"), nativeRange]
                ].flatMap(([label, value]): [string, string][] => (label && value ? [[label, value]] : []))}
            />

            <RelatedSpeciesSection title={t("relatedTitle")} openLabel={t("readSpecies")} items={related.map(relatedSpeciesCard)} />

            {primaryQuality && primaryQualitySlug && relatedPowerSpecies.length > 0 ? (
                <RelatedSpeciesSection
                    title={t("moreWithPrincipleTitle", {principle: primaryQuality})}
                    hubHref={`/qualities/${primaryQualitySlug}`}
                    hubLabel={t("moreWithPrincipleHubLink", {principle: primaryQuality})}
                    openLabel={t("readSpecies")}
                    items={relatedPowerSpecies.map(relatedSpeciesCard)}
                />
            ) : null}

            <IntentCtaCard
                title={t("ctaTitle")}
                description={t("ctaDescription")}
                buttonLabel={t("ctaButton")}
                supportItems={[t("ctaSupportOne"), t("ctaSupportTwo"), t("ctaSupportThree")]}
                placement="species_footer"
            />

            {relatedBlogPosts.length > 0 ? (
                <SpeciesCardRow
                    title={t("relatedBlogTitle")}
                    description={t("relatedBlogDescription")}
                    cta={t("readBlog")}
                    cards={relatedBlogPosts.map((post) => ({href: `/blog/${post.slug}`, title: post.title, text: post.description}))}
                />
            ) : null}

            {relatedChallenges.length > 0 ? (
                <SpeciesCardRow
                    title={t("relatedChallengesTitle")}
                    description={t("relatedChallengesDescription")}
                    cta={t("readChallenge")}
                    titleLinks
                    chips={{
                        title: t("compareWithTitle"),
                        links: compareWithLinks.map((item) => ({href: `/comparisons/${item.challengeSlug}`, label: t("compareWithLink", {animal: item.otherName})}))
                    }}
                    cards={relatedChallenges.map((challenge) => ({href: `/comparisons/${challenge.slug}`, title: challenge.title, text: challenge.quickVerdict}))}
                />
            ) : null}

            {featuredRankings.length > 0 ? (
                <SpeciesCardRow
                    title={t("featuredRankingsTitle")}
                    description={t("featuredRankingsDescription")}
                    cta={rankingsT("readRanking")}
                    titleLinks
                    cards={featuredRankings.flatMap((ranking) => {
                        const place = ranking.entries.find((item) => item.speciesSlug === entry.slug);
                        return place ? [{
                            href: `/tier-list/${ranking.slug}`,
                            title: getRankingTierListTitle(ranking),
                            text: place.shortReason,
                            kicker: `#${place.rank} · ${rankingsT(`categories.${ranking.category}`)}`
                        }] : [];
                    })}
                />
            ) : null}

        </article>
    );
}

/** A related animal as its tile needs it: a name, one line and the words for its picture. */
function relatedSpeciesCard(item: SpeciesEntry) {
    return {
        slug: item.slug,
        name: item.name,
        picture: speciesPictureSrc(item.slug),
        alt: getSpeciesImageAltText(item, "thumbnail"),
        line: cardLine(item.analysis.summary)
    };
}

/** Town-level places (or countries) where explorers saw the species, labelled for this locale. */
function describeSightingPlaces(sightings: SpeciesSightings | null, locale: string) {
    if (!sightings) return [];
    let regions: Intl.DisplayNames | null = null;
    try {
        regions = new Intl.DisplayNames([locale], {type: "region"});
    } catch {
        regions = null;
    }
    return sightings.places.map((place, index) => {
        const country = place.countryCode ? regions?.of(place.countryCode) ?? place.countryCode : "";
        return {
            key: `${place.place ?? ""}-${place.countryCode ?? ""}-${index}`,
            label: place.place || country,
            sightings: place.sightings,
            months: formatMonthList(place.months ?? [], locale)
        };
    }).filter((item) => item.label);
}

function formatMonthList(months: number[], locale: string) {
    const formatter = new Intl.DateTimeFormat(locale, {month: "short", timeZone: "UTC"});
    return months
        .filter((month) => month >= 1 && month <= 12)
        .map((month) => formatter.format(new Date(Date.UTC(2026, month - 1, 15))))
        .join(", ");
}

/** The one to three months with the most sightings, as words ("May and June"). */
function busiestMonths(sightings: SpeciesSightings | null, locale: string) {
    const counts = sightings?.monthCounts ?? [];
    const peak = Math.max(0, ...counts);
    if (peak === 0) return "";
    const formatter = new Intl.DateTimeFormat(locale, {month: "long", timeZone: "UTC"});
    const top = counts
        .map((count, index) => ({count, index}))
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count || a.index - b.index)
        .slice(0, 3)
        .sort((a, b) => a.index - b.index)
        .map((item) => formatter.format(new Date(Date.UTC(2026, item.index, 15))));
    return new Intl.ListFormat(locale, {style: "long", type: "conjunction"}).format(top);
}
