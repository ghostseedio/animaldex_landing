"use client";

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useOptionalAppCredits} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {PurchaseChoice} from "@/app/[locale]/(authenticated)/app/_components/purchase-choice";
import ArkDeadChatBar from "@/components/ark/ark-dead-chat-bar";
import LevelChip, {type LevelActions} from "@/components/card-level/level-chip";
import ArkRightNow, {useArkActivityNow, useArkZoneLabel} from "@/components/ark/ark-right-now";
import {useArkNeeds} from "@/components/ark/use-ark-cards";
import type {ArkAroundMentionRequest} from "@/components/ark/ark-around-panel";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {arkAroundArtSlug} from "@/lib/ark-around-me";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkNeedsCard} from "@/lib/ark-cards/types";
import {arkLifeTag, arkRevivedNote, type ArkCaptureLife, type ArkLifeWords} from "@/lib/ark-capture-lives";
import {arkEarnLine, decodeArkCaptureEarnings, type ArkCaptureEarnings} from "@/lib/ark-earnings";
import {useZooPlace} from "@/components/ark/ark-places";
import {useHeartNumbers, useSurvivalOn} from "@/components/survival/survival-config";
import {heartsAria} from "@/lib/heart-numbers";
import {survival36Words} from "@/lib/survival-36-words";
import ArkZooHome, {ArkRenewRow} from "@/components/ark/ark-zoo-home";
import {useZooWait} from "@/components/ark/use-zoo-wait";
import ZooWaitBar from "@/components/ark/zoo-wait-bar";
import {useAppShellChrome, useArkPhase2Words, useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {arkReleaseRefusalLine} from "@/lib/ark-release-refusal";
import {arkAgeExplainText, arkCanOfferRelease, arkIsReleased, arkPlaceLine, arkPlaceWord, arkSheetLines, arkUpkeepIsFree, arkZooHome, decodeArkCapturePlace, type ArkCapturePlace} from "@/lib/ark-capture-place";
import {arkReleaseKey} from "@/lib/ark-release";
import {arkUpkeepKey} from "@/lib/ark-upkeep";
import {arkCanOfferZooReturn, arkZooReturnCredits, arkZooReturnOutcome, arkZooReturnUnavailable, markArkZooReturnUnavailable} from "@/lib/ark-zoo-return";
import {showAppToast} from "@/lib/app-toast";
import {getSessionWeights, loadCardXpWeights} from "@/lib/card-level-client";
import type {CardXpWeights} from "@/lib/card-level";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * The alive tag's sheet (3.4 round 3 R4, R12): tapping the tag on any status opens it.
 * - alive / recovering: where it lives (wild: finds its own food, can be hunted; zoo: keepers feed it, safe, the upkeep
 *   and its next date), its age (tap: why Ark ages run fast), and for a zoo animal "Release to the wild" (the server's
 *   price, a confirm with the balance, `/api/ark/release` with a retry key; short of Credits: the Credit store).
 * - not aboard: one line of why (S7's reason) and what to do: bring it back for the upkeep price (`/api/ark/upkeep`
 *   restore, free with Pro), catch another, or catch a different animal (its pair is full).
 * - gone: the dead chat's revive bar (D4: revive with a heart, or catch another).
 * S7 (`/api/app/ark/place`) is read when the sheet opens; without it, only S1's lines (the tag, the age, gone's revive).
 * C34-FOLLOWUPS 4: a released animal (living wild, came out of the zoo; alive) offers "Back into the zoo · 8 Credits" (free with
 * Pro): a confirm, then `/api/ark/upkeep` `zoo_return` with a retry key (`ark_zoo_return_v1`). The button hides while the server
 * lacks the function or its switch is off (`lib/ark-zoo-return.ts`).
 * C34-UPKEEPUI: the upkeep lines' own door (the reveal's "Release to the wild" opens straight on the release confirm,
 * `startAt`), and, for a zoo animal that costs upkeep, the renewal switch (`ark_upkeep_renew_v1`): at its date it leaves
 * the Ark unless renewing, and nothing is charged without the owner's renewal.
 */

