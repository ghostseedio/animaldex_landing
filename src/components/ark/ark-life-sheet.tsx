"use client";

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useOptionalAppCredits} from "@/app/[locale]/(authenticated)/app/_components/app-credits";
import {PurchaseChoice} from "@/app/[locale]/(authenticated)/app/_components/purchase-choice";
import ArkDeadChatBar from "@/components/ark/ark-dead-chat-bar";
import {arkLifeTag, arkRevivedNote, type ArkCaptureLife, type ArkLifeWords} from "@/lib/ark-capture-lives";
import {arkEarnLine, decodeArkCaptureEarnings, type ArkCaptureEarnings} from "@/lib/ark-earnings";
import {useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {arkAgeExplainText, arkCanOfferRelease, arkSheetLines, arkUpkeepIsFree, decodeArkCapturePlace, type ArkCapturePlace} from "@/lib/ark-capture-place";
import {arkReleaseKey} from "@/lib/ark-release";
import {arkUpkeepKey, arkUpkeepWords} from "@/lib/ark-upkeep";
import {setArkUpkeepRenew} from "@/app/[locale]/(composited)/ark/ark-upkeep";
import {fillArkWords} from "@/lib/ark-words";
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

/** C34-UPKEEPUI: renewal on or off for a zoo animal that costs upkeep (the server's `ark_upkeep_renew_v1`; the words are the upkeep card's). */
function RenewSwitch({place, onChanged}: {place: ArkCapturePlace; onChanged: () => void}) {
    const words = useMemo(() => arkUpkeepWords(undefined), []);
    const [renew, setRenew] = useState(place.upkeepRenews === true);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => setRenew(place.upkeepRenews === true), [place.upkeepRenews]);
    if (!place.animalId || place.upkeepCredits === null || place.upkeepCredits <= 0) return null;
    const animalId = place.animalId;
    const credits = place.upkeepCredits;
    const toggle = () => {
        if (busy) return;
        const next = !renew;
        setBusy(true);
        setFailed(false);
        setRenew(next);
        void setArkUpkeepRenew(animalId, next, renew).then((ok) => {
            setBusy(false);
            if (!ok) {
                setRenew(!next);
                setFailed(true);
                return;
            }
            onChanged();
        });
    };
    return (
        <div className="mt-2" data-testid="ark-life-sheet-renew" data-renew={renew ? "on" : "off"}>
            <button
                type="button"
                role="switch"
                aria-checked={renew}
                onClick={toggle}
                disabled={busy}
                className="inline-flex max-w-full items-center gap-2 text-left text-[13px] font-semibold leading-5 text-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 disabled:opacity-60"
            >
                {/* A flex track, so a right-to-left page mirrors the knob. */}
                <span aria-hidden="true" className={`flex h-4 w-7 shrink-0 items-center rounded-full px-[2px] transition-colors motion-reduce:transition-none ${renew ? "justify-end bg-primary-400" : "justify-start bg-white/[0.18]"}`}>
                    <span className="h-3 w-3 rounded-full bg-white" />
                </span>
                <span className="min-w-0">{fillArkWords(words.renewLabel, {credits})}</span>
            </button>
            {failed ? <p role="alert" className="mt-1 text-[13px] leading-snug text-[#ffc9b8]">{words.renewFailed}</p> : null}
        </div>
    );
}

