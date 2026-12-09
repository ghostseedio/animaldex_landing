"use client";

import {useCallback, useEffect, useId, useRef, useState} from "react";
import {useRouter} from "next/navigation";
import {useAppProfileId, useAppShellChrome, useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import PageCloseButton from "@/app/[locale]/(authenticated)/app/_components/page-close-button";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {MissionRow, NextCard, type MissionWords} from "@/components/missions/mission-parts";
import MissionsSkeleton from "@/components/missions/missions-skeleton";
import {useMissionsBoard} from "@/components/missions/use-missions-board";
import {showAppToast} from "@/lib/app-toast";
import {decodeArkCaptureLives} from "@/lib/ark-capture-lives";
import {trackEvent} from "@/lib/analytics";
import {
    MILESTONES_OPEN_KEY,
    arkHrefFor,
    doneCount,
    milestonesOrdered,
    missionGo,
    nextMission,
    resetsInText,
    weeklyCreditEach,
    type MissionItem,
    type MissionsBoard
} from "@/lib/missions-v2";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * The Missions screen (C34-MISSIONS, CLIENT-SPEC 2): the title, ONE card with the next mission, Today, This week and a folded
 * Milestones list, one scroll. Everything comes from one `missions_v2` read that never holds the page: the person's last board
 * from this device shows at once, skeleton rows only when there is none. Go leads to the web's own screens (Capture, the card
 * with its lesson, Training or Trial in the chat, the Ark, the alive tag, the level sheet, the invite link).
 */

/** Re-draws the reset lines once a minute. */
function useNow(stepMs = 60_000): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), stepMs);
        return () => window.clearInterval(timer);
    }, [stepMs]);
    return now;
}

function SectionHeader({title, resets, caption}: {title: string; resets: string | null; caption?: string | null}) {
    return (
        <div>
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[17px] font-semibold leading-6 text-white">{title}</h2>
                {resets ? <p className="shrink-0 text-[13px] leading-[18px] text-white/50" data-testid="mission-resets">{resets}</p> : null}
            </div>
            {caption ? <p className="mt-1 text-[13px] leading-[18px] text-white/50">{caption}</p> : null}
        </div>
    );
}

function MissionList({items, words, onGo, testId}: {items: MissionItem[]; words: MissionWords; onGo: (item: MissionItem) => void; testId: string}) {
    return (
        <ul className="flex flex-col gap-3" data-testid={testId}>
            {items.map((item) => <li key={item.slug}><MissionRow item={item} words={words} onGo={onGo} /></li>)}
        </ul>
    );
}

function Milestones({items, words, onGo}: {items: MissionItem[]; words: MissionWords; onGo: (item: MissionItem) => void}) {
    // Folded by default; the choice is kept for this device (this part only mounts once the board is on screen, so storage is read here).
    const [open, setOpen] = useState(() => {
        try {
            return window.localStorage.getItem(MILESTONES_OPEN_KEY) === "1";
        } catch {
            return false;
        }
    });
    const listId = useId();
    const toggle = useCallback(() => {
        setOpen((value) => {
            const next = !value;
            try {
                window.localStorage.setItem(MILESTONES_OPEN_KEY, next ? "1" : "0");
            } catch {
                // Kept for this visit only.
            }
            return next;
        });
    }, []);
    const count = fillPluralWords(words.missions.ofCount, {n: doneCount(items), total: items.length}, words.locale);
    return (
        <section data-testid="missions-milestones" data-open={open ? "1" : "0"}>
            <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-controls={listId}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white/[0.06] px-4 py-3 text-left transition-colors duration-200 hover:bg-white/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none"
                data-testid="missions-milestones-toggle"
            >
                <span className="min-w-0 flex-1 text-[17px] font-semibold leading-6 text-white">{words.missions.milestones}</span>
                <span className="shrink-0 text-[13px] tabular-nums text-white/50">{count}</span>
                <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-white/50 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7.5 4.5 5.5 5.5-5.5 5.5" /></svg>
            </button>
            <div id={listId} hidden={!open} className="mt-3">
                {open ? <MissionList items={milestonesOrdered(items)} words={words} onGo={onGo} testId="missions-milestone-rows" /> : null}
            </div>
        </section>
    );
}

