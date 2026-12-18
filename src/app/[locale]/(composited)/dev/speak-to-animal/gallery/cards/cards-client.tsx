"use client";

import {useEffect, useMemo} from "react";
import {AskReplyBubbles, AskUserBubble} from "@/components/ask-animaldex/ask-messenger";
import {AnimalChatBlockContext, type AnimalChatBlockContextValue} from "@/components/ask-animaldex/animal-chat-blocks";
import ArkMessageCards from "@/components/ask-animaldex/ark-message-cards";
import ArkCircleBand from "@/components/ark/ark-circle-band";
import {ArkReturnStack} from "@/components/ark/ark-return-stack";
import BondNeeds from "@/components/companions/bond-needs";
import {decodeArkCard, threadArkCards} from "@/lib/ark-cards/decode";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import type {ArkCard, ArkCircleCard, ArkNeedsCard, ArkReturnStackCard} from "@/lib/ark-cards/types";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import orderSent from "@/lib/ark-cards/__fixtures__/order_sent.json";
import orderOnIt from "@/lib/ark-cards/__fixtures__/order_on_it.json";
import orderWaiting from "@/lib/ark-cards/__fixtures__/order_waiting_engine.json";
import orderDone from "@/lib/ark-cards/__fixtures__/order_done_replay_ready.json";
import orderNoReplay from "@/lib/ark-cards/__fixtures__/order_done_no_replay.json";
import orderPartly from "@/lib/ark-cards/__fixtures__/order_partly_dizzy.json";
import orderPending from "@/lib/ark-cards/__fixtures__/order_interrupted_replay_pending.json";
import orderOwnWay from "@/lib/ark-cards/__fixtures__/order_own_way.json";
import orderExpired from "@/lib/ark-cards/__fixtures__/order_replay_expired.json";
import refusedDangerous from "@/lib/ark-cards/__fixtures__/order_refused_dangerous.json";
import refusedCannot from "@/lib/ark-cards/__fixtures__/order_refused_cannot.json";
import refusedTrust from "@/lib/ark-cards/__fixtures__/order_refused_not_believing.json";
import circleFull from "@/lib/ark-cards/__fixtures__/circle_full.json";
import circleEmpty from "@/lib/ark-cards/__fixtures__/circle_empty.json";
import circleLink from "@/lib/ark-cards/__fixtures__/circle_link.json";
import needsFull from "@/lib/ark-cards/__fixtures__/needs_full.json";
import needsNoTrust from "@/lib/ark-cards/__fixtures__/needs_no_trust.json";
import stack from "@/lib/ark-cards/__fixtures__/return_stack.json";
import friend from "@/lib/ark-cards/__fixtures__/friend.json";
import legend from "@/lib/ark-cards/__fixtures__/legend.json";
import recap from "@/lib/ark-cards/__fixtures__/recap.json";
import warningLive from "@/lib/ark-cards/__fixtures__/warning_live.json";
import warningPassed from "@/lib/ark-cards/__fixtures__/warning_passed.json";

/**
 * The fixture cards stand in for the server; the chat's animal is Luna, a plains zebra, as the fixtures say. The clock is
 * pinned two minutes after the order started (and 11 minutes for "Still on it"), so the relative times never drift.
 */

const NOW = Date.parse("2026-12-18T09:40:14Z");
const ZEBRA_FACE = getSpeciesImageRoute("plains-zebra");

type Page = {key: string; title: string; question: string | null; words: string | null; cards?: unknown[]; now?: number; net?: "offline" | "error"};

