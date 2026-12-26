"use client";

import Image from "next/image";
import {useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import ProfileHeadToHeadSheet from "@/app/[locale]/(composited)/u/[handle]/profile-head-to-head";
import ProfileFollowListSheet from "@/app/[locale]/(composited)/u/[handle]/profile-follow-list";
import ProfileWeeklyStatsCard from "@/app/[locale]/(composited)/u/[handle]/profile-weekly-stats-card";
import {formatDisplayMoney} from "@/lib/account-settings";
import {useSurvivalOn} from "@/components/survival/survival-config";
import ProfileLocationsMap from "@/app/[locale]/(composited)/u/[handle]/profile-locations-map";
import {buildProfileGridItems, formatAnimalDexNumber, PROFILE_FIRST_PICTURES, profileGridSortCaption, type ProfileGridItem} from "@/lib/profile-capture-grid";
import {useCompanions} from "@/components/companions/use-companions";
import type {CompanionWords} from "@/lib/companion-bond";
import {DebateRow} from "@/components/debates/debate-views";
import type {Debate} from "@/lib/debates";
import {useRouter, useSearchParams} from "next/navigation";
import {useUserFacingError} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {AppRequestError} from "@/lib/user-facing-error";
import type {ProfileCaptureGridSort} from "@/lib/profile-editor";
import {
    AverageTraitsCard,
    BestForTagsChartCard,
    CollectorScoreCard,
    CompletedBindersSection,
    ProfileInsightsSection,
    SettingComparisonCard,
    StatChipScroller,
    StatsPanel,
    THEME,
    type ProfileBinder,
    type ProfileStatChip
} from "@/app/[locale]/(composited)/u/[handle]/profile-stats-panels";
import type {
    ProfileBestForTag,
    ProfileInsight,
    ProfileLocationVisit,
    ProfilePowerSetCompletion,
    PublicProfileCapture,
    PublicProfilePet,
    PublicWildIdentity
} from "@/data/public-profiles";
import type {
    ProfileCompletedSet,
    ProfileCreditsSummary,
    ProfileListedPack,
    ProfileSocialState,
    ProfileViewStats,
    ProfileViewerState
} from "@/data/profile-authenticated";
import ProfileSocialControls from "@/app/[locale]/(composited)/u/[handle]/profile-social-controls";
import {formatAppInteger} from "@/lib/format-numbers";
import ArkZooUpkeepRow from "@/components/ark/ark-zoo-upkeep-row";
import {OwnerShopGuides, PublicShopGuides, type ProfileShopLabels} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-guides";
import {GUIDE_BAND, GuideBandHeader} from "@/components/wildlife-guides/guide-ui";
import type {GuideBought} from "@/lib/virtual-wildlife-guides";
import type {VirtualGuideProfile} from "@/data/virtual-wildlife-guides";
import StoreLink from "@/components/store/store-link";
import ProfileOwnTopBar from "@/app/[locale]/(composited)/u/[handle]/profile-app-rows";
import {entryHidden} from "@/lib/hidden-entry-points";
import {ProfileDiaryTab} from "@/app/[locale]/(composited)/u/[handle]/profile-diary";
import {PROBLEM_DIARY_WORDS_EN, type ProblemDiaryWords} from "@/lib/problem-diary";
import {ArkScoreCard, ArkStepsPowersTiles} from "@/components/ark/ark-views";
import type {ArkScoreRead} from "@/lib/ark-world";
import {arkProfileSections, type ArkProfileSection, type ArkStats} from "@/lib/ark";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import ArkLifeTag, {ArkLifeTagView, useAppLocale, useArkCaptureLife} from "@/components/ark/ark-life-tag";
import {LevelChipView} from "@/components/card-level/level-chip";
import {levelProgress} from "@/lib/card-level";
import {publicAliveLife, useArkAboardAnimal} from "@/components/ark/ark-aboard-chip";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import StatInfo from "@/components/ui/stat-info";
import {profileArkLivesShown, profileCollectingInfo, profileStatsInfoWords, type ProfileArkLifeCounts, type ProfileStatsInfoWords} from "@/lib/profile-stats-info";
import {fillProfileWords, type PageProfileWords} from "@/lib/page-profile-words";
import ProfileStatsTab from "@/app/[locale]/(composited)/u/[handle]/profile-stats-tab";
import {GroupRow, GroupRows, GroupSection, PRIMARY_CAPSULE, SECONDARY_CAPSULE} from "@/components/ui/grouped-list";
import {profile34Words, profileSummaryLine, type ProfileLevelsSummary} from "@/lib/profile-34";
import {fillPluralWords} from "@/lib/plural-words";
import {arkPlaceDate} from "@/lib/ark-capture-place";
import {GuidePhoto} from "@/components/wildlife-guides/guide-ui";
import {formatGuidePrice, guidePath} from "@/lib/virtual-wildlife-guides";

export type ProfileTab = "history" | "stats" | "diary" | "shop" | "locations";

/** iOS `historyPageSize`. */
const HISTORY_PAGE_SIZE = 18;

export type ProfileContentLabels = {
    profileTitle: string;
    editProfile: string;
    shareProfile: string;
    openApp: string;
    collectorSince: string;
    proBadge: string;
    tabStats: string;
    tabHistory: string;
    tabShop: string;
    tabDiary: string;
    settingsActivity: string;
    /** iOS's label on the profile's •••: "Settings and activity". */
    settingsAndActivity: string;
    earnings: string;
    settingsEndorsements: string;
    settingsEndorsementsDetail: string;
    settingsMissions: string;
    settingsMissionsDetail: string;
    settingsCreditsUnlocks: string;
    settingsCreditsUnlocksCount: string;
    settingsCreditsDetail: string;
    settingsEarningsDetail: string;
    settingsWidgets: string;
    settingsWidgetsDetail: string;
    settingsLanguage: string;
    settingsLanguageDetail: string;
    settingsLanguageValue: string;
    settingsCurrency: string;
    settingsCurrencyDetail: string;
    settingsCurrencyValue: string;
    settingsLocationPrivacyDetail: string;
    settingsDataUploadsDetail: string;
    settingsDone: string;
    settingsClose: string;
    manageShop: string;
    settingsPreferences: string;
    settingsNotifications: string;
    settingsPrivacyData: string;
    settingsLocationPrivacy: string;
    settingsDataUploads: string;
    settingsSupportAbout: string;
    settingsHelpSupport: string;
    settingsPrivacyPolicy: string;
    settingsTerms: string;
    settingsAccount: string;
    settingsAccountDetail: string;
    settingsActivityDetail: string;
    settingsConnectedServices: string;
    netWorthFootnote: string;
    keepScanning: string;
    wildProfileTitle: string;
    wildProfilePublic: string;
    originLabel: string;
    apexLabel: string;
    activeLabel: string;
    locationsTitle: string;
    locationsEmpty: string;
    locationCaptures: string;
    noPublicCapturesTitle: string;
    noPublicCapturesDescription: string;
    signOut: string;
    signingOut: string;
    discoverWildProfileTitle: string;
    discoverWildProfileDetail: string;
    packMarketplaceEmpty: string;
    packListedBy: string;
    packBuyInApp: string;
    viewSignedInAs: string;
    /** iOS's own words for the Cards tab's empty, failed and custom grids. */
    cardsEmpty: string;
    cardsNothingSelected: string;
    /** The quiet line under a grid the owner ordered or narrowed (iOS `publicCaption`). */
    gridSortedByIndex: string;
    gridSortedByStars: string;
    gridHandPicked: string;
    /** "Visitors see: {line}", on your own profile. */
    gridVisitorsSee: string;
    captureAction: string;
    tryAgain: string;
    /** Stats: "Waiting for a name" (not a red alarm) and "Collection value". */
    statWaitingForName: string;
    collectionValue: string;
    /** The professional header's bond line: "12 companions · 3 Powers earned". */
    bondCompanionOne: string;
    bondCompanionMany: string;
    bondPowerOne: string;
    bondPowerMany: string;
};

type ProfileContentProps = {
    profile: {
        userId: string;
        username: string;
        displayName: string;
        avatarUrl: string | null;
        bio: string | null;
        instagramUrl: string | null;
        instagramDisplay: string | null;
        isPro: boolean;
        joinedAtLabel: string | null;
        chromePreset: "spirit" | "friend" | "professional" | "business";
        collectorScore: number;
        collectionArchetype: string;
        captureCount: number;
        speciesCount: number;
        indexedSpeciesCount: number;
        catalogSpeciesCount: number;
        unindexedCount: number;
        wildCount: number;
        zooCount: number;
        domesticCount: number;
        farmCount: number;
        tradesMade: number;
        missionsCompleted: number;
        animalPowersEarned: number | null;
        discoveryDistanceLabel: string | null;
        collectionValueUsd: number | null;
        averageTraits: {
            dominance: number;
            speed: number;
            size: number;
            intelligence: number;
            rarity: number;
        };
        bestForTagScores: ProfileBestForTag[];
        powerSetCompletions: ProfilePowerSetCompletion[];
        wildIdentity: PublicWildIdentity | null;
        insights: ProfileInsight[];
        wildInsights: ProfileInsight[];
        locationVisits: ProfileLocationVisit[];
        topCaptures: PublicProfileCapture[];
        recentCaptures: PublicProfileCapture[];
        /** Only the captures the owner marked as pets (iOS ProfilePetSelectionResolver). */
        pets: PublicProfilePet[];
        canViewLocations: boolean;
        captureGridSort: ProfileCaptureGridSort;
        /** A custom grid's captures, in the order they were tapped. */
        captureGridCaptureIds: string[];
    };
    labels: ProfileContentLabels;
    /** The page's own words (`pageProfile`), in the reader's language. */
    words: PageProfileWords;
    /** "My Companions", in the reader's language. */
    companionWords?: CompanionWords;
    /**
     * Someone else's Diary tab: the debates they asked in public, and the
     * words for them (owner, 2026-11-03). Null on your own profile.
     */
    publicDebates?: {debates: Debate[]; words: CompanionWords} | null;
    /** Your own Diary's words (iOS `ProblemDiaryCopy`); null on someone else's profile. */
    diaryWords?: ProblemDiaryWords | null;
    locale: string;
    shareButton: React.ReactNode;
    localePrefix: string;
    viewer: ProfileViewerState;
    viewerAvatarUrl?: string | null;
    ownerExtras?: {
        credits: ProfileCreditsSummary | null;
        tradeUnlock: {verifiedOverallScore: number; requiredScore: number; tradeUnlocked: boolean} | null;
        completedSets: ProfileCompletedSet[];
        completedSetsCount: number;
        /** Null when the binders could not be loaded: the count is then unknown, not zero. */
        completedBinders: ProfileBinder[] | null;
        /** The owner's whole library for History (iOS reads every card, not public rows). */
        historyCaptures: PublicProfileCapture[];
        /** The library could not be read: the Cards tab says so, never "No captures yet." */
        historyFailed?: boolean;
    } | null;
    listedPacks: ProfileListedPack[];
    virtualGuides?: VirtualGuideProfile;
    boughtGuides?: GuideBought[];
    /** profile.shop.* strings for the Shop tab. */
    shopLabels: ProfileShopLabels;
    social?: ProfileSocialState | null;
    signInHref?: string;
    surface?: "marketing" | "app";
    /** Settings → Currency (iOS converts the USD collection value). */
    displayCurrency?: string;
    /**
     * Life Sim (docs/life-sim/CONTRACT.md, sections 7 and 9): `ark_stats_v1`
     * as this viewer may see it (signed in), else the summary's Ark Score,
     * Steps and Powers (a signed-out visitor). Null on a server without Ark:
     * the Stats tab keeps its other sections, in the same order.
     */
    ark?: {stats: ArkStats | null; score: ArkScoreRead | null; weekChange: number | null; stepsTotal: number | null; powersEarned: number | null} | null;
    /** Problems worked through (your own Diary's count), for the Stats tab's Diary row. */
    problemsWorkedThrough?: number | null;
    /** R13: your own cards' animals in the Ark (S1's pager, `data/profile-ark-lives.ts`); null when unread: no Ark block. */
    arkLives?: ProfileArkLifeCounts | null;
    /**
     * The remote switches the Shop tab reads (iOS ShopStorefrontView): packs
     * while `card_packs` is on, earning by selling while `creator_earnings`
     * is, and paid guides while `guide_sales` is. Off by default, as in the apps.
     */
    shopFeatures?: {cardPacks: boolean; guideSales: boolean; creatorEarnings: boolean};
    /** C34-PROFILE: S-P1's card levels summary and Trials record for this profile; null without the read. */
    levels?: ProfileLevelsSummary | null;
    /** C34-PROFILE: your own available earnings, formatted, for the shop row; null when none. */
    availableEarnings?: string | null;
};

/* ------------------------------------------------------------------ *
 * Tab bar — iOS `ProfileTabRow`: words only (design pass, 2026-11-06)
 * ------------------------------------------------------------------ */


function ProfileChromeButton({
    children,
    onClick,
    href,
    ariaLabel
}: {
    children: React.ReactNode;
    onClick?: () => void;
    href?: string;
    ariaLabel: string;
}) {
    const className =
        "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/[0.1] bg-surface-800 text-white transition hover:bg-[#1a4528] light:hover:bg-surface-700";

    if (href) {
        return (
            <Link href={href} aria-label={ariaLabel} className={className}>
                {children}
            </Link>
        );
    }

    return (
        <button type="button" onClick={onClick} aria-label={ariaLabel} className={className}>
            {children}
        </button>
    );
}

function ProfileMessagesIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="currentColor" aria-hidden="true">
            <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v7A2.5 2.5 0 0 1 17.5 15H9.7L5 18.2V15H6.5A2.5 2.5 0 0 1 4 12.5v-7Z" />
        </svg>
    );
}

function ProfileEditIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
    );
}

/** iOS `ellipsis.circle`: Profile's own drawer, Settings and activity. */
function ProfileSettingsIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <circle cx="12" cy="12" r="9.25" />
            <circle cx="7.6" cy="12" r="1.25" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
            <circle cx="16.4" cy="12" r="1.25" fill="currentColor" stroke="none" />
        </svg>
    );
}

/* ------------------------------------------------------------------ *
 * Chrome — iOS `profileScrollableChrome`
 * ------------------------------------------------------------------ */

function WildIdentityCard({
    identity,
    labels
}: {
    identity: PublicWildIdentity;
    labels: ProfileContentLabels;
}) {
    const roles = [
        {key: "origin", role: identity.origin, label: labels.originLabel},
        {key: "apex", role: identity.apex, label: labels.apexLabel},
        {key: "active", role: identity.active, label: labels.activeLabel}
    ];

    return (
        <section className=" border border-white/10 bg-surface-900/60 p-4">
            <div className="flex items-center justify-between gap-3">
                <p className="text-[0.65rem] font-black uppercase tracking-[0.16em] text-primary-200">{labels.wildProfileTitle}</p>
                <span className="text-xs font-semibold text-white/35">{labels.wildProfilePublic}</span>
            </div>
            {identity.headline ? <h2 className="mt-3 font-display text-2xl font-bold text-white">{identity.headline}</h2> : null}
            {identity.summary ? <p className="mt-2 text-sm leading-relaxed text-white/55">{identity.summary}</p> : null}
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
                {roles.map(({key, role, label}) => (
                    <div key={key} className=" border border-white/[0.08] bg-black/20 p-3 light:bg-surface-900">
                        <p className="text-[0.6rem] font-black uppercase tracking-[0.14em] text-white/35">{label}</p>
                        {role.speciesSlug ? (
                            <Link href={`/animals/${role.speciesSlug}`} className="mt-2 block font-display text-lg font-bold text-white hover:text-primary-200">
                                {role.name}
                            </Link>
                        ) : (
                            <p className="mt-2 font-display text-lg font-bold text-white">{role.name}</p>
                        )}
                    </div>
                ))}
            </div>
        </section>
    );
}

/** iOS `ShopDestinationRow`. */
function ShopDestinationRow({href, external = false, tint, title, subtitle, status, actionTitle}: {
    href: string;
    external?: boolean;
    tint: string;
    title: string;
    subtitle: string;
    status: string;
    actionTitle: string;
}) {
    const body = (
        <>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{backgroundColor: `${tint}26`, color: tint}}>
                <span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor: tint}} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-white">{title}</span>
                <span className="mt-0.5 block text-xs leading-5 text-white/45">{subtitle}</span>
                <span className="mt-1 block text-[11px] font-semibold text-white/60">{status}</span>
            </span>
            <span className="shrink-0 text-xs font-extrabold" style={{color: THEME.neon}}>{actionTitle} ›</span>
        </>
    );
    const className = "flex items-center gap-3 border-b border-white/[0.06] px-[18px] py-3.5 transition hover:bg-white/[0.03]";
    return external
        ? <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{body}</a>
        : <Link href={href} className={className}>{body}</Link>;
}

