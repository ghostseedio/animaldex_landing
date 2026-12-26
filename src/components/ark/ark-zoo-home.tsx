"use client";

import {useEffect, useState} from "react";
import {setArkUpkeepRenew} from "@/app/[locale]/(composited)/ark/ark-upkeep";
import type {ArkLifeWords} from "@/lib/ark-capture-lives";
import {arkCanOfferRelease, arkPlaceDate, arkPlacePrice, arkReleaseDetail, arkZooHome, type ArkCapturePlace} from "@/lib/ark-capture-place";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * The zoo choices in the alive tag's sheet (C34-LEVELS, CLIENT-SPEC 6), for a living animal in the ZOO. Nothing is ever
 * chosen for the owner and nothing is charged by default:
 * - free week (renewal off, its date ahead): "Choose its home", then three rows, none picked: Keep in the zoo (renewal on,
 *   `ark_upkeep_renew_v1`), Release to the wild (free: the sheet's confirm opens), Let it leave the Ark (the default; a
 *   quiet toast says when).
 * - kept (renewal on): a "Renews every month" switch with "Next: Dec 16 · 8 Credits a month", turning it off says it leaves
 *   unless renewed; the release row stays under it.
 * House and farm animals never offer a release: only their renewal switch.
 */

const ROW = "flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white/[0.06] px-4 py-2.5 text-left transition-colors hover:bg-white/[0.1] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";

