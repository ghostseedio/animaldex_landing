"use client";

import ArkProOffer, {setArkProOfferWords} from "@/app/[locale]/(composited)/ark/ark-pro-offer";
import {setArkPro} from "@/ark-scene/pro-gate";
import React, {useEffect, useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import type SiteLink from "@/app/[locale]/_components/link";
import type {ArkAnimal} from "@/ark-scene/types";
import {
    arkUpkeepDate,
    arkUpkeepEnd,
    arkUpkeepEntry,
    arkUpkeepKey,
    arkUpkeepLine,
    arkUpkeepNoticeAnimals,
    arkUpkeepNoticeKind,
    arkUpkeepProblemText,
    arkUpkeepWords,
    decodeArkUpkeepRestore,
    decodeArkUpkeepStatus,
    type ArkUpkeepAnimal,
    type ArkUpkeepProblem,
    type ArkUpkeepRestoreResult,
    type ArkUpkeepStatus,
    type ArkUpkeepWords
} from "@/lib/ark-upkeep";
import {fillArkWords, type ArkWords} from "@/lib/ark-words";

/**
 * Ark upkeep (owner, 2026-11-30; `lib/ark-upkeep.ts`), behind the server's `upkeep` switch: while it is off (or the
 * read fails, or the reader is signed out) nothing here draws.
 *
 * - On the Ark's tap card (loaded lazily from `ark-time-left.tsx`), for the reader's own kept animal aboard: its status,
 *   quietly ("Free on the Ark until 7 Dec" / "Kept on the Ark · renews 6 Jan · 8 Credits"), and renewal on or off.
 *   A zoo animal's Release to the Wild sits right under it (`ark-release.tsx`), the other way off the Ark.
 * - On the capture's card (`components/animal-detail/ark-capture-band.tsx`), for an animal exported from the Ark: why it
 *   left, that the card is still theirs, and "Restore to the Ark · 8 Credits/month" with the sheet that confirms it.
 *
 * - In the reader's notifications (`app/notifications`), under an upkeep notice (20270111100000): a warning's animals
 *   with Keep it / Let it go (renewal on or off, the card's own switch), a "left the Ark" notice's animals with the
 *   restore button and its sheet (`ArkUpkeepNotice`).
 *
 * The price shown is the server's and the restore sends only the animal and a retry key (`/api/ark/upkeep`): nothing
 * here can set what is charged. Out of Credits: a link to the site's Credits page.
 */
export default function ArkUpkeepCard({animal, words: all, locale, link: Link}: {animal: ArkAnimal; words: ArkWords; locale: string; link: ArkLink}) {
    const words = useMemo(() => arkUpkeepWords((all as unknown as {upkeep?: unknown}).upkeep), [all]);
    setArkProOfferWords(all.proOffer);
    const wanted = animal.mine && Boolean(animal.area) && animal.origin !== "born";
    const status = useArkUpkeep(wanted);
    const entry = wanted ? arkUpkeepEntry(status, {animalId: animal.id}) : null;
    if (!status || !entry) return null;
    return <ArkUpkeepRow key={entry.animalId} entry={entry} status={status} words={words} locale={locale} Link={Link} tone="card" />;
}

/**
 * The site's link component, handed in by whoever renders this (the Ark card has it already): imported here it would be
 * shared between this lazy chunk and the Ark page's static JavaScript, and the page's budgeted first load would pay for it.
 */
export type ArkLink = typeof SiteLink;

// MARK: The reader's upkeep, read once for the page

let shared: Promise<ArkUpkeepStatus | null> | null = null;
let latest: ArkUpkeepStatus | null = null;
const listeners = new Set<(status: ArkUpkeepStatus | null) => void>();

function readUpkeep(): Promise<ArkUpkeepStatus | null> {
    shared ??= fetch("/api/ark/upkeep", {credentials: "same-origin", cache: "no-store"})
        .then((response) => (response.ok ? response.json() : null))
        .then((body: {status?: unknown} | null) => decodeArkUpkeepStatus(body?.status))
        .catch(() => null)
        .then((status) => {
            latest = status;
            // GROWTH: the Ark's Pro gate learns it here too (the offer is never shown to a Pro owner).
            if (status) setArkPro(status.pro);
            listeners.forEach((listen) => listen(status));
            // A card opened later reads afresh (a renewal or an export since).
            setTimeout(() => {
                shared = null;
            }, 30_000);
            return status;
        });
    return shared;
}

/** Read again now (after a restore or a renewal change): every card on the page takes the new answer. */
export function refreshArkUpkeep(): Promise<ArkUpkeepStatus | null> {
    shared = null;
    return readUpkeep();
}

/** The reader's upkeep: undefined while unread; null signed out, failed, or with the switch off. */
export function useArkUpkeep(enabled = true): ArkUpkeepStatus | null | undefined {
    const [status, setStatus] = useState<ArkUpkeepStatus | null | undefined>(() => (enabled ? latest ?? undefined : null));
    useEffect(() => {
        if (!enabled) return;
        let live = true;
        const listen = (next: ArkUpkeepStatus | null) => {
            if (live) setStatus(next);
        };
        listeners.add(listen);
        void readUpkeep().then(listen);
        return () => {
            live = false;
            listeners.delete(listen);
        };
    }, [enabled]);
    if (!enabled) return null;
    return status === undefined ? undefined : status?.on ? status : null;
}

/** Change one animal's renewal in the page's copy at once (the server is asked beside it). */
function noteRenew(animalId: string, renew: boolean) {
    if (!latest) return;
    latest = {...latest, animals: latest.animals.map((a) => (a.animalId === animalId ? {...a, renew} : a))};
    const next = latest;
    listeners.forEach((listen) => listen(next));
}

/** Renewal on or off for one animal, as the card's switch does: the page's copy at once, the server beside it. */
export async function setArkUpkeepRenew(animalId: string, renew: boolean, before: boolean): Promise<boolean> {
    noteRenew(animalId, renew);
    try {
        const response = await fetch("/api/ark/upkeep", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "renew", animalId, renew})});
        const body = await response.json().catch(() => null) as {ok?: boolean; renew?: unknown} | null;
        if (body?.ok !== true) throw new Error("refused");
        noteRenew(animalId, body.renew === true);
        return true;
    } catch {
        noteRenew(animalId, before);
        return false;
    }
}

