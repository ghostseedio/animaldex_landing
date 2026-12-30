import type {Metadata} from "next";
import {notFound} from "next/navigation";
import CaptureDetailClient, {type CaptureDetailViewer} from "@/app/[locale]/(authenticated)/app/capture/[id]/capture-detail-client";
import NativeRangeMapCard from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-card";
import SpeciesGrowthPanel from "@/app/[locale]/(composited)/animals/[slug]/species-growth-panel";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageProfileWords} from "@/lib/page-profile-words";
import SpeciesRankingCarousel from "@/app/[locale]/(composited)/animals/[slug]/species-ranking-carousel";
import {getAppCaptureDetail, getAuthenticatedAppContext, getPublicCaptureDetail} from "@/data/authenticated-app";
import {getResolvedSpeciesBySlug} from "@/data/database-species-pages";
import {getAddedCaptureMediaAssets, getOwnedCaptureMediaAssets, getOwnedCapturePetState} from "@/data/discover-timeline";
import {getEnhancedAnimalPowerProfile} from "@/data/species-animal-power";
import {resolveSpeciesBehaviorProfile} from "@/data/species-behavior-lessons";
import {getSpeciesGrowthContext} from "@/data/species-growth";
import {getSpeciesRankings} from "@/data/species-rankings";
import {getSpeciesSubtitle} from "@/data/species-subtitles";
import {getScopedTranslator} from "@/loaders/translation";
import {getCompanionWords} from "@/loaders/companion-words";
import {getCaptureWords} from "@/loaders/capture-words";
import {getArkWords} from "@/loaders/ark-words";
import {getSpeciesBinderLinks} from "@/data/collection-binders";
import {qualityPageSlug} from "@/lib/quality-pages";
import {readOnce} from "@/loaders/app-page-title";

// iOS opens every card in the same ScanResultView: an owned entry (`isSavedEntry`) or a public one with a `spotter`.
// The owner read first, then the public Discover row.
const readCard = readOnce(async (id: string) => {
    const owned = await getAppCaptureDetail(id);
    return {owned, publicDetail: owned ? null : await getPublicCaptureDetail(id)};
});

export async function generateMetadata({params}: {params: {id: string}}): Promise<Metadata> {
    const {owned, publicDetail} = await readCard(params.id);
    const capture = owned ?? publicDetail?.capture;
    if (!capture) notFound();
    const animal = capture.animalName?.trim();
    return animal ? {title: animal} : {};
}

