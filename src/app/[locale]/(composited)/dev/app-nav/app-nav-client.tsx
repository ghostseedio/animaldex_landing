"use client";

/**
 * DEV ONLY: the real AppShell (phone tab bar, desktop sidebar) around Talk or the owner's own Profile, from fixtures
 * (see page.tsx). The roster's, the cards', the steps' and the alive tags' reads are answered here; the chat's own
 * reads go to the dev server as a signed-out browser's would.
 */

import {useEffect, useState} from "react";
import AppShell from "@/app/[locale]/(authenticated)/app/_components/app-shell";
import {AppCreditsProvider} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {WebStoreAvailabilityProvider} from "@/app/[locale]/(authenticated)/app/_components/web-store-availability";
import CompanionsPage from "@/app/[locale]/(authenticated)/app/companions/companions-page";
import ProfileContent from "@/app/[locale]/(composited)/u/[handle]/profile-content";
import type {AskDrawerLabels} from "@/components/ask-animaldex/ask-conversation";
import type {AppShellWords} from "@/lib/app-shell-words";
import type {TalkWords} from "@/lib/ask-animaldex/talk";
import type {CompanionWords} from "@/lib/companion-bond";
import type {PageProfileWords} from "@/lib/page-profile-words";
import {decodeArkCapturePlaces} from "@/lib/ark-capture-place";
import {EMPTY_ASK_HINTS} from "@/lib/ask-animaldex/subject";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** `animal_companions_v1`, in the server's order. */
const COMPANIONS = [
    {species_profile_id: id(1), capture_id: id(11), slug: "gray-wolf", animal: "Gray Wolf", nickname: "Luna", level: 4, stage: "working_together", power: {name: "Pack Pursuit", earned: true}, unread: 1, last_activity: minutesAgo(12)},
    {species_profile_id: id(2), capture_id: id(12), slug: "red-fox", animal: "Red Fox", nickname: null, level: 2, stage: "getting_to_know_you", power: {name: "Cunning", earned: false}, last_activity: minutesAgo(60 * 26)},
    {species_profile_id: id(3), capture_id: id(13), slug: "koala", animal: "Koala", nickname: "Mo", level: 1, stage: "met", power: {name: "Eucalyptus Selectivity", earned: false}, last_activity: minutesAgo(60 * 5)},
    {species_profile_id: id(4), capture_id: id(14), slug: "cheetah", animal: "Cheetah", nickname: null, level: 3, stage: "trusted", power: {name: "Spring-Loaded Spine", earned: true}, last_activity: minutesAgo(60 * 24 * 3)},
    {species_profile_id: id(5), capture_id: id(15), slug: "little-owl", animal: "Little Owl", nickname: null, level: 1, stage: "met", power: {name: "Still Watching", earned: false}, last_activity: null},
    {species_profile_id: id(6), capture_id: id(16), slug: "western-honey-bee", animal: "Western Honey Bee", nickname: null, level: 1, stage: "met", power: {name: "Hive Mind", earned: false}, last_activity: null},
    {species_profile_id: id(7), capture_id: id(17), slug: "european-hedgehog", animal: "European Hedgehog", nickname: "Pip", level: 1, stage: "met", power: {name: "Curl and Wait", earned: false}, last_activity: null}
];

const CARDS = COMPANIONS.map((row, index) => ({
    capture_id: row.capture_id,
    species_profile_id: row.species_profile_id,
    animal: row.animal,
    nickname: row.nickname,
    slug: row.slug,
    captured_at: minutesAgo(60 * 24 * (index + 2))
}));

