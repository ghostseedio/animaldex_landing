"use client";

import Link from "@/app/[locale]/_components/link";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {useAppNavWords, useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import BrandLockup from "@/components/brand/brand-lockup";
import {useUnreadAnimalMessages} from "@/components/companions/use-animal-conversations";
import {entryHidden} from "@/lib/hidden-entry-points";
import {AppEmpty, AppPrimaryLink} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import {DiscoverTimelineCard} from "@/app/[locale]/(authenticated)/app/discover-timeline-cards";
import {DiscoverLessonVideoCard} from "@/app/[locale]/(authenticated)/app/lesson-video-feed";
import {mergeLessonVideos, type LessonVideo, type LessonVideoPage} from "@/lib/lesson-videos";
import {discoverVideosReachable, placeDiscoverVideos} from "@/lib/discover-feed-videos";
import type {DiscoverCollectorItem} from "@/data/discover-collectors";
import type {DiscoverFeaturedItem, DiscoverTimelineCursor, DiscoverTimelineItem} from "@/data/discover-timeline";
import {discoverPostPath} from "@/lib/discover-post";
import {
    type DiscoverSeenPost,
    DiscoverSeenOutbox,
    LEADING_POST_SEEN_DWELL_MS,
    discoverSeenPostForItemId,
    itemIdsScrolledPast
} from "@/lib/discover-seen";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {getLocalePath} from "@/lib/site";
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type WheelEvent} from "react";
import {useRouter} from "next/navigation";
import DebatePost from "@/components/debates/debate-post";
import {debateFeedSlotId, debateFeedSlots, initialFeedAnchor, planDebateFeed, type Debate, type DebateFeedPlan, type DebateFeedSlot} from "@/lib/debates";
import {ARK_COPY, type CompanionWords} from "@/lib/companion-bond";
import FeedbackPollPost from "@/components/feedback-polls/feedback-poll-post";
import {parseFeedbackPoll, placeFeedbackPoll, type FeedbackPoll} from "@/lib/feedback-polls";
import DiscoverNearbyCard from "@/components/ark-yours/discover-nearby-card";
import SeasonPlace, {SeasonLeaderboards} from "@/components/season/season-gate";
import {useSeason} from "@/components/season/season-known";
import ArkMomentPost from "@/components/ark-moments/ark-moment-post";
import {
    ARK_MOMENT_ENGLISH,
    mergeFeedArkMoments,
    parseArkMoments,
    parseFeedArkMoments,
    placeArkMoments,
    planArkMomentSlots,
    planFeedArkMoments,
    type ArkMoment,
    type ArkMomentFeedEntry,
    type ArkMomentFeedPage,
    type ArkMomentWords
} from "@/lib/ark-moments";
import {smallPhoto} from "@/lib/small-photo";

type DiscoverSegment = "discover" | "collectors";

const DISCOVER_PAGE_SIZE = 8;
const COLLECTOR_PAGE_SIZE = 24;
const TIMELINE_PREFETCH_REMAINING = 3;

type DiscoverHydrationPayload = ArkMomentFeedPage & {
    timeline?: DiscoverTimelineItem[];
    nextCursor?: DiscoverTimelineCursor | null;
    hasMore?: boolean;
    featured?: DiscoverFeaturedItem[];
    viewerUserId?: string | null;
};

/** Sends one batch of marks. Resolves true only when the server recorded it. */
async function sendSeenPosts(posts: DiscoverSeenPost[], options: {keepalive: boolean}) {
    const response = await fetch("/api/app/discover/seen", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({posts}),
        // Lets a mark made while the tab is closing still reach the server.
        keepalive: options.keepalive
    });
    return response.ok;
}

function scrollScrollerToPost(scroller: HTMLElement, postId: string, behavior: ScrollBehavior = "auto") {
    const target = scroller.querySelector<HTMLElement>(`[data-post-id="${CSS.escape(postId)}"]`);
    if (!target) return false;
    scroller.scrollTo({top: target.offsetTop, behavior});
    return true;
}

/** Mirrors `seedTimelineWithFocusPost` so a static /p shell keeps its post first when it is not in page one. */
function seedTimelineWithFocus(timeline: DiscoverTimelineItem[], focus: DiscoverTimelineItem | null) {
    if (!focus) return timeline;
    if (timeline.some((item) => item.id === focus.id)) return timeline;
    return [focus, ...timeline];
}

/** Collectors (the leaderboards), and back to the feed from there. `labelled`: the icon with its word, a row on a computer. */
function CollectorsButton({active, onToggle, labelled = false, className = ""}: {active: boolean; onToggle: () => void; labelled?: boolean; className?: string}) {
    const {words} = useAppShellChrome();
    // (Where there is a season, the collectors are one of two leaderboards.)
    const {words: season, noHall} = useSeason();
    const name = active ? words.exploreBackToTimeline : season && !noHall ? season.leaderboard : words.exploreCollectors;
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-label={labelled ? undefined : name}
            className={labelled ? className : `grid place-items-center rounded-[2px] text-white ${className}`}
        >
            {active ? (
                <AppIcon name="back" className="h-[1.35rem] w-[1.35rem]" />
            ) : (
                <svg viewBox="0 0 24 24" className="h-[1.3rem] w-[1.3rem]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
                    <path d="M7 6H4.5a1 1 0 0 0-1 1 4 4 0 0 0 3.7 4M17 6h2.5a1 1 0 0 1 1 1 4 4 0 0 1-3.7 4" />
                    <path d="M12 14v3m-3 3h6m-3-3v3" />
                </svg>
            )}
            {labelled ? name : null}
        </button>
    );
}

/** Notifications (the owner, 2026-12-26: here, not in the side menus): the number is what is unread of them and of the animals' messages. */
function NotificationsBell({labelled = false, className = ""}: {labelled?: boolean; className?: string}) {
    const {words, isAuthenticated, unreadCount} = useAppShellChrome();
    const unread = unreadCount + useUnreadAnimalMessages(isAuthenticated);
    if (!isAuthenticated) return null;
    const icon = <AppIcon name="bell" className="h-[1.35rem] w-[1.35rem] shrink-0" />;
    // On the bell's corner; in a row after its word, where it covers nothing.
    const place = labelled ? "min-w-[1.25rem] px-1.5 text-[0.8125rem] leading-5" : "absolute -right-0.5 -top-0.5 min-w-[1.1rem] px-1 text-[0.6rem] leading-[1.1rem]";
    const count = unread > 0 ? <span aria-hidden="true" className={`rounded-full bg-primary-400 text-center font-black text-black ${place}`} data-testid="discover-bell-unread">{unread > 99 ? "99+" : unread}</span> : null;
    return (
        <Link href="/app/notifications" aria-label={unread > 0 ? `${words.notifications}, ${unread}` : words.notifications} className={labelled ? className : `relative grid place-items-center text-white ${className}`} data-testid="discover-bell">
            {icon}{labelled ? words.notifications : null}{count}
        </Link>
    );
}

/** The same two on a computer, each with its word: in the column beside the feed, or in a row above the collectors. */
function DesktopShortcuts({showsCollectors, onToggleCollectors, className}: {showsCollectors: boolean; onToggleCollectors: () => void; className: string}) {
    const row = "flex h-11 items-center gap-2.5 whitespace-nowrap rounded-control px-3 text-[0.9375rem] font-semibold text-white/80 transition-colors hover:bg-white/[0.06] hover:text-white";
    return (
        <div className={className} data-testid="discover-desktop-shortcuts">
            <CollectorsButton labelled active={showsCollectors} onToggle={onToggleCollectors} className={row} />
            <NotificationsBell labelled className={row} />
        </div>
    );
}