/** The Ark's animal for a card, asked once; the Ark itself when that is not known in time. */
async function arkLinkFor(captureId: string, prefix: string): Promise<string> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1_500);
    try {
        const response = await fetch(`/api/app/ark/lives?captures=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store", signal: controller.signal});
        if (!response.ok) return arkHrefFor(null, prefix);
        const body = await response.json() as {lives?: unknown};
        const lives = body.lives && typeof body.lives === "object" ? Object.values(body.lives as Record<string, unknown>) : [];
        const life = decodeArkCaptureLives(lives, [captureId])[captureId.toLowerCase()];
        return arkHrefFor(life?.animalId ?? null, prefix);
    } catch {
        return arkHrefFor(null, prefix);
    } finally {
        window.clearTimeout(timer);
    }
}

export default function MissionsBoardView({title}: {title?: string}) {
    const router = useRouter();
    const chrome = useAppShellChrome();
    const phase2 = useArkPhase2Words();
    const locale = useAppLocale();
    const userId = useAppProfileId();
    const prefix = locale === "id" ? "/id" : "";
    const words: MissionWords = {missions: phase2.missions, levels: phase2.levels, locale};
    const {board, status, refresh} = useMissionsBoard(userId, {
        xp: (xp) => fillPluralWords(phase2.levels.toastXp, {xp}, locale),
        credits: (credits) => fillPluralWords(phase2.missions.credits, {n: credits}, locale),
        complete: phase2.missions.complete
    });
    const now = useNow();

    // The person's own link, fetched ahead while an invite mission is open so the share sheet opens on the tap itself.
    const inviteUrl = useRef<string | null>(null);
    const hasInvite = board ? [board.next, ...board.today, ...board.week, ...board.milestones].some((item) => item && !item.done && item.action?.kind === "invite") : false;
    useEffect(() => {
        if (!hasInvite || inviteUrl.current) return;
        void fetch("/api/app/referral-link", {credentials: "same-origin", cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {ok?: boolean; url?: string} | null) => {
                if (body?.ok && body.url) inviteUrl.current = body.url;
            })
            .catch(() => undefined);
    }, [hasInvite]);

    const invite = useCallback(async () => {
        let url = inviteUrl.current;
        if (!url) {
            try {
                const response = await fetch("/api/app/referral-link", {credentials: "same-origin", cache: "no-store"});
                const body = response.ok ? await response.json() as {ok?: boolean; url?: string} : null;
                url = body?.ok && body.url ? body.url : null;
            } catch {
                url = null;
            }
            if (url) inviteUrl.current = url;
        }
        if (!url) return;
        try {
            if (typeof navigator.share === "function") {
                await navigator.share({url});
                return;
            }
        } catch (error) {
            // The person closed the share sheet: nothing more to do.
            if (error instanceof DOMException && error.name === "AbortError") return;
        }
        try {
            await navigator.clipboard.writeText(url);
            showAppToast({text: phase2.moments.copied});
        } catch {
            window.prompt(phase2.moments.share, url);
        }
    }, [phase2.moments.copied, phase2.moments.share]);

    const onGo = useCallback((item: MissionItem) => {
        trackEvent("mission_go", {slug: item.slug, kind: item.action?.rawKind ?? "none"});
        const target = missionGo(item.action, prefix);
        if (target.type === "href") router.push(target.href);
        else if (target.type === "invite") void invite();
        else void arkLinkFor(target.captureId, prefix).then((href) => router.push(href));
    }, [invite, prefix, router]);

    const next = board ? nextMission(board) : null;
    const dayResets = board ? resetsInText(board.dayResetsAt, now, locale) : null;
    const weekResets = board ? resetsInText(board.weekResetsAt, now, locale) : null;

    return (
        <div className="mx-auto w-full max-w-xl" data-testid="missions-board" data-status={board ? "ready" : status}>
            <div className="-ml-2 mb-2">
                <PageCloseButton />
            </div>
            <h1 className="font-display text-[28px] font-bold leading-8 tracking-tight text-white">{title ?? chrome.words.missions}</h1>

            <div className="mt-6">
                {board ? <Loaded board={board} words={words} next={next} dayResets={dayResets} weekResets={weekResets} onGo={onGo} /> : status === "error" ? (
                    <div className="rounded-2xl bg-white/[0.06] p-5 text-center" role="status" data-testid="missions-error">
                        <p className="text-[15px] leading-5 text-white/70">{phase2.missions.loadFailed}</p>
                        <button type="button" onClick={refresh} className="mt-3 inline-flex min-h-11 items-center rounded-full bg-white/[0.12] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-white/[0.18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300" data-testid="missions-retry">
                            {chrome.words.tryAgain}
                        </button>
                    </div>
                ) : <MissionsSkeleton />}
            </div>
        </div>
    );
}

function Loaded({board, words, next, dayResets, weekResets, onGo}: {
    board: MissionsBoard;
    words: MissionWords;
    next: MissionItem | null;
    dayResets: string | null;
    weekResets: string | null;
    onGo: (item: MissionItem) => void;
}) {
    const {missions, locale} = words;
    return (
        <div className="space-y-8">
            <section>
                {next ? <p className="mb-2 text-[13px] font-semibold leading-[18px] text-white/60">{missions.yourNext}</p> : null}
                <NextCard item={next} words={words} onGo={onGo} />
            </section>

            {board.today.length ? (
                <section className="space-y-3" data-testid="missions-today">
                    <SectionHeader title={missions.today} resets={dayResets ? fillPluralWords(missions.resetsIn, {time: dayResets}, locale) : null} />
                    <MissionList items={board.today} words={words} onGo={onGo} testId="missions-today-rows" />
                </section>
            ) : null}

            {board.week.length ? (
                <section className="space-y-3" data-testid="missions-week">
                    <SectionHeader
                        title={missions.thisWeek}
                        resets={weekResets ? fillPluralWords(missions.resetsIn, {time: weekResets}, locale) : null}
                        caption={board.weekCredits.max > 0 ? fillPluralWords(missions.creditsEach, {each: weeklyCreditEach(board), max: board.weekCredits.max}, locale) : null}
                    />
                    <MissionList items={board.week} words={words} onGo={onGo} testId="missions-week-rows" />
                </section>
            ) : null}

            {board.milestones.length ? <Milestones items={board.milestones} words={words} onGo={onGo} /> : null}

            <p className="text-center text-[13px] leading-[18px] text-white/50" data-testid="missions-footer">{missions.footer}</p>
        </div>
    );
}