const PAGES: Page[] = [
    {key: "order-sent", title: "Order sent", question: "go drink at the river", words: "Sure. I'm thirsty anyway.", cards: [orderSent]},
    {key: "order-on-it", title: "On it", question: "go drink at the river", words: "Sure. I'm thirsty anyway.", cards: [orderOnIt]},
    {key: "order-waiting", title: "Waiting for the Ark's next turn", question: "go say hello to the crow", words: "Okay, I'll go and find it.", cards: [orderWaiting]},
    {key: "order-still-on-it", title: "Still on it (11 min)", question: "go drink at the river", words: "Sure. I'm thirsty anyway.", cards: [orderOnIt], now: Date.parse("2026-12-18T09:49:30Z")},
    {key: "order-done", title: "Done, replay ready", question: "go drink at the river", words: "Sure. I'm thirsty anyway.", cards: [orderDone]},
    {key: "order-partly", title: "Partly done, hint", question: "spin 10 times", words: "Whoa… twice was enough. My head's spinning.", cards: [orderPartly]},
    {key: "order-interrupted", title: "Interrupted, replay coming", question: "go drink at the river", words: "Something came close, so I stopped.", cards: [orderPending]},
    {key: "order-own-way", title: "Own way", question: "come here", words: "I'll come, but my way.", cards: [orderOwnWay]},
    {key: "order-refused", title: "Refusals (dangerous, can't, not believing)", question: "go fight that bear", words: "No. He's three times my size.", cards: [refusedDangerous, refusedCannot, refusedTrust]},
    {key: "order-expired", title: "Replay no longer kept", question: "go drink at the river", words: "I went to the water.", cards: [orderExpired]},
    {key: "order-no-replay", title: "No replay for this one", question: "go say hello to the crow", words: "I went over and said hello.", cards: [orderNoReplay]},
    {key: "order-offline", title: "Offline", question: "go drink at the river", words: "Sure.", cards: [orderOnIt], net: "offline"},
    {key: "order-error", title: "Couldn't reach the Ark", question: "go drink at the river", words: "Sure.", cards: [orderOnIt], net: "error"},
    {key: "circle-link", title: "Circle link in the chat", question: "who's your best friend?", words: "Crow. We got away from the same hunter.", cards: [circleLink]},
    {key: "friend", title: "A friend made", question: null, words: null, cards: [friend]},
    {key: "recap", title: "Recap", question: null, words: null, cards: [recap]},
    {key: "legend", title: "Legend", question: null, words: null, cards: [legend]},
    {key: "warning-live", title: "Warning, live", question: null, words: null, cards: [warningLive]},
    {key: "warning-passed", title: "Warning, passed", question: null, words: null, cards: [warningPassed]},
    {key: "circle", title: "Circle band on the Bond screen (collapsed, then all)", question: null, words: null},
    {key: "circle-empty", title: "Circle, no friends yet", question: null, words: null},
    {key: "circle-states", title: "Circle: loading, error, saved copy", question: null, words: null},
    {key: "needs", title: "Needs strip and sheet (with trust)", question: null, words: null},
    {key: "needs-no-trust", title: "Needs strip (no warning given yet)", question: null, words: null},
    {key: "stack", title: "Return stack: first card and last card", question: null, words: null}
];

const BASE: AnimalChatBlockContextValue = {
    speciesProfileId: null,
    animalName: "Luna",
    locale: "en",
    cardWords: ARK_CARD_WORDS_EN,
    // The fixtures stand in for the server: no reads, no sends, every switch on, the clock pinned.
    readOrder: null,
    sendFromCard: () => undefined,
    openCircle: () => undefined,
    focusComposer: () => undefined,
    cardFlags: {cards: true, replays: true, circle: true},
    cardNow: NOW
};

function Exchange({page}: {page: Page}) {
    const cards: ArkCard[] = useMemo(() => threadArkCards(page.cards ?? []), [page.cards]);
    return (
        <div className="flex flex-col gap-3.5" data-testid={`cards-${page.key}`}>
            {page.question ? <AskUserBubble text={page.question} label="You said" /> : null}
            {page.words ? (
                <AskReplyBubbles
                    plain
                    text={page.words}
                    isLive={false}
                    avatarUrl={ZEBRA_FACE}
                    speakerName="Luna"
                    photoUrl={null}
                    photoAlt=""
                    after={cards.length ? <ArkMessageCards cards={cards} /> : null}
                />
            ) : cards.length ? <ArkMessageCards cards={cards} /> : null}
        </div>
    );
}

const CIRCLE = decodeArkCard(circleFull) as ArkCircleCard;
const CIRCLE_EMPTY = decodeArkCard(circleEmpty) as ArkCircleCard;
const NEEDS = decodeArkCard(needsFull) as ArkNeedsCard;
const NEEDS_NO_TRUST = decodeArkCard(needsNoTrust) as ArkNeedsCard;
const STACK = decodeArkCard(stack) as ArkReturnStackCard;
const noop = () => undefined;

