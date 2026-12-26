"use client";

/**
 * The order card (lane WEB-CARDS, FLOWS 2.1 to 2.5; DECISIONS-UX U2): ONE stateful card per order in the chat, keyed by
 * its order id and updated in place: Sent, On it, then the result (done, partly done, did it its own way, interrupted),
 * or a refusal with its reason and a hint with a ready next move. A settled order grows its still, the animal's account,
 * the key moments and the replay (played in place, one at a time). The animal's own words stay above it, as plain text.
 * Every word on it is the server's (CONTRACT-CARDS.md); the client adds the time and its own chrome.
 *
 * Since 2026-12-19 (WEB-MATCH-2, as iOS): while it is open, what is around the animal ("Right now" chips), the beat it is doing
 * now (a live line), when it should be done (a live countdown), how far it walks, and a "Notify me" bell; once settled, what
 * changed for real (chips), the moment (a chip that starts the replay just before it, and a teaser on the poster), the animal
 * where it ended up (a photo), and a deal when it was not up to it ("OK, deal", then the original words) (CONTRACT-CARDS "Order
 * story" and "Order ETA"; every field is optional, and an older card draws as before).
 *
 * `OrderCardView` is pure over its props (rendered in a unit test and in the picture gallery); `OrderCard` adds the
 * polling (`use-ark-order.ts`), the on-screen check and the replay state. All of it is a chat chunk: the Ark page's
 * static bundle does not import it.
 */

import React, {lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode} from "react";
import {arkGuideOrderSeen, useArkGuideWaiting} from "@/lib/ark-guide";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {EtaRow} from "@/components/ask-animaldex/order-eta-parts";
import OrderResultPhoto, {type OrderPhotoChatWords} from "@/components/ask-animaldex/order-photo";
import {BeatList, GettingReplay, KeyMoments, OrderTrack, OutcomeRow, PosterPicture} from "@/components/ask-animaldex/order-parts";
import {DealFollowUp, DealView, LiveLine, MomentTeaser, StoryChips} from "@/components/ask-animaldex/order-story-parts";
import {useArkOrder, useOnScreen, type OrderNet} from "@/components/ask-animaldex/use-ark-order";
import {useOrderDeals} from "@/components/ask-animaldex/use-order-deals";
import type {DealStatus} from "@/lib/ark-cards/order-deals";
import type {OrderRead} from "@/lib/ark-cards/reads";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import {
    clock,
    listedBeats,
    markedMoments,
    orderIsRefusal,
    orderIsSettled,
    orderIsStillOnIt,
    orderOpenSummary,
    orderStatusLine,
    orderSummary,
    outcomeLine,
    outcomeRatio,
    replayStoryMessage,
    startedLine
} from "@/lib/ark-cards/order-text";
import {MATCH_WORDS_EN, type MatchWords} from "@/lib/match-words";
import type {ArkCardAction, ArkOrderCard, ArkOrderMoment} from "@/lib/ark-cards/types";

const OrderReplayEmbed = lazy(() => import("@/components/ask-animaldex/order-replay"));

const STILL_MAX_WIDTH = 360;
const PANEL: CSSProperties = {borderRadius: "var(--r-inline)", backgroundColor: "var(--ask-panel)", boxShadow: "inset 0 0 0 1px var(--ask-hairline)", padding: 14};

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const QUIET_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[color:var(--ask-hairline)] px-3.5 text-[12px] font-semibold leading-4 text-ink-200 hover:text-white ${FOCUS}`;
const ACCENT_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold leading-4 text-primary-400 ${FOCUS}`;

