import {animalTrials} from "@/data/animal-behaviours";
import {animalHybridsPagination, animalTrialsPagination, blogPagination, comparisonsPagination, tierListPagination, type HubPagination} from "@/data/hub-pagination";
import {getPublishedComparisons} from "@/data/comparison-library";
import {getAnimalHybridCards} from "@/data/animal-hybrid-cards";
import {WHAT_ANIMAL_AM_I_UPDATED_AT} from "@/data/what-animal-am-i-page";
import {ADVICE_FATIGUE_UPDATED} from "@/data/advice-fatigue";
import {HOW_IT_WORKS_UPDATED} from "@/data/how-it-works";
import {MetadataRoute} from "next";
import {localeConfig} from "@/i18n";
import {artworkUrl} from "@/lib/machine-copies/catalogue";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {serializeSitemapXml, uniqueSitemapEntries} from "@/lib/sitemap-xml";
import {useCases} from "@/data/use-cases";
import {collectorPages} from "@/data/collector-pages";
import {readBlogAddresses, readPublishedAddresses, type PublishedAddress} from "@/lib/admin-content";
import {answerPages} from "@/data/answer-pages";
import {challengeEntries} from "@/data/challenges";
import comparisonSnapshot from "@/data/published-seo-comparison-pages.json";
import closedSeoNamespaceSlugs from "@/data/closed-seo-namespace-slugs.json";
import {getRankingPage, rankingPages, RANKING_CANONICAL_BASE_PATH} from "@/data/rankings";
import {ARK_RANKING_SLUGS, arkRankingPath} from "@/data/ark-ranking-pages";
import {ARK_WEEK_WRITTEN, arkWeekIsOn} from "@/lib/ark-week/on";
import {readArkResults} from "@/lib/ark-week/results";
import {getTranslatedTierListHubPaths} from "@/data/tier-list-hub-translations";
import {translatedListPages} from "@/lib/translated-lists";
import {locationPages} from "@/data/locations";
import {isPlaceCollectionIndexable} from "@/data/location-places";
import {placeAnimalsSource} from "@/data/place-animals";
import {POKEMON_ANIMAL_CANONICAL_BASE_PATH, pokemonAnimalEntries, pokemonAnimalGenerations} from "@/data/pokemon-animal-counterparts";
import {publishedAnimalFusions} from "@/data/animal-fusions";
import {ANIMAL_HYBRID_CANONICAL_BASE_PATH, animalHybridEntries} from "@/data/animal-hybrids";
import {getQualityHubIndex, readBehaviorLessonIndex} from "@/data/species-behavior-lessons";
import {fetchAnimalCaseDates} from "@/lib/animal-cases-server";
import {caseAddresses} from "@/lib/lesson-case";
import {readPublishedVideoPages} from "@/lib/content-video/store";
import {videoWatchPath} from "@/lib/video-sitemap";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {getPublishedSpeciesForContent, speciesContentModifiedAt} from "@/lib/static-species-overlay";
import {isSpeciesPageIndexable} from "@/lib/species-indexability";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
import {ADMIN_SECTIONS, sitemapSectionOf, type SitemapSection} from "@/lib/sitemap-sections";
import {getSupabaseServiceKey} from "@/lib/supabase-http";
import {getDiscoverCapturePostsForSitemap} from "@/data/discover-timeline";
import {discoverPostPath} from "@/lib/discover-post";
import {legendaryEarthBeastEntries, LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH} from "@/data/legendary-earth-beasts";
import {getAllPublicWildlifeGuides} from "@/data/virtual-wildlife-guides";
import {locationsWithGuides} from "@/data/wildlife-guide-locations";
import {MIN_INDEXABLE_GUIDE_LIST, guidePath} from "@/lib/virtual-wildlife-guides";
import {listSupportArticles, getSupportArticlePath} from "@/lib/support-articles";
import {ABOUT_PATH, ANIMAL_SIMULATION_PATH, ANIMAL_SURVIVAL_PATH, ARK_FOOD_CHAIN_PATH, ARK_HOW_IT_WORKS_PATH, ARK_PAGES_UPDATED, ECOSYSTEM_SIMULATION_PATH, SIMULATION_PAGES_UPDATED, SURVIVAL_PAGE_UPDATED} from "@/lib/seo/ark-pages";
import {getTalkLandingPages} from "@/data/talk-landing-pages";

