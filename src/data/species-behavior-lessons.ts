import {getSpeciesBySlug, speciesEntries, SpeciesEntry} from "@/data/species";
import {
    buildLegendaryBehaviorLessonFromSeed,
    getLegendaryCatalogSeedByBeastSlug,
    getLegendaryCatalogSeedByBiologyLandingSlug
} from "@/data/legendary-earth-beasts-catalog-seed";
import {
    BehavioralPrincipleProfile,
    getBehavioralPrincipleProfile
} from "@/data/species-behavioral-principles";
import {getSystemsIntelligenceBySpeciesSlug, speciesSystemsIntelligence} from "@/data/species-systems-intelligence";
import {buildUsefulApplicationSentence} from "@/data/species-useful-application";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import authoredLessonDetails from "@/data/published-species-lesson-details.json";
import {addressesOf, currentAddress} from "@/lib/current-address";
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";
import {besidesLesson} from "@/lib/lesson-lines";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {getSnapshotLessonBySlug} from "@/lib/published-seo-page-data";
import {appWordsOfQualityPage, qualityPageSlug, toQualitySlug as toPrincipleSlug} from "@/lib/quality-pages";
import {originalLessonSlug} from "@/lib/same-animal-pages";
import {isTemplateSystemsText} from "@/lib/animal-meaning-sections";
import {getCatalogSpeciesPower, storedLessonSlug} from "@/lib/species-power";
import {assertNoRemoteDuringSeoSsg} from "@/lib/seo-ssg-remote-guard";
import {getSupabaseHeaders, getSupabaseServerReadKey, getSupabaseUrl, READ_TIMEOUT_MS} from "@/lib/supabase-http";

const BEHAVIOR_LESSONS_REVALIDATE_SECONDS = 86400;
/** For the list of all lessons, which this process keeps itself: only how soon a page that had to do without it is made again. */
const LESSON_LIST_REVALIDATE_SECONDS = 300;

export type SpeciesBehaviorLesson = {
    slug: string;
    displayName: string;
    normalizedIdentityKey: string;
    principleName: string;
    principleExpression: string | null;
    coreLesson: string;
    biologicalBasis: string;
    shortMotto: string;
    bestUseCases: string[];
    applicationExample: string;
    imageFile: string | null;
    source: "catalog" | "local";
};

export type PrincipleHub = {
    principle: string;
    principleSlug: string;
    speciesCount: number;
    speciesSlugs: string[];
    sampleMotto: string;
    lessons: SpeciesBehaviorLesson[];
    catalogLessonCount: number;
};

export type ResolvedSpeciesBehaviorProfile = BehavioralPrincipleProfile & {
    hasCatalogLesson: boolean;
    hasLessonPage: boolean;
    clusterPrinciple: string | null;
    clusterPrincipleSlug: string | null;
};

function getClusterProfile(localProfile: BehavioralPrincipleProfile | null) {
    if (!localProfile) {
        return {clusterPrinciple: null, clusterPrincipleSlug: null};
    }

    return {
        clusterPrinciple: localProfile.browseCluster,
        clusterPrincipleSlug: localProfile.browseClusterSlug
    };
}

type SpeciesCatalogLessonRow = {
    landing_page_slug?: string | null;
    display_name?: string | null;
    normalized_identity_key?: string | null;
    principle_name?: string | null;
    principle_expression?: string | null;
    core_lesson?: string | null;
    biological_basis?: string | null;
    short_motto?: string | null;
    best_use_cases?: unknown;
    generation_metadata?: unknown;
};

type SpeciesBehaviorPrincipleRow = {
    species_profile_id?: string | null;
    application_example?: string | null;
};

type SpeciesProfileLessonIdentityRow = {
    id?: string | null;
    landing_page_slug?: string | null;
};

const websiteSlugs = new Set(speciesEntries.map((entry) => entry.slug));

function parseBestUseCases(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function parseImageFile(value: unknown): string | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return null;
    }

    const imageFile = (value as {image_file?: unknown}).image_file;
    return typeof imageFile === "string" && imageFile.trim() ? imageFile.trim() : null;
}

function buildFallbackApplicationExample(slug: string, ...lessonText: Array<string | null | undefined>) {
    return buildUsefulApplicationSentence(slug, lessonText.filter(Boolean).join(" "));
}

/** The address the catalogue has for a lesson's animal, which after a rename may still be the one from before. */
function catalogAddressOf(row: SpeciesCatalogLessonRow) {
    return row.landing_page_slug?.trim() ?? row.normalized_identity_key?.trim().replace(/_/g, "-");
}