export type OrderCardViewProps = {
    card: ArkOrderCard;
    words?: ArkCardWords;
    /** The web-match words (`companions.ark.match`): "≈120 m away". English where there are none. */
    match?: Pick<MatchWords, "orderAwayMetres">;
    locale?: string;
    /** A pinned clock (a fixture page, a test); left out: the real time, and the countdown keeps ticking. */
    now?: number;
    net?: OrderNet;
    /** `ark_order_replays` is on: a ready replay shows its play button. */
    replaysOn?: boolean;
    replayOpen?: boolean;
    replayStartMs?: number;
    /** A new value asks the open player to jump to `replayStartMs`. */
    replaySeekNonce?: number;
    onOpenReplay?: (ms?: number) => void;
    onCloseReplay?: () => void;
    /** A button that sends the person's own message (a hint's "spin 2 times"). Null: no such button. */
    onSend?: ((text: string) => void) | null;
    onShare?: (() => void) | null;
    shareState?: "idle" | "copied" | "failed";
    onRetry?: () => void;
    /** The chat's own words for its photos, for the outcome photo's developing slot and caption. */
    photoWords?: OrderPhotoChatWords | null;
    /** The bell: the person's own tap (drawn at once), whether it is being stored, and how to store it (null: the bell only shows how it stands). */
    notifyChoice?: boolean;
    notifyWorking?: boolean;
    onNotify?: ((on: boolean) => void) | null;
    /** The deal's own card: the offer, "agreed", the second step's button, or nothing more; and its taps (null: words only). */
    dealStatus?: DealStatus;
    onDealAgree?: (() => void) | null;
    onDealThen?: (() => void) | null;
    /** The second step of an earlier deal whose first step is this card, offered right here. */
    followUp?: {label: string} | null;
    onFollowUp?: (() => void) | null;
    /** Where "Who's around" (the chat's around-me toggle) sits on an open card: under the chips, above the time row. A function is told the order as it stands. */
    aroundSlot?: ReactNode | ((order: ArkOrderCard["order"]) => ReactNode);
    /** The buttons an open order carries ("Watch live", "Do a Trial"; iOS draws `order.actions` the chat can do): drawn under the time row. */
    openActions?: ((actions: ArkCardAction[]) => ReactNode) | null;
};

