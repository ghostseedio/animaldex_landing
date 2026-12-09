import type {Metadata} from "next";
import {notFound} from "next/navigation";
import ProfileContent from "@/app/[locale]/(composited)/u/[handle]/profile-content";
import {getInstagramDisplayText, getPublicArkSummary, getPublicProfileCard} from "@/data/public-profiles";
import {getCompanionWords} from "@/loaders/companion-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {pageProfileWords} from "@/lib/page-profile-words";
import {formatDiscoveryDistance} from "@/lib/format-discovery-distance";
import type {ProfileArkLifeCounts} from "@/lib/profile-stats-info";

/**
 * DEV ONLY: the Profile's Stats tab as its OWNER sees it (3.4 round 3, R13), without a signed-in session: a real
 * public profile's numbers (`?handle=`, default lendawg) drawn as the owner's, with the Ark counts mocked (`?lives=`
 * alive,recovering,gone,revived; `?lives=none` for a server without S1). 404s in production.
 */

export const metadata: Metadata = {title: "Profile stats preview", robots: {index: false, follow: false}};

export default async function ProfileStatsPreviewPage({params, searchParams}: {params: {locale: string}; searchParams: {handle?: string; lives?: string}}) {
    if (process.env.NODE_ENV === "production") notFound();
    const profile = await getPublicProfileCard(searchParams.handle ?? "lendawg");
    if (!profile) notFound();
    const [messages, t, companionWords, arkSummary] = await Promise.all([
        loadLocaleMessages(params.locale),
        getScopedTranslator(params.locale, "profile"),
        getCompanionWords(params.locale),
        getPublicArkSummary(profile.userId).catch(() => null)
    ]);
    const profileMessages = (messages?.profile ?? {}) as Record<string, unknown>;
    const labels = Object.fromEntries(Object.keys(profileMessages).filter((key) => typeof profileMessages[key] === "string").map((key) => [key, t(key)]));
    const [alive, recovering, gone, revived] = (searchParams.lives ?? "212,3,41,6").split(",").map(Number);
    const arkLives: ProfileArkLifeCounts | null = searchParams.lives === "none" ? null : {cards: profile.captureCount, alive, recovering, gone, notAboard: Math.max(0, profile.captureCount - alive - recovering - gone), revived};
    return (
        <article className="mx-auto w-full max-w-3xl bg-[#07100B] px-0 py-0">
            <ProfileContent
                profile={{
                    ...profile,
                    instagramDisplay: getInstagramDisplayText(profile.instagramUrl),
                    joinedAtLabel: profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString(params.locale, {month: "short", year: "numeric"}) : null,
                    discoveryDistanceLabel: profile.discoveryDistanceMeters != null ? formatDiscoveryDistance(profile.discoveryDistanceMeters) : null,
                    canViewLocations: true
                }}
                words={pageProfileWords(messages?.pageProfile)}
                labels={labels as never}
                companionWords={companionWords}
                ark={arkSummary ? {stats: null, score: arkSummary.score, weekChange: arkSummary.weekChange, stepsTotal: arkSummary.stepsTotal, powersEarned: arkSummary.powersEarned} : null}
                arkLives={arkLives}
                locale={params.locale}
                localePrefix={`/${params.locale}`}
                viewer={{isLoggedIn: true, isOwner: true, viewerUsername: profile.username, viewerDisplayName: profile.displayName, viewerAvatarUrl: profile.avatarUrl}}
                ownerExtras={null}
                listedPacks={[]}
                shopLabels={{} as never}
                surface="app"
                shareButton={null}
            />
        </article>
    );
}
