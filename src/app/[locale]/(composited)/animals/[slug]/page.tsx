import {Metadata} from "next";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {notFound, permanentRedirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {nativeRangeFacts} from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-card";
import SpeciesArkSection, {loadSpeciesArk} from "@/app/[locale]/(composited)/animals/[slug]/species-ark-section";
import SpeciesCaseShort from "@/app/[locale]/(composited)/animals/[slug]/species-case-short";
import SpeciesGroupMembers, {hasPublishedTrial} from "@/app/[locale]/(composited)/animals/[slug]/species-group-members";
import {
    AnimalStatsPanel,
    AppDownloadLink,
    AskSubjectBridge,
    Image,
    NativeRangeMapView,
    SpeciesAnimalPowerGuide,
    SpeciesAskAnimalDex,
    SpeciesAtAGlanceCard,
    SpeciesDetailTabs,
    SpeciesEncyclopediaAnalytics,
    SpeciesEncyclopediaNav,
    SpeciesLinkList,
    SpeciesPlaces,
    SpeciesPlayPower,
    SpeciesPowerOwnership,
    SpeciesRankingsSection,
    SpeciesStatMeters,
    SpeciesStory,
    SpeciesTalkOnArrival,
    SpeciesTrialScene,
    SpeciesUnderstandGuide,
    StoreLinks,
    StoryPlayer,
    StoryVideo,
    SystemDynamicsSection
} from "@/app/[locale]/(composited)/animals/[slug]/species-client-parts";
import type {GuideBlock, UnderstandGuideSection} from "@/app/[locale]/(composited)/animals/[slug]/species-understand-guide";
import {getLocationsFeaturingSpecies} from "@/data/species-ask-grounding";
import {placeAnimalsSource} from "@/data/place-animals";
import {buildSpeciesAskSuggestions, type SpeciesAskGrounding} from "@/lib/species-ask";
import {buildSpeciesAtAGlance, rangeAtAGlance} from "@/lib/species-field-guide";
import {habitatInSentence, habitatLead} from "@/lib/species-habitat-lead";
import {isSpeciesPageIndexable} from "@/lib/species-indexability";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";
import {INSTAGRAM_IMPORT_PATH} from "@/lib/instagram-import";
import {speciesOwnershipWords, trialWords} from "@/lib/companion-bond";
import {getCompanionWords} from "@/loaders/companion-words";
import {getBlogPostsForSpecies} from "@/data/blog";
import {comparisonAnimalNames, getComparisonsOfAnimal, otherAnimalOf} from "@/data/comparison-library";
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
import {getSpeciesBySlug, rarityLabel, speciesEntries} from "@/data/species";
import type {SpeciesEntry} from "@/data/species";
import {resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import {buildAnimalDreamReading, isKeptAnimal} from "@/lib/animal-dream-reading";
import {buildAnimalMeaningSections} from "@/lib/animal-meaning-sections";
import {getAnimalPageCards} from "@/lib/animal-page-cards";
import {getSystemsIntelligenceBySpeciesSlug} from "@/data/species-systems-intelligence";
import {qualityPageSlug} from "@/lib/quality-pages";
import {besidesLesson, linesBeside} from "@/lib/lesson-lines";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {createEmptyPublicSpeciesGrowthContext} from "@/data/species-growth";
import {getSpeciesDescriptorBySlug} from "@/data/species-descriptors";
import {getSpeciesSubtitleStoryBySlug} from "@/data/species-subtitle-stories";
import {getLegendaryEarthBeastSubtitle} from "@/data/legendary-earth-beasts-species";
import {buildContentMetadata} from "@/lib/content-metadata";
import {formatAnimalDexNumber, getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {guideSubject} from "@/lib/identity-kind";
import {
    getLegendaryEarthBeast,
    LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH
} from "@/data/legendary-earth-beasts";
import {getLegendaryCatalogSeedByBeastSlug} from "@/data/legendary-earth-beasts-catalog-seed";
import {getLegendaryCaptureRequirementMessage} from "@/lib/legendary-earth-beast-capture";
import {getScopedTranslator} from "@/loaders/translation";
import {getPublishedEnglishAnimalStaticParams} from "@/lib/published-seo-page-data";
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
import AnimalStory from "@/app/[locale]/(composited)/_components/animal-story";
import {biologyBeside, newLessonOf} from "@/lib/animal-cases";
import {fetchLessonCase} from "@/lib/lesson-case";
import {fetchAnimalPowerIconIndex, resolveAnimalPowerIcon} from "@/lib/animal-power-icons-server";
import {getStaticSpeciesGroupMembers, getStaticSpeciesProfileId} from "@/lib/static-species-profiles";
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
    // The Play tab's Power line, its Trials and "Talk to it", in the reader's language.
    const companionWords = await getCompanionWords(locale);
    const entry = await getSpeciesPageData(slug);

    if (!entry) {
        notFound();
    }

    if (entry.slug !== slug.trim().toLowerCase()) {
        permanentRedirect(getLocalePath(locale, `/animals/${entry.slug}`));
    }

    const lessonHref = isPublishedLessonSlug(entry.slug) ? `/animal-powers/${originalLessonSlug(entry.slug)}` : null;
    // Daily ISR: these fetches' revalidate lowers the route's `revalidate = false`.
    // The Power icons share the story media's window, so they add no extra rebuilds.
    const [storyMedia, powerIconIndex, sightings, speciesGuides, heroArtSrc, speciesArk, animalCase] = await Promise.all([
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
        loadSpeciesArk({slug: entry.slug, speciesProfileId: entry.speciesProfileId ?? null}).catch(() => null),
        // The case behind its lesson: English only, like its text. An animal without a lesson page has its whole story here.
        locale === "en" ? fetchLessonCase(lessonHref ? originalLessonSlug(entry.slug) : entry.slug, {revalidate: STORY_MEDIA_REVALIDATE_SECONDS}) : Promise.resolve(null)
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
    const featuredRankings = getRankingsForSpecies(entry.slug, 3);
    // Local profile, else the catalog lesson snapshot: DB-only species get
    // their principle (and the dream reading built from it) too.
    const knownProfile = resolveSpeciesBehaviorProfileForPage(entry.slug);
    // Where the case came to another lesson than the animal had, this page speaks of that one, like the lesson's own page.
    const principleProfile = knownProfile && {...knownProfile, ...newLessonOf(animalCase)};
    // Matched to the Power name this page shows (the snapshot can lag a rename),
    // then to the species.
    const powerIconSvg = resolveAnimalPowerIcon(powerIconIndex, {
        principleName: principleProfile?.principle,
        speciesProfileId: entry.speciesProfileId
    });
    const biologicalBasis = biologyBeside(principleProfile?.biologicalBasis ?? "", animalCase, [entry.analysis.summary, ...entry.premiumDetails.whyInteresting]);
    const systemsEntry = getSystemsIntelligenceBySpeciesSlug(entry.slug);
    const expressionInText = titleAsSentence(principleProfile?.principleExpression ?? "");
    const meaningSections = principleProfile ? buildAnimalMeaningSections({
        animal,
        principle: principleProfile.principle,
        principleExpression: expressionInText,
        coreLesson: principleProfile.coreLesson,
        motto: principleProfile.motto,
        biologicalBasis,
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
    const {related, sameQuality: relatedPowerSpecies} = getAnimalPageCards(entry.slug, primaryQualitySlug);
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
    const subject = guideSubject(identityKind);
    const displayCategory = speciesDisplayCategory(entry);
    const animalDexNumber = getAnimalDexNumberFromEntry(entry);
    // Its written comparisons, each once per other animal.
    const pairWords = await getScopedTranslator(locale, "comparisons");
    const writtenComparisons = getComparisonsOfAnimal(entry.slug)
        .map((pair) => ({pair, other: otherAnimalOf(pair, entry.slug)}))
        .filter(({other}, index, all) => all.findIndex((item) => item.other.slug === other.slug) === index);
    // A group page with no indexed group profile (octopus, fox…) lists the
    // indexed species it covers in the Play tab, each with its own Trial.
    const groupMembers = entry.speciesProfileId ? [] : getStaticSpeciesGroupMembers(entry.slug);
    // The Play tab, only where something opens in it: the animal's own Trial, one kept under its name in the catalogue
    // (the hand-written pages: "cat" has the domestic cat's), or the animals of a group with theirs.
    const opensPlay = hasPublishedTrial(entry.slug) || getStaticSpeciesProfileId(entry.slug) !== null || groupMembers.length > 0;
    // Its own story, when it has one. (Without one the summary at the head of the page is what the button reads aloud.)
    const storyText = subtitleStory ?? miniSystemsSummary ?? null;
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
        biologicalBasis: principleProfile?.biologicalBasis || null,
        shortMotto: principleProfile?.motto ?? null,
        relatedSpecies: (writtenComparisons.length > 0 ? writtenComparisons.slice(0, 4).map(({other}) => other) : related)
            .map((item) => ({slug: item.slug, name: item.name})),
        relatedLocations: getLocationsFeaturingSpecies(entry.slug)
    };
    const askSuggestions = buildSpeciesAskSuggestions(askGrounding);
    const glance = buildSpeciesAtAGlance({
        category: displayCategory,
        habitat: habitatShort ?? "",
        nativeRange: nativeRange ?? "",
        rarityLabel: resolvedRarityLabel,
        identification: entry.analysis.identification,
        behaviorTraits: entry.premiumDetails.behaviorTraits,
        principleName: principleProfile?.principle ?? null
    });
    const glanceFacts = ([
        [t("category"), displayCategory],
        [t("habitatLabel"), habitatShort],
        [t("nativeRangeLabel"), nativeRange && rangeAtAGlance(nativeRange)],
        [t("rarityLabel"), `${resolvedRarityLabel} · ${resolvedRarityScore}/100`],
        [t("glanceKnownFor"), glance.knownFor.join(" · ")]
    ] satisfies [string, string | null][]).flatMap(([name, value]): [string, string][] => (value ? [[name, value[0].toUpperCase() + value.slice(1)]] : []));
    const encyclopediaNav = [
        ...(principleProfile ? [{id: "animal-power", label: t("itsPowerLabel")}] : []),
        {id: "understand", label: t("understandNav")},
        {id: "ask", label: t("askNav")},
        ...(writtenComparisons.length > 0 ? [{id: "compare", label: t("compareNav")}] : []),
        {id: "where", label: t("whereNav")},
        ...(speciesArk ? [{id: "ark", label: speciesArk.words.species.title}] : [])
    ];

    const rangeFacts = nativeRangeFacts(entry);
    const paragraphs = (...texts: (string | null | undefined)[]): GuideBlock[] => texts.flatMap((text) => (text ? [{p: linked(text)}] : []));
    // Not `list`: animal-meaning-sections.ts has a function of that name, and the build merges its code into this page without
    // renaming either, so it called this one.
    const bulletBlocks = (items: string[]): GuideBlock[] => (items.length > 0 ? [{list: items.map(linked)}] : []);
    // What people ask about an animal's life. A rock formation neither lives nor eats.
    const plainQuestion = (kind: "live" | "eat" | "age") => (
        legendaryBeast ? undefined : fillPlacesWords(speciesPlacesWords(locale).faq[kind], {animal})
    );
    // Most records hold the signs under "How to identify" a second time as the animal's behaviour: there its day and night are left.
    const traits = linesBeside(entry.premiumDetails.behaviorTraits, entry.analysis.identification);
    const understandSections = ([
        {
            id: "habitat",
            title: plainQuestion("live") ?? (habitatWords ? t("fieldGuideEnvironmentTitle", {habitat: habitatWords}) : t("understandHabitat")),
            whyQuestion: habitatWords ? `Why does ${theAnimal} live in ${habitatWords}?` : `Where does ${theAnimal} live, and why there?`,
            blocks: [
                ...(habitat ? [{label: t("habitatLabel"), p: linked(habitat)}] : []),
                ...(nativeRange ? [{label: t("nativeRangeLabel"), p: linked(nativeRange)}] : [])
            ]
        },
        {
            id: "diet",
            title: plainQuestion("eat") ?? t("fieldGuideDietTitle"),
            whyQuestion: `Why does ${theAnimal} eat this way?`,
            blocks: [
                ...paragraphs(dietSummary),
                ...(databaseFieldGuide?.dietSummary ? [] : [...bulletBlocks(dietContent.foods), {p: linked(dietContent.note), quiet: true}])
            ]
        },
        {
            id: "life-cycle",
            title: (writtenText(databaseFieldGuide?.lifespanEstimate) ? plainQuestion("age") : null) ?? t("understandLifeCycleTitle"),
            whyQuestion: `Why does ${theAnimal} live this life cycle?`,
            blocks: paragraphs(writtenText(databaseFieldGuide?.lifespanEstimate))
        },
        {
            id: "identify",
            title: t("identifyTitle", {animal: anAnimal}),
            whyQuestion: `Why is ${theAnimal} built this way?`,
            blocks: bulletBlocks(entry.analysis.identification)
        },
        {
            id: "overview",
            title: t("interestingTitle", {animal: theAnimal}),
            whyQuestion: `What biological abilities make ${theAnimal} successful?`,
            blocks: bulletBlocks(entry.premiumDetails.whyInteresting)
        },
        {
            id: "behavior",
            title: t(traits.length > 0 ? "fieldGuideBehaviorTitle" : "fieldGuideRhythmTitle", {animal: theAnimal}),
            whyQuestion: `Why does ${theAnimal} behave this way?`,
            blocks: [...bulletBlocks(traits), ...paragraphs(databaseFieldGuide?.sleepPattern)]
        },
        {
            id: "abilities",
            title: t("understandAbilitiesTitle", {animal: entry.name}),
            whyQuestion: `Which of these abilities matters most to ${theAnimal}?`,
            blocks: stats ? [{node: <SpeciesStatMeters stats={stats} />}] : []
        },
        {
            id: "reproduction",
            title: t("understandReproductionTitle", {animal: entry.name}),
            whyQuestion: `Why does ${theAnimal} reproduce this way?`,
            blocks: paragraphs(databaseFieldGuide?.femaleOffspringNotes, databaseFieldGuide?.sexDifferenceNotes)
        },
        {
            id: "predators",
            title: t("understandPredatorsTitle"),
            whyQuestion: `Why do these predators and threats matter for ${theAnimal}?`,
            blocks: paragraphs(databaseFieldGuide?.predatorsSummary)
        },
        {
            id: "lookalikes",
            title: t("fieldGuideLookalikesTitle"),
            whyQuestion: `Why do these lookalikes matter for identifying ${theAnimal}?`,
            blocks: entry.premiumDetails.lookalikes.length > 0
                ? [{list: entry.premiumDetails.lookalikes.map((item) => markSpeciesListItem(item, entry.slug, SPECIES_TEXT_LINKS, linkMatcher))}]
                : []
        },
        {
            id: "conservation",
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
        <div className="relative mx-auto aspect-[3/2] w-full overflow-hidden rounded-control bg-white/[0.06] sm:aspect-square sm:max-w-md lg:mr-0">
            {/* Through the image optimizer when the storage file is known: a small,
                same-origin WebP is the page's LCP image on a phone. */}
            <Image
                src={heroArtSrc}
                alt={heroImageAlt}
                fill
                unoptimized={!heroArtSrc.startsWith("http")}
                priority
                sizes="(min-width: 640px) 26rem, 15rem"
                className="object-contain p-4"
            />
        </div>
    );
    const storyLabels = {listen: t("listen"), stop: t("listenStop"), loading: t("listenLoading")};
    const rankedPhotos = (
        <SpeciesRankingsSection
            speciesSlug={entry.slug}
            words={{title: t("rankingsTitle", {animal: entry.name}), tier: t("rankingsTier"), unrated: t("rankingsUnrated")}}
        />
    );

    return (
        <article className="page flex flex-col gap-14 md:gap-20">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(structuredData)}} />

            <header>
                <Link href="/animals" className="link text-[0.9375rem]">{t("back")}</Link>
                <div className="mt-4 grid items-center gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-16">
                    <div className="lg:order-last">
                        {storyMedia?.storyVideo ? (
                            <div className="mx-auto w-full max-w-[15rem] overflow-hidden rounded-control sm:max-w-xs lg:mr-0">
                                <StoryPlayer
                                    src={storyMedia.storyVideo.stable_url}
                                    label={t("storyMediaStoryVideoLabel", {animal: entry.name})}
                                    fallback={heroArt}
                                />
                            </div>
                        ) : storyMedia?.hook ? (
                            <div className="mx-auto w-full max-w-[15rem] overflow-hidden rounded-control sm:max-w-xs lg:mr-0">
                                <StoryVideo
                                    src={storyMedia.hook.stable_url}
                                    label={t("storyMediaHookLabel", {animal: anAnimal})}
                                    eager
                                    fallback={heroArt}
                                />
                            </div>
                        ) : heroArt}
                    </div>
                    <div>
                        <h1 className="page-title">{entry.name}</h1>
                        <p className="mt-2 text-lg text-ink-300">
                            <i>{entry.analysis.scientificName}</i>
                            {animalDexNumber ? ` · ${formatAnimalDexNumber(animalDexNumber)}` : null}
                            {subject ? ` · ${subject}` : null}
                        </p>
                        {storyText ? (
                            <p className="mt-4 max-w-[44rem] text-lg leading-8 text-ink-200">{entry.analysis.summary}</p>
                        ) : (
                            <SpeciesStory text={entry.analysis.summary} locale={locale} className="mt-4 max-w-[44rem] text-lg leading-8 text-ink-200" labels={storyLabels} />
                        )}
                        {/* Talking to this animal first (JRN-5, DECISIONS §8); the app second. */}
                        <div className="mt-6 flex flex-wrap gap-3 [&>*]:grow sm:[&>*]:grow-0">
                            <Link href={`/talk/${entry.slug}`} className="btn btn-main">
                                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M4 5.5h16v10H9.5L5 19.5v-4H4z" /></svg>
                                {t("collectCta", {animal: entry.name})}
                            </Link>
                            <AppDownloadLink placement="species_hero" className="btn btn-second">
                                {t("getTheApp")}
                            </AppDownloadLink>
                        </div>
                    </div>
                </div>
            </header>

            <SpeciesEncyclopediaAnalytics slug={entry.slug} />

            <div className="flex flex-col gap-8">
                <SpeciesAtAGlanceCard title={t("glanceTitle", {animal: entry.name})} facts={glanceFacts} />
                <SpeciesEncyclopediaNav label={t("onThisPage")} items={encyclopediaNav} />
            </div>

            {legendaryBeast ? (
                <section className="max-w-[52rem]">
                    <p className="label">Legendary Earth Beast{SHOWS_BATTLE_TIER ? ` · Tier ${legendaryBeast.tier}` : ""}</p>
                    <h2 className="part-title mt-1">{legendaryCatalogSeed?.captureSite ?? legendaryBeast.captureSite}</h2>
                    {besidesLesson(legendaryBeast.lesson, principleProfile?.coreLesson) ? <p className="mt-3 text-lg leading-8 text-ink-200">{legendaryBeast.lesson}</p> : null}
                    {legendaryCaptureNote ? <p className="mt-3 text-ink-300">{legendaryCaptureNote}</p> : null}
                    <Link href={`${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${legendaryBeast.slug}`} className="btn btn-second mt-5">
                        Read the {legendaryBeast.legendaryFormName} travel guide
                    </Link>
                </section>
            ) : null}

            {/* The page's one Power block (newcomer UX vet, 2026-10-30, P0-3). */}
            {principleProfile ? (
                <SpeciesAnimalPowerGuide
                    animalName={entry.name}
                    power={{
                        name: principleProfile.principle,
                        expression: principleProfile.principleExpression ?? null,
                        lesson: principleProfile.coreLesson,
                        motto: principleProfile.motto,
                        basis: biologicalBasis,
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
                    lessonHref={lessonHref}
                    symbolismHref={lessonHref && !legendaryBeast ? `${lessonHref}#symbolism` : null}
                    caseShort={animalCase && lessonHref ? <SpeciesCaseShort data={animalCase} href={lessonHref} /> : null}
                    ownership={(
                        <SpeciesPowerOwnership
                            speciesProfileId={entry.speciesProfileId}
                            animalName={entry.name}
                            words={speciesOwnershipWords(companionWords)}
                            labels={{visitor: t("powerYoursVisitor", {animal: anAnimal}), owner: t("powerYoursOwner")}}
                        />
                    )}
                    trialScene={storyMedia?.trialScenes[0] ? <SpeciesTrialScene src={storyMedia.trialScenes[0].stable_url} label={t("storyMediaTrialSceneLabel", {animal: entry.name})} /> : null}
                    labels={{
                        eyebrow: t("itsPowerLabel"),
                        basis: t("biologicalBasisLabel"),
                        example: t("applicationExampleLabel")
                    }}
                />
            ) : null}

            {animalCase && !lessonHref && animalCase.story.length > 0 ? <AnimalStory data={animalCase} /> : null}

            <SpeciesDetailTabs
                title={t("understandTitle", {animal: entry.name})}
                labels={{story: t("tabStory"), progress: t("tabProgress"), play: t("tabPlay")}}
                learn={(
                    <>
                        <SpeciesUnderstandGuide
                            slug={entry.slug}
                            story={storyText ? (
                                <div id="story" className="scroll-mt-36">
                                    <SpeciesStory text={storyText} locale={locale} className="max-w-[52rem] text-lg leading-8 text-ink-200" labels={storyLabels} />
                                </div>
                            ) : null}
                            map={rangeFacts?.world ? <NativeRangeMapView facts={rangeFacts} labels={{title: t("nativeRangeCardTitle"), missingAssets: t("nativeRangeMissingAssets")}} /> : null}
                            sections={understandSections}
                        />
                        <div className="mt-10 empty:hidden"><SystemDynamicsSection speciesProfileId={entry.speciesProfileId} animalName={entry.name} /></div>
                    </>
                )}
                stats={(
                    stats ? (
                        <AnimalStatsPanel
                            layout="wide"
                            speciesName={entry.name}
                            speciesSlug={entry.slug}
                            baseStats={stats}
                            effectiveStats={stats}
                            totalProgressionXP={growthContext.progress?.totalProgressionXP}
                            captureGrade={null}
                            settingTag={null}
                        >
                            {rankedPhotos}
                        </AnimalStatsPanel>
                    ) : rankedPhotos
                )}
                play={opensPlay ? (
                    <div className="flex flex-col gap-8">
                        {/* Its Trials with their loops (3.2). The Power and "Talk to it"
                            are the "Its lesson" block above, said once. */}
                        <SpeciesPlayPower
                            speciesProfileId={entry.speciesProfileId}
                            animalName={entry.name}
                            words={trialWords(companionWords)}
                            labels={{none: t("playNone"), all: t("playAll")}}
                        />
                        {/* The group's other animals, after this one's Trials. */}
                        <SpeciesGroupMembers
                            members={groupMembers}
                            labels={{
                                title: t("groupMembersTitle", {animal: entry.name}),
                                description: t("groupMembersDescription", {animal: entry.name}),
                                trial: t("groupMembersTrial", {title: "{title}"}),
                                openPlay: t("groupMembersOpenPlay")
                            }}
                        />
                    </div>
                ) : null}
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
                    title: t("askTitle"),
                    description: t("askDescription"),
                    placeholder: t("askPlaceholder"),
                    submit: t("askSubmit"),
                    noscript: t("askNoscript"),
                    layers: {
                        biology: {title: t("askLayerBiology"), caption: t("askLayerBiologyCaption")},
                        why: {title: t("askLayerWhy"), caption: t("askLayerWhyCaption")},
                        lesson: {title: t("askLayerLesson"), caption: t("askLayerLessonCaption")},
                        symbolism: {title: t("askLayerSymbolism"), caption: t("askLayerSymbolismCaption")}
                    }
                }}
            />

            {/* Its written comparisons, each with the other animal and what is measured. (New pairs are not being written: docs/ops/comparisons-off.md.) */}
            {writtenComparisons.length > 0 ? (
                <SpeciesLinkList
                    id="compare"
                    title={t("compareTitle", {animal: entry.name})}
                    items={writtenComparisons.map(({pair, other}) => {
                        const [animalA, animalB] = comparisonAnimalNames(pair);
                        return {
                            href: `/comparisons/${pair.slug}`,
                            title: pairWords("pairTitle", {animalA, animalB}),
                            text: pair.statCategories.slice(0, 3).map((stat) => stat.label).join(" · "),
                            picture: speciesPictureSrc(other.slug)
                        };
                    })}
                    rest={t("compareMore", {count: "{count}"})}
                    more={{href: "/comparisons", title: pairWords("back")}}
                />
            ) : null}

            <section id="where" className="scroll-mt-24">
                <h2 className="part-title">{t("whereTitle", {animal: theAnimal})}</h2>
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
                    <h3 className="part-title-sm mt-8">{t("wildSpottingTitle", {animal: anAnimal})}</h3>
                ) : null}
                <p className="mt-3 max-w-[44rem] leading-7 text-ink-200">{spottingContent.summary}</p>
                {spottingContent.locations.length > 0 ? (
                    <ul className="mt-3 flex max-w-[44rem] list-disc flex-col gap-1.5 pl-5 leading-7 text-ink-200">
                        {spottingContent.locations.map((item) => <li key={item}>{item.charAt(0).toUpperCase() + item.slice(1)}</li>)}
                    </ul>
                ) : null}
                {sightingPlaces.length > 0 ? (
                    <div className="mt-8 max-w-[44rem]">
                        <h3 className="part-title-sm">{t("whereSightingsTitle")}</h3>
                        {sightings?.threatened ? (
                            <p className="mt-2 text-ink-300">{t("whereSightingsThreatened", {animal: entry.name})}</p>
                        ) : null}
                        <ul className="rows mt-3">
                            {sightingPlaces.map((item) => (
                                <li key={item.key} className="row justify-between">
                                    <span className="font-semibold text-ink-100">{item.label}</span>
                                    <span className="text-right text-[0.9375rem] text-ink-300">
                                        {[item.months, item.sightings === 1 ? t("whereSightingOne") : t("whereSightingMany", {count: item.sightings})].filter(Boolean).join(" · ")}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
                {speciesGuides.length > 0 ? (
                    <div className="mt-8 max-w-[44rem]">
                        <h3 className="part-title-sm">{t("whereGuidesTitle", {animal: entry.name})}</h3>
                        <ul className="rows mt-3">
                            {speciesGuides.map((guide) => (
                                <li key={guide.id}>
                                    <Link href={guidePath(guide)} className="row">
                                        <span className="min-w-0 flex-1">
                                            <span className="block font-semibold text-ink-100">{guide.title}</span>
                                            <span className="block text-[0.9375rem] text-ink-300">{guide.areaLabel}</span>
                                        </span>
                                        <span className="shrink-0 font-semibold text-ink-100">{formatGuidePrice(guide.amountMinor, guide.currencyCode, locale)}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
                <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
                    <Link href="/locations" className="link">{t("whereLocationsCta")}</Link>
                    <Link href="/wildlife-guides" className="link">{t("whereExperiencesCta")}</Link>
                    <Link href={INSTAGRAM_IMPORT_PATH} className="link">{t("whereInstagramCta")}</Link>
                </p>
            </section>

            {/* Capturing your own comes after the Power (WEB-6), and after where to find one: what the app adds. */}
            <section aria-labelledby="capture-your-own">
                <h2 id="capture-your-own" className="part-title">{t("unlockCardTitle", {animal: entry.name})}</h2>
                <p className="part-intro">{t("unlockCardDescription", {animal: entry.name})}</p>
                <StoreLinks placement="species_footer" className="!mt-5 !justify-start" />
            </section>

            {/* The shared Ark (Part 4d): how many are aboard, its stored diet links, and the way there. */}
            <SpeciesArkSection slug={entry.slug} speciesProfileId={entry.speciesProfileId ?? null} name={entry.name} ark={speciesArk} />

            <SpeciesLinkList title={t("relatedTitle")} items={related.map(relatedAnimalLink)} />

            {primaryQuality && primaryQualitySlug ? (
                <SpeciesLinkList
                    title={t("moreWithPrincipleTitle", {principle: primaryQuality})}
                    items={relatedPowerSpecies.map(relatedAnimalLink)}
                    more={{href: `/qualities/${primaryQualitySlug}`, title: t("moreWithPrincipleHubLink", {principle: primaryQuality})}}
                />
            ) : null}

            {relatedBlogPosts.length > 0 || featuredRankings.length > 0 ? (
                <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
                    <SpeciesLinkList
                        small
                        title={t("relatedBlogTitle")}
                        items={relatedBlogPosts.map((post) => ({href: `/blog/${post.slug}`, title: post.title, text: post.description}))}
                    />
                    <SpeciesLinkList
                        small
                        title={t("featuredRankingsTitle")}
                        items={featuredRankings.flatMap((ranking) => {
                            const place = ranking.entries.find((item) => item.speciesSlug === entry.slug);
                            return place ? [{
                                href: `/tier-list/${ranking.slug}`,
                                title: getRankingTierListTitle(ranking),
                                text: `#${place.rank}. ${place.shortReason}`
                            }] : [];
                        })}
                    />
                </div>
            ) : null}
        </article>
    );
}

/** A related animal: its picture, its name and one line. */
function relatedAnimalLink(item: SpeciesEntry) {
    return {
        href: `/animals/${item.slug}`,
        title: item.name,
        text: cardLine(item.analysis.summary),
        picture: speciesPictureSrc(item.slug),
        alt: getSpeciesImageAltText(item, "thumbnail")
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