function normalizeLessonRow(
    row: SpeciesCatalogLessonRow,
    applicationExamples: ReadonlyMap<string, string> = new Map()
): SpeciesBehaviorLesson | null {
    const known = catalogAddressOf(row);
    const slug = known && currentAddress(known);

    if (!known || !slug || !row.core_lesson?.trim() || !row.principle_name?.trim()) {
        return null;
    }

    const speciesEntry = getSpeciesBySlug(slug);

    return {
        slug,
        displayName: speciesEntry?.name ?? row.display_name?.trim() ?? slug,
        normalizedIdentityKey: row.normalized_identity_key?.trim() ?? slug.replace(/-/g, "_"),
        principleName: row.principle_name.trim(),
        principleExpression: besidesLesson(row.principle_expression, row.core_lesson),
        coreLesson: row.core_lesson.trim(),
        biologicalBasis: row.biological_basis?.trim() ?? "",
        shortMotto: row.short_motto?.trim() ?? "",
        bestUseCases: parseBestUseCases(row.best_use_cases),
        applicationExample: applicationExamples.get(known) ?? buildFallbackApplicationExample(
            slug,
            row.principle_name,
            row.principle_expression,
            row.core_lesson,
            row.biological_basis,
            row.short_motto
        ),
        imageFile: parseImageFile(row.generation_metadata),
        source: "catalog"
    };
}

function buildLocalBehaviorLesson(entry: SpeciesEntry, profile: BehavioralPrincipleProfile): SpeciesBehaviorLesson {
    return {
        slug: entry.slug,
        displayName: entry.name,
        normalizedIdentityKey: entry.normalizedIdentityKey ?? entry.slug.replace(/-/g, "_"),
        principleName: profile.principle,
        principleExpression: besidesLesson(profile.principleExpression, profile.coreLesson),
        coreLesson: profile.coreLesson,
        biologicalBasis: profile.biologicalBasis,
        shortMotto: profile.motto,
        bestUseCases: profile.bestFor,
        applicationExample: profile.applicationExample ?? buildFallbackApplicationExample(
            entry.slug,
            profile.principle,
            profile.principleExpression,
            profile.coreLesson,
            profile.biologicalBasis,
            profile.motto
        ),
        imageFile: null,
        source: "local"
    };
}

function buildLocalBehaviorLessonsForWebsite(): SpeciesBehaviorLesson[] {
    return speciesEntries
        .map((entry) => {
            const systemsEntry = getSystemsIntelligenceBySpeciesSlug(entry.slug);
            const profile = getBehavioralPrincipleProfile(entry.slug, systemsEntry, speciesSystemsIntelligence);
            return profile ? buildLocalBehaviorLesson(entry, profile) : null;
        })
        .filter((lesson): lesson is SpeciesBehaviorLesson => Boolean(lesson));
}

let localBehaviorLessons: SpeciesBehaviorLesson[] | null = null;

function getLocalBehaviorLessonsForWebsite() {
    localBehaviorLessons ??= buildLocalBehaviorLessonsForWebsite();
    return localBehaviorLessons;
}

function mergeCatalogAndLocalLessons(catalogLessons: SpeciesBehaviorLesson[]): SpeciesBehaviorLesson[] {
    const catalogSlugs = new Set(catalogLessons.map((lesson) => lesson.slug));
    const localLessons = getLocalBehaviorLessonsForWebsite().filter((lesson) => !catalogSlugs.has(lesson.slug));

    return [...catalogLessons, ...localLessons].sort((left, right) => left.displayName.localeCompare(right.displayName));
}

function buildLegendarySeedBehaviorLesson(seed: ReturnType<typeof getLegendaryCatalogSeedByBeastSlug>) {
    if (!seed) return null;

    const lesson = buildLegendaryBehaviorLessonFromSeed(seed);

    return {
        slug: seed.beastSlug,
        displayName: seed.displayName,
        normalizedIdentityKey: seed.normalizedIdentityKey,
        principleName: lesson.principleName,
        principleExpression: besidesLesson(lesson.principleExpression, lesson.coreLesson),
        coreLesson: lesson.coreLesson,
        biologicalBasis: lesson.biologicalBasis,
        shortMotto: lesson.shortMotto,
        bestUseCases: lesson.bestUseCases,
        applicationExample: buildFallbackApplicationExample(
            seed.beastSlug,
            lesson.principleName,
            lesson.principleExpression,
            lesson.coreLesson,
            lesson.biologicalBasis,
            lesson.shortMotto
        ),
        imageFile: null,
        source: "catalog" as const
    };
}

