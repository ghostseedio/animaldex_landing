"use client";

/** DEV ONLY (see page.tsx): the season's own questions are answered here from the samples, so its real store and reader are at work. */

import {useEffect, useRef, useState, type ReactNode} from "react";
import {AppCreditsProvider} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import AppShell from "@/app/[locale]/(authenticated)/app/_components/app-shell";
import {WebStoreAvailabilityProvider} from "@/app/[locale]/(authenticated)/app/_components/web-store-availability";
import SeasonScreen from "@/components/season/season-screen";
import {storyResult, winnerResult, type SeasonResult} from "@/components/season/season-share";
import type {AppShellWords} from "@/lib/app-shell-words";
import type {CompanionWords} from "@/lib/companion-bond";
import {readSeason, readSeasonStory} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";
import {SeasonFeed, SeasonLevel, SeasonLines, SeasonReveal, SeasonShared} from "./gallery-parts";
import beforeNobody from "./samples/before-nobody.json";
import beforeTaught from "./samples/before-taught.json";
import before from "./samples/before.json";
import cardCrown from "./samples/card-crown.json";
import cardIn from "./samples/card-in.json";
import cardNext from "./samples/card-next.json";
import cardOut from "./samples/card-out.json";
import choice from "./samples/choice.json";
import final from "./samples/final.json";
import out from "./samples/out.json";
import overMine from "./samples/over-mine.json";
import over from "./samples/over.json";
import runningMany from "./samples/running-many.json";
import runningNone from "./samples/running-none.json";
import runningOne from "./samples/running-one.json";
import running from "./samples/running.json";
import starting from "./samples/starting.json";
import storyCrown from "./samples/story-crown.json";
import storyIn from "./samples/story-in.json";
import storyOther from "./samples/story-other.json";
import storyOut from "./samples/story-out.json";

type Sample = Record<string, unknown>;
const PAGES: Record<string, Sample> = {
    before, "before-taught": beforeTaught, "before-nobody": beforeNobody, starting, running, "running-one": runningOne, "running-many": runningMany,
    "running-none": runningNone, out, final, choice, over, "over-mine": overMine
};
/** A card, and the season as it is at that time. */
const CARDS: Record<string, {card: Sample; page: Sample}> = {
    next: {card: cardNext, page: before}, in: {card: cardIn, page: running}, out: {card: cardOut, page: out}, crown: {card: cardCrown, page: over}
};
const SHARED: Record<string, () => SeasonResult | null> = {
    out: () => told(storyOut), in: () => told(storyIn),
    crown: () => {
        const season = readSeason(over);
        return season && winnerResult(season);
    }
};
const told = (sample: unknown) => {
    const story = readSeasonStory(sample);
    return story && storyResult(story);
};

/** Every animal that a sample shows somewhere. */
function animals(value: unknown): Sample[] {
    if (Array.isArray(value)) return value.flatMap(animals);
    if (!value || typeof value !== "object") return [];
    const one = value as Sample;
    return [...(typeof one.n === "number" && typeof one.kind === "string" ? [one] : []), ...Object.values(one).flatMap(animals)];
}

/** Their own have a story of their own; everybody else shares one. */
function storyOf(page: Sample, n: number): Sample | null {
    const animal = animals(page).find((one) => one.n === n);
    if (!animal) return null;
    if (n !== storyIn.n) return {...storyOther, ...animal};
    return animal.place === 1 ? storyCrown : typeof animal.place === "number" ? storyOut : storyIn;
}

const json = (body: unknown) => new Response(JSON.stringify(body), {status: 200, headers: {"Content-Type": "application/json"}});

function answerFromSamples(look: string, query: URLSearchParams, words: SeasonWords) {
    const real = window.fetch.bind(window);
    // As if the answer came just now: the samples' times stay what they are, seen from the time they were made at.
    const card = CARDS[query.get("card") ?? (look === "reveal" ? "next" : "in")] ?? CARDS.in, page = PAGES[look] ?? card.page;
    let quiet = false, chosen: unknown = (page.choice as Sample | undefined)?.chosen;
    window.fetch = async (input, init) => {
        const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin);
        const sent = typeof init?.body === "string" ? JSON.parse(init.body) as Sample : {};
        switch (url.pathname) {
            case "/api/feature-flags": return json({flags: {season: true}});
            case "/api/season": return json({season: {...page, quiet, ...(page.choice ? {choice: {...page.choice as Sample, chosen}} : {})}, words});
            case "/api/season/entry": return json({story: storyOf(page, Number(url.searchParams.get("n")))});
            case "/api/season/card": return json({card: card.card});
            case "/api/season/quiet": quiet = sent.quiet === true; return json({ok: true, quiet});
            case "/api/season/choose": chosen = sent.choice; return json({ok: true, chosen});
        }
        // Everything else the frame would ask: nobody is there to answer.
        return url.origin === window.location.origin && url.pathname.startsWith("/api/") ? json({}) : real(input, init);
    };
}

const LOOKS = [
    ...Object.keys(PAGES).map((look) => `look=${look}`),
    "look=out&open=417", "look=running&open=417", "look=over-mine&open=417", "look=final&open=734",
    ...Object.keys(CARDS).map((card) => `look=places&card=${card}`),
    "look=reveal", "look=level", "look=discover", ...Object.keys(SHARED).map((of) => `look=share&of=${of}`)
];

export default function SeasonGallery({language, words, shellWords, companionWords}: {
    language: string;
    words: SeasonWords;
    shellWords: AppShellWords;
    companionWords: CompanionWords;
}) {
    const [query, setQuery] = useState<URLSearchParams | null>(null);
    const isSet = useRef(false);
    useEffect(() => {
        // (Development runs this twice, and the address changes below.)
        if (isSet.current) return;
        isSet.current = true;
        const asked = new URLSearchParams(window.location.search), look = asked.get("look");
        if (look) {
            answerFromSamples(look, asked, words);
            // The page reads which story to open from its own address.
            const open = asked.get("open");
            if (open) window.history.replaceState(window.history.state, "", `${window.location.pathname}?animal=${open}`);
        }
        setQuery(asked);
    }, [words]);
    if (!query) return null;

    const look = query.get("look") ?? "";
    if (!look) {
        return (
            <ul className="mx-auto grid max-w-xl gap-2 p-6 text-white">
                {LOOKS.map((address) => <li key={address}><a className="underline" href={`?${address}`}>{address}</a></li>)}
            </ul>
        );
    }
    const parts: Record<string, () => ReactNode> = {
        places: () => <SeasonLines language={language} />,
        reveal: () => <SeasonReveal language={language} />,
        level: () => <SeasonLevel />,
        discover: () => <SeasonFeed />,
        share: () => <SeasonShared result={(SHARED[query.get("of") ?? ""] ?? SHARED.out)()} words={words} language={language} />
    };
    const page = parts[look]?.() ?? <SeasonScreen raw={PAGES[look] ?? running} words={words} language={language} />;
    return (
        <div className="fixed inset-0 z-[90] overflow-y-auto bg-black" data-testid="season-gallery">
            <AppCreditsProvider initialBalance={12}>
                <WebStoreAvailabilityProvider availability={{purchase_25: false, purchase_100: false, pro_upgrade: false, pro_annual: false}}>
                    <AppShell profile={{displayName: "Lena", username: "lena", avatarUrl: null}} isAuthenticated unreadCount={0} unreadMessageCount={0} words={shellWords} companionWords={companionWords}>
                        {page}
                    </AppShell>
                </WebStoreAvailabilityProvider>
            </AppCreditsProvider>
        </div>
    );
}