// MARK: Status and renewal (a kept animal aboard)

type RowProps = {entry: ArkUpkeepAnimal; status: ArkUpkeepStatus; words: ArkUpkeepWords; locale: string; Link: ArkLink; tone: "card" | "band"};

/** Its upkeep in one quiet line, and renewal as a switch (not for Pro: free). */
export function ArkUpkeepRow({entry, status, words, locale, Link, tone}: RowProps) {
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const line = arkUpkeepLine(entry, status);
    if (!line) return null;
    const credits = status.credits;
    const text = line.kind === "pro" ? words.pro
        : line.kind === "free" ? fillArkWords(words.freeUntil, {date: arkUpkeepDate(line.until, locale)})
        : line.renew ? fillArkWords(words.keptRenews, {date: arkUpkeepDate(line.until, locale), credits})
        : fillArkWords(words.keptUntil, {date: arkUpkeepDate(line.until, locale)});
    const renew = entry.renew;
    const short = line.kind !== "pro" && renew && status.balance < credits;
    const toggle = () => {
        if (busy) return;
        const next = !renew;
        setBusy(true);
        setFailed(false);
        noteRenew(entry.animalId, next);
        void fetch("/api/ark/upkeep", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "renew", animalId: entry.animalId, renew: next})})
            .then(async (response) => {
                const body = await response.json().catch(() => null) as {ok?: boolean; renew?: unknown} | null;
                if (body?.ok !== true) throw new Error("refused");
                noteRenew(entry.animalId, body.renew === true);
            })
            .catch(() => {
                noteRenew(entry.animalId, renew);
                setFailed(true);
            })
            .finally(() => setBusy(false));
    };
    const card = tone === "card";
    return (
        <div className={card ? "mt-1.5" : ""} data-testid="ark-upkeep" data-state={entry.state} data-renew={renew ? "on" : "off"}>
            <p className={card ? "text-[11.5px] leading-snug text-ink-300" : "text-sm leading-6 text-white/60"}>{text}</p>
            {line.kind !== "pro" && credits > 0 ? (
                <button
                    type="button"
                    role="switch"
                    aria-checked={renew}
                    onClick={toggle}
                    disabled={busy}
                    data-testid="ark-upkeep-renew"
                    className={`mt-1 inline-flex max-w-full items-center gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 disabled:opacity-60 ${card ? "text-[11.5px] leading-snug text-ink-200" : "text-sm leading-6 text-white/75"}`}
                >
                    {/* A flex track, so a right-to-left page mirrors the knob. */}
                    <span aria-hidden="true" className={`flex h-4 w-7 shrink-0 items-center rounded-full px-[2px] transition-colors motion-reduce:transition-none ${renew ? "justify-end bg-primary-400" : "justify-start bg-white/[0.18]"}`}>
                        <span className="h-3 w-3 rounded-full bg-white" />
                    </span>
                    <span className="min-w-0">{fillArkWords(line.kind === "free" ? words.keepAfter : words.renewLabel, {credits})}</span>
                </button>
            ) : null}
            {short ? (
                <p data-testid="ark-upkeep-short" className={`mt-1 ${card ? "text-[11.5px]" : "text-[13px]"} leading-snug text-[#ffc9b8]`}>
                    {fillArkWords(words.renewShort, {credits: status.balance.toLocaleString(locale)})}{" "}
                    <Link href="/app/credits#credits" className="font-bold text-primary-300 underline-offset-2 hover:underline">{words.getCredits}</Link>
                </p>
            ) : null}
            {failed ? <p role="alert" className={`mt-1 ${card ? "text-[11.5px]" : "text-[13px]"} leading-snug text-[#ffc9b8]`}>{words.renewFailed}</p> : null}
        </div>
    );
}