async function fetchCatalogLessonBySlug(slug: string): Promise<SpeciesBehaviorLesson | null> {
    assertNoRemoteDuringSeoSsg(`species_catalog_v1.lesson:${slug}`);
    const legendarySeed = getLegendaryCatalogSeedByBeastSlug(slug) ?? getLegendaryCatalogSeedByBiologyLandingSlug(slug);
    const legendaryLesson = buildLegendarySeedBehaviorLesson(legendarySeed);

    if (legendaryLesson) {
        return legendaryLesson;
    }

    const config = getSupabaseConfig();

    if (!config) {
        return null;
    }

    const addresses = addressesOf(slug);
    const searchParams = new URLSearchParams({
        select: "landing_page_slug,display_name,normalized_identity_key,principle_name,principle_expression,core_lesson,biological_basis,short_motto,best_use_cases",
        or: `(${addresses.map((address) => `landing_page_slug.eq.${address},normalized_identity_key.eq.${address.replace(/-/g, "_")}`).join(",")})`,
        core_lesson: "not.is.null",
        // (A renamed animal: of everything under one of its addresses, a row with a number first.)
        ...(addresses.length > 1 ? {order: "animaldex_number.asc.nullslast"} : {}),
        limit: String(addresses.length > 1 ? 2 * addresses.length : 1)
    });

    try {
        const response = await fetch(`${config.supabaseUrl}/rest/v1/species_catalog_v1?${searchParams.toString()}`, {
            headers: config.headers,
            next: {revalidate: BEHAVIOR_LESSONS_REVALIDATE_SECONDS}
        });

        if (!response.ok) {
            return null;
        }

        const rows = await response.json() as SpeciesCatalogLessonRow[];
        // (The page's own row, else one the name asked for is the identity of. An old name can be another animal's identity by now.)
        const row = addresses.length === 1 ? rows[0] : rows.find((one) => currentAddress(catalogAddressOf(one) ?? "") === currentAddress(slug))
            ?? rows.find((one) => one.landing_page_slug === slug || one.normalized_identity_key === slug.replace(/-/g, "_"));
        if (!row) {
            return null;
        }

        return normalizeLessonRow(row);
    } catch {
        return null;
    }
}

async function fetchApplicationExamplesFromSupabase(
    config: NonNullable<ReturnType<typeof getSupabaseConfig>>,
    slug?: string
): Promise<Map<string, string>> {
    const examples = new Map<string, string>();
    const profileSlugs = new Map<string, string>();
    let offset = 0;

    try {
        for (let page = 0; page < 8; page++) {
            const profileSearchParams = new URLSearchParams({
                select: "id,landing_page_slug",
                landing_page_slug: slug ? `eq.${slug}` : "not.is.null",
                order: "landing_page_slug.asc",
                limit: slug ? "1" : "1000",
                offset: slug ? "0" : String(offset)
            });
            const profileResponse = await fetch(`${config.supabaseUrl}/rest/v1/species_profiles?${profileSearchParams.toString()}`, {
                headers: config.headers,
                next: {revalidate: BEHAVIOR_LESSONS_REVALIDATE_SECONDS},
                signal: AbortSignal.timeout(READ_TIMEOUT_MS)
            });

            if (!profileResponse.ok) {
                return examples;
            }

            const profiles = await profileResponse.json() as SpeciesProfileLessonIdentityRow[];
            if (!Array.isArray(profiles) || profiles.length === 0) {
                return examples;
            }

            for (const profile of profiles) {
                const profileId = profile.id?.trim();
                const profileSlug = profile.landing_page_slug?.trim();
                if (profileId && profileSlug) {
                    profileSlugs.set(profileId, profileSlug);
                }
            }

            if (slug || profiles.length < 1000) {
                break;
            }

            offset += 1000;
        }

        offset = 0;
        const speciesProfileId = slug ? profileSlugs.keys().next().value as string | undefined : undefined;
        if (slug && !speciesProfileId) {
            return examples;
        }

        for (let page = 0; page < 8; page++) {
            const searchParams = new URLSearchParams({
                select: "species_profile_id,application_example",
                application_example: "not.is.null",
                order: "species_profile_id.asc",
                limit: slug ? "1" : "1000",
                offset: slug ? "0" : String(offset)
            });

            if (speciesProfileId) {
                searchParams.set("species_profile_id", `eq.${speciesProfileId}`);
            }

            const response = await fetch(`${config.supabaseUrl}/rest/v1/species_behavior_principles?${searchParams.toString()}`, {
                headers: config.headers,
                next: {revalidate: BEHAVIOR_LESSONS_REVALIDATE_SECONDS},
                signal: AbortSignal.timeout(READ_TIMEOUT_MS)
            });

            if (!response.ok) {
                return examples;
            }

            const batch = await response.json() as SpeciesBehaviorPrincipleRow[];
            if (!Array.isArray(batch) || batch.length === 0) {
                break;
            }

            for (const row of batch) {
                const profileId = row.species_profile_id?.trim();
                const applicationExample = row.application_example?.trim();
                const profileSlug = profileId ? profileSlugs.get(profileId) : null;
                if (profileSlug && applicationExample) {
                    examples.set(profileSlug, applicationExample);
                }
            }

            if (slug || batch.length < 1000) {
                break;
            }

            offset += 1000;
        }
    } catch {
        return examples;
    }

    return examples;
}