/** The Bond screen's own shell: the band stack the Circle sits in. */
function BondShell({children}: {children: React.ReactNode}) {
    return <div className="flex flex-col border-y border-white/[0.08]">{children}</div>;
}

function Body({page}: {page: Page}) {
    switch (page.key) {
        case "circle":
            return (
                <div className="flex flex-col gap-6">
                    <BondShell><ArkCircleBand card={CIRCLE} load="ok" saved={false} available animalName="Luna" expanded={false} onToggle={noop} onRetry={noop} locale="en" /></BondShell>
                    <BondShell><ArkCircleBand card={CIRCLE} load="ok" saved={false} available animalName="Luna" expanded onToggle={noop} onRetry={noop} locale="en" onTalk={noop} /></BondShell>
                </div>
            );
        case "circle-empty":
            return <BondShell><ArkCircleBand card={CIRCLE_EMPTY} load="ok" saved={false} available animalName="Luna" expanded={false} onToggle={noop} onRetry={noop} locale="en" /></BondShell>;
        case "circle-states":
            return (
                <div className="flex flex-col gap-6">
                    <BondShell><ArkCircleBand card={null} load="loading" saved={false} available animalName="Luna" expanded onToggle={noop} onRetry={noop} /></BondShell>
                    <BondShell><ArkCircleBand card={null} load="error" saved={false} available animalName="Luna" expanded onToggle={noop} onRetry={noop} /></BondShell>
                    <BondShell><ArkCircleBand card={CIRCLE} load="ok" saved available animalName="Luna" expanded={false} onToggle={noop} onRetry={noop} locale="en" /></BondShell>
                </div>
            );
        case "needs":
            return <BondNeeds card={NEEDS} locale="en" now={NOW} defaultOpen onTalk={noop} />;
        case "needs-no-trust":
            return <BondNeeds card={NEEDS_NO_TRUST} locale="en" now={NOW} />;
        case "stack":
            return (
                <div className="flex flex-col gap-6">
                    <ArkReturnStack card={STACK} name="Luna" locale="en" now={NOW} onSeen={noop} onClose={noop} onTalk={noop} />
                    <ArkReturnStack card={STACK} name="Luna" locale="en" now={NOW} startAt={STACK.items.length} onSeen={noop} onClose={noop} onTalk={noop} />
                </div>
            );
        default:
            return <Exchange page={page} />;
    }
}

/** `page` is the `?page=` value: one page, or (none or unknown) every page side by side. */
export default function CardsGalleryClient({page: wanted, width}: {page: string | null; width: string | null}) {
    const page = PAGES.find((entry) => entry.key === wanted) ?? null;
    useEffect(() => {
        const theme = new URLSearchParams(window.location.search).get("theme");
        if (theme) document.documentElement.setAttribute("data-theme", theme);
        // Offline and error pages say what the card does without a network: the states are driven by the page, not the browser.
    }, []);
    const columnWidth = Math.max(320, Math.min(900, Number.parseInt(width ?? "", 10) || 390));

    const context = (entry: Page): AnimalChatBlockContextValue => ({...BASE, cardNow: entry.now ?? NOW, ...(entry.net ? {cardNet: entry.net} : {})});
    const draw = (entry: Page) => (
        <AnimalChatBlockContext.Provider value={context(entry)}>
            <Body page={entry} />
        </AnimalChatBlockContext.Provider>
    );

    return page ? (
        <div className="mx-auto bg-canvas-950 px-4 py-6" style={{width: columnWidth, maxWidth: "100%"}} data-testid="cards-gallery-page">
            <p className="pb-4 text-[11px] font-black uppercase tracking-[0.14em] text-ink-400">{page.title}</p>
            {draw(page)}
        </div>
    ) : (
        <div className="flex flex-col gap-8 px-6 py-8">
            <h1 className="font-display text-3xl text-white">Ark cards gallery</h1>
            <div className="flex flex-wrap items-start gap-8">
                {PAGES.map((entry) => (
                    <section key={entry.key} className="flex flex-col gap-2">
                        <h2 className="text-[11px] font-black uppercase tracking-[0.14em] text-ink-400">{entry.title}</h2>
                        <div className="w-[390px] border border-white/10 bg-canvas-950 px-4 py-4">{draw(entry)}</div>
                    </section>
                ))}
            </div>
        </div>
    );
}