type Problem = {text: string; short: boolean} | null;

async function readPlace(captureId: string): Promise<ArkCapturePlace | null> {
    try {
        const response = await fetch(`/api/app/ark/place?captures=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) return null;
        const body = await response.json() as {places?: Record<string, unknown>};
        return decodeArkCapturePlace(body.places?.[captureId.toLowerCase()]);
    } catch {
        return null;
    }
}

/** P2: what the card's wild animal earned (null: no line; the read missing, off or failed). */
async function readEarnings(captureId: string): Promise<ArkCaptureEarnings | null> {
    try {
        const response = await fetch(`/api/app/ark/earnings?captures=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) return null;
        const body = await response.json() as {available?: boolean; earnings?: Record<string, unknown>};
        if (!body.available) return null;
        return decodeArkCaptureEarnings(body.earnings?.[captureId.toLowerCase()]) ?? null;
    } catch {
        return null;
    }
}

function useBalance(open: boolean) {
    const credits = useOptionalAppCredits();
    const [read, setRead] = useState<number | null>(null);
    const refresh = useCallback(() => {
        void fetch("/api/app/billing/status", {cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {balance?: number} | null) => {
                if (typeof body?.balance !== "number") return;
                setRead(body.balance);
                credits?.setBalance(body.balance);
            })
            .catch(() => undefined);
    }, [credits]);
    useEffect(() => {
        if (open) refresh();
    }, [open, refresh]);
    const balance = credits?.balance ?? read;
    const spent = (n: number) => {
        if (n <= 0) return;
        credits?.applyDelta(-n);
        setRead((current) => (current === null ? null : Math.max(0, current - n)));
    };
    return {balance, refresh, spent};
}

const PRIMARY = "min-h-12 w-full rounded-full bg-primary-400 px-5 text-sm font-black text-black transition-colors hover:bg-primary-300 disabled:opacity-60";
const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-full border border-white/15 px-4 text-sm font-bold text-white transition-colors hover:bg-white/[0.06]";

/** A spend's confirm: what it does, the price and the balance, then confirm; short of Credits, the Credit store. */
function SpendConfirm({title, body, credits, balance, words, busy, problem, confirmLabel, onConfirm, onCancel, onRefresh, source}: {
    title: string;
    body: string;
    credits: number;
    balance: number | null;
    words: ArkLifeWords;
    busy: boolean;
    problem: Problem;
    confirmLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
    onRefresh: () => void;
    source: string;
}) {
    const [store, setStore] = useState(false);
    const short = credits > 0 && balance !== null && balance < credits;
    return (
        <div data-testid="ark-life-sheet-confirm">
            <h3 className="font-display text-[18px] font-bold leading-6 text-white">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-white/75">{body}</p>
            {credits > 0 && balance !== null ? <p className="mt-1 text-sm font-semibold tabular-nums text-white">{fillPluralWords(words.reviveBalance, {balance: balance.toLocaleString()})}</p> : null}
            {problem ? <p className="mt-3 text-sm leading-5 text-amber-200" role="alert">{problem.text}</p> : null}
            {(short || problem?.short) && !store ? (
                <button type="button" onClick={() => setStore(true)} className={`mt-4 ${PRIMARY}`} data-testid="ark-life-sheet-get-credits">{words.getCredits}</button>
            ) : null}
            {store ? <PurchaseChoice needed={credits} balance={balance ?? 0} returnPath="/app/collection" source={source} onRefresh={onRefresh} /> : null}
            <div className="mt-4 flex flex-col gap-2">
                {!short && !problem?.short ? (
                    <button type="button" autoFocus disabled={busy} onClick={onConfirm} className={PRIMARY} data-testid="ark-life-sheet-spend">{confirmLabel}</button>
                ) : null}
                <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 px-5 text-sm font-bold text-white/60 transition-colors hover:text-white">{words.reviveCancel}</button>
            </div>
        </div>
    );
}

