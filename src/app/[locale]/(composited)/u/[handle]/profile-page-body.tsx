import {smallPictureOf} from "@/data/profile-grid-pictures";
import {prepareCapturePhotos} from "@/lib/capture-photo-response";
import {personOpensPage} from "@/lib/person-opens-page";
import {buildProfileGridItems, PROFILE_FIRST_PICTURES} from "@/lib/profile-capture-grid";
import {smallPhoto} from "@/lib/small-photo";
import {headers} from "next/headers";
import {notFound, permanentRedirect} from "next/navigation";
import ProfileContent from "@/app/[locale]/(composited)/u/[handle]/profile-content";
import ShareProfileButton from "@/app/[locale]/(composited)/u/[handle]/share-profile-button";
import {getCurrencyPreference} from "@/data/account-settings";
import {getAppCaptures} from "@/data/authenticated-app";
import {getInstagramDisplayText, getPublicArkSummary, getPublicProfileCard, type PublicProfileCapture} from "@/data/public-profiles";
import {normalizePublicHandle} from "@/lib/public-handle";
import {
    buildOwnerCompletedSets,
    getMemberListedPacks,
    getProfileCreditsSummary,
    getProfileSocialState,
    getProfileViewerState
} from "@/data/profile-authenticated";
import {getCollectionBinders} from "@/data/collection-binders";
import {getOwnerArkLifeCounts} from "@/data/profile-ark-lives";
import {getScopedTranslator} from "@/loaders/translation";
import {getCompanionWords} from "@/loaders/companion-words";
import {getPublicDebates} from "@/data/debates";
import {formatDiscoveryDistance} from "@/lib/format-discovery-distance";
import {getAbsoluteUrl, getLocalePath} from "@/lib/site";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {animalLevel} from "@/lib/animal-level";
import {getMyWildlifeGuidePurchases, getVirtualGuideProfile} from "@/data/virtual-wildlife-guides";
import {PROFILE_SHOP_LABEL_KEYS} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-labels";
import {PROBLEM_DIARY_WORD_KEYS, type ProblemDiaryWords} from "@/lib/problem-diary";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {decodeArkStats, type ArkStats} from "@/lib/ark";
import {decodeProblemDiary} from "@/lib/problem-diary";
import ArkAgeAsk from "@/components/ark/ark-age-ask";
import {getArkWords} from "@/loaders/ark-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillProfileWords, pageProfileWords} from "@/lib/page-profile-words";
import {getOwnAvailableEarnings, getProfileLevelsSummary} from "@/data/profile-34";
import {profile34Words} from "@/lib/profile-34";

/**
 * Life Sim (docs/life-sim/CONTRACT.md, sections 7 to 9): `ark_stats_v1` as
 * this viewer may see it (signed in: the four life bars only on a public
 * diary), and, on your own profile, how many problems your Diary holds.
 * Null on any error, an old server included.
 */
async function getViewerArk(profileUserId: string, isOwner: boolean, signedIn: boolean): Promise<{stats: ArkStats | null; problems: number | null}> {
    const supabase = signedIn ? createSupabaseServerClient() : null;
    if (!supabase) return {stats: null, problems: null};
    const [stats, diary] = await Promise.all([
        Promise.resolve(supabase.rpc("ark_stats_v1", {p_user_id: isOwner ? null : profileUserId}))
            .then((result) => (result.error ? null : decodeArkStats(result.data)))
            .catch(() => null),
        isOwner
            ? Promise.resolve(supabase.rpc("my_problem_diary_v1", {p_limit: 100}))
                .then((result) => (result.error ? null : decodeProblemDiary(result.data).length))
                .catch(() => null)
            : Promise.resolve(null)
    ]);
    // No public diary summaries (owner, 2026-11-09): someone else's Diary tab is their public debates.
    return {stats, problems: diary};
}

function profilePath(handle: string) {
    return `/u/${encodeURIComponent(handle)}`;
}

/**
 * The owner's own library for History, as iOS reads it (`owned_capture_manifest_v1`,
 * every card, private ones included) — not the 48 newest public Discover rows a
 * visitor sees. Cards open on the web app's card page.
 */
