"use client";

/**
 * The generic, server-laid-out card (lane WEB-CARDS; CONTRACT-CARDS §7): a label, a title, a few lines, a still, actions. A
 * friend made, a recap, a legend, a warning (live, then passed), a standalone replay all arrive as this, so later kinds
 * ship from the server alone. Every word is the server's (already in the reader's language); the card adds only a SHAPE
 * beside the label (a heart for good news, a claw-and-bang triangle for an alert, a dash for neutral), never colour alone.
 * A live warning's buttons are the species' own actions ("Freeze in the grass", "Run to the herd"; `send_message` sends it
 * as the person's own message, `let_decide` just closes it); a passed warning has no buttons. The web has no push, so a
 * warning shows here and on the notifications page only. A replay in it plays in place, as in the order card.
 */

import {arkGuideButtonFor} from "@/lib/ark-guide-words";
import React, {lazy, Suspense, useEffect, useState, type CSSProperties} from "react";
import {ArkIcon, type ArkIconName} from "@/components/ark/ark-card-icons";
import {GettingReplay, KeyMoments} from "@/components/ask-animaldex/order-parts";
import {markedMoments} from "@/lib/ark-cards/order-text";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import {perilEffectiveLive, perilIsQuiet, perilMinutesLeft, perilStatus} from "@/lib/ark-cards/peril";
import type {ArkCardAction, ArkStoryCard} from "@/lib/ark-cards/types";

const OrderReplayEmbed = lazy(() => import("@/components/ask-animaldex/order-replay"));

const PANEL: CSSProperties = {borderRadius: "var(--r-inline)", backgroundColor: "var(--ask-panel)", boxShadow: "inset 0 0 0 1px var(--ask-hairline)", padding: 14};
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const ACCENT_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold leading-4 text-primary-400 ${FOCUS}`;
/** The recommended one of a danger's two choices (the server puts it first). */
const FILLED_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary-400 px-4 text-[13px] font-bold leading-4 text-canvas-950 ${FOCUS}`;
const QUIET_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[color:var(--ask-hairline)] px-3.5 text-[12px] font-semibold leading-4 text-ink-200 hover:text-white ${FOCUS}`;

type LinkLike = React.ComponentType<{href: string; className?: string; children: React.ReactNode; "aria-label"?: string; onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void}>;

function PlainLink({href, className, children, ...rest}: {href: string; className?: string; children: React.ReactNode; "aria-label"?: string; onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void}) {
    return <a href={href} className={className} {...rest}>{children}</a>;
}

/** The shape that goes with the card's tone (a peril's: its danger, a flood's water, a lack of food's leaf; a quiet warning's: an eye, watching). */
export function storyIcon(card: Pick<ArkStoryCard, "variant" | "tone" | "peril">): ArkIconName {
    if (card.variant === "warning" && card.peril?.type === "flood") return "feared";
    if (card.variant === "warning" && card.peril?.type === "food") return "hunger";
    // PREDATOR-LIVE: a quiet warning (a hunter nearby that may not come) never wears the claw-and-bang triangle.
    if (perilIsQuiet(card)) return "fear";
    if (card.tone === "alert" || card.variant === "warning") return "danger";
    if (card.variant === "friend") return "heart";
    if (card.variant === "legend") return "flag";
    return "done";
}

export type StoryCardHandlers = {
    /** `send_message`: sends this as the person's own message. */
    onSend?: ((text: string) => void) | null;
    /** `open_circle`: opens the Circle in place. */
    onOpenCircle?: (() => void) | null;
    /** `talk`: focuses the composer. */
    onTalk?: (() => void) | null;
    /** `let_decide`: closes the warning, sends nothing. */
    onLetDecide?: (() => void) | null;
    /** `open_animal` / `open_ark`: an Ark address. */
    arkHref?: (action: ArkCardAction) => string | null;
    /** ARK-PERIL `support`: "You've got this" for the peril at this step. */
    onSupport?: ((action: ArkCardAction) => void) | null;
    /**
     * PERIL-CARD-LIVE: the guard on a danger's buttons (send, "You've got this", "Guide it live"): resolves true when the danger is still on, false
     * when it has ended (nothing is sent; the card says "That danger is over"). Null: no guard (a fixture, a page with no chat).
     */
    perilGuard?: ((card: ArkStoryCard) => Promise<boolean>) | null;
    /** PERIL-CARD-LIVE: this live card's own window has run out; read the thread's peril cards again at once. */
    onStale?: (() => void) | null;
};

/** ARK-PERIL: "42 min left to help" while the animal has not acted yet, then "It's deciding now"; ticks each 20 s. */
function PerilCountdown({decideBy, words, locale, quiet = false}: {decideBy: number; words: ArkCardWords; locale: string; quiet?: boolean}) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 20_000);
        return () => clearInterval(timer);
    }, []);
    const minutes = perilMinutesLeft(decideBy, now);
    const peril = words.peril ?? ARK_CARD_WORDS_EN.peril;
    let time = `${minutes ?? 0}`;
    try {
        time = new Intl.NumberFormat(locale, {style: "unit", unit: "minute", unitDisplay: "short"}).format(minutes ?? 0);
    } catch {
        // (An older browser without unit formatting: the bare number.)
    }
    return (
        <p className={`m-0 inline-flex items-center gap-1.5 text-[12px] font-bold leading-4 ${quiet ? "text-ink-300" : "text-[#FFD27A]"}`} data-testid="ark-peril-countdown" data-quiet={quiet ? "" : undefined} aria-live="off" style={{fontVariantNumeric: "tabular-nums"}}>
            {/* (A quiet warning: a still grey dot, not the pulsing amber one.) */}
            <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${quiet ? "bg-ink-300" : "bg-[#FFD27A] motion-safe:animate-pulse"}`} />
            {minutes === null ? peril.deciding : fillCardWords(peril.timeLeft, {time})}
        </p>
    );
}