const CONVERSATIONS = [
    {species_profile_id: id(1), capture_id: id(11), animal_name: "Gray Wolf", nickname: "Luna", last_message_id: "m1", last_message_body: "Did you speak first in the meeting, or wait for the room?", last_message_at: minutesAgo(12), last_talked_at: minutesAgo(60 * 3), unread_count: 1, muted: false, talked_days: 6},
    {species_profile_id: id(2), capture_id: id(12), animal_name: "Red Fox", nickname: null, last_message_id: "m2", last_message_body: "A fox takes the long way when the short one is watched.", last_message_at: minutesAgo(60 * 26), last_talked_at: minutesAgo(60 * 26), unread_count: 0, muted: false, talked_days: 2},
    {species_profile_id: id(3), capture_id: id(13), animal_name: "Koala", nickname: "Mo", last_message_id: "m3", last_message_body: "I found a warm branch. Did you find yours?", last_message_at: minutesAgo(60 * 5), last_talked_at: minutesAgo(60 * 5), unread_count: 0, muted: false, talked_days: 3}
];

/** S1 rows (`ark_capture_lives_v1`): alive, recovering, gone, not aboard, alive. */
function life(captureId: string, status: string, extra: Record<string, unknown> = {}) {
    return {
        capture_id: captureId, animal_id: status === "not_aboard" ? null : id(90), status, hearts: status === "gone" ? 0 : 2, hearts_max: 3,
        ark_day_age: 800, died_at: null, death_kind: null, killer_species_profile_id: null, killer_species_name: null,
        revivable_by_heart: status === "gone", revive_heart_cost_credits: 5, recatch_eligible: false, recatch_reason_if_not: "not_gone",
        revived_at: null, revived_by: null, revived_by_capture_id: null, revived_by_captured_at: null, recover_cause: null, returns_at: null,
        species_profile_id: null, sort_at: "2026-11-20 09:00:00+00", ...extra
    };
}
const LIVES = [
    life(id(11), "alive"),
    life(id(12), "recovering", {returns_at: new Date(Date.now() + 5 * 3600e3).toISOString(), recover_cause: "attack"}),
    life(id(13), "gone", {died_at: minutesAgo(60 * 48), death_kind: "eaten", killer_species_name: "Lion"}),
    life(id(14), "not_aboard"),
    life(id(15), "alive", {ark_day_age: 40}),
    // Two gone ones, so the menu has a "Gone" group (cards polish, 2026-12-18): the newest first within it.
    life(id(16), "gone", {died_at: minutesAgo(60 * 24 * 5), death_kind: "starved"}),
    life(id(17), "gone", {died_at: minutesAgo(60 * 24 * 9), death_kind: "died_old"})
];

const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();
/** S7 rows (`ark_capture_place_v1`): Luna in the zoo with an upkeep due in under two days (the pill's amber dot), the Fox in the wild. */
function placeRows() {
    const base = {upkeep_free_days: 7, upkeep_period_days: 30, release_reasons: [] as string[], restore_credits: null, pro: false, released_at: null, released_from: null};
    return [
        {...base, capture_id: id(11), animal_id: id(11), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: inDays(1.6), upkeep_renews: true, release_credits: 15, release_available: true},
        {...base, capture_id: id(12), animal_id: id(12), place: "wild", area: null, upkeep_credits: null, upkeep_free_days: null, upkeep_period_days: null, upkeep_due_at: null, upkeep_renews: null, release_credits: null, release_available: null}
    ];
}

const WEIGHTS = {trial_worked: 40, trial_partly: 30, trial_didnt_work: 20, trial_proof: 10, training: 15, power: 50, read_lesson: 5, watched_lesson_video: 10, wild_day: 3, wild_fed: 5, wild_brood: 10, wild_escaped: 8, wild_skill: 5, wild_day_cap: 25, zoo_day: 2, repeat_catch: 5};