// MARK: Restore (an animal exported from the Ark)

type RestoreProps = {
    entry: ArkUpkeepAnimal;
    status: ArkUpkeepStatus;
    /** Its name in the reader's words ("Golden Retriever"). */
    name: string;
    words: ArkUpkeepWords;
    locale: string;
    Link: ArkLink;
    /** The restore button's look (the capture band's primary). */
    buttonClassName: string;
    /** Called once the reader has seen it go through (the sheet closed): the band reads its state again. */
    onRestored: (restore: ArkUpkeepRestoreResult) => void;
};

/** "Restore to the Ark · 8 Credits/month" and the sheet that confirms it. */
export function ArkUpkeepRestore({entry, status, name, words, locale, Link, buttonClassName, onRestored}: RestoreProps) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<ArkUpkeepProblem | null>(null);
    const [done, setDone] = useState<ArkUpkeepRestoreResult | null>(null);
    // One key for this animal while the card is open: a retry (a lost answer, a second tap) can never charge twice.
    const key = useMemo(() => arkUpkeepKey(), [entry.animalId]); // eslint-disable-line react-hooks/exhaustive-deps
    // A restore made and not yet handed to the band: handed over when the sheet closes, or the band does.
    const pending = useRef<ArkUpkeepRestoreResult | null>(null);
    const handOver = () => {
        const restore = pending.current;
        pending.current = null;
        if (restore) onRestored(restore);
    };
    const handOverRef = useRef(handOver);
    handOverRef.current = handOver;
    useEffect(() => () => handOverRef.current(), []);
    const rootRef = useRef<HTMLDivElement | null>(null);

    const restore = () => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const settle = (answer: {ok: true; restore: ArkUpkeepRestoreResult} | {ok: false; code: ArkUpkeepProblem}) => {
            setBusy(false);
            if (!answer.ok) return setProblem(answer.code);
            setDone(answer.restore);
            pending.current = answer.restore;
        };
        void fetch("/api/ark/upkeep", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "restore", animalId: entry.animalId, clientKey: key})})
            .then(async (response) => {
                const body = await response.json().catch(() => null) as {ok?: boolean; restore?: unknown; code?: unknown} | null;
                const made = body?.ok === true ? decodeArkUpkeepRestore(body.restore) : null;
                settle(made ? {ok: true, restore: made} : {ok: false, code: typeof body?.code === "string" ? body.code as ArkUpkeepProblem : "failed"});
            })
            .catch(() => settle({ok: false, code: "failed"}));
    };

    const pro = status.pro;
    if (!pro && status.credits <= 0) return null;
    return (
        <div ref={rootRef} className="contents">
            <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" data-testid="ark-upkeep-restore" className={buttonClassName}>
                {pro ? words.restorePro : fillArkWords(words.restore, {credits: status.credits})}
                <span aria-hidden="true">→</span>
            </button>
            {open ? (
                <RestoreSheet
                    entry={entry}
                    status={status}
                    name={name}
                    words={words}
                    locale={locale}
                    Link={Link}
                    anchor={rootRef}
                    busy={busy}
                    problem={problem}
                    done={done}
                    onConfirm={restore}
                    onClose={() => {
                        if (busy) return;
                        setOpen(false);
                        handOver();
                    }}
                />
            ) : null}
        </div>
    );
}