async function getOwnerHistoryCaptures(): Promise<PublicProfileCapture[] | null> {
    // Null when the library could not be read: the Cards tab says so (iOS), never "No captures yet."
    const captures = await getAppCaptures(2000, {throwOnError: true}).catch(() => null);
    if (!captures) return null;
    return captures.map((capture) => ({
        id: capture.captureId,
        animalName: capture.displayName,
        speciesSlug: capture.speciesSlug,
        score: capture.score,
        capturedAt: capture.capturedAt,
        contextLabel: capture.contextLabel,
        href: `/app/capture/${encodeURIComponent(capture.captureId)}`,
        // Its tiles are small: the 640 px copy, as a visitor's grid has it.
        imageSrc: smallPhoto(capture.imageSrc),
        dominance: capture.gameStats?.dominance ?? 0,
        speed: capture.gameStats?.speed ?? 0,
        size: capture.gameStats?.size ?? 0,
        intelligence: capture.gameStats?.intelligence ?? 0,
        rarity: capture.gameStats?.rarity ?? 0,
        isIndexed: Boolean(capture.speciesProfileId),
        identityKind: null,
        animalDexNumber: capture.indexNumber,
        speciesProfileId: capture.speciesProfileId?.toLowerCase() ?? null,
        isMovingMedia: false,
        // `owned_capture_manifest_v1.total_progression_xp` arrives as the summary's score.
        level: animalLevel(capture.score),
        xp: capture.score,
        starScore: capture.starScore ?? null,
        captureStars: capture.captureStars ?? null,
        captureGrade: capture.captureGrade ?? null
    }));
}

