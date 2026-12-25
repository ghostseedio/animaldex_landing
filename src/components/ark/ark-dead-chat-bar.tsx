"use client";

import {useCallback, useEffect, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useAppLocale} from "@/components/ark/ark-life-tag";
import {useOptionalAppCredits} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {PurchaseChoice} from "@/app/[locale]/(authenticated)/app/_components/purchase-choice";
import {arkLivesStore} from "@/components/ark/ark-life-tag";
import ArkWayBackButton, {type ArkWayBackChat} from "@/components/ark/ark-way-back-button";
import {useArkStoryMeta} from "@/components/ark/ark-story-meta";
import {arkMessageAge} from "@/lib/ark-snap";
import {
    arkLiteHref,
    arkRecatchNote,
    arkReviveCharge,
    arkStatChips,
    decodeArkCaptureLife,
    type ArkCaptureLife,
    type ArkLifeWords,
    type ArkReviveCode
} from "@/lib/ark-capture-lives";
import {fillPluralWords} from "@/lib/plural-words";
import {PRO_MONTHLY_CREDITS} from "@/lib/web-store-catalog";
import {useSurvivalCard} from "@/components/survival/use-survival-card";
import {survivalReplayHref} from "@/lib/survival-replay";
import {fill, survivalWords} from "@/lib/survival-words";

/**
 * The dead chat (3.4 Companions D4, C4): once the card's animal has died in the Ark, its chat is read-only and the
 * composer gives way to this bar: "[Name] is gone. Revive · 1 heart (5 Credits)" and "Or catch another [kind]: a
 * different day, somewhere else". Revive opens a confirm sheet with the Credits balance, then the server's revive (S2);
 * short of Credits, the web's Credit store (Paddle, `PurchaseChoice`). "Catch another" opens Capture with the rule.
 *
 * The re-catch line follows S1's `recatch_reason_if_not`: the rule and "Catch another" when it can work; otherwise why
 * not (no location on the photo, not this card's to bring back, reviving paused) and no button. Short of Credits:
 * "Get Credits" (the existing words) opens the Credit store.
 *
 * With `survival_flow` on (the card answers, with a revive), the death card's three buttons instead, the same as on the
 * card: "Watch what happened", "Use a heart · price | Free" and "Catch another", with the card's price.
 *
 * Between the two, when the server offers it: the way back with a Trial (`ark-way-back-button.tsx`).
 *
 * Fallbacks: without S1's row (only the server's 409 said it is gone) there is no Revive, only the re-catch line; a
 * server without S2 says the revive did not go through.
 */