type SheetProps = {
    entry: ArkUpkeepAnimal;
    status: ArkUpkeepStatus;
    name: string;
    words: ArkUpkeepWords;
    locale: string;
    Link: ArkLink;
    anchor: React.RefObject<HTMLElement>;
    busy: boolean;
    problem: ArkUpkeepProblem | null;
    done: ArkUpkeepRestoreResult | null;
    onConfirm: () => void;
    onClose: () => void;
};

/** The confirm sheet: a bottom sheet on a phone, a dialog in the middle on a desktop. Escape and the backdrop close it. */
function RestoreSheet({entry, status, name, words, locale, Link, anchor, busy, problem, done, onConfirm, onClose}: SheetProps) {
    const [mounted, setMounted] = useState(false);
    const [place, setPlace] = useState<{dir?: string; lang?: string}>({});
    const firstRef = useRef<HTMLButtonElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        setMounted(true);
        setPlace({dir: anchor.current?.closest("[dir]")?.getAttribute("dir") ?? undefined, lang: anchor.current?.closest("[lang]")?.getAttribute("lang") ?? undefined});
        const before = document.activeElement as HTMLElement | null;
        const frame = window.requestAnimationFrame(() => firstRef.current?.focus({preventScroll: true}));
        return () => {
            window.cancelAnimationFrame(frame);
            before?.focus?.({preventScroll: true});
        };
    }, [anchor]);
    useEffect(() => {
        if (done) firstRef.current?.focus({preventScroll: true});
    }, [done]);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            closeRef.current();
        };
        document.addEventListener("keydown", onKey, true);
        return () => document.removeEventListener("keydown", onKey, true);
    }, []);
    if (!mounted) return null;
    const pro = status.pro;
    const credits = status.credits;
    const short = !pro && status.balance < credits;
    const titleId = `ark-upkeep-title-${entry.animalId}`;
    const seeHref = `/ark?focus=${encodeURIComponent(entry.animalId)}&follow=1&from=capture`;
    const onKeyDown = (event: React.KeyboardEvent) => {
        event.stopPropagation();
        if (event.key !== "Tab") return;
        const focusable = panelRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]");
        if (!focusable?.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    };
    return createPortal(
        <div dir={place.dir} lang={place.lang} className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 md:items-center" data-testid="ark-upkeep-sheet" onClick={onClose} onKeyDown={onKeyDown}>
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                onClick={(event) => event.stopPropagation()}
                className="rows-in max-h-[88svh] w-full overflow-y-auto overscroll-contain rounded-t-2xl border border-line-200 bg-canvas-950 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 text-ink-100 shadow-2xl md:max-w-md md:rounded-2xl md:px-6 md:pb-6 md:pt-5"
            >
                {done ? (
                    <>
                        <h2 id={titleId} data-testid="ark-upkeep-done" aria-live="polite" className="flex items-start gap-2 font-display text-lg font-extrabold leading-tight text-white md:text-xl">
                            <svg viewBox="0 0 16 16" className="mt-[5px] h-4 w-4 shrink-0 text-primary-300" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" /></svg>
                            <span>{fillArkWords(words.done, {animal: name})}</span>
                        </h2>
                        {pro ? <p className="mt-2 text-[13px] leading-snug text-ink-200">{words.pro}</p> : done.paidUntil ? <p className="mt-2 text-[13px] leading-snug text-ink-200">{fillArkWords(words.doneBody, {date: arkUpkeepDate(done.paidUntil, locale), credits})}</p> : null}
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            <Link href={seeHref} data-testid="ark-upkeep-see" className="inline-flex h-10 items-center justify-center rounded-full bg-primary-400 px-4 text-[13.5px] font-bold text-canvas-950 hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300">{words.see} <span aria-hidden="true" className="ml-1">→</span></Link>
                            <button ref={firstRef} type="button" onClick={onClose} className="inline-flex h-10 items-center justify-center rounded-full border border-line-100 px-4 text-[13.5px] font-bold text-ink-100 hover:border-primary-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300">{words.close}</button>
                        </div>
                    </>
                ) : (
                    <>
                        <h2 id={titleId} className="font-display text-lg font-extrabold leading-tight text-white md:text-xl">{fillArkWords(words.sheetTitle, {animal: name})}</h2>
                        <p className="mt-3 text-[13.5px] leading-snug text-ink-100">{pro ? words.sheetBodyPro : fillArkWords(words.sheetBody, {days: status.periodDays, credits})}</p>
                        <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-line-300/60 pt-3">
                            <span data-testid="ark-upkeep-price" className="font-display text-xl font-extrabold text-white">{pro ? words.pricePro : fillArkWords(words.price, {credits: credits.toLocaleString(locale)})}</span>
                            {!pro ? <span data-testid="ark-upkeep-balance" className={`text-[12.5px] ${short ? "font-semibold text-[#ffc9b8]" : "text-ink-300"}`}>{fillArkWords(words.balance, {credits: status.balance.toLocaleString(locale)})}</span> : null}
                        </p>
                        {!pro ? <ArkProOffer reason="upkeep_export" locale={locale} className="mt-3 !max-w-none !shadow-none" /> : null}
                        {short || problem === "insufficient_credits" ? (
                            <p role="alert" data-testid="ark-upkeep-short" className="mt-2 text-[12.5px] leading-snug text-[#ffc9b8]">
                                {fillArkWords(words.noCredits, {credits})}{" "}
                                <Link href="/app/credits#credits" className="font-bold text-primary-300 underline-offset-2 hover:underline">{words.getCredits}</Link>
                            </p>
                        ) : problem ? (
                            <p role="alert" data-testid="ark-upkeep-problem" className="mt-2 text-[12.5px] leading-snug text-[#ffc9b8]">{arkUpkeepProblemText(problem, words, credits)}</p>
                        ) : null}
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={onConfirm}
                                disabled={busy || short}
                                data-testid="ark-upkeep-confirm"
                                className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-full bg-primary-400 px-4 text-[14px] font-bold text-canvas-950 transition-colors hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 disabled:opacity-50 motion-reduce:transition-none"
                            >
                                {busy ? words.confirming : pro ? words.confirmPro : fillArkWords(words.confirm, {credits})}
                            </button>
                            <button ref={firstRef} type="button" onClick={onClose} disabled={busy} data-testid="ark-upkeep-cancel" className="inline-flex h-11 items-center justify-center rounded-full border border-line-100 px-4 text-[14px] font-bold text-ink-100 hover:border-primary-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 disabled:opacity-50">{words.cancel}</button>
                        </div>
                    </>
                )}
            </div>
        </div>,
        document.body
    );
}