/** The owner's own chat with Luna: a week of it, so the thread scrolls under the bar. */
function threadRows(captureId: string) {
    const talk: Array<["user" | "assistant", string]> = [
        ["assistant", "Hello. It is good to see you again. How did the meeting go?"],
        ["user", "Nervous. I never know when to speak first."],
        ["assistant", "A wolf waits for the pack to settle, then calls once. For example, you could let the first speaker finish, then say one clear thing."],
        ["user", "That sounds easier than it is."],
        ["assistant", "It is, at first. A pup howls at everything. An old wolf howls once, and everyone listens."],
        ["user", "What if my one thing is wrong?"],
        ["assistant", "Then the pack corrects it and nobody leaves. Being corrected is how a pack keeps its trails honest."],
        ["user", "Okay. I will try it tomorrow."],
        ["assistant", "Good. Tell me afterwards, even if it went badly. The bad ones teach more than the good ones."],
        ["user", "Will do."],
        ["assistant", "Did you speak first in the meeting, or wait for the room?"]
    ];
    return talk.map(([role, body], index) => ({
        id: `m-${index + 1}`, role, body, client_message_id: role === "user" ? `c-${index + 1}` : null, reply_to: null, is_greeting: index === 0,
        meta: {}, created_at: new Date(Date.now() - (talk.length - index) * 40 * 60_000).toISOString(), capture_id: captureId
    }));
}

/** The chat's context, as `/api/ask/context` answers the owner (signed in): the animal, its name, its Power. */
function contextFor(sent: {subject?: Record<string, unknown>} | null) {
    const subject = (sent?.subject ?? {}) as Record<string, unknown>;
    const row = COMPANIONS.find((candidate) => candidate.capture_id === subject.captureId || candidate.slug === subject.slug) ?? COMPANIONS[0];
    return {
        ok: true,
        subject: {...subject, scope: "species", slug: row.slug, name: row.animal, title: row.nickname ? `${row.nickname} the ${row.animal}` : row.animal, captureId: row.capture_id},
        hints: {...EMPTY_ASK_HINTS, animalName: row.animal, principleName: row.power.name},
        suggestions: [],
        limit: 30,
        remaining: 24,
        signedIn: true,
        isPro: false,
        hasWildProfile: false,
        speciesProfileId: row.species_profile_id,
        talkCount: null,
        nickname: row.nickname,
        ownerName: null,
        talkSlug: row.slug,
        webProPlan: null,
        available: true
    };
}

let installed = false;
function installPreviewFetch() {
    if (installed || typeof window === "undefined") return;
    installed = true;
    const real = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const json = (payload: unknown) => new Response(JSON.stringify(payload), {status: 200, headers: {"Content-Type": "application/json"}});
        if (url.includes("/api/app/companions/cards")) return json({cards: CARDS, available: true});
        if (url.includes("/api/app/companions")) return json({companions: COMPANIONS, available: true});
        if (url.includes("/api/ask/animal-messages")) return json({conversations: CONVERSATIONS, available: true});
        if (url.includes("/api/app/steps")) return json({steps: []});
        if (url.includes("/api/app/ark/lives")) return json({available: true, lives: Object.fromEntries(LIVES.map((row) => [row.capture_id, row]))});
        // The owner's own chat (signed in): its context, its thread, the card's level and the Ark place, so the bar shows what it shows for them.
        if (url.includes("/api/ask/context")) {
            let sent: {subject?: Record<string, unknown>} | null = null;
            try {
                sent = JSON.parse(String(init?.body ?? "{}")) as {subject?: Record<string, unknown>};
            } catch {
                sent = null;
            }
            return json(contextFor(sent));
        }
        if (url.includes("/api/ask/history")) {
            const thread = decodeURIComponent(new URL(url, window.location.origin).searchParams.get("thread") ?? "");
            const captureId = thread.startsWith("capture:") ? thread.slice("capture:".length) : "";
            return json({available: true, messages: captureId === id(11) ? threadRows(captureId) : []});
        }
        if (url.includes("/api/app/ark/place")) {
            const asked = (new URL(url, window.location.origin).searchParams.get("captures") ?? "").split(",").map((value) => value.toLowerCase());
            return json({available: true, places: decodeArkCapturePlaces(placeRows(), asked)});
        }
        if (url.includes("/api/app/ark/earnings")) return json({available: false, earnings: {}});
        if (url.includes("/api/app/card-level")) {
            const parsed = new URL(url, window.location.origin);
            if (parsed.searchParams.get("weights")) return json({weights: WEIGHTS});
            const capture = (parsed.searchParams.get("capture") ?? "").toLowerCase();
            return json({available: true, level: {own: true, capture_id: capture, total_xp: 140, level: 0, weights: WEIGHTS, steps: {read_lesson: true, watched_lesson_video: false, has_lesson_video: true, has_training: true, training_passed: false, power_earned: false, trials_done: 0, trial_open: true, trial_paid_today: false, life_today: 6, life_total: 42, repeat_catches: 0}}, weights: WEIGHTS});
        }
        if (url.includes("/api/app/device")) return json({recorded: false});
        return real(input, init);
    };
}