/**
 * iOS `DiscoverTopBar`: Collectors (the leaderboards trophy) in a glass circle on the left, and one glass pill in the
 * middle with the AnimalDex lockup and the feed's scope, "For You" (3.4 R8). The web has no Following, so the pill
 * has no dropdown. The pill is as wide as what it holds and sits on the screen's centre line, the bell at the right
 * end (signed out, a spacer as wide as it), shrinking only when the phone is too narrow. No videos button (3.4 R10: the lesson
 * videos are cards in the feed). Floats over the feed in glass, as the iOS bar does (the owner, 2026-11-06, "like
 * claude"); the posts keep their chrome clear of it: DiscoverHome measures this bar (`data-discover-topbar`) into
 * `--app-hud-top`, which every card pads by (R11).
 */
function DiscoverTopBar({
    segment,
    onToggleCollectors
}: {
    segment: DiscoverSegment;
    onToggleCollectors: () => void;
}) {
    const showsCollectors = segment === "collectors";
    const navWords = useAppNavWords();

    // 3.4 R8 "one way to navigate": no hamburger; the tab bar carries the places, Profile the rest (Messages,
    // the Ark, settings).
    const glass = "rounded-full border border-white/[0.1] bg-[#26292c]/70 shadow-[0_6px_24px_rgba(0,0,0,0.28)] backdrop-blur-xl transition-colors hover:bg-[#2e3236]/75";
    return (
        <div data-discover-topbar="" className="pointer-events-none absolute inset-x-0 top-0 z-20 grid grid-cols-[2.875rem_minmax(0,1fr)_2.875rem] items-center gap-2 px-3 pb-1 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] lg:hidden">
            <CollectorsButton active={showsCollectors} onToggle={onToggleCollectors} className={`pointer-events-auto h-[2.875rem] w-[2.875rem] ${glass}`} />

            <Link
                href="/app/explore"
                aria-label={`AnimalDex · ${navWords.forYou}`}
                className={`pointer-events-auto flex h-[2.875rem] min-w-0 max-w-full items-center gap-2 justify-self-center overflow-hidden px-3 [@media(min-width:360px)]:gap-3 [@media(min-width:360px)]:px-4 ${glass}`}
                data-testid="discover-scope-pill"
            >
                {/* Smaller on the narrowest phones (320 px), so "For You" is never cut. */}
                <BrandLockup size={null} className="shrink-0 [--brand-size:16px] [@media(min-width:360px)]:[--brand-size:19px]" />
                <span className="min-w-0 truncate text-[0.9375rem] font-semibold leading-snug text-white [@media(min-width:360px)]:text-[1.0625rem]">{navWords.forYou}</span>
            </Link>
            <NotificationsBell className={`pointer-events-auto h-[2.875rem] w-[2.875rem] ${glass}`} />
        </div>
    );
}

/** `fill`: shares the column with a panel above it, so it takes what is left instead of the feed's height. */
function FeaturedPanel({items, fill = false}: {items: DiscoverFeaturedItem[]; fill?: boolean}) {
    const {words} = useAppShellChrome();
    return (
        <aside className={`hidden overflow-hidden border border-white/[0.08] bg-[#121212]/90 shadow-[0_16px_40px_-30px_rgba(0,0,0,0.95)] xl:flex xl:flex-col ${fill ? "min-h-0 flex-1" : "h-[90svh] min-h-[42rem]"}`}>
            <div className="space-y-3 border-b border-white/[0.06] p-3">
                <AppPrimaryLink href="/app/capture" icon="camera" className="w-full">{words.scanAnimal}</AppPrimaryLink>
            </div>
            <div className="border-b border-white/[0.06] px-4 py-3">
                <h2 className="text-sm font-black uppercase tracking-[0.16em] text-white/45">{words.recentTopCaptures}</h2>
                <p className="mt-1 text-xs text-white/30">{words.selectTopCapture}</p>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {items.length ? (
                    items.map((item) => (
                        <Link
                            key={`${item.kind}-${item.captureId}`}
                            href={`/app/capture/${encodeURIComponent(item.captureId)}`}
                            className="group grid grid-cols-[4.5rem_1fr] gap-3 border border-white/[0.06] bg-white/[0.025] p-2 transition hover:border-primary-400/25 hover:bg-white/[0.05]"
                        >
                            <div className="aspect-square overflow-hidden bg-black">
                                <img
                                    loading="lazy"
                                    src={smallPhoto(item.imageSrc)}
                                    alt={item.animalName}
                                    decoding="async"
                                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                />
                            </div>
                            <div className="min-w-0 self-center">
                                <p className="line-clamp-2 text-sm font-bold leading-5 text-white">{item.animalName}</p>
                                <p className={`mt-1 text-[0.62rem] font-black uppercase tracking-[0.12em] ${item.kind === "endorsed" ? "text-cyan-200/80" : "text-amber-200/80"}`}>
                                    {item.kind === "endorsed" ? words.topEndorsed : words.rareCapture}
                                </p>
                            </div>
                        </Link>
                    ))
                ) : (
                    <div className="border border-white/[0.06] bg-white/[0.025] p-4 text-sm leading-6 text-white/40">
                        {words.noFeatured}
                    </div>
                )}
            </div>
        </aside>
    );
}

/**
 * iOS gives an in-flight page a real snap slot ("paginationLoadingSnap") so an
 * upward swipe lands on a loading post instead of feeling frozen at the end.
 */
function TimelineLoadingSnap() {
    const {words} = useAppShellChrome();
    return (
        <div
            data-timeline-snap-item
            aria-live="polite"
            aria-label={words.loadingPosts}
            className="flex h-full min-h-0 shrink-0 snap-start snap-always items-center justify-center gap-2 bg-black"
        >
            <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-white/25" />
            <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-white/25 [animation-delay:120ms]" />
            <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-white/25 [animation-delay:240ms]" />
        </div>
    );
}

function CollectorLoadingSkeleton() {
    const {words} = useAppShellChrome();
    return (
        <div aria-live="polite" aria-label={words.loadingCollectors} className="space-y-3">
            {[0, 1].map((item) => (
                <article
                    key={item}
                    className="flex gap-4 border border-white/[0.08] bg-[#121212]/90 p-4 shadow-[0_16px_40px_-30px_rgba(0,0,0,0.95)] md:p-5"
                >
                    <div className="h-16 w-16 shrink-0 animate-pulse bg-white/10 ring-1 ring-white/10" />
                    <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-2">
                                <div className="h-6 w-36 animate-pulse rounded-full bg-white/12" />
                                <div className="h-4 w-24 animate-pulse rounded-full bg-white/[0.07]" />
                                <div className="h-3 w-28 animate-pulse rounded-full bg-white/[0.055]" />
                            </div>
                            <div className="h-8 w-16 shrink-0 animate-pulse rounded-full bg-primary-400/20" />
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <div className="h-6 w-20 animate-pulse rounded-full bg-white/[0.06]" />
                            <div className="h-6 w-28 animate-pulse rounded-full bg-white/[0.06]" />
                            <div className="h-6 w-16 animate-pulse rounded-full bg-amber-400/10" />
                        </div>
                        <div className="mt-3 space-y-2">
                            <div className="h-3.5 w-full animate-pulse rounded-full bg-white/[0.055]" />
                            <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-white/[0.055]" />
                        </div>
                    </div>
                    <div className="hidden w-20 shrink-0 animate-pulse border border-white/10 bg-white/[0.06] sm:block" />
                </article>
            ))}
        </div>
    );
}

