import "server-only";

import {getCatalogBehaviorPrincipleIndex, resolveCatalogBehaviorPrinciple} from "@/data/database-species-pages";
import {getLegendaryEarthBeast} from "@/data/legendary-earth-beasts";
import {getSpeciesBySlug} from "@/data/species";
import {getBehavioralPrincipleProfile} from "@/data/species-behavioral-principles";
import {speciesSystemsIntelligence} from "@/data/species-systems-intelligence";
import {getAnimalDexNumberFromEntry} from "@/lib/animaldex-number";
import {coverFirstMediaOrder, timelineMediaOrder} from "@/lib/capture-media-order";
import {getCaptureImageRoute, getCaptureMediaRoute} from "@/lib/capture-storage-image";
import {
    hasUsableIdentityGuess,
    resolveCaptureHeadlineDisplay,
    resolveChallengeAnalysisHeadlineDisplay,
    shouldShowUncertaintyFallback
} from "@/lib/capture-headline-display";
import type {CaptureGradeSource} from "@/lib/capture-grade";
import {storedGradeFields} from "@/lib/stored-capture-grade";
import {animalTrialEvidenceRoute} from "@/lib/discover-animal-trial";
import {identityKindShortLabel} from "@/lib/identity-kind";
import {publishedAnimalAddress} from "@/lib/published-seo-slugs";
import {toEffectiveStats} from "@/lib/matchup-stats";
import {captureBattleTier} from "@/lib/capture-battle-tier";
import {decodeCardStatGains} from "@/lib/ark-stat-gains";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {resolveCanonicalSlugFromIdentity} from "@/lib/species-life-stage-policy";
import {SPECIES_NO_IMAGE_SRC} from "@/lib/species-image-public";
import {formatScenarioFamilyLabel, normalizeScenarioFamily} from "@/lib/matchup-result-copy";
import {animalLevel} from "@/lib/animal-level";
import type {
    DiscoverAlignmentItem,
    DiscoverAnimalTrialItem,
    DiscoverCaptureItem,
    DiscoverChallengeItem,
    DiscoverChallengeParticipant,
    DiscoverCollectorRef,
    DiscoverFusionItem,
    DiscoverMediaAsset,
    DiscoverTradeItem
} from "@/data/discover-types";

/** From the database's rows to the cards that Discover shows: which columns a card needs, and what it makes of them. Nothing is read here. */

export type QueryRow = Record<string, unknown>;

/** What an old battle's card reads: of each side the animal, its photo and its person. */
export const battleColumns = [
    "id", "created_at", "attacker_user_id", "attacker_capture_id", "defender_user_id", "defender_capture_id", "attacker_battle_power",
    "defender_battle_power", "attacker_tier", "defender_tier", "winner_user_id", "winner_capture_id", "chosen_stat", "stake_amount", "payout_amount",
    "scenario_family", "scenario_domain", "scenario_title", "scenario_description", "deciding_edge_label", "attacker_context_score",
    "defender_context_score", "winner_explanation", "strategic_insight", "challenge_format", "battle_status", "required_votes", "votes_count",
    "round1_winner_capture_id", "round2_winner_capture_id", "round3_winner_capture_id", "overall_winner_capture_id", "rounds_won_attacker",
    "rounds_won_defender", "round3_species_comparison_slug", "voting_deadline_at", "settlement_reason", "round2_draw", "overall_draw",
    "attacker_profile_display_name", "attacker_profile_username", "attacker_profile_avatar_url", "defender_profile_display_name",
    "defender_profile_username", "defender_profile_avatar_url", "attacker_animal_name", "attacker_scientific_name", "attacker_breed_guess",
    "attacker_breed_confidence", "attacker_human_context", "attacker_zoo_or_wild", "attacker_confidence", "attacker_premium_details",
    "attacker_image_bucket", "attacker_image_path", "attacker_image_mime_type", "attacker_image_media_kind", "defender_animal_name",
    "defender_scientific_name", "defender_breed_guess", "defender_breed_confidence", "defender_human_context", "defender_zoo_or_wild",
    "defender_confidence", "defender_premium_details", "defender_image_bucket", "defender_image_path", "defender_image_mime_type",
    "defender_image_media_kind"
].join(",");

/** What a trade's card reads. */
export const tradeColumns = [
    "id", "completed_at", "created_at", "offerer_user_id", "receiver_user_id", "offerer_capture_id", "receiver_capture_id",
    "offerer_profile_display_name", "offerer_profile_username", "receiver_profile_display_name", "receiver_profile_username", "offerer_animal_name",
    "receiver_animal_name", "offerer_image_bucket", "offerer_image_path", "offerer_image_mime_type", "offerer_image_media_kind",
    "receiver_image_bucket", "receiver_image_path", "receiver_image_mime_type", "receiver_image_media_kind"
].join(",");

