import {Metadata} from "next";
import PageVideo from "@/app/[locale]/(composited)/_components/page-video/page-video";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import GuideRows from "@/app/[locale]/(composited)/locations/_components/guide-rows";
import LocationBreadcrumbs from "@/app/[locale]/(composited)/locations/_components/location-breadcrumbs";
import LocationHero from "@/app/[locale]/(composited)/locations/_components/location-hero";
import LocationAnimalsList from "@/app/[locale]/(composited)/locations/_components/location-animals-list";
import LocationAnimalsSchema from "@/app/[locale]/(composited)/locations/_components/location-animals-schema";
import LocationFaq from "@/app/[locale]/(composited)/locations/_components/location-faq";
import type {GuideLink} from "@/app/[locale]/(composited)/locations/_components/location-family";
import LocationRecordedAnimals from "@/app/[locale]/(composited)/locations/_components/location-recorded-animals";
import LocationBestFor from "@/app/[locale]/(composited)/locations/_components/location-best-for";
import LocationSpottingTips from "@/app/[locale]/(composited)/locations/_components/location-spotting-tips";
import LocationWildlifeGuides from "@/app/[locale]/(composited)/locations/_components/location-wildlife-guides";
import RelatedLocationsSection from "@/app/[locale]/(composited)/locations/_components/related-locations-section";
import {getBlogPost} from "@/data/blog";
import {blogHrefs} from "@/data/earn-economy";
import {getChallenge} from "@/data/challenges";
import {DATABASE_BACKED_LOCATION_SPECIES, getLocationPage, getRelatedLocations, locationPages} from "@/data/locations";
import {getLocationMap, getLocationMapSpeciesSlugs} from "@/data/location-maps";
import {getLocationCoordinate, getPlaceCoordinate} from "@/data/location-coordinates";
import {getLocationAncestors, getLocationChildren, getLocationCountryCode, getLocationNeighbours} from "@/data/location-family";
import type {LocationPage} from "@/data/location-types";
import {getResolvedSpeciesBySlug} from "@/data/database-species-pages";
import {getSpeciesTier} from "@/lib/species-tier";
import LocationHabitatMap, {type HabitatMapSpecies} from "@/app/[locale]/(composited)/locations/_components/location-habitat-map";
import LocationWildlifeMap from "@/app/[locale]/(composited)/locations/_components/location-wildlife-map";
import LocationCaptureProofSection from "@/app/[locale]/(composited)/locations/_components/location-capture-proof";
import {getLocationCaptureProof, type LocationCaptureSetting} from "@/data/location-captures";
import {discoverPostPath} from "@/lib/discover-post";
import {getPlaceGuideLocationName, isPlaceCollectionIndexable} from "@/data/location-places";
import {getRankingPage, getRankingTierListTitle} from "@/data/rankings";
import {ANIMAL_GROUP_LABELS, placeAnimalsSource} from "@/data/place-animals";
import {getPlaceSightings} from "@/data/place-sightings";
import {getSpeciesBySlug} from "@/data/species";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {getSpeciesArtworkDirectUrls, getSpeciesPictureName, hasSpeciesArtworkInSnapshot} from "@/data/species-artwork-index";
import {placeLabel} from "@/lib/animal-map";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {buildContentMetadata} from "@/lib/content-metadata";
import {nameFromSlug, packAnimals} from "@/lib/location-animal-list";
import {locationGuideWords} from "@/lib/location-guide-words";
import type {MapCapturePin, MapPlacePin, MapSightingPin} from "@/lib/location-map-pins";
import {animalsForItemList, guideSchemas, locationPhotoSchema, placeNodeId, placeSchemaType, schemaScript} from "@/lib/location-structured-data";
import {placePhraseOf} from "@/lib/location-titles";
import {animalsOfPlace} from "@/lib/machine-copies/place-records";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {articleAuthorship} from "@/lib/seo/structured-data";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getSiteUrl} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillLocationsWords, pageLocationsWords} from "@/lib/page-locations-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {speciesImagePath} from "@/lib/species-image-path";

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    // A guide whose text exists in English only has no Indonesian page: middleware.ts sends /id/locations/<slug> to it.
    return locationPages.flatMap((page) => (page.englishOnly ? ["en"] : ["en", "id"]).map((locale) => ({locale, slug: page.slug})));
}

type LocationPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