function getSupabaseConfig() {
    const supabaseUrl = getSupabaseUrl();
    const readKey = getSupabaseServerReadKey();

    if (!supabaseUrl || !readKey) {
        return null;
    }

    return {supabaseUrl, headers: getSupabaseHeaders(readKey)};
}

async function fetchBehaviorLessonsFromSupabase(): Promise<SpeciesBehaviorLesson[]> {
    const config = getSupabaseConfig();

    if (!config) {
        return [];
    }

    const rows: SpeciesCatalogLessonRow[] = [];
    let offset = 0;

    for (let page = 0; page < 8; page++) {
        const searchParams = new URLSearchParams({
            select: "landing_page_slug,display_name,normalized_identity_key,principle_name,principle_expression,core_lesson,biological_basis,short_motto,best_use_cases",
            core_lesson: "not.is.null",
            principle_name: "not.is.null",
            landing_page_slug: "not.is.null",
            order: "display_name.asc",
            limit: "1000",
            offset: String(offset)
        });

        const response = await fetch(`${config.supabaseUrl}/rest/v1/species_catalog_v1?${searchParams.toString()}`, {
            headers: config.headers,
            next: {revalidate: LESSON_LIST_REVALIDATE_SECONDS},
            signal: AbortSignal.timeout(READ_TIMEOUT_MS)
        });

        if (!response.ok) {
            throw new Error(`Supabase behavior lesson fetch failed with status ${response.status}`);
        }

        const batch = await response.json() as SpeciesCatalogLessonRow[];

        if (!Array.isArray(batch) || batch.length === 0) {
            break;
        }

        rows.push(...batch);

        if (batch.length < 1000) {
            break;
        }

        offset += 1000;
    }

    const applicationExamples = await fetchApplicationExamplesFromSupabase(config);

    return rows
        .map((row) => normalizeLessonRow(row, applicationExamples))
        .filter((lesson): lesson is SpeciesBehaviorLesson => Boolean(lesson));
}

let behaviorLessonIndexPromise: Promise<SpeciesBehaviorLesson[]> | null = null;
const BEHAVIOR_LESSON_TTL_MS = 15_000;
const behaviorLessonBySlug = new Map<string, {expiresAt: number; value: Promise<SpeciesBehaviorLesson | null>}>();

/** Every lesson, the catalog's and the site's own, read once per process. Throws when the catalog cannot be read, and the next call asks again. */
export function readBehaviorLessonIndex(): Promise<SpeciesBehaviorLesson[]> {
    behaviorLessonIndexPromise ??= fetchBehaviorLessonsFromSupabase()
        .then(mergeCatalogAndLocalLessons)
        .catch((error: unknown) => {
            behaviorLessonIndexPromise = null;
            throw error;
        });
    return behaviorLessonIndexPromise;
}

/** The rest of the catalog's lesson for a hand-coded animal, as the app has it: [the behaviour behind it, an example, what it is useful for]. */
const lessonDetails = authoredLessonDetails.lessons as unknown as Record<string, [string, string, string[]] | undefined>;

/** The same for any page that shows a lesson of the catalogue: from the row its Power comes from (an animal's second page has its original's, the lion the African lion's). */
function getLessonDetails(slug: string): [string, string, string[]] | undefined {
    const stored = storedLessonSlug(slug);
    if (!stored) return undefined;
    const lesson = getSnapshotLessonBySlug(stored);
    return lessonDetails[stored] ?? (lesson ? [lesson.biologicalBasis, lesson.applicationExample, lesson.bestUseCases] : undefined);
}

/** A hand-coded animal's own lesson, with the Power its animal page and the chat show (WEB-7): two pages, one answer. */
function buildLocalLessonForSlug(slug: string): SpeciesBehaviorLesson | null {
    const entry = getSpeciesBySlug(slug);
    const profile = entry ? resolveSpeciesBehaviorProfileForPage(slug) : null;
    if (!entry || !profile) {
        return null;
    }

    const lesson = buildLocalBehaviorLesson(entry, profile);
    const details = getCatalogSpeciesPower(slug) ? getLessonDetails(slug) : undefined;
    return details ? {...lesson, biologicalBasis: details[0], applicationExample: details[1], bestUseCases: details[2]} : lesson;
}

/** A published animal's own lesson from the files in the repository. */
function getOwnLesson(slug: string): SpeciesBehaviorLesson | null {
    return buildLocalLessonForSlug(slug) ?? getSnapshotLessonBySlug(slug);
}

async function resolveBehaviorLessonBySlugOnce(slug: string): Promise<SpeciesBehaviorLesson | null> {
    const formationLesson = buildLegendarySeedBehaviorLesson(getLegendaryCatalogSeedByBeastSlug(slug));
    if (formationLesson) {
        return formationLesson;
    }

    const localLesson = buildLocalLessonForSlug(slug);
    if (localLesson) {
        return localLesson;
    }

    const snapshotLesson = isPublishedLessonSlug(slug) ? getSnapshotLessonBySlug(slug) : null;
    if (snapshotLesson) {
        return snapshotLesson;
    }

    // The animal a rock formation is named after comes last: asked earlier, the king cobra's page showed the rock "Naga Snake" and named its page as the original.
    return buildLegendarySeedBehaviorLesson(getLegendaryCatalogSeedByBiologyLandingSlug(slug));
}