/** What a capture's card reads. A column that is not here arrives as nothing. */
export const captureColumns = [
    "capture_id", "battle_tier", "user_id", "feed_activity_at", "capture_created_at", "capture_title", "capture_notes", "card_style",
    "is_challenge_ready", "challenge_health", "challenge_stake", "challenge_available", "dominance_boost", "speed_boost", "intelligence_boost",
    "comparison_dominance_boost", "comparison_speed_boost", "comparison_size_boost", "comparison_intelligence_boost", "comparison_rarity_boost",
    "learned_sub_principles", "total_progression_xp", "recent_progression_source", "dominance_endorsements", "speed_endorsements",
    "size_endorsements", "intelligence_endorsements", "rarity_endorsements", "endorsement_count", "viewer_endorsement_stat", "location_lat",
    "location_lng", "location_display_label", "image_bucket", "image_path", "image_mime_type", "image_media_kind", "image_duration_ms",
    "media_assets", "animal_name", "scientific_name", "breed_guess", "breed_confidence", "human_context", "life_stage", "gender_guess", "zoo_or_wild",
    "conservation_tier", "confidence", "type_tags", "signals", "raw_json", "game_stats", "species_profile_id", "normalized_identity_key",
    "refined_identity", "refined_identity_kind", "identity_kind", "identity_explanation", "identity_evidence_guidance", "observed_market_modifiers",
    "premium_details", "capture_grade", "profile_display_name", "profile_username", "profile_avatar_url", "score", "ark_stat_gains"
].join(",");

/** The ones that every database of ours has. For the time when a newer one is not there yet: the site can be ahead of its database. */
export const olderCaptureColumns = [
    "capture_id", "user_id", "feed_activity_at", "capture_created_at", "animal_name", "scientific_name", "breed_guess", "conservation_tier",
    "normalized_identity_key", "score", "human_context", "zoo_or_wild", "location_display_label", "profile_display_name", "profile_username",
    "profile_avatar_url", "dominance_endorsements", "speed_endorsements", "size_endorsements", "intelligence_endorsements", "rarity_endorsements",
    "endorsement_count", "viewer_endorsement_stat", "game_stats", "type_tags", "confidence", "life_stage", "gender_guess", "breed_confidence",
    "premium_details", "capture_grade", "species_profile_id", "total_progression_xp", "recent_progression_source", "media_assets"
].join(",");

export function readString(row: QueryRow, key: string) {
    const value = row[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readNumber(row: QueryRow, key: string) {
    const value = Number(row[key] ?? 0);
    return Number.isFinite(value) ? value : 0;
}

function readNullableNumber(row: QueryRow, key: string) {
    if (row[key] == null) return null;
    const value = Number(row[key]);
    return Number.isFinite(value) ? value : null;
}

function readBoolean(row: QueryRow, key: string) {
    return row[key] === true;
}

function readStats(row: QueryRow) {
    return (asQueryRow(row.game_stats) ?? {}) as Record<string, number>;
}

function readStringArray(row: QueryRow, key: string) {
    const value = row[key];
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => typeof item === "string" ? item.trim() : "")
        .filter(Boolean);
}

function readObjectArray(row: QueryRow, key: string) {
    const value = row[key];
    return Array.isArray(value) ? value.filter((item): item is QueryRow => asQueryRow(item) !== null) : [];
}

function asQueryRow(value: unknown): QueryRow | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as QueryRow : null;
}

function normalizedToken(value: unknown) {
    if (typeof value !== "string" || !value.trim()) return null;
    return value.trim()
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
}

function analysisToken(row: QueryRow, snakeKey: "capture_validity" | "authenticity_status", camelKey: "captureValidity" | "authenticityStatus") {
    const raw = asQueryRow(row.raw_json);
    const model = asQueryRow(raw?.model);
    const legacy = asQueryRow(raw?.raw_openai);
    return normalizedToken(row[snakeKey] ?? row[camelKey]
        ?? model?.[snakeKey] ?? model?.[camelKey]
        ?? raw?.[snakeKey] ?? raw?.[camelKey]
        ?? legacy?.[snakeKey] ?? legacy?.[camelKey]);
}

function hasStoredGameStats(stats: QueryRow) {
    return ["dominance", "speed", "size", "intelligence", "rarity"]
        .every((key) => stats[key] !== null && stats[key] !== "" && Number.isFinite(Number(stats[key])));
}