function assertLocationAnimalsHaveSpeciesPages() {
    const missingReferences = locationPages.flatMap((page) =>
        page.animalsToSpot
            .filter((animal) => (
                !getSpeciesBySlug(animal.speciesSlug)
                && !DATABASE_BACKED_LOCATION_SPECIES.has(animal.speciesSlug)
                && !isPublishedAnimalSlug(animal.speciesSlug)
            ))
            .map((animal) => `${page.slug}:${animal.speciesSlug}`)
    );

    if (missingReferences.length > 0) {
        throw new Error(
            `Location pages reference missing species pages: ${missingReferences.join(", ")}`
        );
    }
}

assertLocationAnimalsHaveSpeciesPages();

const guideLink = (page: LocationPage): GuideLink => page.englishOnly
    ? [page.slug, placeLabel(page.name), 1]
    : [page.slug, placeLabel(page.name)];

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

function getReadingMinutes(paragraphs: string[], animalsCount: number) {
    const words = paragraphs.join(" ").split(/\s+/).filter(Boolean).length + animalsCount * 18;

    return Math.max(3, Math.ceil(words / 225));
}

export async function generateMetadata({params}: LocationPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const location = getLocationPage(slug);

    if (!location) {
        return {};
    }

    const keywords = [
        ...location.searchIntents,
        location.name,
        ...location.animalsToSpot.slice(0, 5).map((entry) => getSpeciesBySlug(entry.speciesSlug)?.name || entry.speciesSlug)
    ];

    return buildContentMetadata({
        locale,
        pathname: `/locations/${location.slug}`,
        title: location.title,
        description: location.description,
        keywords,
        featuredImage: location.featuredImage,
        publishedAt: location.publishedAt,
        updatedAt: location.updatedAt,
        tags: [location.regionType, ...location.animalsToSpot.slice(0, 3).map((entry) => entry.speciesSlug)]
    });
}

