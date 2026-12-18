"use client";

/**
 * The order card (lane WEB-CARDS, FLOWS 2.1 to 2.5; DECISIONS-UX U2): ONE stateful card per order in the chat, keyed by
 * its order id and updated in place: Sent, On it, then the result (done, partly done, did it its own way, interrupted),
 * or a refusal with its reason and a hint with a ready next move. A settled order grows its still, the animal's account,
 * the key moments and the replay (played in place, one at a time). The animal's own words stay above it, as plain text.
 * Every word on it is the server's (CONTRACT-CARDS.md); the client adds the time and its own chrome.
 *
 * `OrderCardView` is pure over its props (rendered in a unit test and in the picture gallery); `OrderCard` adds the
 * polling (`use-ark-order.ts`), the on-screen check and the replay state. All of it is a chat chunk: the Ark page's
 * static bundle does not import it.
 */

import React, {lazy, Suspense, useCallback, useRef, useState, type CSSProperties} from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {BeatList, GettingReplay, KeyMoments, OrderTrack, OutcomeRow} from "@/components/ask-animaldex/order-parts";
import {useArkOrder, useOnScreen, type OrderNet} from "@/components/ask-animaldex/use-ark-order";
import type {OrderRead} from "@/lib/ark-cards/reads";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import {
    clock,
    listedBeats,
    markedMoments,
    orderIsRefusal,
    orderIsSettled,
    orderIsStillOnIt,
    orderStatusLine,
    orderSummary,
    outcomeLine,
    startedLine
} from "@/lib/ark-cards/order-text";
import type {ArkCardAction, ArkOrderCard} from "@/lib/ark-cards/types";

const OrderReplayEmbed = lazy(() => import("@/components/ask-animaldex/order-replay"));

const STILL_MAX_WIDTH = 360;
const PANEL: CSSProperties = {borderRadius: "var(--r-inline)", backgroundColor: "var(--ask-panel)", boxShadow: "inset 0 0 0 1px var(--ask-hairline)", padding: 14};

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const QUIET_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[color:var(--ask-hairline)] px-3.5 text-[12px] font-semibold leading-4 text-ink-200 hover:text-white ${FOCUS}`;
const ACCENT_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold leading-4 text-primary-400 ${FOCUS}`;

export type OrderCardViewProps = {
    card: ArkOrderCard;
    words?: ArkCardWords;
    locale?: string;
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
};