export async function getBehaviorLessonBySlug(slug: string): Promise<SpeciesBehaviorLesson | null> {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) {
        return null;
    }

    const now = Date.now();
    const existing = behaviorLessonBySlug.get(normalized);
    if (existing && existing.expiresAt > now) {
        return existing.value;
    }

    const promise = resolveBehaviorLessonBySlugOnce(normalized);
    behaviorLessonBySlug.set(normalized, {expiresAt: now + BEHAVIOR_LESSON_TTL_MS, value: promise});
    if (behaviorLessonBySlug.size > 64) {
        behaviorLessonBySlug.forEach((entry, key) => {
            if (entry.expiresAt <= now) {
                behaviorLessonBySlug.delete(key);
            }
        });
    }
    return promise;
}

async function fetchCatalogLessonsByPrinciple(principleName: string, excludeSlug: string, limit: number): Promise<SpeciesBehaviorLesson[]> {
    assertNoRemoteDuringSeoSsg(`species_catalog_v1.principle:${principleName}`);
    const config = getSupabaseConfig();
    if (!config || !principleName.trim()) {
        return [];
    }

    const searchParams = new URLSearchParams({
        select: "landing_page_slug,display_name,normalized_identity_key,principle_name,principle_expression,core_lesson,biological_basis,short_motto,best_use_cases",
        principle_name: `eq.${principleName}`,
        core_lesson: "not.is.null",
        limit: String(Math.max(1, Math.min(18, limit)))
    });
    if (excludeSlug.trim()) {
        searchParams.set("landing_page_slug", `neq.${excludeSlug}`);
    }

    try {
        const response = await fetch(`${config.supabaseUrl}/rest/v1/species_catalog_v1?${searchParams.toString()}`, {
            headers: config.headers,
            next: {revalidate: BEHAVIOR_LESSONS_REVALIDATE_SECONDS}
        });
        if (!response.ok) {
            return [];
        }
        const rows = await response.json() as SpeciesCatalogLessonRow[];
        return rows
            .map((row) => normalizeLessonRow(row))
            .filter((lesson): lesson is SpeciesBehaviorLesson => Boolean(lesson) && lesson?.slug !== excludeSlug);
    } catch {
        return [];
    }
}

export async function getRelatedBehaviorLessons(
    slug: string,
    limit = 3,
    currentLesson?: SpeciesBehaviorLesson | null
): Promise<SpeciesBehaviorLesson[]> {
    const current = currentLesson ?? await getBehaviorLessonBySlug(slug);

    if (!current) {
        return [];
    }

    const catalogRelated = await fetchCatalogLessonsByPrinciple(current.principleName, slug, limit);
    if (catalogRelated.length > 0) {
        return catalogRelated.slice(0, limit);
    }

    return getLocalRelatedBehaviorLessons(slug, limit, current);
}

let publishedLessonsByQuality: Map<string, string[]> | null = null;

/** The addresses of the published lessons that name a quality ("Patience") among their own, in alphabetical order. An animal with two pages counts once. */
function getPublishedLessonsByQuality() {
    if (!publishedLessonsByQuality) {
        publishedLessonsByQuality = new Map();
        for (const slug of publishedSeoSlugs.lessons) {
            if (originalLessonSlug(slug) !== slug) continue;
            for (const quality of getOwnLesson(slug)?.bestUseCases ?? []) {
                const key = toPrincipleSlug(quality);
                const company = publishedLessonsByQuality.get(key);
                if (company) company.push(slug);
                else publishedLessonsByQuality.set(key, [slug]);
            }
        }
    }
    return publishedLessonsByQuality;
}

/** The first of a lesson's qualities that at least three other lessons name too: what its related lessons have in common with it. */
export function getSharedQuality(lesson: SpeciesBehaviorLesson): string | null {
    const others = (quality: string) => (getPublishedLessonsByQuality().get(toPrincipleSlug(quality)) ?? []).filter((slug) => slug !== lesson.slug).length;
    return lesson.bestUseCases.find((quality) => others(quality) >= 3) ?? lesson.bestUseCases.find((quality) => others(quality) > 0) ?? null;
}

/**
 * Other animals whose lesson helps with the same quality. A lesson's name is its animal's own ("Claw Boundary"),
 * so names find no company. The ones that follow in the alphabet, so that every lesson is linked from a few others.
 */