export default async function LocationDetailPage({params}: LocationPageProps) {
    const {locale, slug} = params;
    const t = await getScopedTranslator(locale, "locations");
    const words = pageLocationsWords((await loadLocaleMessages(locale)).pageLocations);
    const guideWords = locationGuideWords(locale);
    const location = getLocationPage(slug);

    if (!location) {
        notFound();
    }
    const number = (value: number) => value.toLocaleString(locale);
    const placeName = placeLabel(location.name);
    // "in Zambia", "on Kangaroo Island"; Indonesian says "di" for all of them.
    const phrase = locale === "id" ? `di ${placeName}` : placePhraseOf(location);
    const hasZooGuide = isPlaceCollectionIndexable(location.zoosAndParks);
    const hasReserveGuide = isPlaceCollectionIndexable(location.wildlifeReserves);
    const placeGuideLocationName = getPlaceGuideLocationName(location.slug, location.name);
    // Every AnimalDex animal with open sighting records inside the place, and the ones known to live there without one.
    // Zoos have no such list.
    const {recorded, addedByHand} = animalsOfPlace(location.slug);

    // Location rosters mix the local species file with the indexed catalog, so each
    // animal is resolved the same way the species page resolves it.
    const resolvedAnimals = await Promise.all(location.animalsToSpot.map(async (animal) => {
        const species = await getResolvedSpeciesBySlug(animal.speciesSlug) ?? getSpeciesBySlug(animal.speciesSlug);

        if (!species) {
            return null;
        }

        return {
            ...animal,
            species
        };
    }));

    // One stale roster slug (a renamed or unindexed catalog species) used to
    // 404 the whole page — 12 of 40 locations went dark that way. Skip it; the
    // locations roster test catches stale slugs before deploy.

    const animals = resolvedAnimals.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

    const habitatMap = getLocationMap(location.slug);
    // Real pins only: a curated place appears when it has a resolved coordinate.
    const placePins: MapPlacePin[] = [
        ...(location.zoosAndParks ?? []),
        ...(location.wildlifeReserves ?? [])
    ].flatMap((place): MapPlacePin[] => {
        const coordinate = place.coordinates ?? getPlaceCoordinate(location.slug, place.name);
        return coordinate ? [[place.name, place.type, coordinate.lat, coordinate.lng, place.animalsToSpot.slice(0, 6).join(" · ")]] : [];
    });
    // Public captures inside the area, snapshotted at build time (no DB read in SSG).
    const captureProof = getLocationCaptureProof(location.slug);
    const captureSettingLabels: Record<LocationCaptureSetting, string | null> = {
        wild: t("capturesSettingWild"),
        zoo: t("capturesSettingZoo"),
        farm: t("capturesSettingFarm"),
        // Nobody could tell: the chip and the words are left out.
        unknown: null
    };
    const monthOf = (iso: string) => new Intl.DateTimeFormat(locale, {month: "short", year: "numeric"}).format(new Date(iso));
    const capturePins = (captureProof?.featured ?? []).map((capture): MapCapturePin => [
        capture.animalName,
        capture.lat,
        capture.lng,
        [captureSettingLabels[capture.setting], monthOf(capture.capturedAt)].filter(Boolean).join(" · "),
        discoverPostPath(`capture-${capture.captureId}`)
    ]);
    const recordedNames = new Map([...(recorded?.animals ?? []), ...addedByHand].map((animal) => [animal.slug, animal.name]));
    // The pins are pictures: an animal that nobody has drawn yet would be a "no image" sign on the map.
    const sightings = getPlaceSightings(location.slug)
        .filter((sighting) => isPublishedAnimalSlug(sighting.slug) && hasSpeciesArtworkInSnapshot(sighting.slug));
    const habitatMapEntries: Array<{speciesSlug: string; entry: NonNullable<Awaited<ReturnType<typeof getResolvedSpeciesBySlug>>>}> = [];

    if (habitatMap) {
        const animalsBySlug = new Map(animals.map((animal) => [animal.species.slug, animal.species]));

        for (const speciesSlug of getLocationMapSpeciesSlugs(habitatMap)) {
            const entry = animalsBySlug.get(speciesSlug) ?? await getResolvedSpeciesBySlug(speciesSlug) ?? getSpeciesBySlug(speciesSlug);

            if (entry) habitatMapEntries.push({speciesSlug, entry});
        }
    }

    // An animal with a picture of its own has it at /img/species/<slug>.webp, which the browser works out from the slug; a
    // few have it under another of their names. The rest borrow a relative's: their final storage URLs are resolved once
    // per page, so that each icon is one request instead of a redirect through /api/species-artwork and then the file.
    const borrowers = [
        ...animals.map((animal) => animal.species.slug),
        ...habitatMapEntries.map(({entry}) => entry.slug),
        ...sightings.map((sighting) => sighting.slug)
    ].filter((animalSlug) => !getSpeciesPictureName(animalSlug));
    const artworkUrls = await getSpeciesArtworkDirectUrls(borrowers);
    /** The picture's address where it does not follow from the slug. */
    const pictureElsewhere = (animalSlug: string) => {
        const name = getSpeciesPictureName(animalSlug);
        if (name) return name === animalSlug ? undefined : speciesImagePath(name);
        return artworkUrls.get(animalSlug) ?? getSpeciesArtworkRoute(animalSlug);
    };

    const sightingPins = sightings.map(({slug: animalSlug, lat, lng}): MapSightingPin => {
        const name = recordedNames.get(animalSlug) ?? getSpeciesBySlug(animalSlug)?.name ?? nameFromSlug(animalSlug);
        const picture = pictureElsewhere(animalSlug);
        return picture ? [animalSlug, name, lat, lng, picture] : [animalSlug, name, lat, lng];
    });
    const habitatMapSpecies = new Map(habitatMapEntries.map(({speciesSlug, entry}): [string, HabitatMapSpecies] => [speciesSlug, {
        slug: entry.slug,
        name: entry.name,
        tier: SHOWS_BATTLE_TIER ? getSpeciesTier(entry) : undefined,
        art: pictureElsewhere(entry.slug)
    }]));
    const relatedChallenges = (location.challengeSlugs || [])
        .map((challengeSlug) => getChallenge(challengeSlug))
        .filter((challenge): challenge is NonNullable<ReturnType<typeof getChallenge>> => Boolean(challenge))
        .filter((challenge) => getSpeciesBySlug(challenge.animalASlug) && getSpeciesBySlug(challenge.animalBSlug))
        .map((challenge) => ({href: `/comparisons/${challenge.slug}`, title: challenge.title, note: challenge.quickVerdict}));
    const relatedRankings = (location.rankingSlugs || [])
        .map((rankingSlug) => getRankingPage(rankingSlug))
        .filter((page): page is NonNullable<ReturnType<typeof getRankingPage>> => Boolean(page))
        .map((page) => ({href: `/tier-list/${page.slug}`, title: getRankingTierListTitle(page), note: page.description}));
    const relatedBlogPosts = (location.blogSlugs || [])
        .map((blogSlug) => getBlogPost(blogSlug))
        .filter((post): post is NonNullable<ReturnType<typeof getBlogPost>> => Boolean(post))
        .map((post) => ({href: `/blog/${post.slug}`, title: post.title, note: post.description}));
    // A province links up to its country, a park to its island: nearest first here, outermost first in the breadcrumb.
    const ancestors = getLocationAncestors(location.slug);
    const byName = (a: LocationPage, b: LocationPage) => placeLabel(a.name).localeCompare(placeLabel(b.name), "en");
    const family = ([
        [guideWords.familyPartOf, ancestors],
        [fillLocationsWords(guideWords.familyInside, {place: location.name}), [...getLocationChildren(location.slug)].sort(byName)],
        [guideWords.familyNearby, getLocationNeighbours(location.slug)]
    ] as [string, LocationPage[]][])
        .filter(([, guides]) => guides.length > 0)
        .map(([label, guides]): [string, GuideLink[]] => [label, guides.map(guideLink)]);
    const guideUrl = (page: LocationPage, language = locale) => getAbsoluteUrl(page.englishOnly ? "en" : language, `/locations/${page.slug}`);
    const pageUrl = guideUrl(location);
    const locationCoordinate = getLocationCoordinate(location.slug);
    const schemas = guideSchemas({
        page: {...location, name: placeName, keywords: location.searchIntents},
        locale,
        pageUrl,
        englishUrl: guideUrl(location, "en"),
        coordinate: locationCoordinate,
        around: ancestors.map((page) => ({name: placeLabel(page.name), regionType: page.regionType, englishUrl: guideUrl(page, "en"), url: guideUrl(page)})),
        countryCode: getLocationCountryCode(location.slug),
        photo: locationPhotoSchema(location.featuredImage, getAbsoluteAssetUrl),
        fallbackImage: getAbsoluteAssetUrl(location.featuredImage.src),
        authorship: articleAuthorship(),
        crumbs: [
            {name: "AnimalDex", url: getAbsoluteUrl(locale)},
            {name: t("title"), url: getAbsoluteUrl(locale, "/locations")},
            ...[...ancestors].reverse().map((page) => ({name: placeLabel(page.name), url: guideUrl(page)})),
            {name: location.title, url: pageUrl}
        ]
    });
    const listedAnimals = animalsForItemList(
        animals.map((animal) => ({slug: animal.species.slug, name: animal.species.name})),
        recorded?.animals ?? []
    );
    // Always true whatever the live Guide inventory is, so it can sit in static HTML.
    const findGuideFaq = {
        question: t("findGuideFaqQuestion", {location: location.name}),
        answer: t("findGuideFaqAnswer", {location: location.name})
    };
    const captureFaq = captureProof ? {
        question: t("capturesFaqQuestion", {location: location.name}),
        answer: t("capturesFaqAnswer", {
            location: location.name,
            captures: number(captureProof.captureCount),
            species: number(captureProof.speciesCount),
            examples: captureProof.species.slice(0, 4).map((species) => species.name.toLowerCase()).join(", ")
        })
    } : null;
    const faqItems = location.faq && location.faq.length > 0
        ? [...location.faq, ...(captureFaq ? [captureFaq] : []), findGuideFaq]
        : [];
    const readingMinutes = getReadingMinutes([
        location.quickAnswer,
        ...location.introduction,
        ...location.whyItMatters,
        ...location.bestFor,
        ...location.spottingTips,
        ...(location.faq || []).flatMap((item) => [item.question, item.answer])
    ], animals.length);

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            {/* A guide covers many animals, so the question picks the subject. */}
            <AskSubjectBridge title={placeName} summary={location.description} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaScript(schemas)}} />
            <LocationAnimalsSchema pageUrl={pageUrl} siteUrl={getSiteUrl()} name={fillLocationsWords(guideWords.animalsIn, {phrase})} packed={packAnimals(listedAnimals)} total={(recorded?.total ?? 0) + addedByHand.length} />

            <LocationHero
                breadcrumbs={(
                    <LocationBreadcrumbs
                        words={words}
                        items={[
                            {href: "/locations", label: t("title")},
                            ...[...ancestors].reverse().map((page) => ({href: `/locations/${page.slug}`, label: placeLabel(page.name), englishOnly: page.englishOnly})),
                            {label: t(`types.${location.regionType}`)},
                            {label: placeName}
                        ]}
                    />
                )}
                title={location.title}
                description={location.description}
                featuredImage={location.featuredImage}
                facts={[
                    [t("nameLabel"), placeName],
                    [t("readingTime"), t("readingTimeValue", {minutes: readingMinutes})],
                    [t("animalsToSpotTitle"), String(animals.length)],
                    [t("updated"), formatDate(locale, location.updatedAt || location.publishedAt)]
                ]}
                recorded={recorded ? {
                    label: fillLocationsWords(guideWords.animalsCounted, {phrase}),
                    value: fillLocationsWords(guideWords.recordedSpecies, {count: number(recorded.total + addedByHand.length)}),
                    link: guideWords.recordedSeeList
                } : null}
            />

            {locale === "en" ? (
                <div className="editorial empty:hidden [&>section]:mb-0">
                    <PageVideo
                        type="location"
                        slug={location.slug}
                        pageTitle={location.title}
                        pageDescription={location.description}
                        pageUrl={pageUrl}
                        copy={{kicker: "Watch the guide", blurb: `What you can see in ${location.name}, and where to look, in under a minute.`, footnote: "AI-narrated, with motion added to some images."}}
                    />
                </div>
            ) : null}

            <section className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]" aria-labelledby="location-quick-answer">
                <div className="max-w-[44rem]">
                    <h2 id="location-quick-answer" className="part-title">{t("quickAnswerTitle")}</h2>
                    <p className="mt-3 text-lg leading-8 text-white">{location.quickAnswer}</p>
                    <div className="mt-4 grid gap-3 text-base leading-7 text-ink-200">
                        {location.introduction.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                    </div>
                </div>
                <div>
                    <h3 className="part-title-sm">{t("topAnimalsTitle")}</h3>
                    <ul className="picks mt-4">
                        {animals.slice(0, 3).map((animal, index) => (
                            <li key={index}>
                                <Link href={`/animals/${originalAnimalSlug(animal.species.slug)}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element -- species pictures come from the artwork store, ready-made */}
                                    <img src={pictureElsewhere(animal.species.slug) ?? speciesImagePath(animal.species.slug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                                    <div>
                                        <h4>{animal.species.name}</h4>
                                        <p>{animal.rarityHint || animal.whyItFits}</p>
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            {(hasZooGuide || hasReserveGuide) && (
                <GuideRows
                    title={t("exploreAnimalPlacesTitle", {location: placeGuideLocationName})}
                    intro={t("exploreAnimalPlacesDescription")}
                    rows={[
                        ...(hasZooGuide ? [{href: `/locations/${location.slug}/zoos`, title: t("zoosIn", {location: placeGuideLocationName}), note: t("zoosLinkDescription")}] : []),
                        ...(hasReserveGuide ? [{href: `/locations/${location.slug}/wildlife-reserves`, title: t("reservesIn", {location: placeGuideLocationName}), note: t("reservesLinkDescription")}] : [])
                    ]}
                />
            )}

            <section>
                <h2 className="part-title">{t("whyItMattersTitle")}</h2>
                <div className="mt-3 grid gap-x-12 gap-y-4 text-base leading-7 text-ink-200 md:grid-cols-2">
                    {location.whyItMatters.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                </div>
            </section>

            {habitatMap ? (
                <LocationHabitatMap
                    map={habitatMap}
                    species={habitatMapSpecies}
                    zoneLabel={t("habitatZoneLabel")}
                    speciesCountLabel={(count) => count === 1 ? t("habitatZoneSpeciesCountOne") : t("habitatZoneSpeciesCount", {count: String(count)})}
                    words={words}
                />
            ) : null}

            {/* The habitat map answers "which part of the region"; this one pins the real places you can book and the
                animals recorded around them, so both sections earn their space. */}
            {locationCoordinate ? (
                <section>
                    <h2 className="part-title">{t("mapTitle", {location: location.name})}</h2>
                    <p className="part-intro mb-5">
                        {[
                            // "Each pin is a real place" is only true while the places are the only pins.
                            !placePins.length || sightingPins.length ? t("mapDescriptionRegion") : t("mapDescription"),
                            sightingPins.length ? guideWords.mapSightings : ""
                        ].filter(Boolean).join(" ")}
                    </p>
                    <LocationWildlifeMap
                        key={location.slug}
                        center={{lat: locationCoordinate.lat, lng: locationCoordinate.lng}}
                        zoom={locationCoordinate.zoom}
                        places={placePins}
                        sightings={sightingPins}
                        captures={capturePins}
                        labels={{
                            legend: guideWords.legendLabel,
                            places: guideWords.legendPlaces,
                            sightings: guideWords.legendSightings,
                            captures: guideWords.legendCaptures,
                            recordedNear: guideWords.pinRecordedNear,
                            openAnimal: guideWords.pinOpenAnimal,
                            openCapture: t("capturesViewPost")
                        }}
                    />
                    <p className="label-sm mt-3 max-w-[44rem]">
                        {[t("mapFootnote"), capturePins.length ? t("capturesMapLegend") : ""].filter(Boolean).join(" ")}
                    </p>
                    {/* One map with 642 addresses: a crawler needs the page itself once, and finds it in the menu. */}
                    <Link href={`/animal-map?location=${location.slug}`} rel="nofollow" className="link mt-3 block w-fit">
                        {guideWords.mapOnAnimalMap}
                    </Link>
                </section>
            ) : null}

            {captureProof ? (
                <LocationCaptureProofSection
                    locale={locale}
                    labels={{
                        title: t("capturesTitle", {location: location.name}),
                        description: t("capturesDescription"),
                        speciesTitle: t("capturesSpeciesTitle"),
                        speciesDescription: t("capturesSpeciesDescription"),
                        speciesCount: t("capturesSpeciesCount", {count: "{count}"}),
                        speciesCountOne: t("capturesSpeciesCountOne"),
                        featuredTitle: t("capturesFeaturedTitle"),
                        settings: captureSettingLabels,
                        imageAlt: t("capturesImageAlt", {animal: "{animal}", area: "{area}"}),
                        footnote: t("capturesFootnote")
                    }}
                    stats={[
                        [number(captureProof.captureCount), t(captureProof.captureCount === 1 ? "capturesStatCapturesOne" : "capturesStatCaptures")],
                        [number(captureProof.speciesCount), t("capturesStatSpecies")],
                        [number(captureProof.collectorCount), t(captureProof.collectorCount === 1 ? "capturesStatCollectorsOne" : "capturesStatCollectors")],
                        [number(captureProof.wildCount), t(captureProof.wildCount === 1 ? "capturesStatWildOne" : "capturesStatWild")]
                    ]}
                    cards={captureProof.featured.map((capture) => ({
                        id: capture.captureId,
                        slug: capture.speciesSlug,
                        animal: capture.animalName,
                        setting: capture.setting,
                        area: capture.area,
                        month: monthOf(capture.capturedAt),
                        by: t("capturesBy", {name: capture.collectorName}),
                        ...(capture.collectorHandle ? {handle: capture.collectorHandle} : {})
                    }))}
                    species={captureProof.species.map((species) => [species.slug, species.name, species.count])}
                />
            ) : null}

            <LocationAnimalsList
                title={t("animalsToSpotTitle")}
                rarityLabel={t("rarityHintLabel")}
                moreLabel={guideWords.hubMoreAnimals}
                items={animals.map(({species, whyItFits, rarityHint}) => ({
                    slug: species.slug,
                    name: species.name,
                    latin: species.analysis.scientificName || undefined,
                    why: whyItFits,
                    note: rarityHint,
                    art: pictureElsewhere(species.slug),
                    tier: SHOWS_BATTLE_TIER ? getSpeciesTier(species) : undefined
                }))}
            />

            {recorded ? (
                <LocationRecordedAnimals
                    title={fillLocationsWords(guideWords.recordedTitle, {phrase})}
                    intro={[
                        fillLocationsWords(guideWords.recordedIntro, {count: number(recorded.total)}),
                        addedByHand.length > 0 && fillLocationsWords(addedByHand.length === 1 ? guideWords.recordedMoreOne : guideWords.recordedMore, {
                            count: number(addedByHand.length),
                            total: number(recorded.total + addedByHand.length)
                        })
                    ].filter(Boolean).join(" ")}
                    source={{label: guideWords.recordedSource, name: placeAnimalsSource.name, url: placeAnimalsSource.url, text: guideWords.recordedSourceText}}
                    groups={[
                        ...recorded.groups.map(({group, animals: members}) => ({label: ANIMAL_GROUP_LABELS[group][locale === "id" ? "id" : "en"], members})),
                        ...(addedByHand.length ? [{label: guideWords.recordedWithout, members: addedByHand}] : [])
                    ].map(({label, members}) => [label, number(members.length), packAnimals(members)])}
                />
            ) : null}

            <div className="grid gap-x-12 gap-y-12 md:grid-cols-2">
                <LocationBestFor title={t("bestForTitle")} items={location.bestFor} />
                <LocationSpottingTips title={t("spottingTipsTitle")} items={location.spottingTips} />
            </div>

            {/* Live virtual guides are read at view time: this page is static and never
                revalidates, and SEO SSG may not make remote reads. */}
            <section id="wildlife-guides" className="scroll-mt-24" aria-labelledby="location-wildlife-guides">
                <h2 id="location-wildlife-guides" className="part-title">
                    {t("wildlifeGuidesTitle", {location: location.name})}
                </h2>
                <p className="part-intro">{t("wildlifeGuidesDescription")}</p>
                <div className="mt-4 max-w-3xl">
                    <LocationWildlifeGuides
                        slug={location.slug}
                        locale={locale}
                        labels={{
                            checking: t("wildlifeGuidesChecking", {location: location.name}),
                            found: t("wildlifeGuidesFound", {location: location.name}),
                            none: t("wildlifeGuidesNone", {location: location.name}),
                            unavailable: t("wildlifeGuidesUnavailable"),
                            browseAll: t("wildlifeGuidesBrowseAll")
                        }}
                    />
                </div>
                <h3 className="part-title-sm mt-8">{t("chooseGuideTitle", {location: location.name})}</h3>
                <ul className="mt-3 grid max-w-[44rem] list-disc gap-2 pl-5 text-base leading-7 text-ink-200">
                    <li>{t("chooseGuideTipOne")}</li>
                    <li>{t("chooseGuideTipTwo")}</li>
                    <li>{t("chooseGuideTipThree")}</li>
                </ul>
                <Link href={blogHrefs.chooseLocalGuide} className="link mt-3 inline-block py-1">
                    {t("chooseGuideReadMore")}
                </Link>
                <div className="mt-5 flex flex-wrap gap-2">
                    <Link href={`/wildlife-guides/${location.slug}`} className="btn btn-second btn-sm">
                        {t("wildlifeGuidesCta", {location: location.name})}
                    </Link>
                    <Link href="/earn-on-animaldex" className="btn btn-second btn-sm">
                        {t("ownGuideCta")}
                    </Link>
                </div>
            </section>

            <section>
                <h2 className="part-title">{t("ctaTitle", {location: location.name})}</h2>
                <p className="part-intro">{t("ctaDescription", {location: location.name})}</p>
                <StoreLinks className="!mt-5 !justify-start" />
                <p className="label-sm mt-3">{[t("ctaSupportOne"), t("ctaSupportTwo"), t("ctaSupportThree")].join(" · ")}</p>
            </section>

            <div className="grid gap-12 lg:grid-cols-2">
                <GuideRows id="related" title={t("relatedChallengesTitle")} intro={t("relatedChallengesDescription")} rows={relatedChallenges} />
                <GuideRows title={t("relatedRankingsTitle")} intro={t("relatedRankingsDescription")} rows={relatedRankings} />
                <GuideRows title={t("relatedBlogTitle")} intro={t("relatedBlogDescription")} rows={relatedBlogPosts} />
                <RelatedLocationsSection
                    title={t("relatedLocationsTitle")}
                    description={t("relatedLocationsDescription")}
                    items={getRelatedLocations(location.slug, 3)}
                    family={family}
                />
            </div>

            {faqItems.length > 0 && (
                <LocationFaq
                    title={t("faqTitle")}
                    items={faqItems.map(({question, answer}) => [question, answer])}
                    pageUrl={pageUrl}
                    locale={locale}
                    place={[placeSchemaType(location), placeNodeId(guideUrl(location, "en"))]}
                />
            )}

            <Link href="/locations" className="link w-fit">
                {t("back")}
            </Link>
        </article>
    );
}