export default function ArkDeadChatBar({captureId, life, name, kind, words, onRevived, chat = null, onOpenChat}: {
    captureId: string;
    life: ArkCaptureLife | null;
    name: string;
    kind: string;
    words: ArkLifeWords;
    onRevived: (life: ArkCaptureLife | null) => void;
    /** In its own chat: how a Trial that brings it back is taken there. On the card, the button opens the chat (`onOpenChat`: the sheet goes). */
    chat?: ArkWayBackChat | null;
    onOpenChat?: () => void;
}) {
    const locale = useAppLocale();
    const credits = useOptionalAppCredits();
    const [sheet, setSheet] = useState(false);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<{code: ArkReviveCode; text: string} | null>(null);
    // Free with a spare heart on the card, else the heart's price (S2 spends the spare first).
    const {card} = useSurvivalCard(captureId);
    const survival = card?.revive ? card : null;
    const cost = survival?.revive ? (survival.revive.freeHearts > 0 ? 0 : survival.revive.credits) : arkReviveCharge(life);
    const recatch = arkRecatchNote(life, words, name, kind);
    const [store, setStore] = useState(false);
    const canRevive = Boolean(life?.revivableByHeart);
    // The shell's balance, or (outside it, or before it has one) the balance read when the sheet opens.
    const [readBalance, setReadBalance] = useState<number | null>(null);
    const balance = credits?.balance ?? readBalance;
    const short = cost > 0 && balance !== null && balance < cost;

    const refreshBalance = useCallback(() => {
        void fetch("/api/app/billing/status", {cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {balance?: number} | null) => {
                if (typeof body?.balance !== "number") return;
                setReadBalance(body.balance);
                credits?.setBalance(body.balance);
            })
            .catch(() => undefined);
    }, [credits]);
    useEffect(() => {
        if (sheet) refreshBalance();
        if (!sheet) setStore(false);
    }, [sheet, refreshBalance]);

    const revive = useCallback(async () => {
        setBusy(true);
        setProblem(null);
        try {
            const response = await fetch("/api/app/ark/revive", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({captureId})
            });
            const body = await response.json().catch(() => ({})) as {ok?: boolean; code?: ArkReviveCode; life?: unknown};
            if (!response.ok || body.ok !== true) {
                const code = body.code ?? "failed";
                const text = code === "insufficient_credits"
                    ? fillPluralWords(words.reviveShort, {cost, name}, locale)
                    : code === "not_revivable" ? fillPluralWords(words.reviveNotRevivable, {name}) : words.reviveFailed;
                setProblem({code, text});
                if (code === "insufficient_credits") refreshBalance();
                // Not gone any more (revived on another device, or by a re-catch): read it again.
                if (code === "not_gone") {
                    arkLivesStore()?.forget(captureId);
                    onRevived(null);
                }
                return;
            }
            const next = decodeArkCaptureLife(body.life);
            if (next) arkLivesStore()?.put(next);
            else arkLivesStore()?.forget(captureId);
            if (cost > 0) {
                credits?.applyDelta(-cost);
                setReadBalance((current) => (current === null ? null : Math.max(0, current - cost)));
            }
            setSheet(false);
            onRevived(next);
        } catch {
            setProblem({code: "failed", text: words.reviveFailed});
        } finally {
            setBusy(false);
        }
    }, [captureId, cost, credits, locale, name, onRevived, refreshBalance, words]);

    const reviveLabel = cost > 0 ? fillPluralWords(words.reviveButton, {cost}, locale) : words.reviveButtonFree;
    const three = survivalWords(locale);
    const openSheet = () => { setProblem(null); setSheet(true); };
    const pill = "inline-flex min-h-11 w-full items-center justify-center rounded-full px-4 text-sm font-black transition-colors";
    // Free with a finished Trial: only when the server offers it.
    const wayBack = <ArkWayBackButton captureId={captureId} className={`inline-flex min-h-11 items-center justify-center rounded-card px-4 text-sm transition-colors ${survival?.revive ? "w-full font-black" : "font-bold"}`} chat={chat} onOpenChat={onOpenChat} onRevived={onRevived} />;
    return (
        <div className="border border-white/12 bg-white/[0.04] px-4 py-3.5 backdrop-blur-xl" data-testid="ark-dead-chat-bar">
            <p className="text-[15px] font-semibold leading-5 text-white">{fillPluralWords(words.deadTitle, {name})}</p>
            {survival?.revive ? (
                <div className="mt-3 flex flex-col gap-2" data-testid="ark-dead-three">
                    {survival.death?.replayId ? <Link href={survivalReplayHref(survival.death.replayId, survival.death.at, survival.death.daysLived)} className={`${pill} bg-white text-black`} data-testid="survival-replay">{three.watch}</Link> : null}
                    <button type="button" onClick={openSheet} className={`${pill} bg-primary-400 text-black hover:bg-primary-300`} data-testid="ark-revive">
                        {three.useHeart} · {cost > 0 ? fill(three.price, {n: cost}) : three.free}
                    </button>
                    {wayBack}
                    {/* "Catch another" says no to the saved heart first, so it is not spent by itself; the camera opens either way. */}
                    <Link href="/app/capture" onClick={() => {
                        if (survival.revive?.autoAt) void fetch("/api/survival/let-go", {method: "POST", keepalive: true, headers: {"Content-Type": "application/json"}, body: JSON.stringify({captureId})}).catch(() => undefined);
                    }} className={`${pill} border border-white/15 text-white hover:bg-white/[0.06]`} data-testid="survival-catch-another">{three.catchAnother}</Link>
                </div>
            ) : (
                <>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {canRevive ? (
                        <button
                            type="button"
                            onClick={openSheet}
                            className="inline-flex min-h-11 items-center rounded-full bg-primary-400 px-4 text-sm font-black text-black transition-colors hover:bg-primary-300 active:bg-primary-500"
                            data-testid="ark-revive"
                        >
                            {reviveLabel}
                        </button>
                    ) : null}
                    {wayBack}
                    {recatch.offer ? (
                        <Link
                            href={`/app/capture?recatch=${encodeURIComponent(captureId)}`}
                            className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-4 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]"
                            data-testid="ark-recatch"
                        >
                            {words.recatchButton}
                        </Link>
                    ) : null}
                </div>
                {recatch.offer ? <p className="mt-2.5 text-[13px] leading-5 text-white/65">{fillPluralWords(words.recatchLine, {kind})}</p> : null}
                <p className="mt-1 text-[12px] leading-4 text-white/45" data-testid="ark-recatch-note" data-offer={recatch.offer ? "1" : "0"}>{recatch.note}</p>
                </>
            )}

            {sheet ? (
                <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 sm:items-center" onClick={() => !busy && setSheet(false)} role="presentation">
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="ark-revive-title"
                        className="w-full max-w-md border-t border-white/12 bg-[#0b0b0b] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-5 sm:border"
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => { if (event.key === "Escape" && !busy) setSheet(false); }}
                        data-testid="ark-revive-sheet"
                    >
                        <h2 id="ark-revive-title" className="font-display text-[20px] font-bold leading-6 text-white">{fillPluralWords(words.reviveTitle, {name})}</h2>
                        <p className="mt-2 text-sm leading-6 text-white/75">
                            {cost > 0 ? fillPluralWords(words.reviveBody, {name, cost}, locale) : fillPluralWords(words.reviveBodyFree, {name})}
                        </p>
                        {cost > 0 && balance !== null ? (
                            <p className="mt-1 text-sm font-semibold tabular-nums text-white" data-testid="ark-revive-balance">{fillPluralWords(words.reviveBalance, {balance: balance.toLocaleString()})}</p>
                        ) : null}
                        {/* R6: the monthly plan's Credits only (the yearly plan's come once a year: never "every month" for it). */}
                        {cost > 0 ? <p className="mt-1 text-xs leading-5 text-white/50" data-testid="ark-revive-pro-monthly">{fillPluralWords(words.reviveProMonthly, {credits: PRO_MONTHLY_CREDITS}, locale)}</p> : null}
                        {problem ? <p className="mt-3 text-sm leading-5 text-amber-200" role="alert">{problem.text}</p> : null}
                        {(short || problem?.code === "insufficient_credits") && !store ? (
                            <button
                                type="button"
                                onClick={() => setStore(true)}
                                className="mt-4 min-h-12 w-full rounded-full bg-primary-400 px-5 text-sm font-black text-black transition-colors hover:bg-primary-300"
                                data-testid="ark-revive-get-credits"
                            >
                                {words.getCredits}
                            </button>
                        ) : null}
                        {store ? (
                            <PurchaseChoice needed={cost || 5} balance={balance ?? 0} returnPath="/app/companions" source="ark_revive" onRefresh={refreshBalance} />
                        ) : null}
                        <div className="mt-5 flex flex-col gap-2">
                            {!short && problem?.code !== "insufficient_credits" ? (
                                <button
                                    type="button"
                                    autoFocus
                                    disabled={busy}
                                    onClick={() => void revive()}
                                    className="min-h-12 rounded-full bg-primary-400 px-5 text-sm font-black text-black transition-colors hover:bg-primary-300 disabled:opacity-60"
                                    data-testid="ark-revive-confirm"
                                >
                                    {busy ? words.reviving : words.reviveConfirm}
                                </button>
                            ) : null}
                            <button type="button" disabled={busy} onClick={() => setSheet(false)} className="min-h-11 px-5 text-sm font-bold text-white/60 transition-colors hover:text-white">
                                {words.reviveCancel}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

/**
 * "From the Ark" over an `ark_story` (its real Ark life) or "From the Ark · Last message" over an `ark_farewell`
 * (3.4 C5), then one chip per stat the moment earned ("+1 Speed on your card", `ark_story_meta_v1`). The label opens
 * Ark Lite on the message's own animal (the meta's `animal_id`; the card's while the meta is unread).
 */
export function ArkMessageLabel({kind, messageId, animalId, words, locale, createdAt = null, moment = null}: {
    kind: "ark_story" | "ark_farewell" | "ark_peril";
    messageId: string | null;
    animalId: string | null;
    words: ArkLifeWords;
    locale: string;
    /** When the message came (ISO): "FROM THE ARK · 2 hours ago" (iOS `AnimalArkNoteLabel`, owner 2026-12-21). */
    createdAt?: string | null;
    /** The reader's "a moment ago" (under 45 s). */
    moment?: string | null;
}) {
    const age = arkMessageAge(createdAt, locale, Date.now(), moment);
    // (A peril's message has no story meta: its warning card under it says the rest.)
    const meta = useArkStoryMeta(kind === "ark_peril" ? null : messageId);
    const chips = meta ? arkStatChips(meta.statGains, words, locale) : [];
    return (
        <div className="mb-1 flex flex-wrap items-center gap-1.5 pl-9" data-testid="ark-message-label" data-kind={kind}>
            <Link
                href={arkLiteHref(meta?.animalId ?? animalId)}
                className="inline-flex h-[22px] items-center gap-1 rounded-full bg-primary-400/12 px-2 text-[0.66rem] font-black uppercase tracking-[0.06em] text-primary-200 ring-1 ring-primary-400/25 transition-colors hover:bg-primary-400/20"
            >
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 14h18l-2.2 4.2a2 2 0 0 1-1.8 1.1H7a2 2 0 0 1-1.8-1.1L3 14Z" />
                    <path d="M7 14V9.5h10V14" />
                    <path d="M12 9.5V5.5M10 5.5h4" />
                </svg>
                {kind === "ark_farewell" ? `${words.fromArk} · ${words.lastMessage}` : words.fromArk}
                {age ? <span className="font-semibold normal-case tracking-normal text-white/55" data-testid="ark-message-age">{`· ${age}`}</span> : null}
            </Link>
            {chips.map((chip) => (
                <span key={chip} className="inline-flex h-[22px] items-center rounded-full bg-white/[0.07] px-2 text-[0.66rem] font-bold text-white/80 ring-1 ring-white/10" data-testid="ark-message-stat">{chip}</span>
            ))}
        </div>
    );
}