/** The Ark changes all day (an hourly world tick): its lastmod is the day the sitemap was built. */
function arkLastModified() {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** The day the Ark's rules were written: with the weekly Ark, a page of its own words. */
const rulesLastModified = () => new Date(arkWeekIsOn() ? ARK_WEEK_WRITTEN : ARK_PAGES_UPDATED);

/** Pages 2..n of a paged hub; page 1 is the hub URL listed on its own. */
function hubPageEntries(locale: string, pagination: HubPagination, total: number) {
    return Array.from({length: pagination.pageCount(total) - 1}, (_, index) => ({
        url: getAbsoluteUrl(locale, pagination.pagePath(index + 2))
    }));
}

// Pages whose route still exists but which next.config.js permanently redirects
// (consolidated into /animal-identifier-app). A sitemap must only list final
// URLs; these return a 308 with no <title>.
const PERMANENTLY_REDIRECTED_PATHS = new Set([
    "/ai-animal-scanner",
    "/use-cases/ai-animal-scanner-identification-app"
]);

function isPermanentlyRedirected(path: string) {
    return PERMANENTLY_REDIRECTED_PATHS.has(path);
}

function getSitemapChallengeEntries() {
    const allow = new Set(closedSeoNamespaceSlugs.comparisons ?? []);
    const bySlug = new Map<string, {slug: string; updatedAt: string}>();

    for (const entry of challengeEntries) {
        if (allow.size > 0 && !allow.has(entry.slug)) {
            continue;
        }
        bySlug.set(entry.slug, {
            slug: entry.slug,
            updatedAt: entry.updatedAt || entry.publishedAt
        });
    }

    for (const entry of comparisonSnapshot.entries as Array<{slug: string; updatedAt?: string; publishedAt?: string}>) {
        if (allow.size > 0 && !allow.has(entry.slug)) {
            continue;
        }
        if (!bySlug.has(entry.slug)) {
            bySlug.set(entry.slug, {
                slug: entry.slug,
                updatedAt: entry.updatedAt || entry.publishedAt || "2026-09-06"
            });
        }
    }

    return Array.from(bySlug.values());
}

let indexableSpecies: string[] | undefined;
/**
 * Species pages: exactly the slugs the route serves (its static params, the
 * Oct snapshot), and only those whose page is indexable. The live catalog
 * listed newer species the route 404s and thin ones it noindexes.
 * (Of the release's own data, so worked out once: it is most of the work.)
 */
function indexableSpeciesSlugs() {
    return indexableSpecies ??= Array.from(new Set(publishedSeoSlugs.animals)).filter((slug) => {
        const entry = getPublishedSpeciesForContent(slug);
        return entry !== null && entry.slug === slug && originalAnimalSlug(slug) === slug && isSpeciesPageIndexable(entry, slug);
    });
}

/** Posts and pages the admin writes, at the address `path` gives each. */
function publishedEntries(locale: string, published: PublishedAddress[], path: (slug: string) => string): MetadataRoute.Sitemap {
    return published.map(({slug, changed}) => ({url: getAbsoluteUrl(locale, path(slug)), ...(changed ? {lastModified: new Date(changed)} : {})}));
}

/** The sitemap's URLs. `unread`: the sections whose list was not read. They are short, and not to be published. */
export type SitemapUrls = {entries: Array<MetadataRoute.Sitemap[number] & {image?: string}>; unread: SitemapSection[]};

/** The URLs of `only` one section; or of all of them for the index, which a build makes and so does without what the admin writes. */
export async function buildSitemapEntries(only?: SitemapSection): Promise<SitemapUrls> {
    const unread: SitemapSection[] = only ? [] : [...ADMIN_SECTIONS];
    // A section's list from the database. No file is made without it: on a server this fails, and the file there is goes on being served.
    // A build has nothing to keep, and a database that is down is not to stop a release: it goes on, and says which are short.
    const listed = async <T>(section: SitemapSection, read: () => Promise<T[]>): Promise<T[]> => {
        if (only ? only !== section : unread.includes(section)) return [];
        return read().catch((error: unknown): T[] => {
            if (!isSeoSsgRemoteForbidden()) throw error;
            console.warn(`[sitemap] ${section} is left to the server:`, error instanceof Error ? error.message : error);
            unread.push(section);
            return [];
        });
    };
    const [blogPosts, managedPages, watchPages, behaviorLessons, discoverPosts, guideListings, caseDates] = await Promise.all([
        listed("blog", readBlogAddresses),
        // (The home page and the like wait for nobody: a build makes this section without the admin's pages, and the server adds them within the hour.)
        listed("pages", async () => isSeoSsgRemoteForbidden() || !getSupabaseServiceKey() ? [] : readPublishedAddresses("page", "public")),
        // Each page video's watch page (/videos/<type>/<slug>) and the /videos hub; English only.
        listed("videos", readPublishedVideoPages),
        listed("powers", readBehaviorLessonIndex),
        listed("captures", () => getDiscoverCapturePostsForSitemap(400)),
        // Empty until virtual guides go public; the RPC then lists only public guides.
        listed("locations", getAllPublicWildlifeGuides),
        // A lesson page's day is its full case's: the rest of a lesson carries no date that means a change of its words.
        (only && only !== "powers") || isSeoSsgRemoteForbidden() ? new Map<string, string>() : fetchAnimalCaseDates(3_600)
    ]);
    // Only quality pages the route serves, from the same list as their hub: catalog-only qualities have none.
    const qualityPages = getQualityHubIndex().map((quality) => `/qualities/${quality.principleSlug}`);
    const mergedChallengeEntries = getSitemapChallengeEntries();
    const servedLessonSlugs = new Set(publishedSeoSlugs.lessons);
    // Since the weekly Ark one of its two lists changes when a week is over, and the other when it is written again.
    const arkListDates = arkWeekIsOn() ? {"ark-survival": new Date((await readArkResults())?.endsAt ?? ARK_WEEK_WRITTEN), "ark-fastest-breeders": new Date(ARK_WEEK_WRITTEN)} : null;

    const localizedEntries = localeConfig.locales.flatMap((locale) => {
        // Keep /id in the sitemap as a real Indonesian homepage. Do not request
        // indexing of /id copies of English article bodies; those detail URLs
        // 308 to English and must not appear in hreflang.
        if (locale !== localeConfig.defaultLocale) {
            return [
                {url: getAbsoluteUrl(locale)},
                // Written in Indonesian too (src/data/advice-fatigue.ts, how-it-works.ts).
                {url: getAbsoluteUrl(locale, "/advice-fatigue"), lastModified: new Date(ADVICE_FATIGUE_UPDATED)},
                {url: getAbsoluteUrl(locale, "/how-it-works"), lastModified: new Date(HOW_IT_WORKS_UPDATED)},
                {url: getAbsoluteUrl(locale, "/qualities")},
                // Talk (docs/rich-chat/SPEC.md, section 4.1): a real Indonesian page too.
                {url: getAbsoluteUrl(locale, "/talk")},
                // The Ark (AnimalDex docs/ark-next.md, Part 4d): its words are in Indonesian too.
                {url: getAbsoluteUrl(locale, "/ark"), lastModified: arkLastModified(), changeFrequency: "hourly" as const, priority: 0.9},
                // SEO lane S3: the pages that explain it, written in Indonesian too.
                {url: getAbsoluteUrl(locale, ARK_HOW_IT_WORKS_PATH), lastModified: rulesLastModified()},
                {url: getAbsoluteUrl(locale, ARK_FOOD_CHAIN_PATH), lastModified: arkLastModified()},
                {url: getAbsoluteUrl(locale, ABOUT_PATH), lastModified: new Date(ARK_PAGES_UPDATED)},
                // The Ark as a simulation (SEO audit 2026-11-27), written in Indonesian too.
                {url: getAbsoluteUrl(locale, ANIMAL_SIMULATION_PATH), lastModified: new Date(SIMULATION_PAGES_UPDATED)},
                {url: getAbsoluteUrl(locale, ECOSYSTEM_SIMULATION_PATH), lastModified: new Date(SIMULATION_PAGES_UPDATED)},
                {url: getAbsoluteUrl(locale, ANIMAL_SURVIVAL_PATH), lastModified: new Date(SURVIVAL_PAGE_UPDATED)},
                // The world animal map, written in Indonesian too (src/lib/animal-map-page-words.ts).
                {url: getAbsoluteUrl(locale, "/animal-map"), lastModified: new Date(placeAnimalsSource.generatedAt)},
                ...qualityPages.map((path) => ({url: getAbsoluteUrl(locale, path)}))
            ];
        }

        const staticEntries: MetadataRoute.Sitemap = [
            {url: getAbsoluteUrl(locale)},
            // The full-screen chat. /talk/<slug> is noindex (its canonical is the species page), so /talk
            // and the landing pages (CC 5: the snapshot's species, indexable, English only) alone.
            {url: getAbsoluteUrl(locale, "/talk")},
            ...getTalkLandingPages().map((page) => ({url: getAbsoluteUrl(locale, `/talk/${page.slug}`), lastModified: new Date(page.updatedAt)})),
            // The shared Ark: live (an hourly tick), so its lastmod is the build day.
            // Priority under the home page only (2026-11-14: people search "AnimalDex Ark" for it).
            {url: getAbsoluteUrl(locale, "/ark"), lastModified: arkLastModified(), changeFrequency: "hourly" as const, priority: 0.9},
            // SEO lane S3: how the Ark works, who eats whom (its counts are live), and what AnimalDex is.
            {url: getAbsoluteUrl(locale, ARK_HOW_IT_WORKS_PATH), lastModified: rulesLastModified()},
            {url: getAbsoluteUrl(locale, ARK_FOOD_CHAIN_PATH), lastModified: arkLastModified()},
            {url: getAbsoluteUrl(locale, ABOUT_PATH), lastModified: new Date(ARK_PAGES_UPDATED)},
            // The Ark as a simulation (SEO audit 2026-11-27): the pages for "animal simulation" and "ecosystem simulation".
            {url: getAbsoluteUrl(locale, ANIMAL_SIMULATION_PATH), lastModified: new Date(SIMULATION_PAGES_UPDATED)},
            {url: getAbsoluteUrl(locale, ECOSYSTEM_SIMULATION_PATH), lastModified: new Date(SIMULATION_PAGES_UPDATED)},
            {url: getAbsoluteUrl(locale, ANIMAL_SURVIVAL_PATH), lastModified: new Date(SURVIVAL_PAGE_UPDATED)},
            {url: getAbsoluteUrl(locale, "/how-it-works"), lastModified: new Date(HOW_IT_WORKS_UPDATED)},
            {url: getAbsoluteUrl(locale, "/advice-fatigue"), lastModified: new Date(ADVICE_FATIGUE_UPDATED)},
            {url: getAbsoluteUrl(locale, "/what-animal-am-i"), lastModified: new Date(WHAT_ANIMAL_AM_I_UPDATED_AT)},
            {url: getAbsoluteUrl(locale, "/animals")},
            // Every animal guide as a plain link, on one page.
            {url: getAbsoluteUrl(locale, "/animals/a-z")},
            {url: getAbsoluteUrl(locale, "/use-cases")},
            {url: getAbsoluteUrl(locale, "/blog")},
            // (No more than /blog itself while the posts are not read: `listed`.)
            ...hubPageEntries(locale, blogPagination, blogPosts.length),
            {url: getAbsoluteUrl(locale, "/support")},
            {url: getAbsoluteUrl(locale, "/contact")},
            {url: getAbsoluteUrl(locale, "/earn-on-animaldex")},
            {url: getAbsoluteUrl(locale, "/creator-rewards")},
            {url: getAbsoluteUrl(locale, "/sponsor-a-challenge")},
            {url: getAbsoluteUrl(locale, "/wildlife-guides")},
            {url: getAbsoluteUrl(locale, "/branding")},
            {url: getAbsoluteUrl(locale, "/comparisons")},
            ...hubPageEntries(locale, comparisonsPagination, getPublishedComparisons().length),
            {url: getAbsoluteUrl(locale, "/animal-wisdom")},
            {url: getAbsoluteUrl(locale, RANKING_CANONICAL_BASE_PATH)},
            ...hubPageEntries(locale, tierListPagination, rankingPages.length + ARK_RANKING_SLUGS.length),
            // Translated hub pages (pt/es/fr) — not site locales, so they sit in
            // the default-locale branch at their literal paths.
            ...getTranslatedTierListHubPaths().map((path) => ({url: getAbsoluteUrl(locale, path)})),
            ...translatedListPages().map(({slug, path}) => {
                const page = getRankingPage(slug)!;
                return {url: getAbsoluteUrl(locale, path), lastModified: new Date(page.updatedAt || page.publishedAt)};
            }),
            {url: getAbsoluteUrl(locale, "/locations")},
            // Every location and its animals on one map: as new as the sighting records it is made from.
            {url: getAbsoluteUrl(locale, "/animal-map"), lastModified: new Date(placeAnimalsSource.generatedAt)},
            {url: getAbsoluteUrl(locale, "/qualities")},
            {url: getAbsoluteUrl(locale, "/animal-symbolism")},
            {url: getAbsoluteUrl(locale, "/animal-powers")},
            // Every lesson as a plain link, on one page.
            {url: getAbsoluteUrl(locale, "/animal-powers/a-z")},
            // /animal-frequencies/page/<n> is noindex (canonical: the hub) since
            // Nov 2026, so only the hub is listed; a noindex URL in a sitemap is
            // a Search Console error, not a hint.
            {url: getAbsoluteUrl(locale, "/animal-frequencies")},
            {url: getAbsoluteUrl(locale, "/animal-trials")},
            ...hubPageEntries(locale, animalTrialsPagination, animalTrials.length),
            {url: getAbsoluteUrl(locale, POKEMON_ANIMAL_CANONICAL_BASE_PATH)},
            {url: getAbsoluteUrl(locale, ANIMAL_HYBRID_CANONICAL_BASE_PATH)},
            ...hubPageEntries(locale, animalHybridsPagination, getAnimalHybridCards().length),
            {url: getAbsoluteUrl(locale, "/legal/privacy")},
            {url: getAbsoluteUrl(locale, "/legal/terms")},
            {url: getAbsoluteUrl(locale, "/legal/refunds")},
            {url: getAbsoluteUrl(locale, "/legal/ai-and-safety")},
            {url: getAbsoluteUrl(locale, "/legal/wildlife-guide-author-terms")},
            {url: getAbsoluteUrl(locale, "/legal/wildlife-guide-buyer-terms")}
        ];

        const useCaseEntries = useCases.filter((entry) => !isPermanentlyRedirected(`/use-cases/${entry.slug}`)).map((entry) => ({
            url: getAbsoluteUrl(locale, `/use-cases/${entry.slug}`),
            lastModified: new Date(entry.updatedAt)
        }));

        // The page's own dateModified, not the catalogue row's updated_at, which maintenance moves.
        const speciesPages = indexableSpeciesSlugs().map((slug) => ({
            url: getAbsoluteUrl(locale, `/animals/${slug}`),
            lastModified: new Date(speciesContentModifiedAt(getPublishedSpeciesForContent(slug)!)),
            image: artworkUrl(slug) ?? undefined
        }));

        const collectorLandingPages = collectorPages.map((entry) => ({
            url: getAbsoluteUrl(locale, `/${entry.slug}`)
        }));

        const blogEntries = publishedEntries(locale, blogPosts, (slug) => `/blog/${slug}`);
        const managedPageEntries = publishedEntries(locale, managedPages, (slug) => `/${slug}`);

        const answerPageEntries = answerPages.filter((entry) => !isPermanentlyRedirected(`/${entry.slug}`)).map((entry) => ({
            url: getAbsoluteUrl(locale, `/${entry.slug}`),
            lastModified: new Date(entry.updatedAt)
        }));

        const challengePageEntries = mergedChallengeEntries.map((entry) => ({
            url: getAbsoluteUrl(locale, `/comparisons/${entry.slug}`),
            lastModified: new Date(entry.updatedAt)
        }));

        const rankingPageEntries = [
            ...rankingPages.map((page) => ({
                url: getAbsoluteUrl(locale, `${RANKING_CANONICAL_BASE_PATH}/${page.slug}`),
                lastModified: new Date(page.updatedAt || page.publishedAt)
            })),
            // The Ark's two live rankings (`data/ark-ranking-pages.ts`): their numbers change by the hour, like /ark's.
            ...ARK_RANKING_SLUGS.map((slug) => ({
                url: getAbsoluteUrl(locale, arkRankingPath(slug)),
                ...(arkListDates ? {lastModified: arkListDates[slug]} : {lastModified: arkLastModified(), changeFrequency: "hourly" as const})
            }))
        ];

        const locationPageEntries = locationPages.map((page) => ({
            url: getAbsoluteUrl(locale, `/locations/${page.slug}`),
            lastModified: new Date(page.updatedAt || page.publishedAt),
            image: getAbsoluteAssetUrl(page.featuredImage.src)
        }));
        const locationPlacePageEntries = locationPages.flatMap((page) => {
            const entries: MetadataRoute.Sitemap = [];
            const lastModified = new Date(page.updatedAt || page.publishedAt);
            if (isPlaceCollectionIndexable(page.zoosAndParks)) {
                entries.push({url: getAbsoluteUrl(locale, `/locations/${page.slug}/zoos`), lastModified});
            }
            if (isPlaceCollectionIndexable(page.wildlifeReserves)) {
                entries.push({url: getAbsoluteUrl(locale, `/locations/${page.slug}/wildlife-reserves`), lastModified});
            }
            return entries;
        });
        const principlePageEntries = qualityPages.map((path) => ({url: getAbsoluteUrl(locale, path)}));
        // Only lesson pages the route serves (its static params); catalog-only
        // lessons 404 (e.g. /animal-powers/asian-fairy-bluebird, Oct 2026).
        const behaviorLessonPageEntries = behaviorLessons.filter((lesson) => servedLessonSlugs.has(lesson.slug) && originalLessonSlug(lesson.slug) === lesson.slug).map((lesson) => {
            const changed = caseAddresses(lesson.slug).map((address) => caseDates.get(address)).find(Boolean);
            return {
                url: getAbsoluteUrl(locale, `/animal-powers/${lesson.slug}`),
                ...(changed ? {lastModified: new Date(changed)} : {}),
                image: artworkUrl(lesson.slug) ?? undefined
            };
        });
        const pokemonAnimalGenerationEntries = pokemonAnimalGenerations.map((generation) => ({
            url: getAbsoluteUrl(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${generation.slug}`)
        }));
        const pokemonAnimalPageEntries = pokemonAnimalEntries.map((entry) => ({
            url: getAbsoluteUrl(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${entry.slug}`)
        }));
        const animalHybridPageEntries = animalHybridEntries.map((entry) => ({
            url: getAbsoluteUrl(locale, `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`),
            lastModified: new Date(entry.updatedAt)
        }));
        const animalFusionPageEntries = publishedAnimalFusions.map((entry) => ({
            url: getAbsoluteUrl(locale, `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`),
            lastModified: new Date(entry.updatedAt)
        }));
        const captureAnimalsAppEntry = {
            url: getAbsoluteUrl(locale, "/capture-animals-app"),
            lastModified: new Date("2026-07-06")
        };
        const legendaryEarthBeastHubEntry = {
            url: getAbsoluteUrl(locale, LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH),
            lastModified: new Date("2026-07-06")
        };
        const legendaryEarthBeastPageEntries = legendaryEarthBeastEntries.map((entry) => ({
            url: getAbsoluteUrl(locale, `${LEGENDARY_EARTH_BEASTS_CANONICAL_BASE_PATH}/${entry.slug}`),
            lastModified: new Date(entry.updatedAt || entry.publishedAt)
        }));
        const discoverPostEntries = discoverPosts.map((post) => ({
            url: getAbsoluteUrl(locale, discoverPostPath(post.postId)),
            lastModified: new Date(post.date),
            changeFrequency: "daily" as const,
            priority: post.hasVideoMedia ? 0.7 : 0.55
        }));
        const supportArticleEntries = listSupportArticles(locale).map((article) => ({
            url: getAbsoluteUrl(locale, getSupportArticlePath(article)),
            lastModified: new Date(article.updatedAt)
        }));
        const guideListingEntries = [
            ...guideListings.map((guide) => ({
                url: getAbsoluteUrl(locale, guidePath(guide)),
                ...(guide.publishedAt ? {lastModified: new Date(guide.publishedAt)} : {})
            })),
            // Only the place pages the page itself would index (enough guides).
            ...locationsWithGuides(guideListings, MIN_INDEXABLE_GUIDE_LIST).map((place) => ({
                url: getAbsoluteUrl(locale, `/wildlife-guides/${place.slug}`)
            }))
        ];

        return [
            ...staticEntries,
            ...useCaseEntries,
            ...speciesPages,
            ...collectorLandingPages,
            ...blogEntries,
            ...managedPageEntries,
            ...answerPageEntries,
            ...challengePageEntries,
            ...rankingPageEntries,
            ...locationPageEntries,
            ...locationPlacePageEntries,
            ...principlePageEntries,
            ...behaviorLessonPageEntries,
            ...pokemonAnimalGenerationEntries,
            ...pokemonAnimalPageEntries,
            ...animalHybridPageEntries,
            ...animalFusionPageEntries,
            captureAnimalsAppEntry,
            legendaryEarthBeastHubEntry,
            ...legendaryEarthBeastPageEntries,
            ...discoverPostEntries,
            ...supportArticleEntries,
            ...guideListingEntries,
            ...(watchPages.length ? [{url: getAbsoluteUrl(locale, "/videos")}] : []),
            ...watchPages.map((video) => ({url: getAbsoluteUrl(locale, videoWatchPath(video.type, video.slug)), lastModified: new Date(video.publishedAt)}))
        ];
    });

    const entries = uniqueSitemapEntries(localizedEntries);
    return {entries: only ? entries.filter(({url}) => sitemapSectionOf(url) === only) : entries, unread};
}

export {serializeSitemapXml, uniqueSitemapEntries} from "@/lib/sitemap-xml";