export function getLocalRelatedBehaviorLessons(
    slug: string,
    limit = 3,
    currentLesson?: SpeciesBehaviorLesson | null
): SpeciesBehaviorLesson[] {
    const quality = currentLesson ? getSharedQuality(currentLesson) : null;
    const company = quality ? getPublishedLessonsByQuality().get(toPrincipleSlug(quality)) ?? [] : [];
    const at = company.findIndex((other) => other >= slug);
    return [...company.slice(Math.max(0, at)), ...company.slice(0, Math.max(0, at))]
        .filter((other) => other !== slug)
        .slice(0, limit)
        .map(getOwnLesson)
        .filter((lesson): lesson is SpeciesBehaviorLesson => Boolean(lesson));
}

function pickHubMotto(lessons: SpeciesBehaviorLesson[]) {
    return lessons.find((lesson) => lesson.shortMotto.trim())?.shortMotto
        ?? lessons.find((lesson) => lesson.principleExpression?.trim())?.principleExpression
        ?? lessons[0]?.coreLesson
        ?? "";
}

/** The page a quality's word belongs to, also where it is the app's word for a page here ("Renewal"), and the word's own where there is none yet. */
const hubSlugOf = (quality: string) => qualityPageSlug(quality) ?? toPrincipleSlug(quality);

function getLessonHubQualities(lesson: SpeciesBehaviorLesson) {
    const qualities = lesson.bestUseCases
        .map((quality) => quality.trim())
        .filter(Boolean);

    if (qualities.length > 0) {
        return Array.from(new Map(
            qualities.map((quality) => [hubSlugOf(quality), quality] as const)
        ).values());
    }

    const systemsEntry = getSystemsIntelligenceBySpeciesSlug(lesson.slug);
    const localProfile = getBehavioralPrincipleProfile(lesson.slug, systemsEntry, speciesSystemsIntelligence);
    return [localProfile?.browseCluster || lesson.principleName];
}

function titleCaseFromSlug(slug: string) {
    return slug
        .split("-")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}

/** The lessons that name the quality of a page, by its own word or by the app's for the same thing (src/lib/quality-pages.ts), in alphabetical order. */
function getLessonSlugsOfQualityPage(page: string): string[] {
    const slugs = new Set<string>();
    getPublishedLessonsByQuality().forEach((lessons, quality) => {
        if (qualityPageSlug(quality) === page) lessons.forEach((slug) => slugs.add(slug));
    });
    return Array.from(slugs).sort();
}

/** The other animals of a quality's page, beginning with those that follow in the alphabet: every animal is linked from a few others. */
export function getQualityPageNeighbours(page: string, slug: string): string[] {
    const company = getLessonSlugsOfQualityPage(page).filter((other) => other !== slug);
    const at = company.findIndex((other) => other > slug);
    return at > 0 ? [...company.slice(at), ...company.slice(0, at)] : company;
}

/** A row of cards or two: from here on a quality page shows only the animals whose own lesson names the quality. */
const ENOUGH_NAMED_LESSONS = 12;

const localPrincipleHubs = new Map<string, PrincipleHub | null>();

export function getLocalPrincipleHubBySlug(slug: string): PrincipleHub | null {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) {
        return null;
    }
    const known = localPrincipleHubs.get(normalized);
    if (known !== undefined) {
        return known;
    }
    const hub = buildLocalPrincipleHub(normalized);
    // Only the pages there are: a made-up address leaves nothing behind.
    if (hub) localPrincipleHubs.set(normalized, hub);
    return hub;
}

function buildLocalPrincipleHub(normalized: string): PrincipleHub | null {
    // The animals whose own lesson names the quality. A quality none or few of them name is filled up with the
    // animals of the shared group word, each shown with its own lesson.
    const named = getLessonSlugsOfQualityPage(normalized).map(getOwnLesson).filter((lesson): lesson is SpeciesBehaviorLesson => Boolean(lesson));
    const matching: SpeciesBehaviorLesson[] = [...named];
    let principleName = "";

    for (const lesson of getLocalBehaviorLessonsForWebsite()) {
        const qualities = getLessonHubQualities(lesson);
        const matchedQuality = qualities.find((quality) => hubSlugOf(quality) === normalized);
        if (!matchedQuality && toPrincipleSlug(lesson.principleName) !== normalized) {
            continue;
        }
        // An animal with two pages stands here once, under its original.
        const original = originalLessonSlug(lesson.slug);
        if (named.length < ENOUGH_NAMED_LESSONS && !matching.some((other) => other.slug === original)) {
            matching.push(getOwnLesson(original) ?? lesson);
        }
        if (!principleName) {
            principleName = matchedQuality || lesson.principleName;
        }
    }

    if (matching.length === 0) {
        return null;
    }

    return {
        // A page whose own word no lesson says any more is called what the app calls it: "Renewal" on /qualities/healing.
        principle: principleName || appWordsOfQualityPage(normalized)[0] || titleCaseFromSlug(normalized),
        principleSlug: normalized,
        speciesCount: matching.length,
        speciesSlugs: matching.map((lesson) => lesson.slug),
        sampleMotto: pickHubMotto(matching),
        lessons: matching.sort((left, right) => left.displayName.localeCompare(right.displayName, "en")),
        catalogLessonCount: 0
    };
}