export default function ArkLifeSheet({life, words, locale, name, kind, startAt, initialPlace, chatRows, onClose, onChanged}: {
    life: ArkCaptureLife;
    words: ArkLifeWords;
    locale: string;
    /** The card's animal's name ("Luna", "Red Fox"); empty when the caller doesn't know it. */
    name: string;
    /** Its kind ("Red Fox"), for "catch another Red Fox". */
    kind: string;
    /** C34-UPKEEPUI: "release" opens straight on the release confirm (the reveal's "Release to the wild"), once S7 says it can go. */
    startAt?: "release";
    /** The caller's own copy of S7's place, so the sheet opens on it at once (it is read again beside). */
    initialPlace?: ArkCapturePlace | null;
    /**
     * Opened from the chat's header pill (the owner, 2026-12-18): the bar shows only the glyph and the hearts, so the level
     * chip and the zoo / upkeep line, which stood in and under the bar, are rows here. `levelActions`: where the level sheet's
     * rows go in that chat.
     */
    chatRows?: {
        levelActions?: Partial<LevelActions>;
        /** "Right now" (the owner, 2026-12-19, as iOS): the chat's needs read, last known while offline, and its words. */
        rightNow?: {card: ArkNeedsCard | null; stale: boolean; words: ArkCardWords; title: string};
        /** "See it in the Ark": opens the Ark beside the chat (where the chat has one). */
        seeInArk?: {label: string; onOpen: () => void} | null;
        /** A radar dot's "Make friends" / "Run away" (AROUND-ME): the chat puts the @mention in its message bar. Absent: the radar has no buttons. */
        aroundMention?: (request: ArkAroundMentionRequest) => void;
    };
    onClose: () => void;
    /** Something changed on the server (released, restored, revived): the caller reads the life again. */
    onChanged: () => void;
}) {
    const numbers = useHeartNumbers();
    const [readAt, setPlace] = useState<ArkCapturePlace | null | undefined>(initialPlace ?? undefined);
    const place = useZooPlace(readAt);
    const economy = useSurvivalOn(Boolean(readAt), "economy");
    const [why, setWhy] = useState(false);
    const [earnings, setEarnings] = useState<ArkCaptureEarnings | null | undefined>(undefined);
    const [earnInfo, setEarnInfo] = useState(false);
    // C34-LEVELS: the server's XP weights ("Zoo animals earn 2 XP a day. Wild ones earn up to 25."), once per session.
    const [weights, setWeights] = useState<CardXpWeights | null>(() => getSessionWeights());
    const phase2 = useArkPhase2Words();
    const [confirm, setConfirm] = useState<"release" | "restore" | "zoo_return" | null>(() => (startAt === "release" && arkCanOfferRelease(initialPlace) ? "release" : null));
    const startedRef = useRef(confirm === "release");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<Problem>(null);
    const [done, setDone] = useState<string | null>(null);
    const {balance, refresh, spent} = useBalance(confirm !== null);
    const releaseKey = useMemo(() => arkReleaseKey(), [life.captureId]); // eslint-disable-line react-hooks/exhaustive-deps
    const restoreKey = useMemo(() => arkUpkeepKey(), [life.captureId]); // eslint-disable-line react-hooks/exhaustive-deps
    // One key per open sheet for the zoo return: a retry (a lost answer, a second tap) can never charge twice.
    const zooReturnKey = useMemo(() => arkUpkeepKey(), [life.captureId]); // eslint-disable-line react-hooks/exhaustive-deps
    const [zooReturnGone, setZooReturnGone] = useState(() => arkZooReturnUnavailable());

    useEffect(() => {
        let live = true;
        void readPlace(life.captureId).then((value) => {
            if (live) setPlace(value);
        });
        void readEarnings(life.captureId).then((value) => {
            if (live) setEarnings(value);
        });
        void loadCardXpWeights().then((value) => {
            if (live && value) setWeights(value);
        });
        return () => {
            live = false;
        };
    }, [life.captureId]);
    // C34-PROFILE: a zoo animal that can't be released says why (release_quote_v1 + S-P2), one line instead of a button.
    const [refusal, setRefusal] = useState<{reasons: string[]; alone: boolean | null; nextAt: string | null} | null>(null);
    const refusalAnimal = place && place.area === "zoo" && place.releaseAvailable === false && place.animalId ? place.animalId : null;
    useEffect(() => {
        if (!refusalAnimal) return;
        let live = true;
        void fetch(`/api/ark/release?animal=${encodeURIComponent(refusalAnimal)}`, {credentials: "same-origin", cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {quote?: {reasons?: unknown; nextAt?: unknown} | null; alone?: unknown} | null) => {
                const quote = body?.quote;
                if (!live || !quote || !Array.isArray(quote.reasons)) return;
                setRefusal({
                    reasons: quote.reasons.filter((value): value is string => typeof value === "string"),
                    alone: typeof body?.alone === "boolean" ? body.alone : null,
                    nextAt: typeof quote.nextAt === "string" ? quote.nextAt : null
                });
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [refusalAnimal]);
    useEffect(() => {
        if (startAt !== "release" || startedRef.current || !arkCanOfferRelease(place)) return;
        startedRef.current = true;
        setProblem(null);
        setConfirm("release");
    }, [startAt, place]);
    useEffect(() => {
        const escape = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !busy) onClose();
        };
        document.addEventListener("keydown", escape);
        return () => document.removeEventListener("keydown", escape);
    }, [busy, onClose]);

    // It waits in the zoo until its release: the bar says when, and the only way to release it now is the bar's own.
    const zooWait = useZooWait(place?.place === "zoo" && place.area === "zoo" ? life.captureId : null);

    const released = arkIsReleased(place);
    const tag = arkLifeTag(life, words, locale, undefined, released);
    const living = life.status === "alive" || life.status === "recovering";
    // P2: only once the earnings read answered (switch on, function there); zoo's sentence or the wild line.
    const earnLine = living && earnings
        ? arkEarnLine(earnings, place?.place ?? null, phase2.earn, locale, Date.now(), weights)
        : null;
    const revived = arkRevivedNote(life, words, locale);
    const lines = arkSheetLines(life, place ?? null, words, locale);
    // With the economy on, one true line for where it lives.
    const trueLine = !economy || !place?.place ? null
        : survival36Words(locale)[place.place === "wild" ? "wildPlace" : place.area === "house" ? "homePlace" : place.area === "farm" ? "farmPlace" : "zooLine"];
    // The line that stood under the chat's bar ("Lives in the Ark zoo · kept until Dec 16, then 8 Credits a month"), now a row here.
    const chatLine = chatRows && living ? arkPlaceLine(place, words, locale, "dated") : null;
    // "The grassland · Wild": the habitat the Ark's header gives, then the place the card knows.
    // (The owner, 2026-12-19, as iOS: the drawer's "Right now" is where it is, what it is doing, its needs, who lives around it, its day
    // and its life, wherever the drawer opens. The chat brings its own needs read; anywhere else the drawer reads them itself.)
    const zoneLabel = useArkZoneLabel(living ? life.animalId : null, locale);
    const activityNow = useArkActivityNow(living ? life.captureId : null, locale);
    const ownNeeds = useArkNeeds({captureId: life.captureId, locale, enabled: living && !chatRows?.rightNow, pushed: null});
    const matchWords = useMatchWords();
    const shellCardWords = useAppShellChrome().companionWords?.ark.cards ?? ARK_CARD_WORDS_EN;
    const rightNow = chatRows?.rightNow ?? {card: ownNeeds.card, stale: ownNeeds.stale, words: shellCardWords, title: matchWords.rightNow};
    const rightNowPlace = [zoneLabel, arkPlaceWord(place, words)].filter((part): part is string => Boolean(part)).join(" · ") || null;
    const who = name || kind;
    const releaseCredits = place?.releaseCredits ?? null;
    const refusalLine = place && place.releaseAvailable === false
        ? arkReleaseRefusalLine({reasons: refusal?.reasons ?? place.releaseReasons, alone: refusal?.alone ?? null, nextAt: refusal?.nextAt ?? null, animal: kind || name, locale}, words)
        : null;
    const restoreCredits = place?.restoreCredits ?? null;
    const zooHome = arkZooHome(place);
    const zooChoices = zooHome === "choose" || zooHome === "kept";
    // C34-FOLLOWUPS 4: "Back into the zoo" for a released animal (hidden once the server said it cannot).
    const canZooReturn = !done && !economy && arkCanOfferZooReturn(life, place, zooReturnGone);
    const zooReturnCredits = arkZooReturnCredits(place);

    const release = async () => {
        if (!place?.animalId || releaseCredits === null) return;
        setBusy(true);
        setProblem(null);
        try {
            const response = await fetch("/api/ark/release", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({animalId: place.animalId, clientKey: releaseKey})});
            const body = await response.json().catch(() => ({})) as {ok?: boolean; code?: string};
            if (!response.ok || body.ok !== true) {
                const short = body.code === "insufficient_credits";
                setProblem({short, text: short ? fillPluralWords(words.releaseShort, {credits: releaseCredits, name: who}, locale) : body.code && body.code !== "failed" ? words.releaseNotNow : words.reviveFailed});
                if (short) refresh();
                return;
            }
            spent(releaseCredits);
            setConfirm(null);
            setDone(fillPluralWords(words.releaseDone, {name: who}));
            setPlace(await readPlace(life.captureId));
            onChanged();
        } catch {
            setProblem({short: false, text: words.reviveFailed});
        } finally {
            setBusy(false);
        }
    };

    const restore = async () => {
        if (!place?.animalId || restoreCredits === null) return;
        setBusy(true);
        setProblem(null);
        try {
            const response = await fetch("/api/ark/upkeep", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "restore", animalId: place.animalId, clientKey: restoreKey})});
            const body = await response.json().catch(() => ({})) as {ok?: boolean; code?: string};
            if (!response.ok || body.ok !== true) {
                const short = body.code === "insufficient_credits";
                setProblem({short, text: short ? fillPluralWords(words.restoreShort, {credits: restoreCredits, name: who}, locale) : words.reviveFailed});
                if (short) refresh();
                return;
            }
            spent(restoreCredits);
            setConfirm(null);
            setDone(fillPluralWords(words.restoreDone, {name: who}));
            onChanged();
        } catch {
            setProblem({short: false, text: words.reviveFailed});
        } finally {
            setBusy(false);
        }
    };

    const zooReturn = async () => {
        if (!place?.animalId) return;
        setBusy(true);
        setProblem(null);
        try {
            const response = await fetch("/api/ark/upkeep", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "zoo_return", animalId: place.animalId, clientKey: zooReturnKey})});
            const outcome = arkZooReturnOutcome(response.ok, await response.json().catch(() => null));
            if (outcome.kind === "unavailable") {
                // Not there yet (or switched off): the button goes and nothing is said.
                markArkZooReturnUnavailable();
                setZooReturnGone(true);
                setConfirm(null);
                return;
            }
            if (outcome.kind === "short") {
                setProblem({short: true, text: fillPluralWords(words.restoreShort, {credits: zooReturnCredits, name: who}, locale)});
                refresh();
                return;
            }
            if (outcome.kind === "failed") {
                setProblem({short: false, text: words.reviveFailed});
                return;
            }
            spent(outcome.creditsSpent);
            setConfirm(null);
            setDone(fillPluralWords(words.zooReturnDone, {name: who}));
            setPlace(await readPlace(life.captureId));
            onChanged();
        } catch {
            setProblem({short: false, text: words.reviveFailed});
        } finally {
            setBusy(false);
        }
    };

    const hearts = tag.hearts !== null && tag.tone !== "gone" && tag.tone !== "off" ? Math.max(0, Math.min(3, tag.hearts)) : null;
    return (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 sm:items-center" onClick={() => !busy && onClose()} role="presentation">
            <div
                role="dialog"
                aria-modal="true"
                aria-label={who || tag.text}
                className="max-h-[88svh] w-full max-w-md overflow-y-auto border-t border-white/12 bg-[#0b0b0b] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-5 font-sans sm:border"
                onClick={(event) => event.stopPropagation()}
                data-testid="ark-life-sheet"
                data-status={life.status}
            >
                {confirm === "release" && releaseCredits !== null && !zooWait ? (
                    <SpendConfirm
                        title={fillPluralWords(words.releaseTitle, {name: who})}
                        body={words.releaseBody}
                        credits={releaseCredits}
                        balance={balance}
                        words={words}
                        busy={busy}
                        problem={problem}
                        confirmLabel={busy ? words.reviving : releaseCredits === 0 ? words.releaseForFree : fillPluralWords(words.releaseConfirm, {credits: releaseCredits}, locale)}
                        onConfirm={() => void release()}
                        onCancel={() => { setConfirm(null); setProblem(null); }}
                        onRefresh={refresh}
                        source="ark_release"
                    />
                ) : confirm === "restore" && restoreCredits !== null ? (
                    <SpendConfirm
                        title={fillPluralWords(words.restoreTitle, {name: who})}
                        body={fillPluralWords(words.restoreBody, {days: place?.upkeepPeriodDays ?? 30}, locale)}
                        credits={restoreCredits}
                        balance={balance}
                        words={words}
                        busy={busy}
                        problem={problem}
                        confirmLabel={busy ? words.reviving : words.restoreConfirm}
                        onConfirm={() => void restore()}
                        onCancel={() => { setConfirm(null); setProblem(null); }}
                        onRefresh={refresh}
                        source="ark_upkeep_restore"
                    />
                ) : confirm === "zoo_return" && canZooReturn ? (
                    <SpendConfirm
                        title={words.zooReturnTitle}
                        body={zooReturnCredits === 0 ? words.zooReturnBodyPro : words.zooReturnBody}
                        credits={zooReturnCredits}
                        balance={balance}
                        words={words}
                        busy={busy}
                        problem={problem}
                        confirmLabel={busy ? words.reviving : zooReturnCredits === 0 ? words.zooReturnTitle : fillPluralWords(words.zooReturnButton, {credits: zooReturnCredits}, locale)}
                        onConfirm={() => void zooReturn()}
                        onCancel={() => { setConfirm(null); setProblem(null); }}
                        onRefresh={refresh}
                        source="ark_zoo_return"
                    />
                ) : (
                    <>
                        {who ? <h2 className="font-display text-[20px] font-bold leading-6 text-white">{who}</h2> : null}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-semibold leading-5 text-white/85" data-testid="ark-life-sheet-tag">
                            <span>{tag.text}</span>
                            {hearts !== null ? (
                                <span className="tracking-[1px] text-[#ff6b7a]" role="img" aria-label={heartsAria(words.heartsLabel, hearts, numbers.max)}>
                                    {Array.from({length: Math.max(numbers.max ?? 3, hearts)}, (_, i) => <span key={i} className={i < hearts ? undefined : "text-white/25"}>♥</span>)}
                                </span>
                            ) : null}
                        </p>
                        {revived ? <p className="mt-0.5 text-[13px] leading-5 text-white/55">{revived}</p> : null}
                        {living ? (
                            <ArkRightNow
                                title={rightNow.title}
                                placeText={rightNowPlace}
                                activity={activityNow}
                                card={rightNow.card}
                                stale={rightNow.stale}
                                words={rightNow.words}
                                locale={locale}
                                captureId={life.captureId}
                                chance={place?.place === "wild"}
                                centreName={who}
                                centreArt={kind || who ? arkNamedIconUrl(arkAroundArtSlug(kind || who)) : null}
                                onAroundMention={chatRows?.aroundMention}
                                onSurvivalTaken={onClose}
                            />
                        ) : null}
                        {chatRows && living ? (
                            <div className="mt-3 flex items-center gap-2" data-testid="ark-life-sheet-level">
                                <LevelChip captureId={life.captureId} xp={null} own name={who} kind={kind || who} actions={chatRows.levelActions} />
                            </div>
                        ) : null}
                        {done ? <p className="mt-3 text-sm font-semibold leading-5 text-primary-300" role="status">{done}</p> : null}

                        {lines.age ? (
                            <div className="mt-3">
                                <button type="button" onClick={() => setWhy((value) => !value)} aria-expanded={why} aria-label={`${lines.age} · ${words.ageHow}`} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/80 underline decoration-white/30 underline-offset-4 hover:text-white" data-testid="ark-life-sheet-age">
                                    {lines.age}
                                    <span aria-hidden="true" className="grid h-4 w-4 place-items-center rounded-full border border-white/35 text-[10px] font-black leading-none">i</span>
                                </button>
                                {why ? <p className="mt-1.5 text-[13px] leading-5 text-white/65" data-testid="ark-life-sheet-age-why">{arkAgeExplainText(words, place, locale)}</p> : null}
                            </div>
                        ) : null}

                        {lines.place ? (
                            <div className="mt-4 border-t border-white/10 pt-3" data-testid="ark-life-sheet-place" data-place={place?.place ?? ""}>
                                {chatLine ? <p className="mb-1.5 text-[13px] font-semibold leading-5 text-white/85" data-testid="ark-life-sheet-place-line">{chatLine}</p> : null}
                                <p className="text-sm font-bold text-white">{lines.place.title}</p>
                                <p className="mt-0.5 text-sm leading-6 text-white/70">{trueLine ?? lines.place.body}</p>
                                {zooWait ? (
                                    <ZooWaitBar
                                        wait={zooWait}
                                        captureId={life.captureId}
                                        name={who}
                                        locale={locale}
                                        className="mt-3"
                                        onReleased={() => {
                                            setDone(fillPluralWords(words.releaseDone, {name: who}));
                                            void readPlace(life.captureId).then((value) => value && setPlace(value));
                                            onChanged();
                                        }}
                                    />
                                ) : null}
                                {lines.releasedOn ? <p className="text-[13px] leading-5 text-white/55" data-testid="ark-life-sheet-released">{lines.releasedOn}</p> : null}
                                {zooChoices ? null : lines.upkeep.map((line) => <p key={line} className="text-[13px] leading-5 text-white/55">{line}</p>)}
                                {place && zooChoices && !done ? (
                                    <ArkZooHome
                                        place={place}
                                        words={words}
                                        locale={locale}
                                        onChanged={() => { void readPlace(life.captureId).then((value) => value && setPlace(value)); onChanged(); }}
                                        onRelease={zooWait ? null : () => { setProblem(null); setConfirm("release"); }}
                                        releaseRefusal={refusalLine}
                                        onLeave={(date) => {
                                            showAppToast({text: fillPluralWords(words.leavesOnToast, {date}, locale)});
                                            onClose();
                                        }}
                                    />
                                ) : place && place.place === "zoo" && !arkUpkeepIsFree(place) && place.upkeepDueAt && !done ? (
                                    <div className="mt-3">
                                        <ArkRenewRow place={place} words={words} locale={locale} onChanged={() => { void readPlace(life.captureId).then((value) => value && setPlace(value)); onChanged(); }} />
                                    </div>
                                ) : null}
                                {earnLine ? (
                                    <div className="mt-2" data-testid="ark-life-sheet-earn" data-points={earnings?.todayPoints ?? ""}>
                                        <button type="button" onClick={() => setEarnInfo((open) => !open)} aria-expanded={earnInfo} className="inline-flex items-center gap-1.5 text-left text-[13px] font-semibold leading-5 text-amber-200/90">
                                            <span>{earnLine}</span>
                                            <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/35 text-[10px] font-black leading-none text-white/70">i</span>
                                            <span className="sr-only">{phase2.earn.infoLabel}</span>
                                        </button>
                                        {earnInfo ? <p className="mt-1 text-[13px] leading-5 text-white/60" data-testid="ark-life-sheet-earn-info">{phase2.earn.info}</p> : null}
                                    </div>
                                ) : null}
                                {canZooReturn ? (
                                    <button type="button" onClick={() => { setProblem(null); setConfirm("zoo_return"); }} className={`mt-3 ${SECONDARY}`} data-testid="ark-life-sheet-zoo-return">
                                        {zooReturnCredits === 0 ? words.zooReturnTitle : fillPluralWords(words.zooReturnButton, {credits: zooReturnCredits}, locale)}
                                    </button>
                                ) : null}
                                {place?.area === "zoo" && !zooWait && (releaseCredits !== null || refusalLine) && !done && !zooChoices ? (
                                    place.releaseAvailable && releaseCredits !== null ? (
                                        <button type="button" onClick={() => { setProblem(null); setConfirm("release"); }} className={`mt-3 ${SECONDARY}`} data-testid="ark-life-sheet-release">
                                            {releaseCredits === 0 ? words.releaseWild : fillPluralWords(words.releaseButton, {credits: releaseCredits}, locale)}
                                        </button>
                                    ) : refusalLine ? <p className="mt-2 text-[13px] leading-5 text-white/60" data-testid="ark-life-sheet-release-refusal">{refusalLine}</p> : null
                                ) : null}
                            </div>
                        ) : null}

                        {chatRows?.seeInArk && living ? (
                            <button
                                type="button"
                                onClick={() => { chatRows.seeInArk?.onOpen(); onClose(); }}
                                className={`mt-4 ${SECONDARY}`}
                                data-testid="ark-life-sheet-see-in-ark"
                            >
                                {chatRows.seeInArk.label}
                            </button>
                        ) : null}

                        {lines.why ? (
                            <div className="mt-4 border-t border-white/10 pt-3" data-testid="ark-life-sheet-why" data-reason={place?.notAboardReason ?? ""}>
                                <p className="text-sm leading-6 text-white/75">{lines.why}</p>
                                {!done && lines.action === "restore" && restoreCredits !== null ? (
                                    <button type="button" onClick={() => { setProblem(null); setConfirm("restore"); }} className={`mt-3 ${SECONDARY}`} data-testid="ark-life-sheet-restore">
                                        {restoreCredits > 0 ? fillPluralWords(words.restoreButton, {credits: restoreCredits}, locale) : words.restoreButtonFree}
                                    </button>
                                ) : null}
                                {lines.action === "catch" || lines.action === "catch_other" || lines.action === "restore" ? (
                                    <Link href="/app/capture" className={`mt-3 ${lines.action === "restore" ? "ml-2" : ""} ${SECONDARY}`} data-testid="ark-life-sheet-catch">
                                        {lines.action === "catch_other" ? words.catchOther : words.recatchButton}
                                    </Link>
                                ) : null}
                            </div>
                        ) : null}

                        {life.status === "gone" ? (
                            <div className="mt-4">
                                {who ? (
                                    <ArkDeadChatBar captureId={life.captureId} life={life} name={who} kind={kind || who} words={words} onRevived={() => onChanged()} onOpenChat={onClose} />
                                ) : (
                                    <Link href={`/app/capture?recatch=${encodeURIComponent(life.captureId)}`} className={SECONDARY}>{words.recatchButton}</Link>
                                )}
                            </div>
                        ) : null}

                        <button type="button" onClick={onClose} className="mt-5 min-h-11 w-full px-5 text-sm font-bold text-white/60 transition-colors hover:text-white" data-testid="ark-life-sheet-close">{words.sheetClose}</button>
                    </>
                )}
            </div>
        </div>
    );
}