function OptionRow({title, detail, radio = false, busy = false, disabled = false, onClick, testId}: {title: string; detail: string | null; radio?: boolean; busy?: boolean; disabled?: boolean; onClick?: () => void; testId: string}) {
    return (
        <button type="button" onClick={onClick} disabled={disabled || busy} className={ROW} data-testid={testId}>
            {radio ? (
                <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors motion-reduce:transition-none ${busy ? "border-primary-400" : "border-white/35"}`}>
                    {busy ? <span className="h-2 w-2 rounded-full bg-primary-400" /> : null}
                </span>
            ) : null}
            <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold leading-5 text-white">{title}</span>
                {detail ? <span className="mt-0.5 block text-[13px] leading-[18px] text-white/60">{detail}</span> : null}
            </span>
        </button>
    );
}

/** "Renews every month" as a switch row (the owner turns renewal on or off; `ark_upkeep_renew_v1`), with its caption. */
export function ArkRenewRow({place, words, locale, onChanged, onToggled}: {
    place: ArkCapturePlace;
    words: ArkLifeWords;
    locale: string;
    onChanged: () => void;
    onToggled?: (renew: boolean) => void;
}) {
    const [renew, setRenew] = useState(place.upkeepRenews === true);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => setRenew(place.upkeepRenews === true), [place.upkeepRenews]);
    if (!place.animalId || place.upkeepCredits === null || place.upkeepCredits <= 0) return null;
    const animalId = place.animalId;
    const date = place.upkeepDueAt ? arkPlaceDate(place.upkeepDueAt, locale) : null;
    const price = arkPlacePrice(place.upkeepCredits, place.upkeepPeriodDays, words, locale);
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
            onToggled?.(next);
            onChanged();
        });
    };
    const caption = !date ? null : renew ? fillPluralWords(words.renewNext, {date, price}, locale) : fillPluralWords(words.upkeepLeaves, {date}, locale);
    return (
        <div data-testid="ark-life-sheet-renew" data-renew={renew ? "on" : "off"}>
            <button type="button" role="switch" aria-checked={renew} onClick={toggle} disabled={busy} className={ROW} data-testid="ark-renew-switch">
                <span className="min-w-0 flex-1 text-[16px] font-semibold leading-5 text-white">{words.renewsMonthly}</span>
                {/* A flex track, so a right-to-left page mirrors the knob. */}
                <span aria-hidden="true" className={`flex h-[26px] w-[44px] shrink-0 items-center rounded-full px-[3px] transition-colors motion-reduce:transition-none ${renew ? "justify-end bg-primary-400" : "justify-start bg-white/[0.2]"}`}>
                    <span className="h-5 w-5 rounded-full bg-white shadow" />
                </span>
            </button>
            {caption ? <p className="mt-2 px-1 text-[13px] leading-5 text-white/60" data-testid="ark-renew-caption">{caption}</p> : null}
            {failed ? <p role="alert" className="mt-1 px-1 text-[13px] leading-snug text-[#ffc9b8]">{words.reviveFailed}</p> : null}
        </div>
    );
}

export default function ArkZooHome({place, words, locale, onChanged, onRelease, onLeave, releaseRefusal = null}: {
    place: ArkCapturePlace;
    /** C34-PROFILE: why it can't be released now (lib/ark-release-refusal.ts); the row's detail in place of the general line. */
    releaseRefusal?: string | null;
    words: ArkLifeWords;
    locale: string;
    onChanged: () => void;
    /** Open the sheet's release confirm. */
    /** Null: it waits in the zoo, and its release has its own place (`zoo-wait-bar.tsx`). */
    onRelease: (() => void) | null;
    /** "Let it leave the Ark": the sheet closes and says so quietly. */
    onLeave: (date: string) => void;
}) {
    const home = arkZooHome(place);
    const [view, setView] = useState<"choose" | "kept">(home === "kept" ? "kept" : "choose");
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    // Once kept, it stays the kept view (turning renewal off there says it leaves, not "choose" again).
    useEffect(() => {
        if (home === "kept") setView("kept");
    }, [home]);
    if (!place.animalId || (home !== "choose" && home !== "kept")) return null;
    const animalId = place.animalId;
    const date = place.upkeepDueAt ? arkPlaceDate(place.upkeepDueAt, locale) : null;
    const price = place.upkeepCredits !== null ? arkPlacePrice(place.upkeepCredits, place.upkeepPeriodDays, words, locale) : "";
    const canRelease = arkCanOfferRelease(place);
    const releaseRow = onRelease === null ? null : (
        <OptionRow
            testId="ark-zoo-release"
            title={words.releaseWild}
            detail={place.releaseAvailable !== true && releaseRefusal ? releaseRefusal : arkReleaseDetail(place, words, locale)}
            radio={view === "choose"}
            disabled={!canRelease}
            onClick={onRelease}
        />
    );

    if (view === "kept") {
        return (
            <section className="mt-3 flex flex-col gap-3" data-testid="ark-zoo-home" data-view="kept">
                <ArkRenewRow place={place} words={words} locale={locale} onChanged={onChanged} />
                {releaseRow}
            </section>
        );
    }

    const keep = () => {
        if (busy) return;
        setBusy(true);
        setFailed(false);
        void setArkUpkeepRenew(animalId, true, false).then((ok) => {
            setBusy(false);
            if (!ok) {
                setFailed(true);
                return;
            }
            setView("kept");
            onChanged();
        });
    };
    return (
        <section className="mt-3" data-testid="ark-zoo-home" data-view="choose">
            <h3 className="font-display text-[18px] font-bold leading-6 text-white">{words.chooseHome}</h3>
            {date ? <p className="mt-0.5 text-[13px] leading-5 text-white/60">{fillPluralWords(words.freeWeekEnds, {date}, locale)}</p> : null}
            <div className="mt-3 flex flex-col gap-3" role="group" aria-label={words.chooseHome}>
                <OptionRow testId="ark-zoo-keep" title={words.keepZoo} detail={fillPluralWords(words.keepZooDetail, {price}, locale)} radio busy={busy} onClick={keep} />
                {releaseRow}
                <OptionRow testId="ark-zoo-leave" title={words.leaveArk} detail={date ? fillPluralWords(words.leaveArkDetail, {date}, locale) : null} radio disabled={!date} onClick={() => date && onLeave(date)} />
            </div>
            {failed ? <p role="alert" className="mt-2 text-[13px] leading-snug text-[#ffc9b8]">{words.reviveFailed}</p> : null}
        </section>
    );
}