// MARK: Under an upkeep notice (the reader's notifications)

let sharedNotices: Promise<Record<string, string[]>> | null = null;

/** Each upkeep notice's animals, by notification id (one read for the page). */
function readUpkeepNotices(): Promise<Record<string, string[]>> {
    sharedNotices ??= fetch("/api/ark/upkeep?notices=1", {credentials: "same-origin", cache: "no-store"})
        .then((response) => (response.ok ? response.json() : null))
        .then((body: {notices?: unknown} | null) => (body?.notices && typeof body.notices === "object" && !Array.isArray(body.notices) ? body.notices as Record<string, string[]> : {}))
        .catch(() => ({}));
    return sharedNotices;
}

/** DEV galleries only (`/dev/ark/upkeep-notice`): answers in place of the reads, for a page with no session. */
export function seedArkUpkeepForGallery(status: ArkUpkeepStatus, notices: Record<string, string[]>) {
    latest = status;
    shared = Promise.resolve(status);
    sharedNotices = Promise.resolve(notices);
}

const NOTICE_PRIMARY = "inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#A7F432] px-3 py-1.5 text-left text-xs font-black text-black/90 transition hover:bg-[#b8f65a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A7F432] disabled:opacity-60";
const NOTICE_QUIET = "inline-flex items-center rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold text-white/75 transition hover:border-white/35 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A7F432] disabled:opacity-60";

/**
 * The actions under an upkeep notice: nothing for any other row, while the switch is off, or for an animal the reader
 * no longer has. `onAct` marks the row read.
 */