function formatLabel(value: string | null) {
    if (!value) return null;
    return value
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getContextLabel(row: QueryRow) {
    const setting = readString(row, "zoo_or_wild");
    if (setting && setting !== "Unknown") return setting;

    switch (readString(row, "human_context")) {
        case "Pet":
            return "Domestic";
        case "Livestock":
            return "Farm";
        case "Captive":
            return "Zoo";
        case "Free-ranging":
            return "Wild";
        default:
            return null;
    }
}

const profileHref = (username: string | null) => username ? `/u/${encodeURIComponent(username)}` : null;

function collectorFromRow(row: QueryRow): DiscoverCollectorRef {
    const username = readString(row, "profile_username");
    return {
        userId: readString(row, "user_id") ?? "",
        name: readString(row, "profile_display_name") ?? (username ? `@${username}` : "AnimalDex collector"),
        username,
        avatarUrl: readString(row, "profile_avatar_url"),
        href: profileHref(username),
        indexedCount: readNullableNumber(row, "profile_indexed_species_count")
    };
}

function resolveImageSrc(
    captureId: string,
    image?: {
        bucket?: string | null;
        path?: string | null;
        mimeType?: string | null;
        mediaKind?: string | null;
    }
) {
    if (captureId) {
        const params = new URLSearchParams();
        if (image?.bucket) params.set("bucket", image.bucket);
        if (image?.path) params.set("path", image.path);
        if (image?.mimeType) params.set("mime", image.mimeType);
        if (image?.mediaKind) params.set("kind", image.mediaKind);
        const query = params.toString();
        return query ? `${getCaptureImageRoute(captureId)}?${query}` : getCaptureImageRoute(captureId);
    }

    return SPECIES_NO_IMAGE_SRC;
}

/** The name that the site's addresses know an animal by. */
function speciesSlug(identityKey: string | null) {
    return resolveCanonicalSlugFromIdentity(identityKey) ?? (identityKey?.trim().toLowerCase().replace(/_/g, "-") || null);
}

/** The animal's page, the original one where it has two. A photo's own page takes the animal that speaks there from it too. */
function resolveHref(identityKey: string | null) {
    const slug = speciesSlug(identityKey);
    if (!slug) return "/animals";
    const species = getSpeciesBySlug(slug);
    if (species) return `/animals/${originalAnimalSlug(species.slug)}`;
    // Signed-out readers follow this from a card's title; a species the site
    // has no page for (horse, common carp…) would be a 404, so the catalogue.
    const page = publishedAnimalAddress(slug);
    return page ? `/animals/${originalAnimalSlug(page)}` : "/animals";
}

function endorsementCount(row: QueryRow) {
    const aggregate = readNullableNumber(row, "endorsement_count");
    if (aggregate != null) return aggregate;

    return readNumber(row, "dominance_endorsements")
        + readNumber(row, "speed_endorsements")
        + readNumber(row, "size_endorsements")
        + readNumber(row, "intelligence_endorsements")
        + readNumber(row, "rarity_endorsements");
}

export function parseDate(value: string | null) {
    if (!value) return 0;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
}

function captureGradeSourceFromRow(row: QueryRow): CaptureGradeSource {
    return {
        capture_grade: readNullableNumber(row, "capture_grade"),
        raw_json: row.raw_json,
        animal_name: readString(row, "animal_name"),
        scientific_name: readString(row, "scientific_name"),
        breed_guess: readString(row, "breed_guess"),
        human_context: readString(row, "human_context"),
        zoo_or_wild: readString(row, "zoo_or_wild"),
        confidence: readNullableNumber(row, "confidence"),
        breed_confidence: readNullableNumber(row, "breed_confidence"),
        signals: asQueryRow(row.signals) as CaptureGradeSource["signals"],
        premium_details: asQueryRow(row.premium_details) as CaptureGradeSource["premium_details"],
        observed_market_modifiers: asQueryRow(row.observed_market_modifiers) as CaptureGradeSource["observed_market_modifiers"]
    };
}

/** A photo's field, in either of the spellings that it is stored with. */
function mediaField(row: QueryRow, snakeKey: string, camelKey: string) {
    return row[snakeKey] ?? row[camelKey];
}

/** The same where it is a text with something in it, as it stands there. */
function mediaText(row: QueryRow, snakeKey: string, camelKey: string) {
    const value = mediaField(row, snakeKey, camelKey);
    return typeof value === "string" && value.trim() ? value : null;
}

function mediaKindOf(row: QueryRow): DiscoverMediaAsset["kind"] {
    const kind = mediaText(row, "media_kind", "mediaKind")?.trim().toLowerCase();
    return kind === "video" || kind === "loop" ? kind : "photo";
}

function rawMediaAssetRows(row: QueryRow): QueryRow[] {
    const assets = readObjectArray(row, "media_assets");
    if (assets.length) return assets;

    const bucket = readString(row, "image_bucket");
    const path = readString(row, "image_path");
    if (!bucket || !path) return [];

    return [{
        id: readString(row, "capture_id") ?? `${bucket}:${path}`,
        storage_bucket: bucket,
        storage_path: path,
        mime_type: readString(row, "image_mime_type"),
        media_kind: readString(row, "image_media_kind") ?? "photo",
        duration_ms: readNullableNumber(row, "image_duration_ms"),
        sort_order: 0,
        created_at: readString(row, "capture_created_at")
    }];
}

export function mediaAssetKey(row: QueryRow) {
    const id = mediaField(row, "id", "id");
    if (typeof id === "string" && id.trim()) return id.trim();
    const bucket = mediaField(row, "storage_bucket", "bucket");
    const path = mediaField(row, "storage_path", "path");
    return `${typeof bucket === "string" ? bucket : ""}:${typeof path === "string" ? path : ""}`;
}

function orderableMediaRow(row: QueryRow) {
    const created = mediaField(row, "created_at", "createdAt");
    const createdAt = typeof created === "string" ? parseDate(created) : 0;
    const sortOrder = Number(mediaField(row, "sort_order", "sortOrder") ?? 0);
    return {
        row,
        id: mediaAssetKey(row),
        kind: mediaKindOf(row),
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
        createdAt: createdAt > 0 ? createdAt : null
    };
}

function toMediaAsset(captureId: string, row: QueryRow, analysisPhoto: QueryRow | null): DiscoverMediaAsset | null {
    const bucket = mediaText(row, "storage_bucket", "bucket");
    const path = mediaText(row, "storage_path", "path");
    if (!bucket || !path) return null;

    const kind = mediaKindOf(row);
    const mime = mediaField(row, "mime_type", "mimeType");
    const mimeType = typeof mime === "string" ? mime : null;
    const duration = Number(mediaField(row, "duration_ms", "durationMs") ?? 0);
    const sortOrder = Number(mediaField(row, "sort_order", "sortOrder") ?? 0);
    // What moves shows a still until it plays: its own, else the photo that was analysed.
    const posterBucket = mediaText(row, "poster_storage_bucket", "posterBucket") ?? mediaField(analysisPhoto ?? {}, "storage_bucket", "bucket");
    const posterPath = mediaText(row, "poster_storage_path", "posterPath") ?? mediaField(analysisPhoto ?? {}, "storage_path", "path");

    return {
        id: mediaAssetKey(row),
        kind,
        url: kind === "photo"
            ? resolveImageSrc(captureId, {bucket, path, mimeType, mediaKind: kind})
            : getCaptureMediaRoute(captureId, {bucket, path, mimeType, kind}),
        posterUrl: kind !== "photo" && typeof posterBucket === "string" && typeof posterPath === "string"
            ? resolveImageSrc(captureId, {bucket: posterBucket, path: posterPath, mimeType: "image/jpeg", mediaKind: "photo"})
            : null,
        mimeType,
        durationMs: Number.isFinite(duration) && duration > 0 ? duration : null,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0
    };
}

/** The rows of `card_added_media_v1`: what somebody added to their card, in the server's order. Never the poster of another file. */
export function addedMediaAssets(captureId: string, rows: QueryRow[]): DiscoverMediaAsset[] {
    return rows
        .map((row) => toMediaAsset(captureId, row, null))
        .filter((asset): asset is DiscoverMediaAsset => Boolean(asset))
        .map((asset) => ({...asset, addedByOwner: true as const}));
}

/**
 * A capture's media in both orders iOS shows it in. The timeline order used to
 * be persisted position ascending, which put the OLDEST photo first on a card
 * whose whole reason for resurfacing was a newer one.
 */
export function discoverMediaAssets(
    row: QueryRow,
    captureId: string
): {timeline: DiscoverMediaAsset[]; coverFirst: DiscoverMediaAsset[] | null} {
    const entries = rawMediaAssetRows(row).map(orderableMediaRow);
    const analysisPhoto = (
        entries.find((entry) => entry.kind === "photo" && entry.sortOrder === 0)
        ?? entries.find((entry) => entry.kind === "photo")
    )?.row ?? null;

    const toAssets = (ordered: typeof entries) => ordered
        .map((entry) => toMediaAsset(captureId, entry.row, analysisPhoto))
        .filter((asset): asset is DiscoverMediaAsset => Boolean(asset));

    const timeline = toAssets(timelineMediaOrder(entries));

    if (!timeline.length) {
        return {
            timeline: [{
                id: `${captureId}:fallback`,
                kind: "photo",
                url: resolveImageSrc(captureId),
                posterUrl: null,
                mimeType: null,
                durationMs: null,
                sortOrder: 0
            }],
            coverFirst: null
        };
    }

    const coverFirst = toAssets(coverFirstMediaOrder(entries));
    const differs = coverFirst.length !== timeline.length
        || coverFirst.some((asset, index) => asset.id !== timeline[index].id);

    return {timeline, coverFirst: differs ? coverFirst : null};
}

export function hasVideoMedia(row: QueryRow) {
    return rawMediaAssetRows(row).some((asset) => mediaKindOf(asset) !== "photo");
}

function mediaCount(row: QueryRow) {
    const assets = rawMediaAssetRows(row);
    return Math.max(1, assets.length);
}

function isMediaRefreshActivity(row: QueryRow) {
    const count = mediaCount(row);
    const feedActivityAt = parseDate(readString(row, "feed_activity_at"));
    const captureCreatedAt = parseDate(readString(row, "capture_created_at"));
    return count > 1 && feedActivityAt > 0 && captureCreatedAt > 0 && feedActivityAt - captureCreatedAt > 120_000;
}

function timelineActivityBadge(row: QueryRow) {
    const count = mediaCount(row);
    const video = hasVideoMedia(row);
    if (isMediaRefreshActivity(row)) return video ? "Added media" : "Added photos";
    if (count > 1) return video ? `${count} media` : `${count} photos`;
    return "Capture";
}

function learnedPrinciples(row: QueryRow) {
    return readObjectArray(row, "learned_sub_principles");
}

function primaryLearnedPrincipleName(row: QueryRow) {
    const principles = learnedPrinciples(row);
    const equipped = principles.find((item) => item.is_equipped === true) ?? principles[0];
    return readString(equipped ?? {}, "receiver_principle_name");
}

function learnedBestForTags(row: QueryRow) {
    const principles = learnedPrinciples(row);
    const prioritized = principles.find((item) => item.is_equipped === true) ? principles.filter((item) => item.is_equipped === true) : principles;
    const seen = new Set<string>();
    const tags: string[] = [];

    for (const principle of prioritized) {
        const scenarioTags = Array.isArray(principle.scenario_tags) ? principle.scenario_tags : [];
        for (const tag of scenarioTags) {
            const label = typeof tag === "string" ? tag.trim() : "";
            const key = label.toLowerCase();
            if (!label || seen.has(key)) continue;
            seen.add(key);
            tags.push(label);
            if (tags.length >= 4) return tags;
        }
    }

    return tags;
}

function statBoosts(row: QueryRow) {
    return {
        dominance: readNumber(row, "dominance_boost"),
        speed: readNumber(row, "speed_boost"),
        intelligence: readNumber(row, "intelligence_boost")
    };
}

function comparisonBoosts(row: QueryRow) {
    return {
        dominance: readNumber(row, "comparison_dominance_boost"),
        speed: readNumber(row, "comparison_speed_boost"),
        size: readNumber(row, "comparison_size_boost"),
        intelligence: readNumber(row, "comparison_intelligence_boost"),
        rarity: readNumber(row, "comparison_rarity_boost")
    };
}

function endorsementBonuses(row: QueryRow) {
    return {
        dominance: readNumber(row, "dominance_endorsements"),
        speed: readNumber(row, "speed_endorsements"),
        size: readNumber(row, "size_endorsements"),
        intelligence: readNumber(row, "intelligence_endorsements"),
        rarity: readNumber(row, "rarity_endorsements")
    };
}

function resolveAnimalDexNumber(
    row: QueryRow,
    species: ReturnType<typeof getSpeciesBySlug> | null,
    animalDexNumbers: Map<string, number>
) {
    const staticNumber = species ? getAnimalDexNumberFromEntry(species) : null;
    if (staticNumber) return staticNumber;

    const speciesProfileId = readString(row, "species_profile_id")?.toLowerCase();
    if (speciesProfileId && animalDexNumbers.has(speciesProfileId)) {
        return animalDexNumbers.get(speciesProfileId) ?? null;
    }

    const identityKey = readString(row, "normalized_identity_key")?.toLowerCase();
    if (!identityKey) return null;
    return animalDexNumbers.get(identityKey) ?? animalDexNumbers.get(identityKey.replace(/_/g, "-")) ?? null;
}

function resolveCaptureCoreLesson(
    catalogPrinciple: ReturnType<typeof resolveCatalogBehaviorPrinciple>,
    species: ReturnType<typeof getSpeciesBySlug> | null,
    premiumDetails: QueryRow | null
) {
    const catalogLesson = catalogPrinciple?.coreLesson?.trim();
    if (catalogLesson) {
        return catalogLesson;
    }

    if (species) {
        const staticLesson = getBehavioralPrincipleProfile(
            species.slug,
            speciesSystemsIntelligence[species.slug],
            speciesSystemsIntelligence
        )?.coreLesson?.trim();
        if (staticLesson) {
            return staticLesson;
        }

        const legendaryLesson = getLegendaryEarthBeast(species.slug)?.lesson?.trim();
        if (legendaryLesson) {
            return legendaryLesson;
        }
    }

    // A premium analysis may bring its own, under one of three names.
    const own = premiumDetails ?? {};
    return readString(own, "core_lesson") ?? readString(own, "coreLesson") ?? readString(own, "lesson");
}

export function mapCaptureRow(
    row: QueryRow,
    animalDexNumbers: Map<string, number>,
    behaviorPrinciples: Awaited<ReturnType<typeof getCatalogBehaviorPrincipleIndex>>
): DiscoverCaptureItem {
    const captureId = readString(row, "capture_id") ?? "";
    const identityKey = readString(row, "normalized_identity_key");
    const slug = speciesSlug(identityKey);
    const species = slug ? getSpeciesBySlug(slug) : null;
    const stats = readStats(row);
    const catalogPrinciple = resolveCatalogBehaviorPrinciple(
        behaviorPrinciples,
        readString(row, "species_profile_id"),
        identityKey,
        readString(row, "scientific_name")
    );
    const progressionXP = readNumber(row, "total_progression_xp");
    const collector = collectorFromRow(row);
    const refreshedMedia = isMediaRefreshActivity(row);
    const learnedPrincipleName = primaryLearnedPrincipleName(row);
    const {timeline: media, coverFirst: coverFirstMedia} = discoverMediaAssets(row, captureId);
    const premiumDetails = asQueryRow(row.premium_details);
    const headlineInput = {
        animalName: readString(row, "animal_name"),
        scientificName: readString(row, "scientific_name"),
        breedGuess: readString(row, "breed_guess"),
        refinedIdentity: readString(row, "refined_identity"),
        breedConfidence: readNullableNumber(row, "breed_confidence"),
        confidence: readNullableNumber(row, "confidence"),
        normalizedIdentityKey: identityKey,
        lifeStage: readString(row, "life_stage"),
        canonicalDisplayName: species?.name ?? null,
        humanContext: readString(row, "human_context"),
        zooOrWild: readString(row, "zoo_or_wild"),
        premiumDetails
    };
    const headline = resolveCaptureHeadlineDisplay(headlineInput);
    const usableGuess = hasUsableIdentityGuess(headlineInput);
    const animalName = headline.animalName;
    const catalogBestFor = catalogPrinciple?.bestUseCases ?? [];
    const learnedTags = learnedBestForTags(row);
    // (Both null when the row carries no grade.)
    const {captureGrade, gradeBreakdown} = storedGradeFields(captureGradeSourceFromRow(row));
    const boosts = statBoosts(row);
    const comparison = comparisonBoosts(row);
    const endorsements = endorsementBonuses(row);
    const arkStatGains = decodeCardStatGains(row.ark_stat_gains);
    const ark = arkStatGains ?? {dominance: 0, speed: 0, size: 0, intelligence: 0};
    const effectiveStats = toEffectiveStats(stats, {
        dominance: boosts.dominance + comparison.dominance + endorsements.dominance + ark.dominance,
        speed: boosts.speed + comparison.speed + endorsements.speed + ark.speed,
        size: comparison.size + endorsements.size + ark.size,
        intelligence: boosts.intelligence + comparison.intelligence + endorsements.intelligence + ark.intelligence,
        rarity: comparison.rarity + endorsements.rarity
    });
    const statDeltas = Object.fromEntries(
        ["dominance", "speed", "size", "intelligence", "rarity"].map((key) => [
            key,
            Math.max(0, Number(effectiveStats[key as keyof typeof effectiveStats] ?? 0) - Number(stats[key] ?? 0))
        ])
    );
    const identityKind = readString(row, "identity_kind") ?? readString(row, "refined_identity_kind");
    // The Uncertain badge and frame show only when there is no usable guess to name (the owner, 2026-12-18, as iOS); grade and
    // scoring are untouched (`hasUncertaintyFallback`, the stored grade).
    const isUncertain = !usableGuess;
    const hasUncertaintyFallback = shouldShowUncertaintyFallback(headlineInput);
    const captureValidity = analysisToken(row, "capture_validity", "captureValidity")
        ?? (readString(row, "animal_name")?.toLowerCase() === "unknown animal" ? "no_animal_detected" : "unclear_capture");
    const authenticityStatus = analysisToken(row, "authenticity_status", "authenticityStatus");
    const signals = asQueryRow(row.signals);
    const isZooComparisonBanned = readString(row, "zoo_or_wild")?.toLowerCase() === "zoo"
        || signals?.zoo_context_likely === true
        || signals?.zooContextLikely === true
        || signals?.likely_near_zoo === true;
    const isValidLiveCapture = captureValidity === "valid_live_capture" || captureValidity === "valid_live" || captureValidity === "live_capture";
    const isEligibleCapture = isValidLiveCapture || captureValidity === "unclear_capture";
    const hasChallengeGameStats = hasStoredGameStats(stats);
    const isChallengeAnalysisEligible = isValidLiveCapture
        && authenticityStatus !== "likely_non_live_source"
        && !hasUncertaintyFallback
        && !isZooComparisonBanned;

    return {
        kind: "capture",
        id: `capture-${captureId}`,
        captureId,
        date: readString(row, "feed_activity_at") ?? readString(row, "capture_created_at") ?? new Date(0).toISOString(),
        capturedAt: readString(row, "capture_created_at") ?? new Date(0).toISOString(),
        sortRank: 2,
        activityBadge: timelineActivityBadge(row),
        activityLine: refreshedMedia ? `${collector.name} added ${hasVideoMedia(row) ? "media" : "photos"} to ${animalName}` : null,
        title: readString(row, "capture_title"),
        notes: readString(row, "capture_notes"),
        cardStyle: formatLabel(readString(row, "card_style")),
        animalName,
        headlineSupportingName: headline.headlineSupportingName,
        lifeStageChip: headline.lifeStageChip,
        sameSpeciesHelper: headline.sameSpeciesHelper,
        speciesSlug: slug,
        speciesProfileId: readString(row, "species_profile_id"),
        normalizedIdentityKey: identityKey,
        identityKind,
        identityKindLabel: isUncertain ? null : identityKindShortLabel(identityKind),
        identityExplanation: isUncertain ? null : readString(row, "identity_explanation"),
        identityEvidenceGuidance: isUncertain ? null : readString(row, "identity_evidence_guidance"),
        // GRADING-3: the server's tier (discover_feed_v1.battle_tier); the local rule only when the row lacks it.
        battleTier: captureBattleTier({serverTier: row.battle_tier, baseStats: stats, effectiveStats}),
        isEligibleCapture,
        hasUncertaintyFallback,
        hasUsableIdentityGuess: usableGuess,
        isZooComparisonBanned,
        isChallengeAnalysisEligible,
        hasChallengeGameStats,
        score: readNumber(row, "score"),
        captureGrade,
        gradeBreakdown,
        isUncertain,
        endorsementCount: endorsementCount(row),
        viewerEndorsementStat: formatLabel(readString(row, "viewer_endorsement_stat")),
        rarity: readNumber(stats, "rarity"),
        contextLabel: getContextLabel(row),
        settingTag: readString(row, "zoo_or_wild"),
        humanContext: readString(row, "human_context"),
        locationLabel: readString(row, "location_display_label"),
        locationLat: readNullableNumber(row, "location_lat"),
        locationLng: readNullableNumber(row, "location_lng"),
        lifeStage: formatLabel(readString(row, "life_stage")),
        genderGuess: formatLabel(readString(row, "gender_guess")),
        confidence: readNullableNumber(row, "confidence"),
        typeTags: readStringArray(row, "type_tags").map((tag) => formatLabel(tag) ?? tag).slice(0, 5),
        collector,
        imageSrc: media[0]?.posterUrl ?? media[0]?.url ?? resolveImageSrc(captureId),
        mediaAssets: media,
        ...(coverFirstMedia ? {coverFirstMediaAssets: coverFirstMedia} : {}),
        href: resolveHref(identityKey),
        scientificName: readString(row, "scientific_name"),
        breedGuess: readString(row, "breed_guess"),
        conservationTier: readString(row, "conservation_tier"),
        totalProgressionXP: progressionXP,
        level: animalLevel(progressionXP),
        recentProgressionSource: readString(row, "recent_progression_source"),
        animalDexNumber: resolveAnimalDexNumber(row, species, animalDexNumbers),
        mediaCount: mediaCount(row),
        hasVideoMedia: media.some((asset) => asset.kind === "loop" || asset.kind === "video"),
        isMediaRefreshActivity: refreshedMedia,
        isChallengeReady: readBoolean(row, "is_challenge_ready"),
        isChallengeAvailable: readBoolean(row, "challenge_available"),
        challengeHealth: readNumber(row, "challenge_health") || 3,
        challengeStake: readNumber(row, "challenge_stake") || 1,
        learnedPrinciple: catalogPrinciple?.principleName ?? learnedPrincipleName,
        coreLesson: resolveCaptureCoreLesson(catalogPrinciple, species, premiumDetails),
        learnedExpression: null,
        bestForTags: catalogBestFor.length ? catalogBestFor.slice(0, 4) : learnedTags,
        statBoosts: boosts,
        comparisonBoosts: comparison,
        endorsementBonuses: endorsements,
        gameStats: stats,
        effectiveGameStats: effectiveStats,
        statDeltas,
        arkStatGains
    };
}

export function mapAlignmentRow(row: QueryRow): DiscoverAlignmentItem {
    const proofId = readString(row, "proof_id") ?? "";
    const rewardedCaptureId = readString(row, "rewarded_capture_id") ?? "";

    return {
        kind: "alignment",
        id: `alignment-${proofId}`,
        proofId,
        date: readString(row, "completed_at") ?? new Date(0).toISOString(),
        sortRank: 0,
        summary: readString(row, "timeline_summary"),
        moveTodayText: readString(row, "move_today_text"),
        statBoostStat: readString(row, "stat_boost_stat"),
        rewardedCaptureId,
        rewardedAnimalName: readString(row, "rewarded_animal_name") ?? "Animal",
        collector: collectorFromRow(row),
        imageSrc: resolveImageSrc(rewardedCaptureId),
        href: resolveHref(readString(row, "normalized_identity_key"))
    };
}

export function mapFusionRow(row: QueryRow): DiscoverFusionItem {
    const fusionId = readString(row, "fusion_id") ?? "";
    const receiverCaptureId = readString(row, "receiver_capture_id") ?? "";
    const donorCaptureId = readString(row, "public_donor_capture_id");

    return {
        kind: "fusion",
        id: `fusion-${fusionId}`,
        fusionId,
        date: readString(row, "created_at") ?? new Date(0).toISOString(),
        sortRank: 1,
        receiverAnimalName: readString(row, "receiver_animal_name") ?? "Animal",
        donorAnimalName: readString(row, "donor_animal_name") ?? "teacher",
        receiverCaptureId,
        donorCaptureId,
        learnedPrinciple: readString(row, "learned_sub_principle_name"),
        learnedExpression: readString(row, "learned_sub_principle_expression"),
        collector: collectorFromRow(row),
        receiverImageSrc: resolveImageSrc(receiverCaptureId),
        donorImageSrc: donorCaptureId ? resolveImageSrc(donorCaptureId) : null,
        // (Two animals: neither's page.)
        href: "/animals"
    };
}

export type SpeciesHrefResolver = (speciesProfileId: string) => string;

export function mapAnimalTrialRow(row: QueryRow, speciesHref: SpeciesHrefResolver): DiscoverAnimalTrialItem {
    const postId = (readString(row, "post_id") ?? "").toLowerCase();
    const speciesProfileId = (readString(row, "species_profile_id") ?? "").toLowerCase();
    const hasEvidence = Boolean(readString(row, "evidence_storage_bucket") && readString(row, "evidence_storage_path"));

    return {
        kind: "animal-trial",
        id: `animal-trial-${postId}`,
        postId,
        date: readString(row, "completed_at") ?? new Date(0).toISOString(),
        sortRank: 5,
        speciesProfileId,
        title: readString(row, "title") ?? "Animal Trial",
        speciesName: readString(row, "species_display_name") ?? "Animal",
        principleName: readString(row, "principle_name") ?? "",
        frequency: (readString(row, "frequency") ?? "").toUpperCase(),
        proofType: (readString(row, "proof_type") ?? "photo").toLowerCase(),
        rewardXP: Math.max(0, Math.round(readNumber(row, "reward_xp_awarded"))),
        rewardCredits: Math.max(0, Math.round(readNumber(row, "reward_credits_awarded"))),
        isFailed: readString(row, "outcome") === "failed",
        collector: collectorFromRow(row),
        evidenceSrc: hasEvidence && postId ? animalTrialEvidenceRoute(postId) : null,
        href: speciesHref(speciesProfileId)
    };
}

function challengeWinnerXpAmount(attackerWon: boolean, item: {
    attackerContextScore: number | null;
    defenderContextScore: number | null;
}) {
    const winnerScore = attackerWon ? item.attackerContextScore : item.defenderContextScore;
    if (winnerScore == null) return 10;
    return winnerScore >= 85 ? 15 : 10;
}

function challengeActivitySummary(input: {
    winnerAnimalName: string;
    loserAnimalName: string;
    scenarioFamily: string | null;
    winnerXpAmount: number;
}) {
    const scenarioText = input.scenarioFamily
        ? ` in a ${formatScenarioFamilyLabel(input.scenarioFamily) ?? input.scenarioFamily} scenario`
        : "";
    return `${input.winnerAnimalName} proved the best fit${scenarioText}. +${input.winnerXpAmount} XP. ${input.loserAnimalName} still gained +3 XP.`;
}

function challengeOutcomeLine(input: {
    scenarioTitle: string | null;
    chosenStat: string | null;
    winnerDisplayName: string;
}) {
    if (input.scenarioTitle) {
        return `${input.scenarioTitle} favored ${input.winnerDisplayName}`;
    }

    const statLabel = formatLabel(input.chosenStat);
    if (statLabel) {
        return `${input.winnerDisplayName} had the edge on ${statLabel}`;
    }

    return `${input.winnerDisplayName} had the edge`;
}

function challengeWinningsLine(winnerDisplayName: string, payoutAmount: number) {
    if (payoutAmount <= 0) return null;
    return `${winnerDisplayName} won ${payoutAmount} credit${payoutAmount === 1 ? "" : "s"}`;
}

/** The photo of one side's animal, in a post about two. */
function sideImageSrc(row: QueryRow, side: "attacker" | "defender" | "offerer" | "receiver") {
    return resolveImageSrc(readString(row, `${side}_capture_id`) ?? "", {
        bucket: readString(row, `${side}_image_bucket`),
        path: readString(row, `${side}_image_path`),
        mimeType: readString(row, `${side}_image_mime_type`),
        mediaKind: readString(row, `${side}_image_media_kind`)
    });
}

function mapChallengeParticipant(
    row: QueryRow,
    side: "attacker" | "defender"
): DiscoverChallengeParticipant {
    const captureId = readString(row, `${side}_capture_id`) ?? "";
    const userId = readString(row, `${side}_user_id`) ?? "";
    const username = readString(row, `${side}_profile_username`);
    const displayName = readString(row, `${side}_profile_display_name`)
        ?? (username ? `@${username}` : "Collector");
    const avatarUrl = readString(row, `${side}_profile_avatar_url`);
    const headline = resolveChallengeAnalysisHeadlineDisplay(row, side);

    return {
        userId,
        captureId,
        animalName: headline.animalName,
        displayName,
        username,
        avatarUrl,
        imageSrc: sideImageSrc(row, side),
        battleTier: readString(row, `${side}_tier`),
        battlePower: readNullableNumber(row, `${side}_battle_power`),
        href: profileHref(username)
    };
}

export function mapChallengeRow(row: QueryRow): DiscoverChallengeItem {
    const id = readString(row, "id") ?? "";
    const attacker = mapChallengeParticipant(row, "attacker");
    const defender = mapChallengeParticipant(row, "defender");
    const winnerCaptureId = readString(row, "winner_capture_id");
    const winnerUserId = readString(row, "winner_user_id");
    const attackerWon = winnerCaptureId === attacker.captureId;
    const winner = attackerWon ? attacker : defender;
    const loser = attackerWon ? defender : attacker;
    const scenarioTitle = readString(row, "scenario_title");
    const chosenStat = readString(row, "chosen_stat");
    const scenarioFamily = normalizeScenarioFamily(readString(row, "scenario_family"));
    const payoutAmount = readNumber(row, "payout_amount");
    const attackerContextScore = readNullableNumber(row, "attacker_context_score");
    const defenderContextScore = readNullableNumber(row, "defender_context_score");
    const winnerXpAmount = challengeWinnerXpAmount(attackerWon, {attackerContextScore, defenderContextScore});
    const challengeFormat = readString(row, "challenge_format");
    const battleStatus = readString(row, "battle_status");
    const overallDraw = challengeFormat === "best_of_3_v2" && battleStatus === "completed" && row.overall_draw === true;

    return {
        kind: "challenge",
        id: `challenge-${id}`,
        date: readString(row, "created_at") ?? new Date(0).toISOString(),
        sortRank: 3,
        scenarioTitle,
        scenarioDomain: readString(row, "scenario_domain"),
        scenarioFamily,
        scenarioDescription: readString(row, "scenario_description"),
        chosenStat,
        decidingEdgeLabel: readString(row, "deciding_edge_label"),
        winnerUserId,
        winnerCaptureId,
        payoutAmount,
        attackerContextScore,
        defenderContextScore,
        challengeFormat,
        battleStatus,
        requiredVotes: readNumber(row, "required_votes"),
        votesCount: readNumber(row, "votes_count"),
        round1WinnerCaptureId: readString(row, "round1_winner_capture_id"),
        round2WinnerCaptureId: readString(row, "round2_winner_capture_id"),
        round3WinnerCaptureId: readString(row, "round3_winner_capture_id"),
        overallWinnerCaptureId: readString(row, "overall_winner_capture_id"),
        roundsWonAttacker: readNumber(row, "rounds_won_attacker"),
        roundsWonDefender: readNumber(row, "rounds_won_defender"),
        speciesComparisonSlug: readString(row, "round3_species_comparison_slug"),
        votingDeadlineAt: readString(row, "voting_deadline_at"),
        settlementReason: readString(row, "settlement_reason"),
        round2Draw: row.round2_draw === true,
        overallDraw,
        stakeAmount: readNumber(row, "stake_amount"),
        winnerExplanation: readString(row, "winner_explanation"),
        strategicInsight: readString(row, "strategic_insight"),
        outcomeLine: challengeOutcomeLine({
            scenarioTitle,
            chosenStat,
            winnerDisplayName: winner.displayName
        }),
        // Nobody won a drawn battle, so there is nothing to say was won.
        winningsLine: overallDraw ? null : challengeWinningsLine(winner.displayName, payoutAmount),
        activitySummary: challengeActivitySummary({
            winnerAnimalName: winner.animalName,
            loserAnimalName: loser.animalName,
            scenarioFamily,
            winnerXpAmount
        }),
        attacker,
        defender
    };
}

/** One of the two who traded, and the animal they gave. */
function tradeSide(row: QueryRow, side: "offerer" | "receiver"): DiscoverTradeItem["offerer"] {
    const username = readString(row, `${side}_profile_username`);
    return {
        userId: readString(row, `${side}_user_id`) ?? "",
        name: readString(row, `${side}_profile_display_name`) ?? (username ? `@${username}` : "Collector"),
        username,
        animalName: readString(row, `${side}_animal_name`) ?? "Animal",
        imageSrc: sideImageSrc(row, side),
        href: profileHref(username)
    };
}

export function mapTradeRow(row: QueryRow): DiscoverTradeItem {
    return {
        kind: "trade",
        id: `trade-${readString(row, "id") ?? ""}`,
        date: readString(row, "completed_at") ?? readString(row, "created_at") ?? new Date(0).toISOString(),
        sortRank: 4,
        offerer: tradeSide(row, "offerer"),
        receiver: tradeSide(row, "receiver")
    };
}