function CollectorCard({collector, arkWords = ARK_COPY}: {collector: DiscoverCollectorItem; arkWords?: CompanionWords["ark"]}) {
    const {words} = useAppShellChrome();
    const content = (
        <article className="flex gap-4 border border-white/[0.08] bg-[#121212]/90 p-4 shadow-[0_16px_40px_-30px_rgba(0,0,0,0.95)] transition hover:border-primary-400/25 hover:bg-[#161616] md:p-5">
            {collector.avatarUrl
                ? <img src={collector.avatarUrl} alt="" className="h-16 w-16 shrink-0 object-cover ring-1 ring-white/10" />
                : <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-white/5 text-lg font-black text-white/35 ring-1 ring-white/10">{(collector.displayName || "C").slice(0, 1)}</div>}
            <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate font-display text-xl font-bold text-white">{collector.displayName}</h3>
                            {collector.isPro ? <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[0.62rem] font-black uppercase tracking-[0.12em] text-amber-100">Pro</span> : null}
                        </div>
                        {collector.username ? <p className="text-sm text-white/40">@{collector.username}</p> : null}
                        {collector.arkScore === null ? <p className="mt-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-white/35">{collector.scoreTierLabel}</p> : null}
                    </div>
                    {/* Life Sim (contract section 9): Ark Score in place of Overall, once the server has it. */}
                    <span className="rounded-full bg-primary-400 px-3 py-1 text-sm font-black tabular-nums text-black" data-testid="collector-score" title={collector.arkScore !== null ? arkWords.scoreHint : undefined}>
                        {collector.arkScore !== null
                            ? arkWords.scoreShort.replace("{n}", collector.arkScore.toLocaleString())
                            : collector.collectorScore.toLocaleString()}
                    </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[0.68rem] font-bold text-white/50">
                    {collector.powersEarned !== null && collector.arkScore !== null ? <span className="rounded-full bg-primary-400/10 px-2.5 py-1 text-primary-200">{collector.powersEarned} {arkWords.powersEarned}</span> : null}
                    {collector.stepsTotal !== null && collector.arkScore !== null ? <span className="rounded-full bg-white/[0.06] px-2.5 py-1">{collector.stepsTotal} {arkWords.stepsTaken}</span> : null}
                    <span className="rounded-full bg-white/[0.06] px-2.5 py-1">{collector.captureCount} captures</span>
                    <span className="rounded-full bg-white/[0.06] px-2.5 py-1">{collector.indexedSpeciesCount}/{collector.catalogSpeciesCount} indexed</span>
                    {collector.rareFinds > 0 ? <span className="rounded-full bg-amber-400/10 px-2.5 py-1 text-amber-200">{collector.rareFinds} rare</span> : null}
                </div>
                {collector.bio ? <p className="mt-3 line-clamp-2 text-sm leading-6 text-white/40">{collector.bio}</p> : null}
            </div>
            {collector.bestFindImageSrc ? (
                <div className="hidden w-20 shrink-0 overflow-hidden border border-white/10 bg-white/5 sm:block">
                    <img loading="lazy" src={smallPhoto(collector.bestFindImageSrc)} alt={collector.bestFindAnimalName ?? words.bestFind} className="aspect-square h-full w-full object-cover" />
                </div>
            ) : null}
        </article>
    );

    if (collector.href) {
        return <Link href={collector.href} className="block">{content}</Link>;
    }

    return content;
}

/** The end of a list: what comes next is asked for a little before it is reached. */
function ListEnd({onNear}: {onNear: () => void}) {
    const end = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!end.current) return undefined;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) onNear();
        }, {rootMargin: "500px 0px"});
        observer.observe(end.current);
        return () => observer.disconnect();
    }, [onNear]);
    return <div ref={end} aria-hidden="true" className="h-px" />;
}

