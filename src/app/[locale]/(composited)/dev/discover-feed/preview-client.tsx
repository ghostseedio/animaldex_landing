"use client";

import {useMemo} from "react";
import AppShell from "@/app/[locale]/(authenticated)/app/_components/app-shell";
import DiscoverHome from "@/app/[locale]/(authenticated)/app/discover-home";
import {AppHomeWordsProvider} from "@/lib/app-home-words-context";
import {parseArkMoments, type ArkMomentWords} from "@/lib/ark-moments";
import type {AppHomeWords} from "@/lib/app-home-words";
import type {AppShellWords} from "@/lib/app-shell-words";
import type {CompanionWords} from "@/lib/companion-bond";
import type {
    DiscoverAlignmentItem,
    DiscoverAnimalTrialItem,
    DiscoverCaptureItem,
    DiscoverChallengeItem,
    DiscoverCollectorRef,
    DiscoverFusionItem,
    DiscoverTimelineItem,
    DiscoverTradeItem
} from "@/data/discover-timeline";

const IMG = "/images/blog/what-if-every-animal-is-a-lesson";
const VIEWER = "0a0a0a0a-9999-4000-8000-000000000001";
/** Public clips (content-videos bucket) standing in for story videos and a moment's clip. */
const CLIPS = [
    "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/content-videos/blog/african-pygmy-hedgehog-learns-from-green-sea-turtle/7ae4eb85-e874-442c-ac60-5cec3aa9d6d0-mvm3sw0i.mp4",
    "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/content-videos/blog/american-robin-learns-from-eastern-gray-squirrel/c7ffa290-3f89-45a2-9863-7746490dfc9f-mvmtmksj.mp4",
    "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/content-videos/blog/ackie-monitor-vs-shingleback-skink/bd23f559-eb7b-491f-a059-e3dc4c4c7a76-mvn6ogfi.mp4"
];

function json(body: unknown): Response {
    return new Response(JSON.stringify(body), {headers: {"content-type": "application/json"}});
}

/** The feed's reads, answered here (lesson video pages, the poll, seen marks, the aboard chip, ranked siblings). */
if (typeof window !== "undefined") {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const path = url.replace(/^https?:\/\/[^/]+/, "");
        if (path.startsWith("/api/app/lesson-videos")) {
            const page = new URLSearchParams(path.split("?")[1] ?? "").get("before") ? 1 : 0;
            // The route's answer: decoded videos (lib/lesson-videos.ts `LessonVideo`), then `nextBefore`.
            const items = CLIPS.map((clip, i) => {
                const captureId = `0a0a0a0a-7777-4000-8000-00000000${page}${i}0${i}`;
                return {
                    id: `${captureId}#en`, captureId, speciesProfileId: null, speciesName: ["African Pygmy Hedgehog", "American Robin", "Ackie Monitor"][i],
                    locale: "en", url: clip, durationSeconds: 30, hookLine: null, updatedAt: new Date(Date.now() - (page * 3 + i) * 3600e3).toISOString(), owner: null
                };
            });
            return Promise.resolve(json({items, nextBefore: page ? null : new Date(Date.now() - 86400e3).toISOString()}));
        }
        if (path.startsWith("/api/app/discover/poll")) return Promise.resolve(json({poll: null}));
        if (path.startsWith("/api/app/discover/seen") || path.startsWith("/api/app/discover/ark-moments")) return Promise.resolve(json({ok: true, moments: []}));
        if (path.startsWith("/api/ark/capture-aboard")) return Promise.resolve(json({aboard: {}}));
        if (path.startsWith("/api/app/discover/ranking-siblings")) return Promise.resolve(json({items: [], hasMore: false, nextOffset: null}));
        if (path.startsWith("/api/ask/animal-messages")) return Promise.resolve(json({conversations: [], unread: 0}));
        if (path.startsWith("/api/app/discover/animal-trial")) return Promise.resolve(json({items: [], hasMore: false}));
        // People's words translated on demand: a stub, no model call (owner 12-09 Translate button).
        if (path.startsWith("/api/app/translate-user-text")) {
            const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {text?: string; locale?: string};
            return new Promise((resolve) => window.setTimeout(() => resolve(json({text: `[${body.locale}] ${body.text}`})), 400));
        }
        return original(input, init);
    };
}