export function OrderCardView({
    card,
    words = ARK_CARD_WORDS_EN,
    match = MATCH_WORDS_EN,
    locale = "en",
    now: pinnedNow,
    net = "ok",
    replaysOn = false,
    replayOpen = false,
    replayStartMs = 0,
    replaySeekNonce = 0,
    onOpenReplay,
    onCloseReplay,
    onSend = null,
    onShare = null,
    shareState = "idle",
    onRetry,
    photoWords = null,
    notifyChoice,
    notifyWorking = false,
    onNotify = null,
    dealStatus = "offer",
    onDealAgree = null,
    onDealThen = null,
    followUp = null,
    onFollowUp = null,
    aroundSlot = null,
    openActions = null
}: OrderCardViewProps) {
    const now = pinnedNow ?? Date.now();
    const result = card.result;
    const refusal = orderIsRefusal(card);
    const settled = orderIsSettled(card);
    const replay = result?.replay ?? null;
    const canPlay = replaysOn && replay?.state === "ready" && Boolean(replay.token) && Boolean(onOpenReplay);
    const stillOnIt = orderIsStillOnIt(card, now);
    const status = orderStatusLine(card, words, now);
    const started = card.state === "on_it" && !stillOnIt ? startedLine(card, words, locale, now) : null;
    const line = outcomeLine(card);
    const shareAction = result?.actions.find((action) => action.type === "share_replay") ?? null;
    const moments = canPlay && replay ? markedMoments(replay.markers) : [];
    const poster = result?.stillUrl ?? replay?.posterUrl ?? null;
    const moment = canPlay ? result?.moment ?? null : null;
    // The animal where it ended up, taken as it settled (engine-layer orders): preferred to the plain still, after the replay.
    const photo = result?.photo && result.photo.state !== "none" ? result.photo : null;
    const showPhoto = photo !== null && !canPlay && replay?.state !== "pending";
    const deal = result?.deal ?? null;
    const dealView = deal ? <DealView deal={deal} status={dealStatus} onAgree={onSend ? onDealAgree : null} onThen={onSend ? onDealThen : null} /> : null;

    const hintButton = (action: ArkCardAction | null | undefined) => (action?.type === "send_message" && action.text && onSend ? (
        <div>
            <button type="button" className={ACCENT_BUTTON} onClick={() => onSend(action.text!)} data-testid="order-hint-act">{action.label}</button>
        </div>
    ) : null);

    return (
        <section
            role="group"
            aria-label={settled ? orderSummary(card) : orderOpenSummary(card)}
            className="flex w-full flex-col gap-2.5"
            style={PANEL}
            data-testid="order-card"
            data-order={card.order.orderId}
            data-state={card.state}
            data-outcome={result?.outcome ?? ""}
        >
            {/* The result is said once, politely (a screen reader hears it settle, not every poll). */}
            <p className="sr-only" role="status" aria-live="polite">{settled ? line ?? "" : ""}</p>

            {refusal && result ? (
                <>
                    <p className="m-0 text-[13px] leading-5 text-ink-300" data-testid="order-title">{card.title}</p>
                    <OutcomeRow outcome={result.outcome} line={line ?? result.outcomeLabel} cannot={result.refusalKind === "cannot" || result.outcome === "cannot"} />
                    {result.account ? <p className="m-0 text-[13px] italic leading-5 text-ink-200">{result.account}</p> : null}
                    {result.hint ? <p className="m-0 text-[13px] leading-5 text-ink-200" data-testid="order-hint">{result.hint.text}</p> : null}
                    {hintButton(result.hint?.action)}
                    {/* (Story) a refusal for a real need proposes a deal: "let me eat first, then I'll do it". */}
                    {dealView}
                </>
            ) : !settled ? (
                <>
                    <OrderTrack steps={card.track} label={card.trackA11y} />
                    <p className="m-0 text-[13px] leading-5 text-white" data-testid="order-title">
                        {card.title}
                        {started ? <span className="text-ink-400"> · {started}</span> : null}
                    </p>
                    {/* (Story) what it is doing right now, in its own voice, as the room's beats arrive. */}
                    {card.order.live ? <LiveLine live={card.order.live} /> : null}
                    {!started && status ? <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-status">{status}</p> : null}
                    {/* (Story) what is around it now: a hunter near, its kind close by, tired, hungry. */}
                    {card.order.stakes ? <StoryChips chips={card.order.stakes} /> : null}
                    {typeof aroundSlot === "function" ? aroundSlot(card.order) : aroundSlot}
                    {/* (Order ETA) when it should be done, counted down, how far it walks, and the Notify me bell. */}
                    <EtaRow card={card} words={match} locale={locale} pinnedNow={pinnedNow} notifyChoice={notifyChoice} notifyWorking={notifyWorking} onNotify={onNotify} />
                    {openActions ? openActions(card.actions) : null}
                </>
            ) : result ? (
                <>
                    <OrderTrack steps={card.track} label={card.trackA11y} />
                    <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-title">{card.title}</p>
                    <OutcomeRow outcome={result.outcome} line={line ?? result.outcomeLabel} ratio={outcomeRatio(result)} />
                    {showPhoto && photo ? (
                        <OrderResultPhoto photo={photo} animalName={card.animal.name} locale={locale} now={pinnedNow} chatWords={photoWords} />
                    ) : replayOpen && replay?.state === "ready" && replay.token ? (
                        <Suspense fallback={<GettingReplay label={words.replay.loading} />}>
                            <OrderReplayEmbed
                                replay={replay}
                                beats={result.beats}
                                words={words}
                                locale={locale}
                                startMs={replayStartMs}
                                seekNonce={replaySeekNonce}
                                onClose={onCloseReplay ?? (() => undefined)}
                                story={replayStoryMessage(result.beats, result.moment)}
                                changed={result.changed ?? null}
                                posterUrl={poster}
                                artUrl={card.animal.iconUrl}
                            />
                        </Suspense>
                    ) : (
                        <Poster url={poster} artUrl={card.animal.iconUrl} name={card.animal.name} canPlay={canPlay} durationMs={replay?.durationMs ?? null} playLabel={words.replay.play} moment={moment} onOpen={() => onOpenReplay?.(0)} />
                    )}
                    {replay?.state === "pending" ? <GettingReplay label={replay.label ?? words.replay.loading} /> : null}
                    {result.account ? <p className="m-0 text-[13px] italic leading-5 text-ink-200" data-testid="order-account">{`\u201C${result.account}\u201D`}</p> : null}
                    {/* (Story) what changed for real: a new friend, believes your warnings more, our first adventure. */}
                    {result.changed ? <StoryChips chips={result.changed} testId="order-changed" /> : null}
                    {moments.length || moment ? <KeyMoments markers={moments} moment={moment} words={words} onJump={(ms) => onOpenReplay?.(ms)} /> : null}
                    {!canPlay && replay?.state !== "pending" && result.beats.length ? <BeatList beats={listedBeats(result.beats)} /> : null}
                    {(replay?.state === "none" || replay?.state === "expired") && replay.label && !(replay.state === "none" && result.beats.length) ? (
                        <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-replay-label">{replay.label}</p>
                    ) : null}
                    {result.hint ? <p className="m-0 text-[13px] leading-5 text-ink-200" data-testid="order-hint">{result.hint.text}</p> : null}
                    {hintButton(result.hint?.action)}
                    {dealView}
                    {/* (Story) this order was the first step of a deal: the promised second step, right here. */}
                    {followUp && onFollowUp && onSend ? <DealFollowUp label={followUp.label} onClick={onFollowUp} /> : null}
                    {shareAction && onShare && replay?.state === "ready" && replay.token ? (
                        <div className="flex items-center gap-3">
                            <button type="button" className={QUIET_BUTTON} onClick={onShare} data-testid="order-share">
                                <ArkIcon.share size={14} />{shareAction.label}
                            </button>
                            {shareState !== "idle" ? (
                                <span role="status" aria-live="polite" className="text-[12px] leading-4 text-ink-400">{shareState === "copied" ? words.replay.shared : words.replay.shareFailed}</span>
                            ) : null}
                        </div>
                    ) : null}
                    {result.next ? <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-next">{result.next}</p> : null}
                </>
            ) : null}

            {net === "offline" ? (
                <p role="status" className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-offline">{words.state.offline}</p>
            ) : null}
            {net === "error" ? (
                <div className="flex flex-col items-start gap-1" data-testid="order-error">
                    <p role="status" className="m-0 text-[12px] leading-4 text-ink-300">{words.state.error}</p>
                    {onRetry ? (
                        <button type="button" className={QUIET_BUTTON} onClick={onRetry}><ArkIcon.retry size={12} />{words.state.retry}</button>
                    ) : null}
                </div>
            ) : null}
        </section>
    );
}

/**
 * The 4:5 still (or the replay's poster) with its play button and length; a still alone when there is nothing to play; nothing when
 * there is neither. A replay with a moment teases it on the poster ("The moment · Whoa… so dizzy…"), so the payoff is promised
 * before the tap.
 */
function Poster({url, artUrl, name, canPlay, durationMs, playLabel, moment, onOpen}: {url: string | null; /** The species' icon art: the poster until the render worker makes one (CONTRACT-CARDS §2). */ artUrl: string | null; name: string; canPlay: boolean; durationMs: number | null; playLabel: string; moment: ArkOrderMoment | null; onOpen: () => void}) {
    if (!url && !canPlay) return null;
    const picture = <PosterPicture url={url} artUrl={artUrl} />;
    const frame = {borderRadius: "var(--r-inline)", maxWidth: STILL_MAX_WIDTH, aspectRatio: "4 / 5"} as const;
    if (!canPlay) {
        return (
            <div role="img" aria-label={name} className="relative w-full overflow-hidden bg-white/10" style={frame} data-testid="order-still">
                {picture}
            </div>
        );
    }
    return (
        <button
            type="button"
            onClick={onOpen}
            aria-label={`${durationMs ? `${playLabel} (${clock(durationMs)})` : playLabel}${moment ? `. ${moment.title}: ${moment.text}` : ""}`}
            className={`relative block w-full overflow-hidden bg-white/10 text-[#ffffff] ${FOCUS}`}
            style={frame}
            data-testid="order-poster"
        >
            {picture}
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-black/60"><ArkIcon.play size={22} /></span>
            </span>
            {moment ? (
                <span aria-hidden="true" className="absolute bottom-2 left-2 right-[4.5rem] flex justify-start">
                    <MomentTeaser moment={moment} />
                </span>
            ) : null}
            {durationMs ? <span aria-hidden="true" className="absolute bottom-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold tabular-nums">{clock(durationMs)}</span> : null}
        </button>
    );
}

/** The stateful card: reads the order while it is on screen, plays its replay in place, sends its hint (and its deal) as the person's message. */
export default function OrderCard({
    initial,
    words = ARK_CARD_WORDS_EN,
    match = MATCH_WORDS_EN,
    locale = "en",
    read = null,
    replaysOn = false,
    onSend = null,
    now,
    netOverride,
    onNotify = null,
    photoWords = null,
    aroundSlot = null,
    openActions = null
}: {
    initial: ArkOrderCard;
    words?: ArkCardWords;
    /** The reader's web-match words (`useMatchWords()`); English where there are none. */
    match?: Pick<MatchWords, "orderAwayMetres">;
    locale?: string;
    read?: OrderRead | null;
    replaysOn?: boolean;
    onSend?: ((text: string) => void) | null;
    /** A pinned clock (a fixture page); left out: now. */
    now?: number;
    /** A fixture page's offline / error picture; left out: what the reads say. */
    netOverride?: OrderNet;
    /** Stores the bell's tap (`voyage_animal_order_notify_v1`); true when it was stored. Null: the bell only shows how it stands. */
    onNotify?: ((orderId: string, on: boolean) => Promise<boolean>) | null;
    /** The chat's own words for its photos (the caption, "Taking a photo…"). */
    photoWords?: OrderPhotoChatWords | null;
    /** The chat's "Who's around" toggle for an open card (see `OrderCardViewProps.aroundSlot`). */
    aroundSlot?: OrderCardViewProps["aroundSlot"];
    /** The buttons of an open order (see `OrderCardViewProps.openActions`). */
    openActions?: ((actions: ArkCardAction[]) => ReactNode) | null;
}) {
    const root = useRef<HTMLDivElement | null>(null);
    const onScreen = useOnScreen(root);
    // (GUIDE-MERGE: an order guiding waits on keeps being read even while the chat is tucked away, so guiding resumes when it settles.)
    const awaited = useArkGuideWaiting()?.orderId === initial.order.orderId;
    const {card, net, retry, poke} = useArkOrder({initial, read, active: onScreen || awaited});
    // GUIDE-MERGE: a fresh order of the animal being guided pauses guiding while the Ark acts it; its result lets guiding resume.
    useEffect(() => {
        arkGuideOrderSeen({orderId: card.order.orderId, captureId: card.animal.captureId, createdAt: card.order.createdAt, settled: orderIsSettled(card), refusal: orderIsRefusal(card)});
    }, [card]);
    const [replayOpen, setReplayOpen] = useState(false);
    const [startMs, setStartMs] = useState(0);
    const [seekNonce, setSeekNonce] = useState(0);
    const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
    const [notifyChoice, setNotifyChoice] = useState<boolean | undefined>(undefined);
    const [notifyWorking, setNotifyWorking] = useState(false);
    const deals = useOrderDeals(card);
    const token = card.result?.replay?.token ?? null;

    const open = useCallback((ms = 0) => {
        setStartMs(ms);
        // Already playing: the key moment jumps the open player; otherwise it opens at that time.
        setSeekNonce((n) => n + 1);
        setReplayOpen(true);
    }, []);

    const share = useCallback(() => {
        if (!token) return;
        const url = `${window.location.origin}/ark/replay/${encodeURIComponent(token)}`;
        const done = (ok: boolean) => setShareState(ok ? "copied" : "failed");
        const copy = () => void navigator.clipboard?.writeText(url).then(() => done(true), () => done(false));
        if (typeof navigator.share === "function") {
            navigator.share({url}).then(() => setShareState("idle"), (error: unknown) => {
                // A cancelled sheet is not a failure.
                if ((error as {name?: string})?.name === "AbortError") setShareState("idle");
                else copy();
            });
            return;
        }
        copy();
    }, [token]);

    // The bell: drawn at once, stored, then the card is read again; a failed write puts the bell back (iOS `setNotify`).
    const orderId = card.order.orderId;
    const toggleNotify = useCallback((next: boolean) => {
        if (!onNotify || notifyWorking) return;
        const before = notifyChoice;
        setNotifyChoice(next);
        setNotifyWorking(true);
        void onNotify(orderId, next).catch(() => false).then((stored) => {
            setNotifyWorking(false);
            if (stored) poke();
            else setNotifyChoice(before);
        });
    }, [onNotify, notifyWorking, notifyChoice, orderId, poke]);

    // Deals: "OK, deal" sends the need first; the original words follow once that order has settled.
    const send = onSend;
    const deal = card.result?.deal ?? null;
    const agree = deal && send ? () => {
        deals.agree(deal);
        send(deal.first);
    } : null;
    const thenStep = deal && send ? () => {
        deals.finish(card.id);
        send(deal.then);
    } : null;
    const pending = deals.followUp;
    const followUp = pending && send ? {label: pending.deal.thenLabel} : null;
    const takeFollowUp = pending && send ? () => {
        deals.finish(pending.cardId);
        send(pending.deal.then);
    } : null;

    return (
        <div ref={root}>
            <OrderCardView
                card={card}
                words={words}
                match={match}
                locale={locale}
                now={now}
                net={netOverride ?? net}
                replaysOn={replaysOn}
                replayOpen={replayOpen}
                replayStartMs={startMs}
                replaySeekNonce={seekNonce}
                onOpenReplay={open}
                onCloseReplay={() => setReplayOpen(false)}
                onSend={onSend}
                onShare={share}
                shareState={shareState}
                onRetry={retry}
                photoWords={photoWords}
                notifyChoice={notifyChoice}
                notifyWorking={notifyWorking}
                onNotify={onNotify ? toggleNotify : null}
                dealStatus={deals.status}
                onDealAgree={agree}
                onDealThen={thenStep}
                followUp={followUp}
                onFollowUp={takeFollowUp}
                aroundSlot={aroundSlot}
                openActions={openActions}
            />
        </div>
    );
}