export default function ArkLifeSheet({life, words, locale, name, kind, startAt, initialPlace, onClose, onChanged}: {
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
    onClose: () => void;
    /** Something changed on the server (released, restored, revived): the caller reads the life again. */
    onChanged: () => void;
}) {
    const [place, setPlace] = useState<ArkCapturePlace | null | undefined>(initialPlace ?? undefined);
    const [why, setWhy] = useState(false);
    const [earnings, setEarnings] = useState<ArkCaptureEarnings | null | undefined>(undefined);
    const [earnInfo, setEarnInfo] = useState(false);
    const phase2 = useArkPhase2Words();
    const [confirm, setConfirm] = useState<"release" | "restore" | null>(() => (startAt === "release" && arkCanOfferRelease(initialPlace) ? "release" : null));
    const startedRef = useRef(confirm === "release");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<Problem>(null);
    const [done, setDone] = useState<string | null>(null);
    const {balance, refresh, spent} = useBalance(confirm !== null);
    const releaseKey = useMemo(() => arkReleaseKey(), [life.captureId]); // eslint-disable-line react-hooks/exhaustive-deps
    const restoreKey = useMemo(() => arkUpkeepKey(), [life.captureId]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        let live = true;
        void readPlace(life.captureId).then((value) => {
            if (live) setPlace(value);
        });
        void readEarnings(life.captureId).then((value) => {
            if (live) setEarnings(value);
        });
        return () => {
            live = false;
        };
    }, [life.captureId]);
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

    const tag = arkLifeTag(life, words, locale);
    const living = life.status === "alive" || life.status === "recovering";
    // P2: only once the earnings read answered (switch on, function there); zoo's sentence or the wild line.
    const earnLine = living && earnings
        ? arkEarnLine(earnings, place?.place ?? null, phase2.earn, locale)
        : null;
    const revived = arkRevivedNote(life, words, locale);
    const lines = arkSheetLines(life, place ?? null, words, locale);
    const who = name || kind;
    const releaseCredits = place?.releaseCredits ?? null;
    const restoreCredits = place?.restoreCredits ?? null;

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
                {confirm === "release" && releaseCredits !== null ? (
                    <SpendConfirm
                        title={fillPluralWords(words.releaseTitle, {name: who})}
                        body={words.releaseBody}
                        credits={releaseCredits}
                        balance={balance}
                        words={words}
                        busy={busy}
                        problem={problem}
                        confirmLabel={busy ? words.reviving : fillPluralWords(words.releaseConfirm, {credits: releaseCredits}, locale)}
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
                ) : (
                    <>
                        {who ? <h2 className="font-display text-[20px] font-bold leading-6 text-white">{who}</h2> : null}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-semibold leading-5 text-white/85" data-testid="ark-life-sheet-tag">
                            <span>{tag.text}</span>
                            {hearts !== null ? (
                                <span className="tracking-[1px] text-[#ff6b7a]" role="img" aria-label={fillPluralWords(words.heartsLabel, {n: String(hearts)})}>
                                    {Array.from({length: 3}, (_, i) => <span key={i} className={i < hearts ? undefined : "text-white/25"}>♥</span>)}
                                </span>
                            ) : null}
                        </p>
                        {revived ? <p className="mt-0.5 text-[13px] leading-5 text-white/55">{revived}</p> : null}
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
                                <p className="text-sm font-bold text-white">{lines.place.title}</p>
                                <p className="mt-0.5 text-sm leading-6 text-white/70">{lines.place.body}</p>
                                {lines.upkeep.map((line) => <p key={line} className="text-[13px] leading-5 text-white/55">{line}</p>)}
                                {place && place.place === "zoo" && !arkUpkeepIsFree(place) && place.upkeepDueAt && !done ? (
                                    <RenewSwitch place={place} onChanged={() => { void readPlace(life.captureId).then((value) => value && setPlace(value)); onChanged(); }} />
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
                                {place?.area === "zoo" && releaseCredits !== null && !done ? (
                                    place.releaseAvailable ? (
                                        <button type="button" onClick={() => { setProblem(null); setConfirm("release"); }} className={`mt-3 ${SECONDARY}`} data-testid="ark-life-sheet-release">
                                            {fillPluralWords(words.releaseButton, {credits: releaseCredits}, locale)}
                                        </button>
                                    ) : <p className="mt-2 text-[13px] leading-5 text-white/45">{words.releaseNotNow}</p>
                                ) : null}
                            </div>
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
                                    <ArkDeadChatBar captureId={life.captureId} life={life} name={who} kind={kind || who} words={words} onRevived={() => onChanged()} />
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