const person = (n: number, name: string, username: string): DiscoverCollectorRef => ({userId: `0a0a0a0a-1111-4000-8000-00000000000${n}`, name, username, avatarUrl: null, href: null});

function capture(n: number, animalName: string, image: string): DiscoverCaptureItem {
    const captureId = `0a0a0a0a-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
    return {
        kind: "capture", id: `post-${n}`, captureId, date: "2026-12-08T01:00:00Z", capturedAt: "2026-12-08T01:00:00Z", sortRank: 2,
        activityBadge: "NEW", activityLine: null, title: null, notes: null, cardStyle: null, animalName, headlineSupportingName: null,
        lifeStageChip: null, sameSpeciesHelper: null, speciesSlug: "gray-wolf", speciesProfileId: null, normalizedIdentityKey: "gray-wolf",
        identityKind: null, identityKindLabel: null, identityExplanation: null, identityEvidenceGuidance: null, battleTier: "B",
        isEligibleCapture: true, hasUncertaintyFallback: false, hasUsableIdentityGuess: true, isZooComparisonBanned: false, isChallengeAnalysisEligible: true,
        hasChallengeGameStats: true, score: 100, captureGrade: 8, gradeBreakdown: null, isUncertain: false, endorsementCount: 3,
        viewerEndorsementStat: null, rarity: 40, contextLabel: null, settingTag: "wild", humanContext: null, locationLabel: null,
        locationLat: null, locationLng: null, lifeStage: null, genderGuess: null, confidence: 0.95, typeTags: [],
        collector: person(n % 9, "Mara Okafor", "maraok"), imageSrc: `${IMG}/${image}`,
        mediaAssets: [{id: `media-${n}`, kind: "photo", url: `${IMG}/${image}`, posterUrl: null, mimeType: "image/webp", durationMs: null, sortOrder: 0}],
        href: `/app/capture/${captureId}`, scientificName: null, breedGuess: null, conservationTier: null, totalProgressionXP: 120, level: 4,
        recentProgressionSource: null, animalDexNumber: 12, mediaCount: 1, hasVideoMedia: false, isMediaRefreshActivity: false,
        isChallengeReady: true, isChallengeAvailable: true, challengeHealth: 5, challengeStake: 2, learnedPrinciple: "Pack Coordination",
        coreLesson: null, learnedExpression: null, bestForTags: ["teamwork", "trust"], statBoosts: {}, comparisonBoosts: {},
        endorsementBonuses: {}, gameStats: {}, effectiveGameStats: {}, statDeltas: {}
    } as DiscoverCaptureItem;
}

const fusion: DiscoverFusionItem = {
    kind: "fusion", id: "fusion-1", fusionId: "0a0a0a0a-2222-4000-8000-000000000001", date: "2026-12-07T10:00:00Z", sortRank: 1,
    receiverAnimalName: "Tabby Cat", donorAnimalName: "Tawny Owl", receiverCaptureId: "0a0a0a0a-2222-4000-8000-000000000002",
    donorCaptureId: "0a0a0a0a-2222-4000-8000-000000000003", learnedPrinciple: "Silent Watch",
    learnedExpression: "It waits in the dark and moves only when the moment is right.", collector: person(2, "Theo Lindqvist", "theowild"),
    receiverImageSrc: `${IMG}/tabby-cat.webp`, donorImageSrc: `${IMG}/tawny-owl.webp`, href: "/app/explore"
};

const participant = (n: number, animalName: string, image: string, name: string) => ({
    userId: `0a0a0a0a-3333-4000-8000-00000000000${n}`, captureId: `0a0a0a0a-3333-4000-8000-00000000010${n}`, animalName, displayName: name,
    username: name.toLowerCase().replace(/\s+/g, ""), avatarUrl: null, imageSrc: `${IMG}/${image}`, battleTier: "A", battlePower: 80, href: null
});

const challenge: DiscoverChallengeItem = {
    kind: "challenge", id: "challenge-1", date: "2026-12-06T10:00:00Z", sortRank: 3, scenarioTitle: "Night hunt", scenarioDomain: null,
    scenarioFamily: null, scenarioDescription: "Two hunters, one dark forest, one chance to find dinner before dawn.", chosenStat: null,
    decidingEdgeLabel: null, winnerUserId: null, winnerCaptureId: "0a0a0a0a-3333-4000-8000-000000000101", payoutAmount: 0,
    attackerContextScore: null, defenderContextScore: null, challengeFormat: null, battleStatus: "settled", requiredVotes: 3, votesCount: 3,
    round1WinnerCaptureId: null, round2WinnerCaptureId: null, round3WinnerCaptureId: null, overallWinnerCaptureId: null, roundsWonAttacker: 2,
    roundsWonDefender: 1, speciesComparisonSlug: null, votingDeadlineAt: null, settlementReason: null, round2Draw: false, overallDraw: false,
    stakeAmount: 0, winnerExplanation: "The owl hears a mouse under snow; the stoat has to see it first.",
    strategicInsight: "Patience beats speed when the prey cannot see you.", outcomeLine: "Tawny Owl wins", winningsLine: null,
    activitySummary: "Tawny Owl vs Stoat", attacker: participant(1, "Tawny Owl", "tawny-owl.webp", "Lena Park"),
    defender: participant(2, "Stoat", "stoat.webp", "Sam Hollis")
};

const trade: DiscoverTradeItem = {
    kind: "trade", id: "trade-1", date: "2026-12-05T10:00:00Z", sortRank: 4,
    offerer: {userId: "0a0a0a0a-4444-4000-8000-000000000001", name: "Ana Ruiz", username: "anaruiz", animalName: "Bottlenose Dolphin", imageSrc: `${IMG}/bottlenose-dolphin.webp`, href: null},
    receiver: {userId: "0a0a0a0a-4444-4000-8000-000000000002", name: "Kai Moana", username: "kaimoana", animalName: "Great White Shark", imageSrc: `${IMG}/great-white-shark.webp`, href: null}
};

const alignment: DiscoverAlignmentItem = {
    kind: "alignment", id: "alignment-1", proofId: "0a0a0a0a-5555-4000-8000-000000000001", date: "2026-12-04T10:00:00Z", sortRank: 0,
    summary: "Walked the long way home and noticed three birds I never saw before.", moveTodayText: null, statBoostStat: "Focus",
    rewardedCaptureId: "0a0a0a0a-5555-4000-8000-000000000002", rewardedAnimalName: "Tawny Owl", collector: person(4, "Iris Chen", "irischen"),
    imageSrc: `${IMG}/tawny-owl.webp`, href: "/app/explore"
};

const trial: DiscoverAnimalTrialItem = {
    kind: "animal-trial", id: "trial-1", postId: "0a0a0a0a-6666-4000-8000-000000000001", date: "2026-12-03T10:00:00Z", sortRank: 5,
    speciesProfileId: "0a0a0a0a-6666-4000-8000-000000000002", title: "Hold still for one minute", speciesName: "Gorilla",
    principleName: "Quiet Strength", frequency: "MID", proofType: "photo", rewardXP: 40, rewardCredits: 2, isFailed: false,
    collector: person(5, "Noah Becker", "noahb"), evidenceSrc: `${IMG}/gorilla.webp`, href: "/app/explore"
};

/** A written ("application") Trial in Spanish, the owner's 12-09 report: `?written=1` puts it first. */
const writtenTrial: DiscoverAnimalTrialItem = {
    ...trial, id: "trial-written", postId: "0a0a0a0a-6666-4000-8000-000000000003",
    title: "Cada vez que estudio un examen difícil lo hago a trozos, estudio una parte y otra cada minuto, cada segundo lo divido para que cuando venga el examen no tenga todo en uno sino todo en todo",
    frequency: "APPLICATION", proofType: "application", evidenceSrc: null, collector: person(6, "Lucía Romero", "luciar")
};

/** Real production rows (ark_moments + the S8 Power, read 2026-12-09); the first with a clip as the CLIPS lane will add. */
function momentRows(withPower: boolean) {
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600e3).toISOString();
    const rows: Record<string, unknown>[] = [
        {
            moment_id: "0ae66a4d-9c0e-43dd-ae81-05570be52d60", kind: "your_young", tier: "own", slot: 4, happened_at: hoursAgo(2), ark_day: 786,
            species_profile_id: "084078d2-49ab-4434-adda-877fb2371ca2", species_name: "African Grey Parrot", species_slug: "african-grey-parrot",
            model_slug: "african-grey-parrot", zone: "rainforest", focus_animal_id: null, facts: {young: 3, from_egg: false}, credit: null,
            video_url: CLIPS[1], poster_url: null, video_seconds: 12, power_name: "Mimic Intelligence", power_line: "Echo with mind."
        },
        {
            moment_id: "6a9d6d6c-697d-4874-9201-aa464aec3ac9", kind: "first_young", tier: "public", slot: 16, happened_at: hoursAgo(6), ark_day: 781,
            species_profile_id: "ec23c4bb-39ed-427a-aef5-e83faeb390f8", species_name: "Grasshopper & Locust", species_slug: "grasshopper-and-locust",
            model_slug: "grasshopper-locust", zone: "grassland", focus_animal_id: null, facts: {young: 5, from_egg: false},
            credit: {display_name: "Lena", handle: "lena"},
            video_url: null, poster_url: null, video_seconds: null, power_name: "Leap Ready", power_line: "Coil, then leap."
        }
    ];
    if (withPower) return rows;
    // An old server: the 14 columns only.
    return rows.map(({video_url: _v, poster_url: _p, video_seconds: _s, power_name: _n, power_line: _l, ...rest}) => rest);
}

export default function DiscoverFeedPreview({
    locale,
    homeWords,
    shellWords,
    momentWords,
    companionWords,
    withPower,
    written = false
}: {
    locale: string;
    homeWords: AppHomeWords;
    shellWords: AppShellWords;
    momentWords: ArkMomentWords;
    companionWords: CompanionWords;
    withPower: boolean;
    written?: boolean;
}) {
    const timeline = useMemo<DiscoverTimelineItem[]>(() => [
        ...(written ? [writtenTrial] : []),
        capture(1, "Gray Wolf", "eurasian-wolf.webp"),
        fusion,
        challenge,
        trade,
        alignment,
        trial,
        capture(2, "Tabby Cat", "tabby-cat.webp"),
        capture(3, "Gorilla", "gorilla.webp"),
        capture(4, "Bottlenose Dolphin", "bottlenose-dolphin.webp"),
        capture(5, "Tawny Owl", "tawny-owl.webp"),
        capture(6, "Stoat", "stoat.webp"),
        capture(7, "Honey Bee", "honey-bee.webp"),
        capture(8, "Great White Shark", "great-white-shark.webp"),
        capture(9, "Planarian", "planarian.webp"),
        capture(10, "Huskies", "huskies-resting.webp"),
        capture(11, "Bonobos", "bonobos-grooming.webp"),
        capture(12, "Leghorn Chickens", "leghorn-chickens.webp")
    ], [written]);
    const moments = useMemo(() => parseArkMoments(momentRows(withPower)), [withPower]);
    return (
        <div className="fixed inset-0 z-[100] overflow-auto bg-black">
            <AppShell profile={{displayName: "Preview Collector", username: "preview", avatarUrl: null}} isAuthenticated unreadCount={3} unreadMessageCount={0} words={shellWords} companionWords={companionWords}>
                <AppHomeWordsProvider words={homeWords}>
                    <DiscoverHome
                        locale={locale}
                        timeline={timeline}
                        timelineCursor={null}
                        featured={[]}
                        collectors={[]}
                        syncPostUrls={false}
                        viewerUserId={VIEWER}
                        arkMomentWords={momentWords}
                        initialArkMoments={moments}
                    />
                </AppHomeWordsProvider>
            </AppShell>
        </div>
    );
}