export default async function CaptureResultPage({params}: {params: {locale: string; id: string}}) {
    const [{owned, publicDetail}, context, companionWords, captureWords, {words: arkWords}, messages, t] = await Promise.all([
        readCard(params.id),
        getAuthenticatedAppContext(),
        getCompanionWords(params.locale),
        getCaptureWords(params.locale),
        getArkWords(params.locale),
        loadLocaleMessages(params.locale).catch(() => null),
        getScopedTranslator(params.locale, "animals")
    ]);
    const [ownedMediaAssets, isMarkedAsPet, addedMedia] = await Promise.all([
        owned ? getOwnedCaptureMediaAssets(params.id) : [],
        owned ? getOwnedCapturePetState(params.id) : false,
        owned ? [] : getAddedCaptureMediaAssets(params.id)
    ]);
    const capture = owned ?? publicDetail?.capture ?? null;

    if (!capture) {
        notFound();
    }

    const viewer: CaptureDetailViewer = {
        userId: context?.profile.id ?? null,
        isOwner: Boolean(owned)
    };
    const spotter = publicDetail?.collector ?? null;
    const mediaAssets = publicDetail ? [...publicDetail.mediaAssets, ...addedMedia] : ownedMediaAssets;
    const cohort = {
        speciesProfileId: publicDetail?.speciesProfileId ?? null,
        normalizedIdentityKey: publicDetail?.normalizedIdentityKey ?? capture.speciesSlug
    };

    const requestedSpeciesSlug = capture.speciesSlug?.trim().replace(/_/g, "-") ?? null;
    const entry = requestedSpeciesSlug ? await getResolvedSpeciesBySlug(requestedSpeciesSlug) : null;
    // An owned card has no public row to read the species from, so it falls back
    // to the catalog entry. Without this the owner's own card had no Trials, no
    // System Dynamics and nothing to earn a Power against.
    const speciesProfileId = publicDetail?.speciesProfileId?.trim()
        || entry?.speciesProfileId?.trim()
        || null;

    if (!entry) {
        return (
            <CaptureDetailClient
                capture={capture}
                viewer={viewer}
                spotter={spotter}
                mediaAssets={mediaAssets}
                isMarkedAsPet={isMarkedAsPet}
                cohort={cohort}
                speciesProfileId={speciesProfileId}
                speciesSlug={requestedSpeciesSlug}
                speciesName={capture.animalName}
                companionWords={companionWords}
                captureWords={captureWords}
                arkWords={arkWords}
                unratedLabel={t("rankingsUnrated")}
            />
        );
    }

    const [subtitle, principle, powerProfile, rankingItems, growth, binders] = await Promise.all([
        getSpeciesSubtitle(entry.slug, params.locale),
        resolveSpeciesBehaviorProfile(entry.slug),
        // Read for everyone: the Power, its explanation and its earning action
        // are core, not Pro.
        getEnhancedAnimalPowerProfile(speciesProfileId),
        getSpeciesRankings(entry),
        // The growth/compare panel is about the viewer's own animal; for a
        // public card the Play tab shows Offer / Compare instead.
        owned ? getSpeciesGrowthContext(entry, capture.id) : Promise.resolve(null),
        // "Appears in" (iOS SpeciesAppearsInBindersSection).
        getSpeciesBinderLinks(entry).catch(() => [])
    ]);
    const primaryQuality = principle?.bestFor.find((name) => qualityPageSlug(name)) ?? null;
    const primaryQualitySlug = primaryQuality ? qualityPageSlug(primaryQuality) : null;

    const rankings = (
        <SpeciesRankingCarousel
            speciesSlug={entry.slug}
            speciesName={entry.name}
            items={rankingItems}
            currentCaptureId={capture.id}
            currentCaptureGrade={capture.captureGrade}
            currentCaptureIsPrivate={owned !== null && capture.isDiscoverable !== true}
            currentCaptureImageSrc={owned ? `/api/capture-images/${encodeURIComponent(capture.id)}` : null}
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
    );

    const nativeRange = (
        <NativeRangeMapCard
            entry={entry}
            variant="animal-card"
            settingTag={capture.settingTag}
            humanContext={capture.humanContext}
            labels={{
                title: t("nativeRangeCardTitle"),
                missingAssets: t("nativeRangeMissingAssets")
            }}
        />
    );

    const play = growth ? (
        <SpeciesGrowthPanel
            speciesSlug={entry.slug}
            speciesName={entry.name}
            lessonSlug={principle?.hasLessonPage ? entry.slug : null}
            qualitySlug={primaryQualitySlug}
            qualityName={primaryQuality}
            growth={growth}
            compareOnly
            words={pageProfileWords(messages?.pageProfile)}
            settingTag={capture.settingTag}
            labels={{
                apexPathEyebrow: t("growthApexPathEyebrow"),
                apexInsightTitle: t("growthApexInsightTitle"),
                apexInsightDescription: t("growthApexInsightDescription"),
                useThisPower: t("growthUseThisPower"),
                acceptChallenge: t("growthAcceptChallenge"),
                challengeInProgress: t("growthChallengeInProgress"),
                challengeCompleted: t("growthChallengeCompleted"),
                challengeProofApp: t("growthChallengeProofApp"),
                challengeWaiting: t("growthChallengeWaiting"),
                wildProfileCta: t("growthWildProfileCta"),
                refreshWildProfileCta: t("growthRefreshWildProfileCta"),
                powerFusionTitle: t("growthPowerFusionTitle"),
                powerFusionDescription: t("growthPowerFusionDescription"),
                fusePowers: t("growthFusePowers"),
                fusionCostLabel: t("growthFusionCostLabel"),
                fusionLearnedCount: t("growthFusionLearnedCount"),
                fusionNoDonors: t("growthFusionNoDonors"),
                fusionSelectDonor: t("growthFusionSelectDonor"),
                fusionSearchPlaceholder: t("growthFusionSearchPlaceholder"),
                fusionSubmit: t("growthFusionSubmit"),
                fusionSuccess: t("growthFusionSuccess"),
                bestFor: t("growthBestFor"),
                collectedAnimalsTitle: t("growthYourCapturesTitle", {animal: entry.name}),
                signInPrompt: t("growthSignInPrompt"),
                signInButton: t("growthSignInButton"),
                emptyCapturesTitle: t("growthEmptyCapturesTitle"),
                emptyCapturesDescription: t("growthEmptyCapturesDescription"),
                scoreLabel: t("growthScoreLabel"),
                openLesson: t("growthOpenLesson", {animal: entry.name}),
                openPower: t("growthOpenPower", {power: "{power}"})
            }}
        />
    ) : null;

    return (
        <CaptureDetailClient
            capture={capture}
            viewer={viewer}
            spotter={spotter}
            mediaAssets={mediaAssets}
            isMarkedAsPet={isMarkedAsPet}
            cohort={cohort}
            speciesProfileId={speciesProfileId}
            powerProfile={powerProfile}
            speciesSlug={entry.slug}
            speciesName={entry.name}
            descriptor={subtitle.descriptor}
            story={subtitle.subtitleStory ?? entry.analysis.summary}
            principle={principle ? {
                name: principle.principle,
                motto: principle.motto,
                expression: principle.principleExpression,
                coreLesson: principle.coreLesson,
                biologicalBasis: principle.biologicalBasis,
                applicationExample: principle.applicationExample,
                bestUseCases: principle.bestFor
            } : null}
            rankings={rankings}
            nativeRange={nativeRange}
            play={play}
            companionWords={companionWords}
            captureWords={captureWords}
            arkWords={arkWords}
            unratedLabel={t("rankingsUnrated")}
            animalDexNumber={entry.databaseSource?.animalDexNumber ?? publicDetail?.animalDexNumber ?? null}
            binders={binders}
        />
    );
}