export function ArkUpkeepNotice({notificationId, sourceKey, createdAt, locale, Link, onAct}: {
    notificationId: string;
    sourceKey: string | null;
    createdAt: string;
    locale: string;
    Link: ArkLink;
    onAct?: () => void;
}) {
    const kind = arkUpkeepNoticeKind(sourceKey);
    const status = useArkUpkeep(Boolean(kind));
    const [ids, setIds] = useState<string[] | null | undefined>(undefined);
    const [all, setAll] = useState(false);
    // English until `ark.upkeep` is in the locale bundles (ARK_UPKEEP_ENGLISH).
    const words = useMemo(() => arkUpkeepWords(undefined), []);
    useEffect(() => {
        if (!kind) return;
        let live = true;
        void readUpkeepNotices().then((notices) => {
            if (live) setIds(notices[notificationId.toLowerCase()] ?? null);
        });
        return () => {
            live = false;
        };
    }, [kind, notificationId]);
    if (!kind || !status || ids === undefined) return null;
    const animals = arkUpkeepNoticeAnimals(status, kind, ids, createdAt);
    if (!animals.length) return null;
    const shown = all ? animals : animals.slice(0, 3);
    return (
        <div data-testid="ark-upkeep-notice" data-kind={kind} className="space-y-2.5">
            {shown.map((entry) => (
                <NoticeAnimal key={entry.animalId} entry={entry} status={status} words={words} locale={locale} Link={Link} named={animals.length > 1} onAct={onAct} />
            ))}
            {animals.length > shown.length ? (
                <button type="button" onClick={() => setAll(true)} className="text-xs font-bold text-white/60 underline-offset-4 hover:text-white hover:underline">
                    {fillArkWords(words.showAll, {count: animals.length})}
                </button>
            ) : null}
        </div>
    );
}

function NoticeAnimal({entry, status, words, locale, Link, named, onAct}: {
    entry: ArkUpkeepAnimal;
    status: ArkUpkeepStatus;
    words: ArkUpkeepWords;
    locale: string;
    Link: ArkLink;
    named: boolean;
    onAct?: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [letGo, setLetGo] = useState(false);
    const name = entry.species ?? "";
    const credits = status.credits;
    const label = named && name ? <span className="block text-[13px] font-semibold text-white/85">{name}</span> : null;
    if (entry.state === "exported") {
        return (
            <div data-testid="ark-upkeep-notice-animal" data-state="exported" className="space-y-1.5">
                {label}
                <div className="flex flex-wrap items-center gap-2" onClickCapture={onAct}>
                    <ArkUpkeepRestore entry={entry} status={status} name={name} words={words} locale={locale} Link={Link} buttonClassName={NOTICE_PRIMARY} onRestored={() => void refreshArkUpkeep()} />
                </div>
            </div>
        );
    }
    if (status.pro) {
        return <div data-testid="ark-upkeep-notice-animal" data-state="pro">{label}<p className="text-[13px] leading-5 text-white/60">{words.pro}</p></div>;
    }
    const date = arkUpkeepDate(arkUpkeepEnd(entry), locale);
    const set = (renew: boolean) => {
        if (busy) return;
        onAct?.();
        setBusy(true);
        setFailed(false);
        void setArkUpkeepRenew(entry.animalId, renew, entry.renew).then((ok) => {
            setBusy(false);
            if (!ok) return setFailed(true);
            setLetGo(!renew);
        });
    };
    const short = entry.renew && status.balance < credits;
    return (
        <div data-testid="ark-upkeep-notice-animal" data-state={entry.state} data-renew={entry.renew ? "on" : "off"} className="space-y-1.5">
            {label}
            {entry.renew ? (
                <p className="text-[13px] leading-5 text-white/70">{fillArkWords(words.kept, {credits, date})}</p>
            ) : letGo ? (
                <p className="text-[13px] leading-5 text-white/60">{fillArkWords(words.letGone, {date})}</p>
            ) : null}
            {short ? (
                <p className="text-[13px] leading-5 text-[#ffc9b8]">
                    {fillArkWords(words.renewShort, {credits: status.balance.toLocaleString(locale)})}{" "}
                    <Link href="/app/credits#credits" className="font-bold text-primary-300 underline-offset-2 hover:underline">{words.getCredits}</Link>
                </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
                {!entry.renew ? (
                    <button type="button" onClick={() => set(true)} disabled={busy} data-testid="ark-upkeep-keep" className={NOTICE_PRIMARY}>
                        {fillArkWords(words.keepIt, {credits})}
                    </button>
                ) : null}
                {entry.renew || !letGo ? (
                    <button type="button" onClick={() => set(false)} disabled={busy} data-testid="ark-upkeep-let-go" className={NOTICE_QUIET}>{words.letGo}</button>
                ) : null}
            </div>
            {failed ? <p role="alert" className="text-[13px] leading-5 text-[#ffc9b8]">{words.renewFailed}</p> : null}
        </div>
    );
}