/** iOS `followCountsRow`: two counts under the score card, on every profile. */
function FollowCountsRow({counts, onOpen, words}: {counts: {followers: number; following: number}; onOpen?: (kind: "followers" | "following") => void; words: PageProfileWords}) {
    return (
        <div className="flex items-center border-b border-white/[0.06] bg-[#12351C]/40 py-3.5">
            {([["followers", words.followers, counts.followers], ["following", words.following, counts.following]] as const).map(([kind, label, value], index) => (
                <button
                    key={kind}
                    type="button"
                    disabled={!onOpen}
                    onClick={() => onOpen?.(kind)}
                    aria-label={`${value} ${label}`}
                    title={onOpen ? words.opensList : undefined}
                    className={`flex flex-1 flex-col items-center gap-0.5 transition enabled:hover:opacity-80 ${index > 0 ? "border-l border-white/10" : ""}`}
                >
                    <span className="text-xl font-extrabold tabular-nums text-white">{formatAppInteger(value)}</span>
                    <span className="text-[11px] font-medium uppercase text-[#7E8781]">{label}</span>
                </button>
            ))}
        </div>
    );
}

/** iOS `ProfileViewsCard`: owner only. */
function ProfileViewsCard({stats, words}: {stats: ProfileViewStats; words: PageProfileWords}) {
    const comparison = stats.thisWeek === 0
        ? words.noViewsThisWeek
        : stats.previousWeek === 0
            ? words.firstViewsThisWeek
            : stats.thisWeek === stats.previousWeek
                ? words.sameAsLastWeek
                : fillProfileWords(words.viewsVsLastWeek, {change: `${stats.thisWeek > stats.previousWeek ? "+" : ""}${Math.round(((stats.thisWeek - stats.previousWeek) / stats.previousWeek) * 100)}`});

    return (
        <section className="border-b border-white/[0.06] px-[18px] py-4">
            <p className="text-xs font-medium uppercase tracking-[0.09em] text-white">{words.community}</p>
            {stats.allTime === 0 ? (
                <div className="mt-3">
                    <p className="text-sm font-bold text-white">{words.profileViews}</p>
                    <p className="mt-1 text-xs text-white/45">{words.noVisitorsYet}</p>
                </div>
            ) : (
                <div className="mt-3 flex items-end justify-between gap-4">
                    <div>
                        <p className="text-[11px] font-semibold uppercase text-white/40">{words.profileViews}</p>
                        <p className="mt-1 text-2xl font-extrabold tabular-nums text-white">
                            {formatAppInteger(stats.thisWeek)} <span className="text-xs font-semibold text-white/45">{words.thisWeekLower}</span>
                        </p>
                        <p className="mt-1 text-xs font-semibold" style={{color: THEME.neon}}>{comparison}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-[11px] font-semibold uppercase text-white/40">{words.allTime}</p>
                        <p className="mt-1 text-lg font-extrabold tabular-nums text-white">{formatAppInteger(stats.allTime)}</p>
                    </div>
                </div>
            )}
        </section>
    );
}

/**
 * The Stats tab's "In the Ark" block (R13): the owner's alive · recovering · gone · revived chips (S1), and, C34-UPKEEPUI,
 * one row under them: "Zoo upkeep: 3 animals · next due Dec 16" (S7; none for Pro, none, or a server without S7).
 */
export function ProfileArkLivesSection({lives, words, info, locale}: {lives: ProfileArkLifeCounts; words: ProfileStatsInfoWords; info: ReactNode; locale: string}) {
    return (
        <section className="border-b border-white/[0.06] px-[18px] py-4" data-testid="profile-ark-lives">
            <p className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-white/40">
                {words.arkTitle}
                {info}
            </p>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
                {[
                    {key: "alive", title: words.alive, value: lives.alive, tint: THEME.neon},
                    {key: "recovering", title: words.recovering, value: lives.recovering, tint: "rgba(255,255,255,0.85)"},
                    {key: "gone", title: words.gone, value: lives.gone, tint: "rgba(255,255,255,0.85)"},
                    {key: "revived", title: words.revived, value: lives.revived, tint: "rgba(255,255,255,0.85)"}
                ].filter((item) => item.key !== "recovering" || item.value > 0).map(({key, title, value, tint}) => (
                    <div key={key}>
                        <dt className="text-[11px] font-medium uppercase text-white/40">{title}</dt>
                        <dd className="mt-1 text-[22px] font-extrabold leading-none tabular-nums" style={{color: tint}} data-testid={`profile-ark-lives-${key}`}>{formatAppInteger(value, locale)}</dd>
                    </div>
                ))}
            </dl>
            {/* C34-UPKEEPUI: how many zoo animals cost upkeep and the next date (S7); nothing for Pro, none, or without the read. */}
            {lives.zooUpkeep ? <ArkZooUpkeepRow summary={lives.zooUpkeep} words={words} locale={locale} /> : null}
        </section>
    );
}

/**
 * iOS `ProfileHistoryGridCell`: square photo, sightings pill, video marker; on the owner's own History in the app, the
 * Ark's alive tag in its short form (3.4 Companions D3: "Alive · 2 yrs", "Gone"; the full line on the card).
 */
export function ProfileGridCell({item, isOwn = false, arkLife = false, publicArk = false, first = false, words, tileWords}: {item: ProfileGridItem<PublicProfileCapture>; isOwn?: boolean; arkLife?: boolean; publicArk?: boolean; first?: boolean; words: PageProfileWords; tileWords: Pick<ProfileStatsInfoWords, "alive" | "recovering" | "gone">}) {
    const capture = item.representative;
    // Someone else's grid (owner, 2026-12-11): the Ark glyph alone (no "Alive" word; the full line is its label), from
    // the public aboard read (public, named cards whose animal is aboard and alive); their gone, recovering and hearts
    // stay theirs.
    const aboardAnimal = useArkAboardAnimal(publicArk ? capture.id : null);
    const lifeWords = useArkLifeWords();
    const locale = useAppLocale();
    // C34-PROFILE (CONTRACT §2.6): square photo, only the alive tag chip bottom-leading; a gone animal's tile is faded.
    const life = useArkCaptureLife(arkLife ? capture.id : null);
    const gone = arkLife && life?.status === "gone";
    const level = typeof capture.xp === "number" ? levelProgress(capture.xp) : null;
    return (
        <Link href={capture.href} className="group relative aspect-square overflow-hidden bg-black" data-own={isOwn ? "1" : undefined} data-gone={gone ? "1" : undefined}>
            <Image
                src={capture.imageSrc}
                alt={capture.animalName}
                fill
                unoptimized
                priority={first}
                className={`object-cover transition duration-300 group-hover:scale-105 ${gone ? "opacity-45 grayscale-[35%]" : ""}`}
            />
            {/* Its kind's number in the AnimalDex, top left (owner, 26 December 2026: "adding back the index number chip"). None: nothing. */}
            {item.animalDexNumber != null ? (
                <span
                    className={`pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-black/55 px-[7px] py-1 text-[10px] font-extrabold leading-none tabular-nums text-white ${gone ? "opacity-60" : ""}`}
                    data-testid="profile-grid-number"
                >
                    {formatAnimalDexNumber(item.animalDexNumber)}
                </span>
            ) : null}
            {/* Its level, top right, on everybody's profile (owner, 26 December 2026): the card's own, as in My animals, the chat and the Ark. */}
            {level ? (
                <span className={`pointer-events-none absolute right-1.5 top-1.5 inline-flex ${gone ? "opacity-60" : ""}`} data-testid="profile-grid-level">
                    <LevelChipView
                        level={level.level}
                        fraction={level.fraction}
                        label={fillProfileWords(words.levelShort, {level: level.level})}
                        ariaLabel={fillProfileWords(words.levelAria, {level: level.level})}
                        hint=""
                        compact
                    />
                </span>
            ) : null}
            {/* (`!absolute`: the tag's own look is `relative`, which put it at the top, under the level.) Room for the stars on its right. */}
            {arkLife ? <ArkLifeTag captureId={capture.id} compact interactive={false} showHearts={false} tileWords={tileWords} className={`!absolute bottom-1.5 left-1.5 ${capture.captureStars != null ? "!max-w-[calc(100%-3.25rem)]" : "!max-w-[calc(100%-0.75rem)]"} !h-[20px] !gap-1 !px-1.5 !text-[0.6rem]`} /> : null}
            {!arkLife && aboardAnimal ? <ArkLifeTagView life={publicAliveLife(capture.id)} words={lifeWords} locale={locale} compact interactive={false} showHearts={false} iconOnly className="!absolute bottom-1.5 left-1.5 max-w-[calc(100%-0.75rem)] !h-[20px] !px-1.5 !text-[0.6rem]" /> : null}
            {/* The community stars on every tile, whatever the sort (owner 12-11; iOS `.compact`: "4 ★"). */}
            {capture.captureStars != null ? (
                <span
                    className="absolute bottom-[7px] right-[7px] inline-flex items-center gap-[3px] rounded-full bg-black/55 px-[7px] py-1 text-[10px] font-extrabold leading-none text-white"
                    data-testid="profile-grid-stars"
                    role="img"
                    aria-label={fillProfileWords(words.starsAria, {n: capture.captureStars, max: 5})}
                >
                    <span aria-hidden="true">{capture.captureStars}</span>
                    <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="#FFC83D" aria-hidden="true">
                        <path d="M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96L12 2.5z" />
                    </svg>
                </span>
            ) : null}
            <span className="sr-only">{capture.animalName}{item.captureCount > 1 ? ` · ${fillProfileWords(words.sightingsAria, {count: item.captureCount})}` : ""}</span>
        </Link>
    );
}