export default function DiscoverHome({
    locale,
    timeline,
    timelineCursor,
    featured,
    collectors,
    initialSegment = "discover",
    initialFocusPostId = null,
    syncPostUrls = true,
    viewerUserId: initialViewerUserId = null,
    hydrateSignedInFeed = false,
    shareBand = null,
    sharePanel = null,
    debates = [],
    debateWords = null,
    arkMomentWords = ARK_MOMENT_ENGLISH,
    initialArkMoments = null,
    feedArkMoments: initialFeedArkMoments = null
}: {
    locale: string;
    timeline: DiscoverTimelineItem[];
    timelineCursor: DiscoverTimelineCursor | null;
    featured: DiscoverFeaturedItem[];
    collectors: DiscoverCollectorItem[];
    initialSegment?: DiscoverSegment;
    initialFocusPostId?: string | null;
    syncPostUrls?: boolean;
    viewerUserId?: string | null;
    /**
     * Set by the static /p/[postId] shell. That page is cached for crawlers
     * with exactly one post and no viewer, so a browser session has to turn
     * it into the live feed itself: immediately when a Supabase auth cookie
     * is present, otherwise on the first scroll intent (never for a bot that
     * only renders the page).
     */
    hydrateSignedInFeed?: boolean;
    /**
     * The /p/[postId] page's offer to somebody who arrived from a shared link:
     * a band under the top bar, a panel above the featured column where the
     * screen is wide enough for that column. Each hides itself at the other size.
     */
    shareBand?: ReactNode;
    sharePanel?: ReactNode;
    /**
     * 3.2 Debates in the feed (docs/debates/SPEC.md, section 1.6): public
     * debates, the boosted ones pinned first for a reader who has not voted
     * (at most two, fewest votes first). Empty while the server has Debates off.
     */
    debates?: Debate[];
    /** Their words; null hides Explore's Debates everywhere on this page. */
    debateWords?: CompanionWords | null;
    /** Ark moments' words (`ark.moments` in the locale file). */
    arkMomentWords?: ArkMomentWords;
    /** DEV fixtures only (/dev/discover-ark-moments): moments given instead of asked for. */
    initialArkMoments?: ArkMoment[] | null;
    /**
     * 3.4 P3c: the Ark moments the first page carried when `discover_feed_items_v2` answered (an array, even an empty one);
     * null when it did not. With an array the session never reads moments the old way: they come with the pages.
     */
    feedArkMoments?: ArkMomentFeedEntry[] | null;
}) {
    const router = useRouter();
    const {words: shellWords} = useAppShellChrome();
    const [segment, setSegment] = useState<DiscoverSegment>(initialSegment);
    const segmentRef = useRef<DiscoverSegment>(initialSegment);
    segmentRef.current = segment;
    /** The post timeline is on screen (the Discover segment; 3.4 R10: no separate video mode any more). */
    const timelineVisible = segment === "discover";
    const timelineVisibleRef = useRef(timelineVisible);
    timelineVisibleRef.current = timelineVisible;
    const [timelineItems, setTimelineItems] = useState(timeline);
    /**
     * Which debates are pinned and in what order, decided from the first list
     * this feed saw and kept: a vote (or a refreshed read of the same debates)
     * changes what a debate says in its slot, never where the slot is.
     */
    const debatePlanRef = useRef<DebateFeedPlan | null>(null);
    /**
     * The feed's slots: the debates the server pinned first, then the posts
     * with the other debates among them, in the server's order.
     */
    const feedSlots = useMemo<DebateFeedSlot<DiscoverTimelineItem>[]>(() => {
        // 3.4 R9: no pinned (or any) debates in the feed.
        if (entryHidden("debates") || !debateWords || debates.length === 0) return timelineItems.map((item) => ({kind: "post" as const, item}));
        const plan = planDebateFeed(debates, debatePlanRef.current);
        debatePlanRef.current = plan;
        return debateFeedSlots(timelineItems, debates, plan);
    }, [timelineItems, debates, debateWords]);
    /**
     * The feedback poll for this feed session (AnimalDex 20261201100000): asked
     * once when the page opens (the session moment), placed after `slot` posts.
     * It is a card in the list only: the slots above (anchor, seen marks, URL)
     * never see it, so it can neither move the feed's anchor nor count as seen.
     */
    const [feedbackPoll, setFeedbackPoll] = useState<FeedbackPoll | null>(null);
    const feedbackPollAskedRef = useRef(false);
    /** The poll's slot as served, kept after "Not now" so the moments planned around it never move. */
    const [feedbackPollSlot, setFeedbackPollSlot] = useState<number | null>(null);
    /**
     * Ark moments for this feed session (AnimalDex 20261202110000, lib/ark-moments.ts): asked once with the poll, at
     * the same session moment; planned around the poll (at least 8 apart), each shown once the feed has loaded its
     * slot. Like the poll, a card in the list only: the slots above never see it. Marked seen once on screen.
     */
    const [arkMoments, setArkMoments] = useState<ArkMoment[]>(initialArkMoments ?? []);
    /**
     * 3.4 P3c: when the pages come with `arkMomentsFromFeed` (`discover_feed_items_v2`), the moments are ranked into the feed
     * by the server: they come with each page (appended, once each) and sit right after the post they follow
     * (`planFeedArkMoments`). The old read above is then never made. Without it (an older server) nothing here applies.
     */
    const [feedArkMoments, setFeedArkMoments] = useState<ArkMoment[]>(() => parseFeedArkMoments(initialFeedArkMoments));
    const [arkMomentsFromFeed, setArkMomentsFromFeed] = useState(initialFeedArkMoments !== null);
    const arkMomentsFromFeedRef = useRef(initialFeedArkMoments !== null);
    const arkMomentsAskedRef = useRef(initialArkMoments !== null || initialFeedArkMoments !== null);
    const arkMomentsSeenRef = useRef(new Set<string>());
    /** A page's moments from the feed. A session that already asked the old way (or has fixtures) stays on that way. */
    const takeFeedArkMoments = useCallback((page: ArkMomentFeedPage) => {
        if (!page.arkMomentsFromFeed) return;
        if (!arkMomentsFromFeedRef.current) {
            if (arkMomentsAskedRef.current) return;
            arkMomentsFromFeedRef.current = true;
            arkMomentsAskedRef.current = true;
            setArkMomentsFromFeed(true);
        }
        const incoming = parseFeedArkMoments(page.arkMoments);
        if (incoming.length > 0) setFeedArkMoments((current) => mergeFeedArkMoments(current, incoming));
    }, []);
    /** The posts on screen, in order: where a feed moment finds the post it follows. */
    const feedPostIds = useMemo(() => feedSlots.flatMap((slot) => (slot.kind === "post" ? [slot.item.id] : [])), [feedSlots]);
    const arkMomentPlan = useMemo(
        () => (arkMomentsFromFeed ? planFeedArkMoments(feedPostIds, feedArkMoments, feedbackPollSlot) : planArkMomentSlots(arkMoments, feedbackPollSlot)),
        [arkMomentsFromFeed, feedPostIds, feedArkMoments, arkMoments, feedbackPollSlot]
    );
    /**
     * 3.4 R10 "Discover is the one feed": the lesson / story videos (once a feed of their own behind a header button)
     * are cards among the posts (lib/discover-feed-videos.ts), signed in only, paged from /api/app/lesson-videos as the
     * feed reaches them. A failed or signed-out read is no video cards. Like the poll and the moments, a card in the
     * list only: no slot id, so the feed's anchor, seen marks and URL never land on one.
     */
    const [lessonVideos, setLessonVideos] = useState<LessonVideo[]>([]);
    const [lessonVideosBefore, setLessonVideosBefore] = useState<string | null>(null);
    const [lessonVideosDone, setLessonVideosDone] = useState(false);
    const lessonVideosLoadingRef = useRef(false);
    /** Sound on for the videos once the viewer turns it on (the videos feed's rule), kept from card to card. */
    const [lessonVideoSoundOn, setLessonVideoSoundOn] = useState(false);
    /** Where the poll and the moments sit (kept after "Not now"), so the videos never move or land beside them. */
    const injectedSlots = useMemo(
        () => [...(feedbackPollSlot !== null ? [feedbackPollSlot] : []), ...arkMomentPlan.map(({slot}) => slot)],
        [feedbackPollSlot, arkMomentPlan]
    );
    type RenderSlot = DebateFeedSlot<DiscoverTimelineItem> | {kind: "poll"; poll: FeedbackPoll} | {kind: "arkMoment"; moment: ArkMoment} | {kind: "video"; video: LessonVideo};
    const renderSlots = useMemo(
        () => placeDiscoverVideos<RenderSlot, LessonVideo>(
            placeArkMoments<RenderSlot>(
                placeFeedbackPoll<RenderSlot>(feedSlots, feedbackPoll, (poll) => ({kind: "poll", poll})),
                arkMomentPlan,
                (moment) => ({kind: "arkMoment", moment})
            ),
            lessonVideos,
            injectedSlots,
            (video) => ({kind: "video", video})
        ),
        [feedSlots, feedbackPoll, arkMomentPlan, lessonVideos, injectedSlots]
    );
    const markArkMomentSeen = useCallback((moment: ArkMoment) => {
        if (arkMomentsSeenRef.current.has(moment.id)) return;
        arkMomentsSeenRef.current.add(moment.id);
        if (initialArkMoments) return;
        void fetch("/api/app/discover/ark-moments", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({action: "seen", momentIds: [moment.id]})
        }).catch(() => undefined);
    }, [initialArkMoments]);
    const [nextTimelineCursor, setNextTimelineCursor] = useState<DiscoverTimelineCursor | null>(timelineCursor);
    const [featuredItems, setFeaturedItems] = useState(featured);
    const [viewerUserId, setViewerUserId] = useState(initialViewerUserId);
    /** The feed session's moment, shared by the poll and the Ark moments (same seed, same as_of). */
    const feedSessionAsOfRef = useRef<string | null>(null);
    useEffect(() => {
        if (!viewerUserId) return;
        feedSessionAsOfRef.current ??= new Date().toISOString();
        const query = new URLSearchParams({surface: "feed", seed: "web", asOf: feedSessionAsOfRef.current});
        // 3.4 R9: feed polls hidden (nobody answered them); never asked, so no card is placed.
        if (!feedbackPollAskedRef.current && !entryHidden("feedPolls")) {
            feedbackPollAskedRef.current = true;
            fetch(`/api/app/discover/poll?${query.toString()}`, {cache: "no-store"})
                .then((response) => (response.ok ? response.json() : null))
                .then((body: {poll?: unknown} | null) => {
                    const poll = parseFeedbackPoll(body?.poll, locale);
                    setFeedbackPoll(poll);
                    setFeedbackPollSlot(poll?.slot ?? null);
                })
                .catch(() => undefined);
        }
        if (!arkMomentsAskedRef.current && !arkMomentsFromFeedRef.current) {
            arkMomentsAskedRef.current = true;
            // Only without `discover_feed_items_v2` (an older server): the moments are asked for once, the old way.
            // Missing RPC, an error or no moments: the route answers [] and nothing is drawn.
            fetch(`/api/app/discover/ark-moments?${new URLSearchParams({seed: "web", asOf: feedSessionAsOfRef.current}).toString()}`, {cache: "no-store"})
                .then((response) => (response.ok ? response.json() : null))
                .then((body: {moments?: unknown} | null) => setArkMoments(parseArkMoments(body?.moments)))
                .catch(() => undefined);
        }
    }, [viewerUserId, locale]);
    const loadLessonVideos = useCallback(async (before: string | null) => {
        if (lessonVideosLoadingRef.current) return;
        lessonVideosLoadingRef.current = true;
        try {
            const params = new URLSearchParams({locale});
            if (before) params.set("before", before);
            const response = await fetch(`/api/app/lesson-videos?${params.toString()}`, {headers: {Accept: "application/json"}});
            // Signed out (401), a failed read or an empty page: the feed carries on without (more) videos.
            if (!response.ok) {
                setLessonVideosDone(true);
                return;
            }
            const page = await response.json() as LessonVideoPage;
            setLessonVideos((current) => mergeLessonVideos(current, page.items ?? []));
            setLessonVideosBefore(page.nextBefore ?? null);
            if (!page.nextBefore || !(page.items ?? []).length) setLessonVideosDone(true);
        } catch {
            setLessonVideosDone(true);
        } finally {
            lessonVideosLoadingRef.current = false;
        }
    }, [locale]);
    const lessonVideosAskedRef = useRef(false);
    useEffect(() => {
        if (!viewerUserId || lessonVideosAskedRef.current) return;
        lessonVideosAskedRef.current = true;
        void loadLessonVideos(null);
    }, [viewerUserId, loadLessonVideos]);
    // The next page of videos once the loaded posts (and a few more on their way) reach past the videos loaded.
    const loadedPostCount = useMemo(() => feedSlots.filter((slot) => slot.kind === "post").length, [feedSlots]);
    useEffect(() => {
        if (!lessonVideosAskedRef.current || lessonVideosDone || !lessonVideosBefore) return;
        if (discoverVideosReachable(loadedPostCount + TIMELINE_PREFETCH_REMAINING, injectedSlots, lessonVideos.length) > lessonVideos.length) {
            void loadLessonVideos(lessonVideosBefore);
        }
    }, [loadedPostCount, injectedSlots, lessonVideos.length, lessonVideosBefore, lessonVideosDone, loadLessonVideos]);
    const [collectorItems, setCollectorItems] = useState(collectors);
    const [hasMoreTimeline, setHasMoreTimeline] = useState(Boolean(timelineCursor));
    const [hasMoreCollectors, setHasMoreCollectors] = useState(collectors.length >= COLLECTOR_PAGE_SIZE);
    const [isLoadingTimeline, setIsLoadingTimeline] = useState(false);
    const [isLoadingCollectors, setIsLoadingCollectors] = useState(false);
    const timelineScrollerRef = useRef<HTMLElement | null>(null);
    const timelineSentinelRef = useRef<HTMLDivElement | null>(null);
    const timelineSnapLockUntilRef = useRef(0);
    const activePostIdRef = useRef<string | null>(initialFocusPostId ?? timeline[0]?.id ?? null);
    /**
     * The slot on screen (a post or a debate), so a feed that changes under the reader
     * brings them back to the same slot. `activePostIdRef` stays the URL's post: a debate has no /p page.
     * It starts on the feed's first slot, so a pinned debate above the first post is where the feed opens.
     */
    const anchorSlotIdRef = useRef<string | null>(initialFeedAnchor(feedSlots, initialFocusPostId));
    const didFocusScrollRef = useRef(false);
    const timelineRequestIdRef = useRef(0);
    const hasPaginatedTimelineRef = useRef(false);
    /** "pending" = static shell waiting for a reason to fetch the live feed. */
    const feedHydrationRef = useRef<"idle" | "pending" | "loading" | "done">(hydrateSignedInFeed ? "pending" : "idle");
    const seedTimelineKey = `${timeline.map((item) => item.id).join("|")}|${timelineCursor?.id ?? ""}`;
    const seedTimelineKeyRef = useRef(seedTimelineKey);

    // Seen tracking is for a signed-in reader only: the ledger is theirs, shared
    // with their phone. One outbox per reader, so signing in as somebody else
    // never sends the first person's marks under the second person's name.
    const seenOutbox = useMemo(() => {
        if (!viewerUserId || typeof window === "undefined") return null;
        let storage: Storage | null = null;
        try {
            storage = window.localStorage;
        } catch {
            storage = null;
        }
        return new DiscoverSeenOutbox(viewerUserId, storage, sendSeenPosts);
    }, [viewerUserId]);
    const leadingPostIdRef = useRef<string | null>(null);
    const leadingDwellTimerRef = useRef<number | null>(null);
    /**
     * Posts that have actually been on screen. A feed opened on a shared post
     * can start several rows down without anybody having scrolled there, and a
     * row that was never displayed was never seen, whatever its position.
     */
    const displayedPostIdsRef = useRef(new Set<string>());
    const timelineItemIdsRef = useRef<string[]>(timeline.map((item) => item.id));
    // Debates are slots too: one scrolled past counts as seen like any post.
    timelineItemIdsRef.current = feedSlots.map(debateFeedSlotId);

    const markItemsSeen = useCallback((itemIds: string[], options: {keepalive?: boolean} = {}) => {
        if (!seenOutbox) return;
        const posts = itemIds
            .map(discoverSeenPostForItemId)
            .filter((post): post is DiscoverSeenPost => post !== null);
        const queued = seenOutbox.enqueue(posts);
        if (queued || seenOutbox.pendingCount) void seenOutbox.flush(options);
    }, [seenOutbox]);

    /**
     * A post becomes the leading one: everything above it was scrolled past,
     * and it counts as seen itself once it has held the screen for a moment.
     * Flicking through the feed therefore marks what went by, never the post
     * somebody merely landed on and left.
     */
    const handleLeadingPost = useCallback((postId: string) => {
        if (!seenOutbox || leadingPostIdRef.current === postId) return;
        leadingPostIdRef.current = postId;
        if (leadingDwellTimerRef.current != null) window.clearTimeout(leadingDwellTimerRef.current);

        markItemsSeen(
            itemIdsScrolledPast(timelineItemIdsRef.current, postId)
                .filter((itemId) => displayedPostIdsRef.current.has(itemId))
        );
        displayedPostIdsRef.current.add(postId);

        if (document.visibilityState !== "visible") return;
        leadingDwellTimerRef.current = window.setTimeout(() => {
            leadingDwellTimerRef.current = null;
            if (leadingPostIdRef.current === postId && document.visibilityState === "visible") {
                markItemsSeen([postId]);
            }
        }, LEADING_POST_SEEN_DWELL_MS);
    }, [markItemsSeen, seenOutbox]);

    // Leaving: whatever is on screen has been seen, and whatever is queued
    // goes now. Also sends anything a previous visit could not.
    useEffect(() => {
        if (!seenOutbox) return undefined;
        void seenOutbox.flush();

        const markLeadingNow = () => {
            if (leadingDwellTimerRef.current != null) {
                window.clearTimeout(leadingDwellTimerRef.current);
                leadingDwellTimerRef.current = null;
            }
            const leading = leadingPostIdRef.current;
            if (leading && timelineVisibleRef.current) markItemsSeen([leading], {keepalive: true});
            else void seenOutbox.flush({keepalive: true});
        };
        const onLeave = () => {
            if (document.visibilityState !== "visible") markLeadingNow();
        };
        const onReturn = () => {
            if (document.visibilityState === "visible") void seenOutbox.flush();
        };

        document.addEventListener("visibilitychange", onLeave);
        document.addEventListener("visibilitychange", onReturn);
        window.addEventListener("pagehide", markLeadingNow);
        return () => {
            document.removeEventListener("visibilitychange", onLeave);
            document.removeEventListener("visibilitychange", onReturn);
            window.removeEventListener("pagehide", markLeadingNow);
            if (leadingDwellTimerRef.current != null) {
                window.clearTimeout(leadingDwellTimerRef.current);
                leadingDwellTimerRef.current = null;
            }
        };
    }, [markItemsSeen, seenOutbox]);

    /**
     * Drops posts this reader has already been shown but whose mark may not
     * have reached the server yet, so a page fetched in that gap cannot bring
     * them back. The post somebody opened the feed on is always kept.
     */
    const dropAlreadySeen = useCallback((items: DiscoverTimelineItem[], keepId: string | null = null) => {
        if (!seenOutbox) return items;
        return items.filter((item) => {
            if (item.id === keepId) return true;
            const post = discoverSeenPostForItemId(item.id);
            return !post || !seenOutbox.has(post);
        });
    }, [seenOutbox]);

    function handleSegmentChange(next: DiscoverSegment) {
        setSegment(next);
        if (next === "collectors") {
            router.replace(getLocalePath(locale, "/app/explore?view=collectors"));
            return;
        }
        const activePostId = activePostIdRef.current ?? timelineItems[0]?.id ?? null;
        router.replace(getLocalePath(locale, activePostId ? discoverPostPath(activePostId) : "/app/explore"));
    }

    const syncUrlToPost = useCallback((postId: string) => {
        if (!syncPostUrls) return;
        if (activePostIdRef.current === postId) return;
        activePostIdRef.current = postId;
        const nextPath = getLocalePath(locale, discoverPostPath(postId));
        if (typeof window !== "undefined" && window.location.pathname !== nextPath) {
            window.history.replaceState(window.history.state, "", nextPath);
        }
    }, [locale, syncPostUrls]);

    useEffect(() => {
        // Only resync from server props when the seed itself changes (new post page),
        // never after the user has already paginated the client feed.
        if (seedTimelineKeyRef.current === seedTimelineKey && hasPaginatedTimelineRef.current) {
            return;
        }
        seedTimelineKeyRef.current = seedTimelineKey;
        hasPaginatedTimelineRef.current = false;
        didFocusScrollRef.current = false;
        feedHydrationRef.current = hydrateSignedInFeed ? "pending" : "idle";
        const signedIn = hydrateSignedInFeed
            && typeof document !== "undefined"
            && requestHasSupabaseAuthCookie(document.cookie);
        setTimelineItems(timeline);
        setNextTimelineCursor(timelineCursor);
        setFeaturedItems(featured);
        setViewerUserId(initialViewerUserId);
        setHasMoreTimeline(Boolean(timelineCursor) || signedIn);
        activePostIdRef.current = initialFocusPostId ?? timeline[0]?.id ?? null;
        // A new first page from `discover_feed_items_v2` brings its own moments; they replace the ones of the old list.
        if (initialFeedArkMoments !== null) {
            arkMomentsFromFeedRef.current = true;
            arkMomentsAskedRef.current = true;
            setArkMomentsFromFeed(true);
            setFeedArkMoments(parseFeedArkMoments(initialFeedArkMoments));
        }
    }, [hydrateSignedInFeed, seedTimelineKey, timeline, timelineCursor, featured, initialViewerUserId, initialFocusPostId, initialFeedArkMoments]);

    useEffect(() => {
        const signedIn = hydrateSignedInFeed
            && typeof document !== "undefined"
            && requestHasSupabaseAuthCookie(document.cookie);
        setCollectorItems(collectors);
        setHasMoreCollectors(collectors.length >= COLLECTOR_PAGE_SIZE || signedIn);
    }, [collectors, hydrateSignedInFeed]);

    const loadNextCollectorPage = useCallback(async () => {
        if (isLoadingCollectors || !hasMoreCollectors) return;
        setIsLoadingCollectors(true);
        try {
            const params = new URLSearchParams({
                offset: String(collectorItems.length),
                limit: String(COLLECTOR_PAGE_SIZE)
            });
            const response = await fetch(`/api/app/collectors?${params.toString()}`, {
                headers: {Accept: "application/json"}
            });
            if (!response.ok) {
                setHasMoreCollectors(false);
                return;
            }
            const payload = await response.json() as {collectors?: DiscoverCollectorItem[]; hasMore?: boolean};
            const nextItems = payload.collectors ?? [];
            setCollectorItems((current) => {
                const seen = new Set(current.map((item) => item.userId));
                const merged = [...current];
                for (const item of nextItems) {
                    if (seen.has(item.userId)) continue;
                    seen.add(item.userId);
                    merged.push(item);
                }
                return merged;
            });
            setHasMoreCollectors(Boolean(payload.hasMore) && nextItems.length > 0);
        } finally {
            setIsLoadingCollectors(false);
        }
    }, [collectorItems.length, hasMoreCollectors, isLoadingCollectors]);

    /**
     * Turn the one-post static shell into the live feed positioned on that
     * post — the web equivalent of iOS `pendingDiscoverPostDeepLink`, which
     * loads the normal timeline and scrolls it to the linked post.
     */
    const hydrateLiveFeed = useCallback(async () => {
        if (feedHydrationRef.current !== "pending") return;
        feedHydrationRef.current = "loading";
        const requestId = ++timelineRequestIdRef.current;
        const focusId = initialFocusPostId ?? timeline[0]?.id ?? null;
        setIsLoadingTimeline(true);
        try {
            const params = new URLSearchParams({limit: String(DISCOVER_PAGE_SIZE), hydrate: "1"});
            if (focusId) params.set("focusPostId", focusId);
            const response = await fetch(`/api/app/discover?${params.toString()}`, {
                headers: {Accept: "application/json"}
            });
            if (requestId !== timelineRequestIdRef.current) return;
            if (!response.ok) {
                feedHydrationRef.current = "pending";
                setHasMoreTimeline(false);
                return;
            }
            const payload = await response.json() as DiscoverHydrationPayload;
            const focusPost = timeline.find((item) => item.id === focusId) ?? null;
            const page = seedTimelineWithFocus(dropAlreadySeen(payload.timeline ?? [], focusId), focusPost);
            feedHydrationRef.current = "done";
            hasPaginatedTimelineRef.current = true;
            if (page.length) setTimelineItems(page);
            setNextTimelineCursor(payload.nextCursor ?? null);
            setHasMoreTimeline(Boolean(payload.nextCursor));
            if (payload.featured?.length) setFeaturedItems(payload.featured);
            // Before the viewer is set: that is what starts the old moments read, which a feed that carries them skips.
            takeFeedArkMoments(payload);
            if (payload.viewerUserId) setViewerUserId(payload.viewerUserId);
        } catch {
            if (requestId === timelineRequestIdRef.current) feedHydrationRef.current = "pending";
        } finally {
            if (requestId === timelineRequestIdRef.current) {
                setIsLoadingTimeline(false);
            }
        }
    }, [dropAlreadySeen, initialFocusPostId, takeFeedArkMoments, timeline]);

    const loadNextTimelinePage = useCallback(async () => {
        if (feedHydrationRef.current === "pending") {
            await hydrateLiveFeed();
            return;
        }
        if (feedHydrationRef.current === "loading") return;
        if (isLoadingTimeline || !hasMoreTimeline) return;
        const requestId = ++timelineRequestIdRef.current;
        const cursor = nextTimelineCursor;
        setIsLoadingTimeline(true);
        try {
            const params = new URLSearchParams({
                limit: String(DISCOVER_PAGE_SIZE)
            });
            if (cursor) {
                params.set("cursorDate", cursor.date);
                params.set("cursorRank", String(cursor.sortRank));
                params.set("cursorId", cursor.id);
                if (cursor.afterCaptureId) params.set("cursorCapture", cursor.afterCaptureId);
                if (cursor.asOf) params.set("cursorAsOf", cursor.asOf);
            }
            const response = await fetch(`/api/app/discover?${params.toString()}`, {
                headers: {Accept: "application/json"}
            });
            if (requestId !== timelineRequestIdRef.current) return;
            if (!response.ok) {
                setHasMoreTimeline(false);
                return;
            }
            const payload = await response.json() as ArkMomentFeedPage & {timeline?: DiscoverTimelineItem[]; nextCursor?: DiscoverTimelineCursor | null; hasMore?: boolean};
            const receivedCount = payload.timeline?.length ?? 0;
            const nextItems = dropAlreadySeen(payload.timeline ?? []);
            hasPaginatedTimelineRef.current = true;
            setTimelineItems((current) => {
                const seen = new Set(current.map((item) => item.id));
                const merged = [...current];
                for (const item of nextItems) {
                    if (seen.has(item.id)) continue;
                    seen.add(item.id);
                    merged.push(item);
                }
                return merged;
            });
            takeFeedArkMoments(payload);
            setNextTimelineCursor(payload.nextCursor ?? null);
            // Judged on what the server sent, not on what survived the seen
            // filter: a page of already-seen posts is not the end of the feed.
            setHasMoreTimeline(Boolean(payload.nextCursor) && receivedCount > 0);
        } finally {
            if (requestId === timelineRequestIdRef.current) {
                setIsLoadingTimeline(false);
            }
        }
    }, [dropAlreadySeen, hasMoreTimeline, hydrateLiveFeed, isLoadingTimeline, nextTimelineCursor, takeFeedArkMoments]);

    // Signed-in readers get the live feed straight away; anonymous readers on
    // the first swipe/scroll. Both keep the shared post in view.
    useEffect(() => {
        if (!timelineVisible || feedHydrationRef.current !== "pending") return undefined;
        if (typeof document !== "undefined" && requestHasSupabaseAuthCookie(document.cookie)) {
            void hydrateLiveFeed();
            return undefined;
        }
        const scroller = timelineScrollerRef.current;
        if (!scroller) return undefined;
        const onIntent = () => {
            void hydrateLiveFeed();
        };
        const options: AddEventListenerOptions = {passive: true, once: true};
        scroller.addEventListener("touchstart", onIntent, options);
        scroller.addEventListener("wheel", onIntent, options);
        scroller.addEventListener("pointerdown", onIntent, options);
        window.addEventListener("keydown", onIntent, options);
        return () => {
            scroller.removeEventListener("touchstart", onIntent);
            scroller.removeEventListener("wheel", onIntent);
            scroller.removeEventListener("pointerdown", onIntent);
            window.removeEventListener("keydown", onIntent);
        };
    }, [timelineVisible, hydrateLiveFeed, seedTimelineKey]);

    const snapTimeline = useCallback((direction: 1 | -1) => {
        const scroller = timelineScrollerRef.current;
        if (!scroller) return false;

        const items = Array.from(scroller.querySelectorAll<HTMLElement>("[data-timeline-snap-item]"));
        if (!items.length) return false;

        const currentTop = scroller.scrollTop;
        let currentIndex = 0;
        let closestDistance = Number.POSITIVE_INFINITY;

        items.forEach((item, index) => {
            const distance = Math.abs(item.offsetTop - currentTop);
            if (distance < closestDistance) {
                closestDistance = distance;
                currentIndex = index;
            }
        });

        const nextIndex = Math.max(0, Math.min(items.length - 1, currentIndex + direction));
        if (nextIndex === currentIndex) return false;

        const nextItem = items[nextIndex];
        if (!nextItem) return false;

        scroller.scrollTo({top: nextItem.offsetTop, behavior: "smooth"});
        const postId = nextItem.getAttribute("data-post-id");
        if (postId) syncUrlToPost(postId);

        if (direction > 0 && items.length - nextIndex <= TIMELINE_PREFETCH_REMAINING) {
            void loadNextTimelinePage();
        }

        return true;
    }, [loadNextTimelinePage, syncUrlToPost]);

    // Mouse wheels / trackpads: one notch = one post, like a swipe. Touch is
    // left to native scroll-snap (snap-mandatory + snap-always), which already
    // behaves like iOS `.viewAligned(limitBehavior: .always)`; fighting it with
    // scrollTo() on touchend is what made the feed feel stuck on phones.
    const handleTimelineWheel = useCallback((event: WheelEvent<HTMLElement>) => {
        const verticalDelta = event.deltaY;
        if (Math.abs(verticalDelta) < Math.max(6, Math.abs(event.deltaX))) return;
        // A post that scrolls inside its slot (a debate) scrolls first, until its edge.
        const inner = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-feed-inner-scroll]") : null;
        if (inner && (verticalDelta > 0 ? inner.scrollTop + inner.clientHeight < inner.scrollHeight - 1 : inner.scrollTop > 0)) return;

        event.preventDefault();

        const now = Date.now();
        if (now < timelineSnapLockUntilRef.current) return;

        timelineSnapLockUntilRef.current = now + 420;
        const direction = verticalDelta > 0 ? 1 : -1;
        const didMove = snapTimeline(direction);
        if (!didMove && direction > 0 && hasMoreTimeline) {
            void loadNextTimelinePage();
        }
    }, [hasMoreTimeline, loadNextTimelinePage, snapTimeline]);

    useEffect(() => {
        if (!timelineVisible || !hasMoreTimeline) return undefined;
        const scroller = timelineScrollerRef.current;
        const node = timelineSentinelRef.current;
        if (!scroller || !node) return undefined;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                void loadNextTimelinePage();
            }
        // Two viewports of runway so fast swipes never land on a loading slot.
        }, {root: scroller, rootMargin: "200% 0px"});
        observer.observe(node);
        return () => observer.disconnect();
    }, [timelineVisible, hasMoreTimeline, loadNextTimelinePage, timelineItems.length]);

    useLayoutEffect(() => {
        if (!timelineVisible) return;
        const scroller = timelineScrollerRef.current;
        if (!scroller) return;

        const focusId = initialFocusPostId;
        if (focusId && !didFocusScrollRef.current) {
            if (scrollScrollerToPost(scroller, focusId, "auto")) {
                didFocusScrollRef.current = true;
                activePostIdRef.current = focusId;
                syncUrlToPost(focusId);
            }
            return;
        }

        const activeId = anchorSlotIdRef.current ?? activePostIdRef.current;
        if (!activeId) return;
        const target = scroller.querySelector<HTMLElement>(`[data-slot-id="${CSS.escape(activeId)}"]`);
        if (!target) return;
        if (Math.abs(scroller.scrollTop - target.offsetTop) > 48) {
            scroller.scrollTo({top: target.offsetTop, behavior: "auto"});
        }
    }, [timelineVisible, initialFocusPostId, timelineItems, isLoadingTimeline, syncUrlToPost]);

    useEffect(() => {
        if (!timelineVisible || (!syncPostUrls && !seenOutbox)) return undefined;
        const scroller = timelineScrollerRef.current;
        if (!scroller) return undefined;

        // Every slot, debates too: a debate has no /p page, so it never sets
        // the URL, but it is on screen like a post (it anchors the feed and
        // counts as seen).
        const items = Array.from(scroller.querySelectorAll<HTMLElement>("[data-slot-id]"));
        if (!items.length) return undefined;

        const observer = new IntersectionObserver((entries) => {
            const visible = entries
                .filter((entry) => entry.isIntersecting)
                .sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];
            const slotId = visible?.target.getAttribute("data-slot-id");
            if (!slotId) return;
            anchorSlotIdRef.current = slotId;
            const postId = visible?.target.getAttribute("data-post-id");
            if (postId) syncUrlToPost(postId);
            // The same slot that owns the screen is the leading one for seen
            // tracking (and, for a post, owns the URL).
            handleLeadingPost(slotId);
        }, {
            root: scroller,
            threshold: [0.55, 0.7, 0.85]
        });

        for (const item of items) observer.observe(item);
        if (!activePostIdRef.current) {
            const firstId = items.find((item) => item.hasAttribute("data-post-id"))?.getAttribute("data-post-id");
            if (firstId) syncUrlToPost(firstId);
        }

        return () => observer.disconnect();
    }, [timelineVisible, syncPostUrls, seenOutbox, timelineItems, feedSlots, syncUrlToPost, handleLeadingPost]);

    /**
     * 3.4 R11: the floating top bar's real height (whatever it holds; 0 on desktop, where it is hidden) as
     * `--app-hud-top` for every card below it (app-shell-chrome.tsx). Until measured, the bar's usual height.
     */
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [hudTop, setHudTop] = useState<number | null>(null);
    useLayoutEffect(() => {
        const bar = rootRef.current?.querySelector<HTMLElement>("[data-discover-topbar]");
        if (!bar) return undefined;
        const measure = () => setHudTop(Math.ceil(bar.getBoundingClientRect().height));
        measure();
        if (typeof ResizeObserver === "undefined") return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(bar);
        return () => observer.disconnect();
    }, []);

    return (
        <div
            ref={rootRef}
            className="relative flex h-full min-h-0 flex-col [--app-hud-top:calc(3.25rem+env(safe-area-inset-top,0px))] lg:block lg:h-auto lg:space-y-8 lg:[--app-hud-top:0px]"
            style={hudTop !== null ? ({"--app-hud-top": `${hudTop}px`} as CSSProperties) : undefined}
        >
            <DiscoverTopBar
                segment={segment}
                onToggleCollectors={() => handleSegmentChange(segment === "collectors" ? "discover" : "collectors")}
            />

            {segment === "collectors" ? (
                <DesktopShortcuts showsCollectors onToggleCollectors={() => handleSegmentChange("discover")} className="mx-auto hidden w-full max-w-3xl items-center justify-between lg:flex" />
            ) : null}

            {/* The band takes its room under the floating bar, so the cards below it have no bar over them to keep clear of. */}
            {segment === "discover" && shareBand ? (
                <div data-discover-share-band="" className="shrink-0 bg-[#0b0d0c] pt-[var(--app-hud-top,0px)] xl:hidden">{shareBand}</div>
            ) : null}

            {/* The third column needs a wide screen: on a small laptop or a tablet on its side it would leave the feed a thin strip. */}
            {segment === "discover" ? (
                <div className={`${shareBand ? "[--app-hud-top:0px] " : ""}min-h-0 flex-1 lg:grid lg:w-full lg:grid-cols-[11.5rem_minmax(0,42rem)] lg:items-start lg:justify-center lg:gap-4 xl:grid-cols-[12rem_minmax(0,42rem)_20rem] xl:justify-between`}>
                    <DesktopShortcuts showsCollectors={false} onToggleCollectors={() => handleSegmentChange("collectors")} className="sticky top-6 hidden flex-col gap-1 lg:flex" />
                    <div className="h-full min-h-0 min-w-0">
                        {feedSlots.length ? (
                            <section
                                ref={timelineScrollerRef}
                                onWheel={handleTimelineWheel}
                                // Phones: the feed is the whole area between the top bar and the tab
                                // bar (iOS `feedViewportHeight`), one post per snap slot.
                                className="h-full min-h-0 snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black [scrollbar-width:none] lg:h-[90svh] lg:min-h-[42rem] lg:border lg:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
                            >
                                {/* Flush stacking: iOS uses VStack(spacing: 0) so one
                                    swipe always lands on exactly one post. */}
                                {renderSlots.map((slot, slotIndex) => [slotIndex === 3 && viewerUserId ? <SeasonPlace key="discover-season" at="discover" /> : null, slotIndex === 6 && viewerUserId ? <DiscoverNearbyCard key="discover-nearby" /> : null, slot.kind === "video" ? (
                                    // 3.4 R10: a lesson video among the posts, the videos feed's player. No slot id.
                                    <div key={`video-${slot.video.id}`} data-timeline-snap-item className="h-full min-h-0 snap-start snap-always">
                                        <DiscoverLessonVideoCard video={slot.video} soundOn={lessonVideoSoundOn} onSoundChange={setLessonVideoSoundOn} />
                                    </div>
                                ) : slot.kind === "arkMoment" ? (
                                    // Like the poll: no /p page and no slot id, so the feed's anchor and URL never land on it.
                                    <div key={`ark-moment-${slot.moment.id}`} data-timeline-snap-item className="h-full min-h-0 snap-start snap-always">
                                        <ArkMomentPost moment={slot.moment} words={arkMomentWords} locale={locale} onSeen={markArkMomentSeen} />
                                    </div>
                                ) : slot.kind === "poll" ? (
                                    // A poll has no /p page and no seen mark (the server counts its sessions); it has no
                                    // slot id either, so the feed's anchor never lands on it.
                                    <div key={`poll-${slot.poll.id}`} data-timeline-snap-item className="h-full min-h-0 snap-start snap-always">
                                        <FeedbackPollPost poll={slot.poll} locale={locale} onDismiss={() => setFeedbackPoll(null)} />
                                    </div>
                                ) : slot.kind === "debate" ? (
                                    // A debate has no /p page: no post id (so it never sets the URL), but it is a
                                    // slot like any post, and it is marked seen as one (`debate-<id>`).
                                    <div key={`debate-${slot.debate.id}`} data-timeline-snap-item data-slot-id={`debate-${slot.debate.id}`} className="h-full min-h-0 snap-start snap-always">
                                        <DebatePost debate={slot.debate} words={debateWords as CompanionWords} signedIn={Boolean(viewerUserId)} pinned={slot.pinned} locale={locale} />
                                    </div>
                                ) : (
                                    <div
                                        key={slot.item.id}
                                        data-timeline-snap-item
                                        data-post-id={slot.item.id}
                                        data-slot-id={slot.item.id}
                                        className="h-full min-h-0 snap-start snap-always"
                                    >
                                        <DiscoverTimelineCard item={slot.item} locale={locale} viewerUserId={viewerUserId} />
                                    </div>
                                )])}
                                {isLoadingTimeline ? <TimelineLoadingSnap /> : null}
                                {hasMoreTimeline ? (
                                    <div ref={timelineSentinelRef} aria-hidden="true" className="h-px" />
                                ) : null}
                            </section>
                        ) : (
                            <div className="px-4 py-6 lg:p-0">
                                <AppEmpty
                                    icon="home"
                                    title={shellWords.timelineQuiet}
                                    detail={shellWords.timelineQuietDetail}
                                    action={<AppPrimaryLink href="/app/capture" icon="camera" className="hidden md:inline-flex">{shellWords.scanAnimal}</AppPrimaryLink>}
                                />
                            </div>
                        )}
                    </div>
                    {sharePanel ? (
                        <div className="hidden h-[90svh] min-h-[42rem] flex-col gap-3 xl:flex">
                            {sharePanel}
                            <FeaturedPanel items={featuredItems} fill />
                        </div>
                    ) : (
                        <FeaturedPanel items={featuredItems} />
                    )}
                </div>
            ) : <SeasonLeaderboards collectorsWord={shellWords.exploreCollectors} collectors={collectorItems.length ? (
                // iOS keeps the last collector row and pagination spinner above
                // the floating tab bar (padding.bottom 124) — same here.
                <section className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--app-tabbar-h,0px)+2rem)] pt-[calc(var(--app-hud-top,0px)+0.5rem)] [scrollbar-width:none] lg:mx-auto lg:h-auto lg:max-w-3xl lg:overflow-visible lg:px-0 lg:pb-0 lg:pt-0 [&::-webkit-scrollbar]:hidden">
                    {collectorItems.map((collector) => <CollectorCard key={collector.userId} collector={collector} arkWords={debateWords?.ark ?? ARK_COPY} />)}
                    {isLoadingCollectors ? (
                        <CollectorLoadingSkeleton />
                    ) : null}
                    {hasMoreCollectors ? <ListEnd onNear={loadNextCollectorPage} /> : null}
                </section>
            ) : (
                <div className="px-4 pb-6 pt-[calc(var(--app-hud-top,0px)+1.5rem)] lg:p-0">
                    <AppEmpty icon="collection" title={shellWords.noCollectors} detail={shellWords.noCollectorsDetail} />
                </div>
            )} />}
        </div>
    );
}