/**
 * The qualities for their hub and the sitemap, the largest first: the same animals and numbers as on the pages.
 * Without the pages named after one animal's Power ("Armored Direction"), which that animal's own lesson is about.
 */
export function getQualityHubIndex(): PrincipleHub[] {
    return getLocalPrincipleSlugs()
        .filter((slug) => getLessonSlugsOfQualityPage(slug).length > 0)
        .map(getLocalPrincipleHubBySlug)
        .filter((hub): hub is PrincipleHub => Boolean(hub))
        .sort((left, right) => right.speciesCount - left.speciesCount || left.principle.localeCompare(right.principle, "en"));
}

export function getLocalPrincipleSlugs() {
    const slugs = new Set<string>();
    const names = new Map<string, number>();
    for (const lesson of getLocalBehaviorLessonsForWebsite()) {
        for (const quality of getLessonHubQualities(lesson)) {
            const slug = hubSlugOf(quality);
            if (slug) {
                slugs.add(slug);
            }
        }
        const principleSlug = toPrincipleSlug(lesson.principleName);
        names.set(principleSlug, (names.get(principleSlug) ?? 0) + 1);
    }
    // A name only one animal's lesson has ("Any Hollow") is no quality: that lesson's own page is about it.
    names.forEach((animals, slug) => {
        if (slug && (animals > 1 || isPublishedClosedSeoSlug("qualities", slug))) {
            slugs.add(slug);
        }
    });
    // A page only the app's word fills stands too: "Renewal" on /qualities/healing.
    getPublishedLessonsByQuality().forEach((_lessons, quality) => {
        const page = qualityPageSlug(quality);
        if (page) slugs.add(page);
    });
    return Array.from(slugs).sort((left, right) => left.localeCompare(right));
}

const PUBLIC_PRINCIPLE_HUB_TTL_MS = 15_000;
const publicPrincipleHubBySlug = new Map<string, {expiresAt: number; value: Promise<PrincipleHub | null>}>();

async function resolvePublicPrincipleHubBySlugOnce(slug: string): Promise<PrincipleHub | null> {
    const local = getLocalPrincipleHubBySlug(slug);
    const principleName = local?.principle || titleCaseFromSlug(slug);
    const catalogLessons = local && local.lessons.length >= 8
        ? []
        : await fetchCatalogLessonsByPrinciple(principleName, "", 18);

    if (!local && catalogLessons.length === 0) {
        return null;
    }

    const bySlug = new Map<string, SpeciesBehaviorLesson>();
    for (const lesson of local?.lessons ?? []) {
        bySlug.set(lesson.slug, lesson);
    }
    for (const lesson of catalogLessons) {
        if (!bySlug.has(lesson.slug)) {
            bySlug.set(lesson.slug, lesson);
        }
    }

    const lessons = Array.from(bySlug.values()).sort((left, right) => left.displayName.localeCompare(right.displayName));
    return {
        principle: principleName,
        principleSlug: slug,
        speciesCount: lessons.length,
        speciesSlugs: lessons.map((lesson) => lesson.slug),
        sampleMotto: pickHubMotto(lessons),
        lessons,
        catalogLessonCount: catalogLessons.length
    };
}

export async function getPublicPrincipleHubBySlug(slug: string): Promise<PrincipleHub | null> {
    // Public SEO must not fetch catalog lessons per crawler URL.
    return getLocalPrincipleHubBySlug(slug);
}

export function resolveLocalSpeciesBehaviorProfile(slug: string): ResolvedSpeciesBehaviorProfile | null {
    const systemsEntry = getSystemsIntelligenceBySpeciesSlug(slug);
    const localProfile = getBehavioralPrincipleProfile(slug, systemsEntry, speciesSystemsIntelligence);
    const clusterProfile = getClusterProfile(localProfile);

    if (!localProfile) {
        return null;
    }

    return {
        ...localProfile,
        hasCatalogLesson: false,
        hasLessonPage: true,
        clusterPrinciple: clusterProfile.clusterPrinciple,
        clusterPrincipleSlug: clusterProfile.clusterPrincipleSlug
    };
}

/** A rock formation's Power, the one its lesson page shows ("Crowned Warning" for the Naga Snake), with the biology behind it. */
function getFormationPower(slug: string) {
    const lesson = buildLegendarySeedBehaviorLesson(getLegendaryCatalogSeedByBeastSlug(slug));
    return lesson && {name: lesson.principleName, expression: lesson.principleExpression, lesson: lesson.coreLesson, motto: lesson.shortMotto, basis: lesson.biologicalBasis};
}

/**
 * Build-time principle profile for a species page: the local profile (with the
 * catalog's Power over its cluster name), else the catalog lesson from the
 * checked-in snapshot. No network, so SSG species
 * pages for the ~1,400 database-only species show their principle too.
 */