const PROFILE = {
    userId: id(700), username: "lena", displayName: "Lena", avatarUrl: null, bio: null, instagramUrl: null, instagramDisplay: null,
    isPro: false, joinedAtLabel: "Nov 2026", chromePreset: "business" as const, collectorScore: 420, collectionArchetype: "Explorer",
    captureCount: 18, speciesCount: 12, indexedSpeciesCount: 12, catalogSpeciesCount: 900, unindexedCount: 0,
    wildCount: 9, zooCount: 5, domesticCount: 3, farmCount: 1, tradesMade: 0, missionsCompleted: 2, animalPowersEarned: 3,
    discoveryDistanceLabel: null, collectionValueUsd: null,
    averageTraits: {dominance: 40, speed: 55, size: 30, intelligence: 60, rarity: 20},
    bestForTagScores: [], powerSetCompletions: [], wildIdentity: null, insights: [], wildInsights: [], locationVisits: [],
    topCaptures: [], recentCaptures: [], pets: [], canViewLocations: true, captureGridSort: "recent" as const, captureGridCaptureIds: []
};

export default function AppNavPreview({view, locale, shellWords, companionWords, labels, talk, profileWords, profileLabels, shopLabels}: {
    view: "talk" | "profile";
    locale: string;
    shellWords: AppShellWords;
    companionWords: CompanionWords;
    labels: AskDrawerLabels;
    talk: TalkWords;
    profileWords: PageProfileWords;
    profileLabels: Record<string, string>;
    shopLabels: Record<string, string>;
}) {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        installPreviewFetch();
        setReady(true);
    }, []);
    if (!ready) return null;
    return (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-black" data-testid="app-nav-preview">
            <AppCreditsProvider initialBalance={12}>
                <WebStoreAvailabilityProvider availability={{purchase_25: false, purchase_100: false, pro_upgrade: false, pro_annual: false}}>
                    <AppShell
                        profile={{displayName: "Lena", username: "lena", avatarUrl: null}}
                        isAuthenticated
                        unreadCount={2}
                        unreadMessageCount={1}
                        words={shellWords}
                        companionWords={companionWords}
                    >
                        {view === "talk" ? (
                            <CompanionsPage words={companionWords} locale={locale} frontDoor={null} labels={labels} talk={talk} />
                        ) : (
                            <ProfileContent
                                profile={PROFILE}
                                labels={profileLabels as never}
                                words={profileWords}
                                companionWords={companionWords}
                                locale={locale}
                                localePrefix={`/${locale}`}
                                viewer={{isLoggedIn: true, isOwner: true, viewerUsername: "lena", viewerDisplayName: "Lena", viewerAvatarUrl: null}}
                                ownerExtras={{credits: {balance: 12, hasProAccess: false, isLow: false}, tradeUnlock: null, completedSets: [], completedSetsCount: 0, completedBinders: [], historyCaptures: []}}
                                listedPacks={[]}
                                shopLabels={shopLabels}
                                surface="app"
                                shareButton={null}
                            />
                        )}
                    </AppShell>
                </WebStoreAvailabilityProvider>
            </AppCreditsProvider>
        </div>
    );
}
