"use client";

import {useLayoutEffect, useState} from "react";
import {useSearchParams} from "next/navigation";
import AppToastHost from "@/components/app-toast-host";
import MissionsBoardView from "@/components/missions/missions-board";
import {AppShellChromeContext} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {APP_SHELL_WORDS_EN} from "@/lib/app-shell-words";
import {phase2WordsOf} from "@/lib/ark-phase2-words";
import type {CompanionWords} from "@/lib/companion-bond";

const CARD = "00000000-0000-4000-8000-0000000000e1";
const HOUR = 3_600_000;

const row = (slug: string, title: string, detail: string, extra: Record<string, unknown>) => ({
    slug, title, detail, period: "daily", progress: 0, target: 1, done: false, reward_xp: 10, reward_credits: 0, sort: 1, action: {kind: "capture", capture_id: null}, ...extra
});

/** The server's own words (the c34-missions strings), a board in the middle of a day. */
function board(scenario: string) {
    const doneAll = scenario === "alldone";
    const open = (item: Record<string, unknown>) => (doneAll ? {...item, done: true, progress: item.target, action: null} : item);
    const today = [
        open(row("daily_catch", "Catch an animal", "Take a photo of any animal today. Its card gets the XP.", {action: {kind: "capture", capture_id: null}})),
        open(row("daily_lesson", "Read an animal's lesson", "Open one of your cards and read what it teaches.", {action: {kind: "lesson", capture_id: CARD}, reward_xp: 5})),
        row("daily_training", "Pass a Training", "Answer a short Training about one of your animals.", {action: null, done: true, progress: 1, reward_xp: 15})
    ];
    const week = [
        open(row("weekly_trial", "Do a Trial and say how it went", "Try an animal's Trial in real life, then tell it how it went.", {period: "weekly", reward_xp: 40, reward_credits: 2, action: {kind: "chat", capture_id: CARD}})),
        open(row("weekly_ark_alive", "Keep an animal alive in the Ark 7 days", "Look after one of your animals in the Ark every day this week.", {period: "weekly", reward_xp: 30, reward_credits: 2, target: 7, progress: 4, action: {kind: "ark_tag", capture_id: CARD}})),
        open(row("weekly_release_revive", "Release one to the wild or revive one", "Set a zoo animal free, or bring one of yours back to life.", {period: "weekly", reward_xp: 25, reward_credits: 2, action: {kind: "ark_tag", capture_id: CARD}}))
    ];
    const milestones = [
        open(row("capture_any_10", "Catch 10 wild animals", "Ten wild animals in your collection.", {period: "once", reward_xp: 50, target: 10, progress: 10, done: true, action: null})),
        open(row("unique_species_25", "Catch 25 different wild species", "Twenty-five different kinds of wild animal.", {period: "once", reward_xp: 100, target: 25, progress: 9, action: {kind: "capture", capture_id: null}})),
        open(row("animal_level_10", "Get a card to level 10", "Read its lesson, pass its Training and do its Trials.", {period: "once", reward_xp: 100, action: {kind: "card", capture_id: CARD}})),
        open(row("capture_s_tier_legendary", "Catch a Legendary animal", "Find a wild animal marked Legendary.", {period: "once", reward_xp: 150, action: {kind: "capture", capture_id: null}})),
        open(row("refer_friend_1", "Invite a friend", "You get Credits when they catch their first animal.", {period: "once", reward_xp: 0, reward_credits: 8, action: {kind: "invite", capture_id: null}}))
    ];
    const firstOpen = doneAll ? null : today[0];
    return {
        tz: "Asia/Jakarta",
        day_resets_at: new Date(Date.now() + 5 * HOUR + 12 * 60_000).toISOString(),
        week_resets_at: new Date(Date.now() + 2.6 * 24 * HOUR).toISOString(),
        week_credits: {earned: 2, max: 6},
        next: firstOpen,
        today,
        week,
        milestones,
        awarded: scenario === "board" ? [{slug: "daily_training", title: "Pass a Training", xp: 15, credits: 0, capture_id: CARD, animal_name: "Luna"}] : []
    };
}

export default function MissionsPreview({locale, companionWords}: {locale: string; companionWords: CompanionWords}) {
    const ark = companionWords.ark;
    const scenario = useSearchParams()?.get("s") ?? "board";
    const [ready, setReady] = useState(false);
    // The page's own answers to the two calls the board makes: no session, no network.
    useLayoutEffect(() => {
        try {
            window.localStorage.removeItem("animaldex.missions.v2.dev-user");
            if (scenario === "cached") {
                const {awarded: _awarded, ...cached} = board("alldone");
                void _awarded;
                const stale = {...cached, next: board("board").next, today: board("board").today, week: board("board").week};
                window.localStorage.setItem("animaldex.missions.v2.dev-user", JSON.stringify({v: 1, board: {...stale, awarded: []}}));
            }
        } catch {
            // No storage in this window.
        }
        const original = window.fetch;
        window.fetch = async (input, init) => {
            const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
            if (url.includes("/api/app/missions")) {
                if (scenario === "skeleton") return new Promise<Response>(() => undefined);
                if (scenario === "cached") await new Promise((resolve) => window.setTimeout(resolve, 4000));
                if (scenario === "error") return new Response(JSON.stringify({ok: false}), {status: 502, headers: {"Content-Type": "application/json"}});
                return new Response(JSON.stringify({ok: true, userId: "dev-user", board: board(scenario === "cached" ? "board" : scenario)}), {headers: {"Content-Type": "application/json"}});
            }
            if (url.includes("/api/app/referral-link")) return new Response(JSON.stringify({ok: true, url: "https://animaldex.app/u/luna?ref=AB12CD"}), {headers: {"Content-Type": "application/json"}});
            return original(input, init);
        };
        setReady(true);
        return () => {
            window.fetch = original;
        };
    }, [scenario]);
    return (
        <AppShellChromeContext.Provider value={{isAuthenticated: true, unreadCount: 0, unreadMessageCount: 0, words: APP_SHELL_WORDS_EN, setBottomNavHidden: () => undefined, lifeWords: ark.lives, phase2Words: phase2WordsOf(ark), profileId: "dev-user"}}>
            <main className="mx-auto min-h-screen max-w-[640px] bg-[#0b0b0b] px-4 pb-12 pt-4 sm:px-6" data-lang={locale} data-scenario={scenario}>
                {ready ? <MissionsBoardView /> : null}
                <AppToastHost />
            </main>
        </AppShellChromeContext.Provider>
    );
}