export function resolveSpeciesBehaviorProfileForPage(slug: string): ResolvedSpeciesBehaviorProfile | null {
    const local = resolveLocalSpeciesBehaviorProfile(slug);
    if (local) {
        // One Power per animal (WEB-7): the catalog's authored Power, the one
        // Talk and the chat answer from, over the local browse cluster
        // ("Adaptability"), which stays only for grouping (`browseCluster`).
        const formation = getFormationPower(slug);
        const catalog = getCatalogSpeciesPower(slug) ?? formation;
        const coreLesson = catalog?.lesson ?? local.coreLesson;
        const details = getLessonDetails(slug);
        return catalog ? {
            ...local,
            principle: catalog.name,
            // (Without one of its own there is none: the local profile's line belongs to another lesson.)
            principleExpression: besidesLesson(catalog.expression, coreLesson) ?? undefined,
            coreLesson,
            motto: catalog.motto ?? local.motto,
            // The biology, the example and the qualities that go with that Power in the app, not the ones of the group word: where there is none, nothing stands there.
            biologicalBasis: details?.[0] || formation?.basis || "",
            applicationExample: details?.[1] || undefined,
            bestFor: details?.[2] ?? local.bestFor
        } : {...local, biologicalBasis: isTemplateSystemsText(local.biologicalBasis) ? "" : local.biologicalBasis};
    }

    const lesson = getSnapshotLessonBySlug(slug);
    if (!lesson?.principleName || !lesson.coreLesson) {
        return null;
    }

    const principleSlug = toPrincipleSlug(lesson.principleName);
    return {
        principle: lesson.principleName,
        principleSlug,
        browseCluster: lesson.principleName,
        browseClusterSlug: principleSlug,
        motto: lesson.shortMotto || lesson.coreLesson,
        principleExpression: lesson.principleExpression ?? undefined,
        coreLesson: lesson.coreLesson,
        biologicalBasis: lesson.biologicalBasis || "",
        applicationExample: lesson.applicationExample || undefined,
        bestFor: lesson.bestUseCases,
        relatedSpeciesSlugs: [],
        source: "catalog_db",
        hasCatalogLesson: true,
        hasLessonPage: true,
        clusterPrinciple: lesson.principleName,
        clusterPrincipleSlug: principleSlug
    };
}

export async function resolveSpeciesBehaviorProfile(slug: string): Promise<ResolvedSpeciesBehaviorProfile | null> {
    const systemsEntry = getSystemsIntelligenceBySpeciesSlug(slug);
    const localProfile = getBehavioralPrincipleProfile(slug, systemsEntry, speciesSystemsIntelligence);
    const catalogLesson = await fetchCatalogLessonBySlug(slug);
    const clusterProfile = getClusterProfile(localProfile);

    if (catalogLesson) {
        const relatedLessons = await getRelatedBehaviorLessons(slug, 4, catalogLesson);
        const relatedSpeciesSlugs = relatedLessons.length > 0
            ? relatedLessons.map((lesson) => lesson.slug)
            : (localProfile?.relatedSpeciesSlugs ?? []);

        return {
            principle: catalogLesson.principleName,
            principleSlug: toPrincipleSlug(catalogLesson.principleName),
            browseCluster: localProfile?.browseCluster ?? clusterProfile.clusterPrinciple ?? catalogLesson.principleName,
            browseClusterSlug: localProfile?.browseClusterSlug ?? clusterProfile.clusterPrincipleSlug ?? toPrincipleSlug(catalogLesson.principleName),
            motto: catalogLesson.shortMotto || localProfile?.motto || catalogLesson.coreLesson,
            principleExpression: catalogLesson.principleExpression ?? undefined,
            coreLesson: catalogLesson.coreLesson,
            biologicalBasis: catalogLesson.biologicalBasis || localProfile?.biologicalBasis || "",
            applicationExample: catalogLesson.applicationExample ?? localProfile?.applicationExample,
            bestFor: catalogLesson.bestUseCases.length > 0
                ? catalogLesson.bestUseCases
                : (localProfile?.bestFor ?? []),
            relatedSpeciesSlugs,
            source: "catalog_db",
            hasCatalogLesson: true,
            hasLessonPage: true,
            clusterPrinciple: clusterProfile.clusterPrinciple ?? catalogLesson.principleName,
            clusterPrincipleSlug: clusterProfile.clusterPrincipleSlug ?? toPrincipleSlug(catalogLesson.principleName)
        };
    }

    if (!localProfile) {
        return null;
    }

    return {
        ...localProfile,
        hasCatalogLesson: false,
        hasLessonPage: true,
        clusterPrinciple: clusterProfile.clusterPrinciple,
        clusterPrincipleSlug: clusterProfile.clusterPrincipleSlug
    };
}