export function OrderCardView({
    card,
    words = ARK_CARD_WORDS_EN,
    locale = "en",
    now = Date.now(),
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
    onRetry
}: OrderCardViewProps) {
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

    const hintButton = (action: ArkCardAction | null | undefined) => (action?.type === "send_message" && action.text && onSend ? (
        <div>
            <button type="button" className={ACCENT_BUTTON} onClick={() => onSend(action.text!)} data-testid="order-hint-act">{action.label}</button>
        </div>
    ) : null);

    return (
        <section
            role="group"
            aria-label={orderSummary(card)}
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
                    <OutcomeRow outcome={result.outcome} line={line ?? result.outcomeLabel} />
                    {result.account ? <p className="m-0 text-[13px] italic leading-5 text-ink-200">{result.account}</p> : null}
                    {result.hint ? <p className="m-0 text-[13px] leading-5 text-ink-200" data-testid="order-hint">{result.hint.text}</p> : null}
                    {hintButton(result.hint?.action)}
                </>
            ) : !settled ? (
                <>
                    <OrderTrack steps={card.track} label={card.trackA11y} />
                    <p className="m-0 text-[13px] leading-5 text-white" data-testid="order-title">
                        {card.title}
                        {started ? <span className="text-ink-400"> · {started}</span> : null}
                    </p>
                    {!started && status ? <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-status">{status}</p> : null}
                </>
            ) : result ? (
                <>
                    <OrderTrack steps={card.track} label={card.trackA11y} />
                    <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-title">{card.title}</p>
                    <OutcomeRow outcome={result.outcome} line={line ?? result.outcomeLabel} />
                    {replayOpen && replay?.state === "ready" && replay.token ? (
                        <Suspense fallback={<GettingReplay label={words.replay.loading} />}>
                            <OrderReplayEmbed replay={replay} beats={result.beats} words={words} locale={locale} startMs={replayStartMs} seekNonce={replaySeekNonce} onClose={onCloseReplay ?? (() => undefined)} />
                        </Suspense>
                    ) : (
                        <Poster url={poster} artUrl={card.animal.iconUrl} name={card.animal.name} canPlay={canPlay} durationMs={replay?.durationMs ?? null} playLabel={words.replay.play} onOpen={() => onOpenReplay?.(0)} />
                    )}
                    {replay?.state === "pending" ? <GettingReplay label={replay.label ?? words.replay.loading} /> : null}
                    {result.account ? <p className="m-0 text-[13px] italic leading-5 text-ink-200" data-testid="order-account">{result.account}</p> : null}
                    {moments.length ? <KeyMoments markers={moments} words={words} onJump={(ms) => onOpenReplay?.(ms)} /> : null}
                    {!canPlay && replay?.state !== "pending" && result.beats.length ? <BeatList beats={listedBeats(result.beats)} /> : null}
                    {(replay?.state === "none" || replay?.state === "expired") && replay.label && !(replay.state === "none" && result.beats.length) ? (
                        <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-replay-label">{replay.label}</p>
                    ) : null}
                    {result.hint ? <p className="m-0 text-[13px] leading-5 text-ink-200" data-testid="order-hint">{result.hint.text}</p> : null}
                    {hintButton(result.hint?.action)}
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
                    {result.next && !result.hint?.action ? <p className="m-0 text-[12px] leading-4 text-ink-400" data-testid="order-next">{result.next}</p> : null}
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

/** The 4:5 still (or the replay's poster) with its play button and length; a still alone when there is nothing to play; nothing when there is neither. */
function Poster({url, artUrl, name, canPlay, durationMs, playLabel, onOpen}: {url: string | null; /** The species' icon art: the poster until the render worker makes one (CONTRACT-CARDS §2). */ artUrl: string | null; name: string; canPlay: boolean; durationMs: number | null; playLabel: string; onOpen: () => void}) {
    if (!url && !canPlay) return null;
    const picture = url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className="block h-full w-full object-cover" />
    ) : artUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={artUrl} alt="" loading="lazy" decoding="async" className="block h-full w-full object-contain p-[18%] opacity-90" data-testid="order-poster-art" />
    ) : null;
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
            aria-label={durationMs ? `${playLabel} (${clock(durationMs)})` : playLabel}
            className={`relative block w-full overflow-hidden bg-white/10 text-[#ffffff] ${FOCUS}`}
            style={frame}
            data-testid="order-poster"
        >
            {picture}
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-black/60"><ArkIcon.play size={22} /></span>
            </span>
            {durationMs ? <span aria-hidden="true" className="absolute bottom-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold tabular-nums">{clock(durationMs)}</span> : null}
        </button>
    );
}

/** The stateful card: reads the order while it is on screen, plays its replay in place, sends its hint as the person's message. */
export default function OrderCard({
    initial,
    words = ARK_CARD_WORDS_EN,
    locale = "en",
    read = null,
    replaysOn = false,
    onSend = null,
    now,
    netOverride
}: {
    initial: ArkOrderCard;
    words?: ArkCardWords;
    locale?: string;
    read?: OrderRead | null;
    replaysOn?: boolean;
    onSend?: ((text: string) => void) | null;
    /** A pinned clock (a fixture page); left out: now. */
    now?: number;
    /** A fixture page's offline / error picture; left out: what the reads say. */
    netOverride?: OrderNet;
}) {
    const root = useRef<HTMLDivElement | null>(null);
    const onScreen = useOnScreen(root);
    const {card, net, retry} = useArkOrder({initial, read, active: onScreen});
    const [replayOpen, setReplayOpen] = useState(false);
    const [startMs, setStartMs] = useState(0);
    const [seekNonce, setSeekNonce] = useState(0);
    const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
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

    return (
        <div ref={root}>
            <OrderCardView
                card={card}
                words={words}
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
            />
        </div>
    );
}