export async function ProfilePageBody({
    locale,
    handle,
    surface = "marketing"
}: {
    locale: string;
    handle: string;
    surface?: "marketing" | "app";
}) {
    const requestedHandle = normalizePublicHandle(handle);
    if (!requestedHandle) notFound();

    const profile = await getPublicProfileCard(requestedHandle);
    if (!profile) notFound();

    if (profile.username.toLowerCase() !== requestedHandle) {
        permanentRedirect(getLocalePath(locale, profilePath(profile.username)));
    }

    const viewer = await getProfileViewerState(profile.userId);
    if (!viewer.isOwner && personOpensPage(headers())) {
        // The pictures of the first screen, begun now: the rest of this page takes a few reads more. Only for a person
        // opening the page; for anyone else a picture is made when it is asked for.
        prepareCapturePhotos(
            buildProfileGridItems(profile.recentCaptures, profile.captureGridSort, profile.captureGridCaptureIds)
                .slice(0, PROFILE_FIRST_PICTURES)
                .flatMap((item) => smallPictureOf(item.representative.imageSrc) ?? [])
        );
    }
    const localePrefix = `/${locale}`;
    const t = await getScopedTranslator(locale, "profile");
    const messages = await loadLocaleMessages(locale);
    const words = pageProfileWords(messages?.pageProfile);
    // "My Companions" is on the owner's own profile only.
    const companionWords = viewer.isOwner ? await getCompanionWords(locale) : undefined;
    // "Name now, ask age after" (2026-11-11): on their own profile, the age question once, inline, when the Ark asks it.
    const arkAgeWords = viewer.isOwner ? (await getArkWords(locale)).words.age : null;
    const pageUrl = getAbsoluteUrl(locale, profilePath(profile.username));
    const joinedAtLabel = profile.joinedAt
        ? new Date(profile.joinedAt).toLocaleDateString(locale, {month: "short", year: "numeric"})
        : null;

    let ownerExtras = null;

    if (viewer.isOwner) {
        const completedSets = buildOwnerCompletedSets(profile.powerSetCompletions);
        // No trade-unlock bar (Life Sim, contract section 9: trading is paused).
        const tradeUnlock = null;
        const [credits, collection, historyCaptures] = await Promise.all([
            getProfileCreditsSummary(),
            // The owner's real binders, as on iOS (`collectionBinders.filter(\.isComplete)`).
            // Binder progress is built from the viewer's own captures, so only the owner has it.
            getCollectionBinders().catch(() => null),
            getOwnerHistoryCaptures()
        ]);

        ownerExtras = {
            credits,
            tradeUnlock,
            completedSets,
            completedSetsCount: completedSets.length,
            completedBinders: collection
                ? collection.binders.filter((binder) => binder.isComplete).map((binder) => ({
                    key: binder.definition.id,
                    title: binder.definition.title,
                    shortTitle: binder.definition.shortTitle,
                    found: binder.collectedCount,
                    total: binder.totalCount,
                    accentHex: binder.definition.accentHex,
                    primaryHex: binder.definition.primaryHex,
                    secondaryHex: binder.definition.secondaryHex,
                    href: binder.href
                }))
                : null,
            historyCaptures: historyCaptures ?? [],
            historyFailed: historyCaptures === null
        };
    }

    const listedPacksPromise = getMemberListedPacks(profile.userId);
    const virtualGuidesPromise = getVirtualGuideProfile(profile.userId, viewer.isOwner);
    const boughtGuidesPromise = viewer.isOwner ? getMyWildlifeGuidePurchases().catch(() => []) : Promise.resolve([]);
    // Someone else's Diary tab: only the debates they asked in public (owner, 2026-11-03).
    const publicDebatesPromise = viewer.isOwner
        ? Promise.resolve(null)
        : Promise.all([getPublicDebates(profile.userId), getCompanionWords(locale)])
            .then(([debates, words]) => ({debates, words}))
            .catch(() => null);
    const [listedPacks, social, virtualGuides, boughtGuides, publicDebates, featureFlags, viewerArk, arkSummary, arkCompanionWords, arkLives, levels, availableEarnings] = await Promise.all([
        listedPacksPromise,
        // Also records this visit as a profile view for a signed-in non-owner.
        getProfileSocialState(profile.userId),
        virtualGuidesPromise,
        boughtGuidesPromise,
        publicDebatesPromise,
        // The Shop's remote switches (packs and guide sales are paused by them).
        loadAppFeatureFlags().catch(() => ({})),
        getViewerArk(profile.userId, viewer.isOwner, viewer.isLoggedIn),
        // What a signed-out visitor sees: Ark Score, Steps and Powers (contract section 7).
        getPublicArkSummary(profile.userId).catch(() => null),
        // The Ark's labels for everyone (the companion words are otherwise the owner's).
        companionWords ? Promise.resolve(companionWords) : getCompanionWords(locale),
        // R13: your own cards' animals in the Ark (S1), for the Stats tab; null for anyone else or when unread.
        viewer.isOwner ? getOwnerArkLifeCounts() : Promise.resolve(null),
        // C34-PROFILE: S-P1, the card levels summary and Trials record (null before the migration: the rows hide).
        getProfileLevelsSummary(profile.userId, viewer.isLoggedIn),
        // C34-PROFILE: your available earnings for the "Your shop & earnings" row.
        viewer.isOwner ? getOwnAvailableEarnings(locale) : Promise.resolve(null)
    ]);
    const ark = viewerArk.stats || arkSummary
        ? {
            stats: viewerArk.stats,
            score: arkSummary?.score ?? null,
            weekChange: arkSummary?.weekChange ?? null,
            stepsTotal: arkSummary?.stepsTotal ?? null,
            powersEarned: arkSummary?.powersEarned ?? null
        }
        : null;
    // iOS gates location surfaces on `canViewLocations`; the web can settle the
    // owner and "everyone" cases without a follow graph, and stays private otherwise.
    const canViewLocations = viewer.isOwner || profile.locationVisibility === "everyone";
    // iOS converts the collection value (USD) to the display currency chosen in Settings.
    const displayCurrency = getCurrencyPreference().currency;

    const schema = {
        "@context": "https://schema.org",
        "@type": "ProfilePage",
        mainEntity: {
            "@type": "Person",
            name: profile.displayName,
            alternateName: `@${profile.username}`,
            url: pageUrl,
            ...(profile.avatarUrl ? {image: profile.avatarUrl} : {})
        }
    };

    const articleClass =
        surface === "app"
            ? "mx-auto w-full max-w-xl bg-[#07100B] px-0 py-0"
            : "mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 md:px-8 md:py-16";

    return (
        <article className={articleClass}>
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />
            {arkAgeWords ? <ArkAgeAsk words={arkAgeWords} className={surface === "app" ? "mx-4 mt-4" : ""} /> : null}

            <ProfileContent
                profile={{
                    userId: profile.userId,
                    username: profile.username,
                    displayName: profile.displayName,
                    avatarUrl: profile.avatarUrl,
                    bio: profile.bio,
                    instagramUrl: profile.instagramUrl,
                    instagramDisplay: getInstagramDisplayText(profile.instagramUrl),
                    isPro: profile.isPro,
                    joinedAtLabel,
                    chromePreset: profile.chromePreset,
                    collectorScore: profile.collectorScore,
                    collectionArchetype: profile.collectionArchetype,
                    captureCount: profile.captureCount,
                    speciesCount: profile.speciesCount,
                    indexedSpeciesCount: profile.indexedSpeciesCount,
                    catalogSpeciesCount: profile.catalogSpeciesCount,
                    unindexedCount: profile.unindexedCount,
                    wildCount: profile.wildCount,
                    zooCount: profile.zooCount,
                    domesticCount: profile.domesticCount,
                    farmCount: profile.farmCount,
                    tradesMade: profile.tradesMade,
                    missionsCompleted: profile.missionsCompleted,
                    animalPowersEarned: profile.animalPowersEarned,
                    discoveryDistanceLabel: canViewLocations && profile.discoveryDistanceMeters != null
                        ? formatDiscoveryDistance(profile.discoveryDistanceMeters)
                        : null,
                    collectionValueUsd: profile.collectionValueUsd,
                    averageTraits: profile.averageTraits,
                    bestForTagScores: profile.bestForTagScores,
                    powerSetCompletions: profile.powerSetCompletions,
                    wildIdentity: profile.wildIdentity,
                    insights: profile.insights,
                    wildInsights: profile.wildInsights,
                    locationVisits: profile.locationVisits,
                    topCaptures: profile.topCaptures,
                    recentCaptures: profile.recentCaptures,
                    pets: profile.pets,
                    canViewLocations,
                    captureGridSort: profile.captureGridSort,
                    captureGridCaptureIds: profile.captureGridCaptureIds
                }}
                words={words}
                labels={{
                    profileTitle: t("title"),
                    editProfile: t("editProfile"),
                    shareProfile: t("shareProfile"),
                    openApp: t("openApp"),
                    collectorSince: t("collectorSince"),
                    proBadge: t("proBadge"),
                    tabStats: t("tabStats"),
                    tabHistory: t("tabHistory"),
                    tabShop: t("tabShop"),
                    tabDiary: t("tabDiary"),
                    settingsActivity: t("settingsActivity"),
                    settingsAndActivity: t("settingsAndActivity"),
                    earnings: t("earnings"),
                    settingsEndorsements: t("settingsEndorsements"),
                    settingsEndorsementsDetail: t("settingsEndorsementsDetail"),
                    settingsMissions: t("settingsMissions"),
                    settingsMissionsDetail: t("settingsMissionsDetail"),
                    settingsCreditsUnlocks: t("settingsCreditsUnlocks"),
                    settingsCreditsUnlocksCount: t("settingsCreditsUnlocksCount"),
                    settingsCreditsDetail: t("settingsCreditsDetail"),
                    settingsEarningsDetail: t("settingsEarningsDetail"),
                    settingsWidgets: t("settingsWidgets"),
                    settingsWidgetsDetail: t("settingsWidgetsDetail"),
                    settingsLanguage: t("settingsLanguage"),
                    settingsLanguageDetail: t("settingsLanguageDetail"),
                    settingsLanguageValue: t("settingsLanguageValue"),
                    settingsCurrency: t("settingsCurrency"),
                    settingsCurrencyDetail: t("settingsCurrencyDetail"),
                    settingsCurrencyValue: t("settingsCurrencyValue"),
                    settingsLocationPrivacyDetail: t("settingsLocationPrivacyDetail"),
                    settingsDataUploadsDetail: t("settingsDataUploadsDetail"),
                    settingsDone: t("settingsDone"),
                    settingsClose: t("settingsClose"),
                    manageShop: t("manageShop"),
                    settingsPreferences: t("settingsPreferences"),
                    settingsNotifications: t("settingsNotifications"),
                    settingsPrivacyData: t("settingsPrivacyData"),
                    settingsLocationPrivacy: t("settingsLocationPrivacy"),
                    settingsDataUploads: t("settingsDataUploads"),
                    settingsSupportAbout: t("settingsSupportAbout"),
                    settingsHelpSupport: t("settingsHelpSupport"),
                    settingsPrivacyPolicy: t("settingsPrivacyPolicy"),
                    settingsTerms: t("settingsTerms"),
                    settingsAccount: t("settingsAccount"),
                    settingsAccountDetail: t("settingsAccountDetail"),
                    settingsActivityDetail: t("settingsActivityDetail"),
                    settingsConnectedServices: t("settingsConnectedServices"),
                    netWorthFootnote: t("netWorthFootnote"),
                    keepScanning: t("keepScanning"),
                    wildProfileTitle: t("wildProfileTitle"),
                    wildProfilePublic: t("wildProfilePublic"),
                    originLabel: t("originLabel"),
                    apexLabel: t("apexLabel"),
                    activeLabel: t("activeLabel"),
                    locationsTitle: t("locationsTitle"),
                    locationsEmpty: t("locationsEmpty"),
                    locationCaptures: t("locationCaptures"),
                    noPublicCapturesTitle: t("noPublicCapturesTitle"),
                    noPublicCapturesDescription: t("noPublicCapturesDescription"),
                    signOut: t("signOut"),
                    signingOut: t("signingOut"),
                    discoverWildProfileTitle: t("discoverWildProfileTitle"),
                    discoverWildProfileDetail: t("discoverWildProfileDetail"),
                    packMarketplaceEmpty: t("packMarketplaceEmpty"),
                    packListedBy: t("packListedBy"),
                    packBuyInApp: t("packBuyInApp"),
                    viewSignedInAs: t("viewSignedInAs"),
                    cardsEmpty: t("cardsEmpty"),
                    cardsNothingSelected: t("cardsNothingSelected"),
                    gridSortedByIndex: t("gridSortedByIndex"),
                    gridSortedByStars: t("gridSortedByStars"),
                    gridHandPicked: t("gridHandPicked"),
                    gridVisitorsSee: t("gridVisitorsSee"),
                    captureAction: t("captureAction"),
                    tryAgain: t("tryAgain"),
                    statWaitingForName: t("statWaitingForName"),
                    collectionValue: t("collectionValue"),
                    bondCompanionOne: t("bondCompanionOne"),
                    bondCompanionMany: t("bondCompanionMany"),
                    bondPowerOne: t("bondPowerOne"),
                    bondPowerMany: t("bondPowerMany")
                }}
                companionWords={companionWords ?? arkCompanionWords}
                publicDebates={publicDebates}
                ark={ark}
                problemsWorkedThrough={viewerArk.problems}
                arkLives={arkLives}
                diaryWords={viewer.isOwner
                    ? Object.fromEntries(PROBLEM_DIARY_WORD_KEYS.map((key) => [key, t(`diary.${key}`)])) as ProblemDiaryWords
                    : null}
                locale={locale}
                localePrefix={localePrefix}
                viewer={viewer}
                viewerAvatarUrl={viewer.viewerAvatarUrl}
                ownerExtras={ownerExtras}
                listedPacks={listedPacks}
                virtualGuides={virtualGuides}
                boughtGuides={boughtGuides}
                shopLabels={Object.fromEntries(PROFILE_SHOP_LABEL_KEYS.map((key) => [key, t(`shop.${key}`)]))}
                social={social}
                signInHref={`/account?next=${encodeURIComponent(profilePath(profile.username))}`}
                surface={surface}
                displayCurrency={displayCurrency}
                shopFeatures={{
                    cardPacks: isAppFeatureOn(featureFlags, "card_packs"),
                    guideSales: isAppFeatureOn(featureFlags, "guide_sales"),
                    creatorEarnings: isAppFeatureOn(featureFlags, "creator_earnings")
                }}
                levels={levels}
                availableEarnings={availableEarnings}
                shareButton={
                    <ShareProfileButton
                        url={pageUrl}
                        title={fillProfileWords(words.shareTitle, {name: profile.displayName})}
                        text={fillProfileWords(words.shareText, {username: profile.username})}
                        compact
                        label={profile34Words((companionWords ?? arkCompanionWords).ark.profile34).share}
                        words={words}
                    />
                }
            />
        </article>
    );
}