/** iOS `headToHeadStatsPrompt`. */
function HeadToHeadPrompt({onOpen, words}: {onOpen: () => void; words: PageProfileWords}) {
    return (
        <button
            type="button"
            onClick={onOpen}
            className="relative flex w-full items-center gap-3 border-y border-white/[0.06] px-4 py-3 text-left transition hover:bg-white/[0.03]"
        >
            <span
                className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full"
                style={{backgroundColor: "rgba(167,244,50,0.10)", color: THEME.neon}}
            >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 7H3m0 0 3-3M3 7l3 3" />
                    <path d="M16 17h5m0 0-3-3m3 3-3 3" />
                </svg>
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-white">{words.comparePromptTitle}</span>
                <span className="text-[11px] font-semibold text-white/40">{words.comparePromptDetail}</span>
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1.5">
                <span className="text-[11px] font-extrabold" style={{color: THEME.neon}}>{words.comparePromptAction}</span>
                <svg viewBox="0 0 24 24" className="h-2.5 w-2.5 text-white/40" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 5 7 7-7 7" />
                </svg>
            </span>
        </button>
    );
}

export default function ProfileContent({
    profile,
    labels,
    words,
    companionWords,
    publicDebates = null,
    diaryWords = null,
    locale,
    shareButton,
    localePrefix,
    viewer,
    viewerAvatarUrl,
    ownerExtras,
    listedPacks,
    virtualGuides,
    boughtGuides = [],
    shopLabels,
    social = null,
    signInHref = "/account",
    surface = "marketing",
    displayCurrency = "USD",
    ark = null,
    problemsWorkedThrough = null,
    arkLives = null,
    shopFeatures = {cardPacks: false, guideSales: false, creatorEarnings: false},
    levels = null,
    availableEarnings = null
}: ProfileContentProps) {
    // Shop and Locations open from the app's drawer on your own profile
    // (docs/companion-loop/SPEC.md, phase 4): `?tab=shop` / `?tab=locations`.
    // `?tab=diary`: the Diary's tab is hidden, and the privacy policy sends people here for the switch that says who sees it. No other
    // page of the website or the apps has that switch.
    const requestedTab = useSearchParams()?.get("tab");
    const drawerTab: ProfileTab | null = surface === "app" && viewer.isOwner && (requestedTab === "shop" || requestedTab === "locations" || requestedTab === "diary")
        ? requestedTab
        : null;
    const [activeTab, setActiveTab] = useState<ProfileTab>(drawerTab ?? "history");
    useEffect(() => {
        if (drawerTab) setActiveTab(drawerTab);
    }, [drawerTab]);
    const activeChromePreset = profile.chromePreset;
    const [isWildInsightScope, setIsWildInsightScope] = useState(false);
    const [showHeadToHead, setShowHeadToHead] = useState(false);
    const [followList, setFollowList] = useState<"followers" | "following" | null>(null);
    // iOS History: the owner's whole library; everyone else the public rows.
    const historyCaptures = viewer.isOwner && ownerExtras ? ownerExtras.historyCaptures : profile.recentCaptures;
    const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE_SIZE);
    const historySentinel = useRef<HTMLDivElement>(null);
    const router = useRouter();
    const describeError = useUserFacingError();
    // The professional header's bond line (iOS `professionalBondLine`): your
    // companions and the Powers earned on your own, the Powers on anyone else's.
    const companions = useCompanions(viewer.isOwner && profile.chromePreset === "professional");
    const bondLine = useMemo(() => {
        const parts: string[] = [];
        const companionCount = viewer.isOwner ? companions.rows.length : 0;
        if (companionCount > 0) {
            parts.push(companionCount === 1 ? labels.bondCompanionOne : labels.bondCompanionMany.replace("{count}", formatAppInteger(companionCount, locale)));
        }
        const powers = profile.animalPowersEarned ?? 0;
        if (powers > 0) {
            parts.push(powers === 1 ? labels.bondPowerOne : labels.bondPowerMany.replace("{count}", formatAppInteger(powers, locale)));
        }
        return parts.length > 0 ? parts.join(" · ") : null;
    }, [companions.rows.length, labels, locale, profile.animalPowersEarned, viewer.isOwner]);

    const speciesDenominator = profile.catalogSpeciesCount > 0 ? `/${profile.catalogSpeciesCount}` : undefined;
    const collectionValue = profile.collectionValueUsd != null && profile.collectionValueUsd > 0
        ? formatDisplayMoney(profile.collectionValueUsd, displayCurrency, locale)
        : null;
    // Life Sim: Ark Score in place of Overall, Steps and Powers beside it.
    const arkWords = (companionWords ?? COMPANION_WORDS_EN).ark;
    const arkStats = ark?.stats ?? null;
    // Captures + thrive: v3's points (no top) when the server sends them; v2's 0–100, or the old key, only from one that has not switched.
    const arkScoreRead: ArkScoreRead | null = arkStats
        ? {value: arkStats.arkScore, outOf: arkStats.arkScoreOutOf, world: arkStats.arkWorld, points: arkStats.arkPoints}
        : ark?.score ?? null;
    const arkScore = arkScoreRead?.value ?? null;
    const arkWeekChange = arkStats?.weekChange ?? ark?.weekChange ?? null;
    const stepsTotal = arkStats?.steps.total ?? ark?.stepsTotal ?? null;
    const powersEarned = arkStats?.powersEarned ?? ark?.powersEarned ?? profile.animalPowersEarned ?? null;
    // iOS shows only captures the owner marked as pets, never a guess from the
    // capture's setting.
    const friendPets = profile.pets;
    // Full-width sections. On /app the column has no side padding, so they sit
    // flush; on the public page they bleed past its px-4 / md:px-8 padding.
    // Everything inside then uses the same 18px inset, as iOS does.
    const bleed = surface === "app" ? "" : "-mx-4 md:-mx-8";
    const inset = surface === "app" ? "px-[18px]" : "px-[18px] md:px-0";

    // Someone else's profile shows a tab only once it has something in it
    // (design pass, 2026-11-06, as iOS): Cards and Stats always; the Diary
    // when they have asked the public; the Shop when they list something;
    // Locations when you may see them and they have places.
    // Their public debates (the Diary has no public summaries, owner 2026-11-09).
    // 3.4 R9: the Diary tab (and Debates) hidden, so never a tab for someone's public debates.
    const memberHasPublicDebates = !entryHidden("diary") && (publicDebates?.debates.length ?? 0) > 0;
    // Packs paused (card_packs off): the Shop is its guides.
    const shownPacks = shopFeatures.cardPacks ? listedPacks : [];
    const showsEarning = shopFeatures.creatorEarnings && (shopFeatures.cardPacks || shopFeatures.guideSales);
    const memberHasShop = shownPacks.length > 0 || (virtualGuides?.kind === "public" && virtualGuides.guides.length > 0);
    const memberHasPlaces = profile.locationVisits.length > 0;
    const tabs = useMemo<ProfileTab[]>(
        () => {
            if (viewer.isOwner) {
                // Your own profile: Cards · Stats · Diary, as iOS. Shop and Locations
                // open from Settings and activity (`?tab=shop` / `?tab=locations`).
                // 3.4 R9: no Diary tab (`?tab=shop` / `?tab=locations` / `?tab=diary` deep links still open theirs).
                const own: ProfileTab[] = entryHidden("diary") ? ["history", "stats"] : ["history", "stats", "diary"];
                return drawerTab && !own.includes(drawerTab) ? [...own, drawerTab] : own;
            }
            const shown: ProfileTab[] = ["history", "stats"];
            if (memberHasPublicDebates) shown.push("diary");
            // C34-PROFILE (CONTRACT §2.5): someone else's Shop tab is back when they have a public guide or pack.
            if (memberHasShop) shown.push("shop");
            if (profile.canViewLocations && memberHasPlaces) shown.push("locations");
            return shown;
        },
        [drawerTab, memberHasPlaces, memberHasPublicDebates, memberHasShop, profile.canViewLocations, surface, viewer.isOwner]
    );
    useEffect(() => {
        if (!tabs.includes(activeTab)) setActiveTab("history");
    }, [activeTab, tabs]);
    const tabLabel = (tab: ProfileTab) => {
        if (tab === "history") return labels.tabHistory;
        if (tab === "stats") return labels.tabStats;
        if (tab === "shop") return labels.tabShop;
        if (tab === "diary") return labels.tabDiary;
        return labels.locationsTitle;
    };

    const [followerDelta, setFollowerDelta] = useState(0);
    const followCounts = social?.followCounts
        ? {...social.followCounts, followers: Math.max(0, social.followCounts.followers + followerDelta)}
        : null;

    const gridItems = useMemo(
        () => buildProfileGridItems(historyCaptures, profile.captureGridSort, profile.captureGridCaptureIds),
        [historyCaptures, profile.captureGridSort, profile.captureGridCaptureIds]
    );

    // One quiet line under the last row when the owner set a public order that
    // is not the default (iOS `publicCaption`); yours reads as what visitors see.
    const gridSortCaption = profileGridSortCaption(profile.captureGridSort, viewer.isOwner, labels);

    // iOS reveals 18 cells at a time as the grid nears the bottom.
    useEffect(() => {
        const sentinel = historySentinel.current;
        if (!sentinel || activeTab !== "history") return;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setHistoryLimit((limit) => limit + HISTORY_PAGE_SIZE);
            }
        }, {rootMargin: "260px 0px"});
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [activeTab, gridItems.length, historyLimit]);

    // iOS lists the owner's completed collection binders and nothing for another
    // member: binder progress is built from the viewer's own captures. The old
    // power-set tiers ("Indexed Species Silver") are retired there.
    const binders = viewer.isOwner ? ownerExtras?.completedBinders ?? null : null;

    // Matches iOS: the server ranks each scope, and a missing Wild ranking falls
    // back to the same leaders computed over the wild-only sample.
    const insights = useMemo(() => {
        if (!isWildInsightScope) return profile.insights;
        if (profile.wildInsights.length > 0) return profile.wildInsights;

        const wildCaptures = profile.recentCaptures.filter((capture) => capture.contextLabel === "Wild");
        const strongest = (metric: "dominance" | "speed" | "size" | "intelligence" | "rarity") =>
            wildCaptures.reduce<PublicProfileCapture | null>(
                (best, capture) => (!best || capture[metric] > best[metric] ? capture : best),
                null
            );

        return [
            {title: "Overall best capture", capture: wildCaptures[0] ?? null},
            {title: "Most dominant", capture: strongest("dominance")},
            {title: "Fastest animal", capture: strongest("speed")},
            {title: "Biggest animal", capture: strongest("size")},
            {title: "Most intelligent", capture: strongest("intelligence")},
            {title: "Rarest animal", capture: strongest("rarity")}
        ];
    }, [isWildInsightScope, profile.insights, profile.recentCaptures, profile.wildInsights]);

    const statChips = useMemo<ProfileStatChip[]>(() => {
        // The collecting group (Life Sim, contract section 9, item 10): Captures,
        // Species and Powers moved up (Crew, Powers earned); Trades made is gone.
        const chips: ProfileStatChip[] = [
            ...(profile.catalogSpeciesCount > 0
                ? [{title: words.catalog, value: `${Math.round((profile.indexedSpeciesCount / profile.catalogSpeciesCount) * 100)}%`, tint: THEME.neon}]
                : []),
            // Neutral words, not a red alarm (as iOS): its re-analysis is free, and the name usually comes.
            {title: labels.statWaitingForName, value: String(profile.unindexedCount), tint: "rgba(255,255,255,0.62)"},
            {
                title: words.statIndexed,
                value: String(profile.indexedSpeciesCount),
                tint: THEME.mint,
                denominator: speciesDenominator
            },
            // iOS omits the chip when the count is not known.
            ...(binders ? [{title: words.statBindersComplete, value: String(binders.length), tint: "rgba(148,84,250,0.95)"}] : []),
            {title: words.statMissionsComplete, value: String(profile.missionsCompleted), tint: THEME.mint}
        ];

        if (profile.discoveryDistanceLabel) {
            chips.push({
                title: words.statDiscoveryDistance,
                value: profile.discoveryDistanceLabel,
                tint: "rgba(50,173,230,0.92)"
            });
        }

        return chips;
    }, [binders, labels.statWaitingForName, profile, speciesDenominator, words]);

    const statsSections = arkProfileSections({
        ark: arkScore !== null,
        isSelf: viewer.isOwner,
        hasPublicDiary: memberHasPublicDebates,
        hasFollows: Boolean(followCounts),
        hasWeek: true,
        lives: viewer.isOwner && profileArkLivesShown(arkLives),
        diary: !entryHidden("diary")
    });
    // R13: an ⓘ on every block title, its lines from the code that makes the number (`lib/profile-stats-info.ts`).
    const infoWords = profileStatsInfoWords(arkWords.profileInfo);
    const info = (lines: string[]) => <StatInfo lines={lines} label={infoWords.infoLabel} />;
    const ownLives = viewer.isOwner && profileArkLivesShown(arkLives) ? arkLives : null;
    const rarest = profile.insights.find((insight) => insight.title === "Rarest animal")?.capture ?? null;
    // 3.4 R9: with the Diary tab hidden, nothing opens it.
    const openDiary = entryHidden("diary") ? undefined : () => setActiveTab("diary");
    /** One section of the Stats tab, in the contract's order. */
    const statsSection = (section: ArkProfileSection): React.ReactNode => {
        switch (section) {
            case "arkScore":
                return arkScoreRead ? (
                    <ArkScoreCard
                        key={section}
                        score={arkScoreRead}
                        weekChange={arkWeekChange}
                        words={arkWords}
                        locale={locale}
                        isSelf={viewer.isOwner}
                        animalsHref={`/u/${encodeURIComponent(profile.username)}/ark`}
                        info={info([infoWords.score])}
                    />
                ) : null;
            case "stepsPowers":
                return (
                    <ArkStepsPowersTiles
                        key={section}
                        steps={arkStats?.steps ?? {total: stepsTotal ?? 0, worked: 0, partly: 0, didntWork: 0}}
                        powersEarned={powersEarned ?? 0}
                        words={arkWords}
                        locale={locale}
                        onOpenDiary={viewer.isOwner || memberHasPublicDebates ? openDiary : undefined}
                        info={info([infoWords.steps])}
                    />
                );
            case "qualities":
                return (
                    <BestForTagsChartCard
                        key={section}
                        scores={profile.bestForTagScores}
                        title={viewer.isOwner ? words.qualitiesOwner : fillProfileWords(words.qualitiesOther, {username: profile.username}).toUpperCase()}
                        isOwner={viewer.isOwner}
                        usernameHandle={`@${profile.username}`}
                        words={words}
                        info={info([infoWords.qualities])}
                    />
                );
            case "collection":
                // R13: collecting first. Animals caught and species (`user_profile_stats_v1`), alive in the Ark now (your
                // own, S1), the rarest public card (`profile_insight_capture_ids_v1`).
                return (
                    <section key={section} className="border-b border-white/[0.06] px-[18px] py-4" data-testid="profile-collection">
                        <p className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-white/40">
                            {arkWords.collecting}
                            {info(profileCollectingInfo(infoWords, Boolean(ownLives)))}
                        </p>
                        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                            <div>
                                <dt className="text-[11px] font-medium uppercase text-white/40">{infoWords.caught}</dt>
                                <dd className="mt-1 text-[26px] font-extrabold leading-none tabular-nums text-white" data-testid="profile-collection-caught">{formatAppInteger(profile.captureCount, locale)}</dd>
                            </div>
                            <div>
                                <dt className="text-[11px] font-medium uppercase text-white/40">{infoWords.species}</dt>
                                <dd className="mt-1 text-[26px] font-extrabold leading-none tabular-nums text-white">{formatAppInteger(profile.speciesCount, locale)}</dd>
                            </div>
                            {ownLives ? (
                                <div>
                                    <dt className="text-[11px] font-medium uppercase text-white/40">{infoWords.aliveNow}</dt>
                                    <dd className="mt-1 text-[26px] font-extrabold leading-none tabular-nums" style={{color: THEME.neon}} data-testid="profile-collection-alive">{formatAppInteger(ownLives.alive, locale)}</dd>
                                </div>
                            ) : null}
                            {rarest ? (
                                <div className="min-w-0">
                                    <dt className="text-[11px] font-medium uppercase text-white/40">{infoWords.rarest}</dt>
                                    <dd className="mt-1.5 truncate text-[15px] font-bold leading-5 text-white" data-testid="profile-collection-rarest">{rarest.animalName}</dd>
                                </div>
                            ) : null}
                        </dl>
                    </section>
                );
            case "arkLives":
                // R13: the Ark's side of your cards (S1): alive · recovering · gone · revived. Young raised: no read has it.
                return ownLives ? <ProfileArkLivesSection key={section} lives={ownLives} words={infoWords} info={info([infoWords.ark])} locale={locale} /> : null;
            case "problems": {
                const count = viewer.isOwner ? problemsWorkedThrough : publicDebates?.debates.length ?? null;
                return (
                    <button
                        key={section}
                        type="button"
                        onClick={openDiary}
                        disabled={!openDiary}
                        className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] px-[18px] py-3.5 text-left transition enabled:hover:bg-white/[0.03]"
                        data-testid="profile-problems"
                    >
                        <span className="text-[13px] font-semibold text-white">{viewer.isOwner ? arkWords.problemsWorkedThrough : arkWords.publicDebates}</span>
                        <span className="flex items-baseline gap-1.5 text-[13px] font-bold text-white/70">
                            {count !== null ? formatAppInteger(count, locale) : null}
                            {openDiary ? <span aria-hidden="true" style={{color: THEME.neon}}>↗</span> : null}
                        </span>
                    </button>
                );
            }
            case "follows":
                return followCounts ? (
                    <FollowCountsRow key={section} counts={followCounts} onOpen={viewer.isLoggedIn ? setFollowList : undefined} words={words} />
                ) : null;
            case "weekly":
                return (
                    <div key={section}>
                        {social?.week ? <ProfileWeeklyStatsCard week={social.week} arkWords={arkScore !== null ? arkWords : null} words={words} info={info([infoWords.week])} /> : null}
                        {!viewer.isOwner && viewer.isLoggedIn ? <HeadToHeadPrompt onOpen={() => setShowHeadToHead(true)} words={words} /> : null}
                    </div>
                );
            case "collecting":
                return (
                    <div key={section} data-testid="profile-collecting">
                        {/* R13: "Collecting" heads the tab now (the collection section); this is its detail. */}
                        {arkScore !== null ? null : (
                            // No Ark on this server: the collector card stays the headline (never the trade-unlock bar).
                            <CollectorScoreCard
                                score={profile.collectorScore}
                                archetype={profile.collectionArchetype}
                                catalogCompletion={profile.catalogSpeciesCount > 0
                                    ? {completed: profile.indexedSpeciesCount, total: profile.catalogSpeciesCount}
                                    : null}
                                tradeUnlock={null}
                                words={words}
                            />
                        )}
                        <StatChipScroller items={statChips} />
                        <SettingComparisonCard
                            wild={profile.wildCount}
                            zoo={profile.zooCount}
                            domestic={profile.domesticCount}
                            farm={profile.farmCount}
                            words={words}
                            info={info([infoWords.settings])}
                        />
                        {viewer.isOwner ? (
                            <Link
                                href={`${localePrefix}/app/collection?segment=binders`}
                                className="flex items-center justify-end gap-1 border-b border-white/[0.06] px-[18px] py-3 text-xs font-bold"
                                style={{color: THEME.neon}}
                            >
                                {words.browseBinders} <span aria-hidden="true">↗</span>
                            </Link>
                        ) : null}
                        {/* No My Companions here (iOS, owner 2026-11-03): Companions is its own place. */}
                        {binders ? <CompletedBindersSection binders={binders} words={words} /> : null}
                        {viewer.isOwner && social?.profileViews ? <ProfileViewsCard stats={social.profileViews} words={words} /> : null}
                    </div>
                );
            case "bodyStats":
                return (
                    <div key={section}>
                        <AverageTraitsCard stats={profile.averageTraits} words={words} info={info([infoWords.traits])} />
                        <ProfileInsightsSection
                            insights={insights}
                            isWildScope={isWildInsightScope}
                            onToggleWildScope={setIsWildInsightScope}
                            words={words}
                            info={info([infoWords.insights])}
                        />
                    </div>
                );
        }
    };

    // C34-PROFILE (CONTRACT §2): the header stays put (no collapsing chrome); the segmented control sticks.
    const p34 = profile34Words((companionWords ?? COMPANION_WORDS_EN).ark.profile34);
    const summaryLine = profileSummaryLine(p34, {
        animals: profile.captureCount,
        alive: viewer.isOwner ? arkLives?.alive ?? null : null,
        powers: powersEarned
    }, locale);
    const trialsRecord = levels?.trials ?? (arkStats ? {done: arkStats.steps.total, worked: arkStats.steps.worked, partly: arkStats.steps.partly, didntWork: arkStats.steps.didntWork} : stepsTotal !== null ? {done: stepsTotal, worked: 0, partly: 0, didntWork: 0} : null);
    const newestCardId = viewer.isOwner && ownerExtras
        ? [...ownerExtras.historyCaptures].sort((a, b) => (Date.parse(b.capturedAt ?? "") || 0) - (Date.parse(a.capturedAt ?? "") || 0))[0]?.id ?? null
        : null;
    const zooUpkeepValue = ownLives?.zooUpkeep && ownLives.zooUpkeep.animals > 0
        ? fillPluralWords(p34.zooUpkeepValue, {n: ownLives.zooUpkeep.animals, date: arkPlaceDate(ownLives.zooUpkeep.nextDueAt, locale)}, locale)
        : null;
    const economy = useSurvivalOn(Boolean(zooUpkeepValue), "economy");
    const shownTabs = tabs.filter((tab) => tab === "history" || tab === "stats" || tab === "shop" || (viewer.isOwner && drawerTab === tab));
    const segmentLabel = (tab: ProfileTab) => (tab === "history" ? p34.tabCards : tab === "stats" ? p34.tabStats : tab === "shop" ? p34.tabShop : tabLabel(tab));
    const publicGuides = virtualGuides?.kind === "public" ? virtualGuides.guides : [];

    const avatar = profile.avatarUrl ? (
        <Image
            src={profile.avatarUrl}
            alt={fillProfileWords(words.avatarAlt, {name: profile.displayName})}
            width={72}
            height={72}
            priority
            className="h-[72px] w-[72px] shrink-0 rounded-full object-cover"
        />
    ) : (
        <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full bg-white/[0.1] font-display text-[30px] font-bold text-white">
            {profile.displayName.slice(0, 1).toUpperCase()}
        </div>
    );
    const credits = viewer.isOwner && ownerExtras?.credits ? (
        <Link
            href={`${localePrefix}/app/credits`}
            aria-label={fillProfileWords(words.creditsAria, {balance: ownerExtras.credits.balance})}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-white/[0.1] px-2.5 text-[13px] font-semibold tabular-nums text-white transition hover:bg-white/[0.14]"
            data-testid="profile-credits"
        >
            <span aria-hidden="true" className="text-[11px]">⚡</span>
            {formatAppInteger(ownerExtras.credits.balance, locale)}
        </Link>
    ) : null;
    const header = (topBar: ReactNode, buttons: ReactNode) => (
        <header className={`flex flex-col gap-4 pb-2 pt-3 ${surface === "app" ? "px-4" : "px-4 md:px-0"}`} data-testid="profile-header">
            <div className="flex min-h-11 items-center justify-end gap-2" data-testid="profile-top-bar">{topBar}</div>
            <div className="flex items-center gap-4">
                {avatar}
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <h1 className="truncate font-display text-[30px] font-bold leading-[34px] text-white">{profile.displayName}</h1>
                        {profile.isPro ? <span className="shrink-0 rounded-full bg-white/[0.12] px-2 py-0.5 text-[11px] font-semibold text-white">{labels.proBadge}</span> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                        <p className="truncate text-[15px] text-white/60">@{profile.username}</p>
                        {credits}
                    </div>
                </div>
            </div>
            <div className="flex gap-3">{buttons}</div>
            <p className="text-[14px] leading-5 text-white/60" data-testid="profile-summary">{summaryLine}</p>
            {profile.bio ? <p className="-mt-2 line-clamp-3 text-[14px] leading-5 text-white/60">{profile.bio}</p> : null}
        </header>
    );
    const settingsButton = (
        // The one way into Settings and activity: a ••• circle (no other top-bar icons).
        <Link
            href={`${localePrefix}/app/settings`}
            aria-label={labels.settingsAndActivity}
            title={labels.settingsAndActivity}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.1] text-white transition hover:bg-white/[0.14]"
            data-testid="profile-settings-activity"
        >
            <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>
        </Link>
    );
    const shareCapsule = shareButton ? (
        <div className="flex flex-1 [&>*]:flex-1 [&_button]:flex [&_button]:min-h-11 [&_button]:w-full [&_button]:items-center [&_button]:justify-center [&_button]:gap-2 [&_button]:rounded-full [&_button]:border-0 [&_button]:bg-white/[0.1] [&_button]:px-5 [&_button]:text-[15px] [&_button]:font-semibold [&_button]:text-white hover:[&_button]:bg-white/[0.14]" data-testid="profile-share">
            {shareButton}
        </div>
    ) : null;

    return (
        <div className="flex flex-col gap-5" data-testid="profile-34">
            {viewer.isOwner ? (
                header(
                    // Your own profile in the app (the owner, 2026-12-18, as iOS): the Ark chip top left, Messages and the ••• menu at the right;
                    // Missions and your shop & earnings are in the menu. On the website the ••• goes to Settings.
                    surface === "app"
                        ? <ProfileOwnTopBar localePrefix={localePrefix} words={companionWords?.ark.appNav} profileWords={p34} settingsLabel={labels.settingsAndActivity} alive={arkLives?.alive ?? null} earnings={availableEarnings} locale={locale} />
                        : settingsButton,
                    <>
                        <Link href={`${localePrefix}/app/profile/edit`} className={`${SECONDARY_CAPSULE} flex-1`} data-testid="profile-edit">{labels.editProfile}</Link>
                        {shareCapsule}
                    </>
                )
            ) : (
                <ProfileSocialControls
                    profileUserId={profile.userId}
                    displayName={profile.displayName}
                    isLoggedIn={viewer.isLoggedIn}
                    signInHref={signInHref}
                    initialIsFollowing={social?.isFollowing ?? false}
                    initialIsFriend={social?.isFriend ?? false}
                    initialPreference={social?.notificationPreference ?? "all"}
                    onFollowersChange={(delta) => setFollowerDelta((current) => current + delta)}
                    words={words}
                    followLabel={p34.follow}
                    layout={({follow, menu}) => header(
                        menu,
                        <>
                            {follow}
                            {viewer.isLoggedIn ? (
                                <Link href={`${localePrefix}/app/messages/${encodeURIComponent(profile.userId)}`} className={`${SECONDARY_CAPSULE} flex-1`} data-testid="profile-message">{p34.message}</Link>
                            ) : shareCapsule}
                        </>
                    )}
                />
            )}


            {/* The segmented control: Cards · Stats (+ Shop on someone else's profile with a public guide). */}
            <nav aria-label={words.sectionsAria} className={`sticky top-0 z-20 bg-canvas-950/95 px-4 py-2 backdrop-blur-xl ${bleed}`}>
                <div role="tablist" className="grid rounded-full bg-white/[0.08] p-1" style={{gridTemplateColumns: `repeat(${shownTabs.length}, minmax(0, 1fr))`}}>
                    {shownTabs.map((tab) => {
                        const isActive = activeTab === tab;
                        return (
                            <button
                                key={tab}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => setActiveTab(tab)}
                                className={`min-h-9 rounded-full px-3 text-[14px] font-semibold transition-colors ${isActive ? "bg-white/[0.16] text-white" : "text-white/60 hover:text-white"}`}
                                data-testid={`profile-tab-${tab}`}
                            >
                                {segmentLabel(tab)}
                            </button>
                        );
                    })}
                </div>
            </nav>

            {activeTab === "stats" ? (
                <div className={bleed}>
                    <ProfileStatsTab
                        isOwner={viewer.isOwner}
                        isLoggedIn={viewer.isLoggedIn}
                        locale={locale}
                        localePrefix={localePrefix}
                        words={p34}
                        info={infoWords}
                        arkWords={arkWords}
                        ownQualitiesTitle={(companionWords ?? COMPANION_WORDS_EN).debate.yourQualities}
                        pageWords={words}
                        counts={{
                            animals: profile.captureCount,
                            species: profile.speciesCount,
                            indexed: profile.indexedSpeciesCount,
                            catalogTotal: profile.catalogSpeciesCount,
                            unindexed: profile.unindexedCount,
                            wild: profile.wildCount,
                            zoo: profile.zooCount,
                            domestic: profile.domesticCount,
                            farm: profile.farmCount,
                            places: profile.canViewLocations && profile.locationVisits.length > 0 ? profile.locationVisits.length : null,
                            binders: binders ? binders.length : null,
                            missionsCompleted: profile.missionsCompleted,
                            collectionValue,
                            discoveryDistance: profile.discoveryDistanceLabel
                        }}
                        rarest={rarest ? {name: rarest.animalName, href: rarest.href} : null}
                        lives={ownLives}
                        zooUpkeep={economy ? null : zooUpkeepValue}
                        trials={trialsRecord}
                        powersEarned={powersEarned}
                        levels={levels}
                        arkScore={arkScoreRead}
                        arkWeekChange={arkWeekChange}
                        arkStats={arkStats}
                        money={(usd) => formatDisplayMoney(usd, displayCurrency, locale)}
                        week={social?.week ?? null}
                        qualities={profile.bestForTagScores}
                        averages={profile.averageTraits}
                        insights={profile.insights}
                        wildInsights={profile.wildInsights}
                        follows={followCounts}
                        onOpenFollows={viewer.isLoggedIn ? setFollowList : undefined}
                        profileViews={viewer.isOwner ? social?.profileViews ?? null : null}
                        onCompare={!viewer.isOwner && viewer.isLoggedIn ? () => setShowHeadToHead(true) : undefined}
                        joined={profile.joinedAtLabel}
                        trialCardId={newestCardId}
                        hasMissions={surface === "app"}
                        arkHref={`${localePrefix}/u/${encodeURIComponent(profile.username)}/ark`}
                    />
                </div>
            ) : null}

            {activeTab === "shop" ? (
                viewer.isOwner ? (
                    // `?tab=shop` deep links on your own profile: the shop moved to its own screen.
                    <div className="px-4 pb-8">
                        <Link href={`${localePrefix}/app/shop`} className={PRIMARY_CAPSULE}>{p34.rowShop}</Link>
                    </div>
                ) : (
                    // Someone else's Shop tab (CONTRACT §5): their public guides in the grouped style, opening the guide page.
                    <div className={`flex flex-col gap-6 pb-8 pt-1 ${bleed}`} data-testid="profile-public-shop">
                        {publicGuides.length > 0 && shopLabels.purposeVisitor ? (
                            <p className="-mb-3 px-5 text-[15px] leading-6 text-white/75" data-testid="profile-shop-purpose">{shopLabels.purposeVisitor}</p>
                        ) : null}
                        {publicGuides.length > 0 ? (
                            <GroupSection title={shopLabels.wildlifeGuides}>
                                <GroupRows inset={76}>
                                    {publicGuides.map((card) => (
                                        <GroupRow
                                            key={card.id}
                                            icon={<span className="-m-1.5 block h-11 w-11 overflow-hidden rounded-panel bg-white/[0.08]"><GuidePhoto media={card.banner ?? card.coverMedia?.[0] ?? null} size="thumb" alt="" className="h-full w-full" /></span>}
                                            title={card.title}
                                            detail={card.areaLabel}
                                            value={formatGuidePrice(card.amountMinor, card.currencyCode, locale)}
                                            href={guidePath(card)}
                                        />
                                    ))}
                                </GroupRows>
                            </GroupSection>
                        ) : (
                            <p className="px-5 py-8 text-center text-[15px] text-white/60">{p34.shopEmpty}</p>
                        )}
                    </div>
                )
            ) : null}

            {activeTab === "diary" && viewer.isOwner ? (
                <div className={bleed}>
                    <ProfileDiaryTab words={diaryWords ?? PROBLEM_DIARY_WORDS_EN} companionWords={companionWords} locale={locale} />
                </div>
            ) : null}

            {activeTab === "diary" && !viewer.isOwner ? (
                <section className={`flex flex-col px-5 ${bleed}`} data-testid="profile-public-debates">
                    {publicDebates && publicDebates.debates.length > 0 ? (
                        publicDebates.debates.map((debate) => (
                            <DebateRow key={debate.id} debate={debate} words={publicDebates.words} href={`/app/debates/${debate.id}`} />
                        ))
                    ) : (
                        <p className="px-[18px] py-10 text-center text-[15px] font-medium text-white/[0.62]">
                            {(publicDebates?.words.debateWeb.publicDebatesEmpty ?? words.publicDebatesEmpty)
                                .replace("{name}", profile.displayName)}
                        </p>
                    )}
                </section>
            ) : null}

            {activeTab === "locations" ? (
                <div className={`flex flex-col ${bleed}`}>
                    {profile.locationVisits.length === 0 ? (
                        <p className="px-[18px] py-7 text-center text-[15px] font-medium text-white/[0.62]">
                            {labels.locationsEmpty}
                        </p>
                    ) : (
                        <>
                            <ProfileLocationsMap visits={profile.locationVisits} words={words} />
                            <StatsPanel>
                                <div className="flex gap-3 overflow-x-auto px-[18px] py-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                    {profile.locationVisits.map((visit) => (
                                        <div key={visit.id} className="w-52 shrink-0 border border-white/10 bg-[#1F1F1F] p-4 light:bg-surface-900">
                                            <p className="text-[11px] font-semibold uppercase text-white/40">
                                                {labels.locationCaptures.replace("{count}", String(visit.captureCount))}
                                            </p>
                                            <p className="mt-2 line-clamp-3 text-sm font-semibold text-white">{visit.label}</p>
                                        </div>
                                    ))}
                                </div>
                            </StatsPanel>
                        </>
                    )}
                </div>
            ) : null}

            {activeTab === "history" ? (
                <section>
                    {gridItems.length === 0 && viewer.isOwner && ownerExtras?.historyFailed && historyCaptures.length === 0 ? (
                        // A failed read is not an empty library (iOS): the paw, one line and one way on.
                        <div className="flex flex-col items-center gap-3.5 px-[18px] py-7 text-center" data-testid="profile-library-failed">
                            <svg viewBox="0 0 24 24" className="h-[30px] w-[30px] text-white/40" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><ellipse cx="6.5" cy="10" rx="2" ry="2.6" /><ellipse cx="17.5" cy="10" rx="2" ry="2.6" /><ellipse cx="9.5" cy="5.5" rx="2" ry="2.6" /><ellipse cx="14.5" cy="5.5" rx="2" ry="2.6" /><path d="M12 12c-3 0-6 4.2-6 6.4 0 1.6 1.2 2.6 2.7 2.6 1.4 0 2-.7 3.3-.7s1.9.7 3.3.7c1.5 0 2.7-1 2.7-2.6C18 16.2 15 12 12 12Z" /></svg>
                            <p className="text-[15px] font-medium text-white/[0.62]">{describeError(new AppRequestError(502, null))}</p>
                            <button
                                type="button"
                                onClick={() => router.refresh()}
                                className="inline-flex min-h-11 items-center rounded-full border border-white/10 bg-[#1F1F1F] px-[22px] text-[17px] font-semibold text-white transition hover:bg-[#262626]"
                            >
                                {labels.tryAgain}
                            </button>
                        </div>
                    ) : gridItems.length === 0 && (viewer.isOwner || (profile.captureGridSort === "custom" && historyCaptures.length > 0)) ? (
                        <div className="flex flex-col items-center gap-3.5 px-[18px] py-7 text-center">
                            <p className="text-[15px] font-medium text-white/[0.62]">
                                {profile.captureGridSort === "custom" ? labels.cardsNothingSelected : labels.cardsEmpty}
                            </p>
                            {/* Your own empty grid leads somewhere: the camera. */}
                            {viewer.isOwner && profile.captureGridSort !== "custom" ? (
                                <Link
                                    href={`${localePrefix}/app/capture`}
                                    className="inline-flex min-h-11 items-center gap-2 rounded-full px-[22px] text-[15px] font-black text-black transition hover:brightness-105"
                                    style={{backgroundColor: THEME.neon}}
                                >
                                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M9 4.5 7.6 6.5H5A2.5 2.5 0 0 0 2.5 9v8.5A2.5 2.5 0 0 0 5 20h14a2.5 2.5 0 0 0 2.5-2.5V9A2.5 2.5 0 0 0 19 6.5h-2.6L15 4.5H9Zm3 4.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z" /></svg>
                                    {labels.captureAction}
                                </Link>
                            ) : null}
                        </div>
                    ) : historyCaptures.length === 0 ? (
                        <div className="mt-4 border border-dashed border-white/10 px-6 py-10 text-center">
                            <h3 className="font-display text-2xl font-bold text-white">{labels.noPublicCapturesTitle}</h3>
                            <p className="mx-auto mt-3 max-w-xl text-sm text-white/45">
                                {labels.noPublicCapturesDescription.replace("{username}", profile.username)}
                            </p>
                        </div>
                    ) : (
                        <div className={`mt-2 grid grid-cols-3 gap-0.5 ${bleed}`}>
                            {gridItems.slice(0, historyLimit).map((item, index) => (
                                <ProfileGridCell key={item.id} item={item} first={index < PROFILE_FIRST_PICTURES} isOwn={viewer.isOwner} arkLife={surface === "app" && viewer.isOwner} publicArk={surface === "app" && !viewer.isOwner} words={words} tileWords={infoWords} />
                            ))}
                        </div>
                    )}
                    {gridItems.length > historyLimit ? <div ref={historySentinel} className="h-px" aria-hidden="true" /> : null}
                    {gridSortCaption && gridItems.length > 0 && gridItems.length <= historyLimit ? (
                        <p className="px-6 pb-2 pt-3.5 text-center text-xs font-medium text-white/40" data-testid="profile-grid-sort-caption">
                            {gridSortCaption}
                        </p>
                    ) : null}
                </section>
            ) : null}

            {showHeadToHead ? (
                <ProfileHeadToHeadSheet
                    memberUserId={profile.userId}
                    viewerPerson={{
                        displayName: viewer.viewerUsername ?? words.you,
                        username: viewer.viewerUsername ?? "you",
                        avatarUrl: viewerAvatarUrl ?? null
                    }}
                    memberPerson={{
                        displayName: profile.displayName,
                        username: profile.username,
                        avatarUrl: profile.avatarUrl
                    }}
                    onClose={() => setShowHeadToHead(false)}
                    words={words}
                />
            ) : null}

            {followList ? (
                <ProfileFollowListSheet userId={profile.userId} kind={followList} onClose={() => setFollowList(null)} words={words} />
            ) : null}
        </div>
    );
}