/** PERIL-CARD-LIVE: the line under a danger's title: "Right now" / "Still close · for 1 hr" while it is on (a pulsing dot in the danger colour), "Ended 12 min. ago" once it is over. */
function PerilStatusLine({status, quiet = false}: {status: {kind: "live" | "ended"; text: string}; quiet?: boolean}) {
    const live = status.kind === "live";
    // PREDATOR-LIVE: a quiet warning ("Hunting nearby · for 1 hr") is grey with a still dot; only an urgent one is amber and pulsing.
    const alarming = live && !quiet;
    return (
        <p className={`m-0 inline-flex items-center gap-1.5 text-[12px] font-bold leading-4 ${alarming ? "text-[#FFD27A]" : "text-ink-300"}`} data-testid="ark-peril-status" data-kind={status.kind} data-quiet={quiet ? "" : undefined} aria-live="off" style={{fontVariantNumeric: "tabular-nums"}}>
            {live ? <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${alarming ? "bg-[#FFD27A] motion-safe:animate-pulse" : "bg-ink-300"}`} /> : null}
            {status.text}
        </p>
    );
}

export default function ArkStoryCardView({card, words = ARK_CARD_WORDS_EN, locale = "en", replaysOn = false, handlers = {}, link: LinkTag = PlainLink, now: fixedNow}: {
    card: ArkStoryCard;
    words?: ArkCardWords;
    locale?: string;
    replaysOn?: boolean;
    handlers?: StoryCardHandlers;
    link?: LinkLike;
    /** A fixed clock (ms) for a page that shows fixtures and for tests; the browser's own clock when absent. */
    now?: number;
}) {
    const [replayOpen, setReplayOpen] = useState(false);
    // PERIL-CARD-LIVE: the card's clock, 20 s at a time (and exactly when its window ends), and the notice a tap on an ended danger leaves.
    const [tick, setTick] = useState(() => fixedNow ?? Date.now());
    const [overAt, setOverAt] = useState<number | null>(null);
    const clock = fixedNow ?? tick;
    const isPeril = card.variant === "warning" && Boolean(card.peril);
    // PREDATOR-LIVE: a quiet warning is drawn calmly (grey line, eye shape, a plain guide button); `quiet` is false for every card without `peril.urgency: "quiet"`.
    const quiet = isPeril && perilIsQuiet(card);
    const liveState = card.variant === "warning" && card.state === "live";
    const effectiveLive = liveState && perilEffectiveLive(card, clock);
    const expired = liveState && !effectiveLive;
    const untilAt = liveState ? card.peril?.untilAt ?? null : null;
    useEffect(() => {
        if (fixedNow !== undefined || !isPeril || !(liveState || card.state === "passed")) return undefined;
        const interval = setInterval(() => setTick(Date.now()), 20_000);
        // (A live danger flips the moment its window ends, not up to 20 s later.)
        const exact = untilAt !== null && untilAt > Date.now() ? setTimeout(() => setTick(Date.now()), untilAt - Date.now() + 50) : undefined;
        return () => {
            clearInterval(interval);
            if (exact) clearTimeout(exact);
        };
    }, [fixedNow, isPeril, liveState, card.state, untilAt]);
    const onStale = handlers.onStale;
    useEffect(() => {
        if (expired) onStale?.();
    }, [expired, onStale]);
    useEffect(() => {
        if (overAt === null) return undefined;
        const timer = setTimeout(() => setOverAt(null), 6_000);
        return () => clearTimeout(timer);
    }, [overAt]);
    const perilWords = {...ARK_CARD_WORDS_EN.peril, ...words.peril};
    const status = perilStatus(card, clock, locale, perilWords);
    /** A button on a danger: asks the guard first (an ended danger sends nothing), then does what it says. */
    const guard = handlers.perilGuard;
    const guarded = (go: () => void) => {
        if (!guard || !isPeril) {
            go();
            return;
        }
        void guard(card).then((still) => {
            if (still) go();
            else setOverAt(Date.now());
        });
    };
    const guardedLinkClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
        if (!guard || !isPeril || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const target = event.currentTarget;
        if (target.dataset.perilCleared === "1") {
            // (The second click, made by us once the danger was confirmed: let the link do its work.)
            delete target.dataset.perilCleared;
            return;
        }
        event.preventDefault();
        guarded(() => {
            target.dataset.perilCleared = "1";
            target.click();
        });
    };
    const [startMs, setStartMs] = useState(0);
    const [seekNonce, setSeekNonce] = useState(0);
    const Icon = ArkIcon[storyIcon(card)];
    const replay = card.replay;
    const canPlay = replaysOn && replay?.state === "ready" && Boolean(replay.token);
    const poster = card.posterUrl ?? card.animal?.iconUrl ?? null;
    // The key moments under a replay (a warning, an escape, a friend's help): a tap plays from there (iOS draws them under a story's replay too).
    const moments = canPlay && replay ? markedMoments(replay.markers) : [];
    const jump = (ms: number) => {
        setStartMs(ms);
        setSeekNonce((n) => n + 1);
        setReplayOpen(true);
    };

    const run = (action: ArkCardAction, at: number): React.ReactNode => {
        const best = card.variant === "warning" && at === 0;
        switch (action.type) {
            case "send_message":
                return handlers.onSend && action.text ? <button key={action.label} type="button" className={best ? FILLED_BUTTON : ACCENT_BUTTON} onClick={() => guarded(() => handlers.onSend!(action.text!))}>{action.label}</button> : null;
            case "let_decide":
                return handlers.onLetDecide ? <button key={action.label} type="button" className={QUIET_BUTTON} onClick={handlers.onLetDecide}>{action.label}</button> : null;
            case "open_circle":
                return handlers.onOpenCircle ? <button key={action.label} type="button" className={ACCENT_BUTTON} onClick={handlers.onOpenCircle}>{action.label}</button> : null;
            case "talk":
                return handlers.onTalk ? <button key={action.label} type="button" className={QUIET_BUTTON} onClick={handlers.onTalk}>{action.label}</button> : null;
            case "play_replay":
                return canPlay ? <button key={action.label} type="button" className={ACCENT_BUTTON} onClick={() => setReplayOpen(true)}><ArkIcon.play size={12} />{action.label}</button> : null;
            case "open_url":
                return action.url ? <LinkTag key={action.label} href={action.url} className={`inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-400 ${FOCUS}`}>{action.label}<ArkIcon.chevron size={12} /></LinkTag> : null;
            case "support":
                return handlers.onSupport ? <button key={action.label} type="button" className={best ? FILLED_BUTTON : QUIET_BUTTON} data-testid="ark-peril-support" onClick={() => guarded(() => handlers.onSupport!(action))}><ArkIcon.heart size={12} />{action.label}</button> : null;
            case "open_ark":
                if (action.guide) {
                    // GUIDE-MERGE: the peril's guide is the one "Guide {name}" (its animal's name, in the reader's words), in the danger colour;
                    // PREDATOR-LIVE: for a quiet warning the same words in the ordinary outlined button (no orange fill).
                    const href = handlers.arkHref?.(action) ?? null;
                    const label = card.animal?.name ? arkGuideButtonFor(locale, card.animal.name) : action.label;
                    const guideClass = quiet || !best ? ACCENT_BUTTON : `inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#ff7a45] px-3.5 text-[13px] font-bold text-black ${FOCUS}`;
                    return href ? <LinkTag key={action.label} href={href} onClick={guardedLinkClick} className={guideClass} data-quiet={quiet ? "" : undefined}>{label}<ArkIcon.chevron size={12} /></LinkTag> : null;
                }
            // falls through
            case "open_animal": {
                const href = handlers.arkHref?.(action) ?? null;
                return href ? <LinkTag key={action.label} href={href} className={`inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-400 ${FOCUS}`}>{action.label}<ArkIcon.chevron size={12} /></LinkTag> : null;
            }
            default:
                // share_replay needs the replay's share read; a build that does not draw it leaves it out.
                return null;
        }
    };

    // A passed warning never keeps a button (§7); nor does one whose own window has run out (its passed copy is on its way).
    const actions = card.variant === "warning" && (card.state === "passed" || expired) ? [] : card.actions;
    const drawn = actions.map(run).filter(Boolean);
    const live = effectiveLive;

    return (
        <section role="group" aria-label={card.a11y} className="flex w-full flex-col gap-2" style={PANEL} data-testid="ark-story-card" data-variant={card.variant} data-state={card.state ?? ""} data-peril={card.peril?.type ?? undefined} data-urgency={isPeril ? card.peril?.urgency : undefined}>
            {card.label ? (
                <p className="m-0 flex items-center gap-1.5 text-[11px] font-bold uppercase leading-4 tracking-[0.1em] text-primary-400">
                    <span aria-hidden="true"><Icon size={14} /></span>
                    <span>{card.label}</span>
                </p>
            ) : null}
            {card.title ? <p className="m-0 font-display text-[20px] font-extrabold uppercase leading-6 tracking-wide text-white">{card.title}</p> : null}
            {status ? <PerilStatusLine status={status} quiet={quiet} /> : null}
            {live && card.peril?.decideBy ? <PerilCountdown decideBy={card.peril.decideBy} words={words} locale={locale} quiet={quiet} /> : null}
            {isPeril ? <div role="status" aria-live="polite" className={overAt !== null ? "m-0 text-[13px] font-bold leading-5 text-[#FFD27A]" : "sr-only"} data-testid="ark-peril-over">{overAt !== null ? perilWords.over : ""}</div> : null}
            {replayOpen && replay?.state === "ready" && replay.token ? (
                <Suspense fallback={<GettingReplay label={words.replay.loading} />}>
                    <OrderReplayEmbed replay={replay} beats={[]} words={words} locale={locale} startMs={startMs} seekNonce={seekNonce} onClose={() => setReplayOpen(false)} posterUrl={card.posterUrl} artUrl={card.animal?.iconUrl ?? null} />
                </Suspense>
            ) : poster && (card.posterUrl || canPlay) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={poster} alt="" loading="lazy" decoding="async" className="block w-full max-w-[360px] object-cover" style={{borderRadius: "var(--r-inline)", aspectRatio: "16 / 10"}} />
            ) : null}
            {replay?.state === "pending" ? <GettingReplay label={replay.label ?? words.replay.loading} /> : null}
            {moments.length ? <KeyMoments markers={moments} words={words} onJump={jump} /> : null}
            {card.lines.map((line) => <p key={line} className="m-0 text-[13px] leading-5 text-ink-200">{line}</p>)}
            {drawn.length ? <div className="flex flex-wrap items-center gap-3">{drawn}</div> : null}
        </section>
    );
}
