"use client";

/**
 * The Survival panel (~/AnimalDex-work/survival/SPEC.md), one component for the web card and the web Ark's animal panel:
 * place, hearts, Credits today and in total, its chance as a word, upkeep, stats, "What helps", a big Talk button, and
 * release / go wild / stay home; a dead animal's death card; the boarding steps while it is on its way. Drawn only
 * from `survival_card_v1`, which is null while `survival_flow` is off.
 */

import React, {useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {arkReleaseKey, arkReleaseQuoteFromApi, arkReleaseResultFromApi} from "@/lib/ark-release";
import {survivalBoarding, survivalCredits, survivalDaysUntil, survivalStepsDone, SURVIVAL_SLOW_MS, type SurvivalCard} from "@/lib/survival";
import {survivalReplayHref} from "@/lib/survival-replay";
import {survivalWords, type SurvivalWords} from "@/lib/survival-words";

export type SurvivalPanelProps = {
    card: SurvivalCard;
    captureId: string;
    /** Its Ark animal, for "Show in Ark" and "Release now"; null until known. */
    animalId: string | null;
    name: string;
    /** Its species page slug: Talk's link where no `onTalk` is given. */
    slug: string | null;
    locale: string;
    /** "card": a full-width band on the capture's card. "ark": inside the Ark's animal panel, compact. */
    variant: "card" | "ark";
    onTalk?: (() => void) | null;
    onChanged: () => void;
    /** When the capture was made (ISO): after 15 minutes boarding, the line stops promising minutes. */
    since?: string | null;
};

const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";
const PRIMARY = `inline-flex min-h-12 items-center justify-center rounded-full bg-primary-400 px-5 text-base font-black text-black transition-colors hover:bg-primary-300 disabled:opacity-50 ${FOCUS}`;
const SECOND = `inline-flex min-h-10 items-center justify-center rounded-full border border-white/20 px-4 text-sm font-bold text-white transition-colors hover:border-primary-400 disabled:opacity-50 ${FOCUS}`;
const LABEL = "text-[10.5px] font-bold uppercase tracking-[0.12em] text-white/50";

export function SurvivalHearts({hearts, max, label}: {hearts: number; max: number; label: string}) {
    return (
        <span role="img" aria-label={`${label}: ${hearts}/${max}`} data-testid="survival-hearts" className="inline-flex items-center gap-0.5 text-[#ff8f8f]">
            {Array.from({length: max}, (_, index) => (
                <svg key={index} viewBox="0 0 24 24" className="h-4 w-4" fill={index < hearts ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
                </svg>
            ))}
        </span>
    );
}

type Write = "release" | "wild" | "home" | "heart";

export default function SurvivalPanel({card, captureId, animalId, name, slug, locale, variant, onTalk = null, onChanged, since = null}: SurvivalPanelProps) {
    const words = survivalWords(locale);
    const [asking, setAsking] = useState<"release" | "wild" | null>(null);
    const [price, setPrice] = useState(0);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<"failed" | "noCredits" | null>(null);
    const [closed, setClosed] = useState(false);
    // One key while this panel is open: a retried release is never charged twice.
    const key = useMemo(() => arkReleaseKey(), [captureId]); // eslint-disable-line react-hooks/exhaustive-deps
    const live = useRef(true);
    useEffect(() => {
        live.current = true;
        return () => {
            live.current = false;
        };
    }, []);
    const compact = variant === "ark";
    const boarding = survivalBoarding(card);
    const gone = card.place === "gone" || card.death !== null;

    const run = async (what: Write) => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const post = (url: string, body: unknown) => fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
        let failure: "failed" | "noCredits" | null = "failed";
        try {
            if (what === "release") {
                const response = await post("/api/ark/release", {animalId, clientKey: key});
                const body = await response.json().catch(() => null) as {ok?: boolean; release?: unknown; code?: string} | null;
                if (body?.ok && arkReleaseResultFromApi(body.release)) failure = null;
                else if (body?.code === "insufficient_credits") failure = "noCredits";
            } else if (what === "heart") {
                const response = await post("/api/app/ark/revive", {captureId});
                failure = response.ok ? null : response.status === 402 ? "noCredits" : "failed";
            } else {
                const response = await post("/api/survival/place", {captureId, place: what});
                failure = response.ok ? null : "failed";
            }
        } catch {
            failure = "failed";
        }
        if (!live.current) return;
        setBusy(false);
        setProblem(failure);
        if (!failure) {
            setAsking(null);
            onChanged();
        }
    };

    // A release may still have a price (`ark_release_free` off): the server's quote says it before the confirm.
    const askRelease = () => {
        setProblem(null);
        setPrice(0);
        setAsking("release");
        if (!animalId) return;
        void fetch(`/api/ark/release?animal=${encodeURIComponent(animalId)}`, {cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {quote?: unknown} | null) => {
                const quote = arkReleaseQuoteFromApi(body?.quote);
                if (live.current) setPrice(quote?.credits ?? 0);
            })
            .catch(() => undefined);
    };

    const shell = compact ? "font-sans text-white" : "border-b border-white/[0.08] px-5 py-4 font-sans text-white";

    if (boarding) {
        if (closed) return null;
        return <Boarding card={card} words={words} since={since} shell={shell} onClose={compact ? null : () => setClosed(true)} />;
    }

    const problemLine = problem ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-[#ffc9b8]">
            {problem === "noCredits" ? <Link href="/app/credits#credits" className="underline underline-offset-2">{words.noCredits}</Link> : words.failed}
        </p>
    ) : null;

    if (gone) {
        const death = card.death;
        const cause = death
            ? death.cause === "eaten" && death.by ? fill(words.death.eatenBy, {animal: death.by})
                : death.cause === "fight" && death.by ? fill(words.death.fightBy, {animal: death.by})
                    : words.death[death.cause]
            : words.place.gone;
        const revive = card.revive;
        return (
            <section className={shell} data-testid="survival-death" aria-label={words.place.gone}>
                <p className={LABEL}>{words.place.gone}</p>
                <h2 className="mt-1 font-display text-xl font-extrabold leading-tight">{cause}</h2>
                {death?.daysLived != null ? <p className="mt-0.5 text-sm text-white/65">{fill(words.daysLived, {n: death.daysLived})}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {death?.replayId ? <Link href={survivalReplayHref(death.replayId, death.at)} className={SECOND} data-testid="survival-replay">{words.watch}</Link> : null}
                    {revive ? (
                        <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run("heart")} data-testid="survival-revive">
                            {words.useHeart}
                            {revive.freeHearts > 0 ? null : <span className="ml-2 text-sm font-bold opacity-70">{fill(words.price, {n: revive.credits})}</span>}
                        </button>
                    ) : null}
                    <Link href="/app/capture" className={SECOND} data-testid="survival-catch-another">{words.catchAnother}</Link>
                </div>
                {problemLine}
            </section>
        );
    }

    const survival = card.survival;
    const releaseDays = survivalDaysUntil(card.releaseAt, Date.now());
    const wakes = card.wakesAt ? new Date(card.wakesAt) : null;
    const asleep = card.asleep ? (wakes && !Number.isNaN(wakes.getTime()) ? fill(words.asleepUntil, {time: wakes.toLocaleTimeString(locale, {hour: "numeric", minute: "2-digit"})}) : words.asleep) : null;
    const talkClass = `${PRIMARY} ${compact ? "min-h-11 flex-1 md:max-w-xs" : "w-full sm:w-auto sm:min-w-[16rem]"}`;
    return (
        <section className={shell} data-testid="survival-panel" data-place={card.place} aria-label={name}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="rounded-full bg-white/[0.1] px-2.5 py-1 text-[13px] font-black" data-testid="survival-place">{words.place[card.place]}</span>
                {survival?.level ? (
                    <span data-testid="survival-chance" data-level={survival.level} className={`rounded-full px-2.5 py-1 text-[13px] font-black ${survival.level === "safe" ? "bg-primary-400/20 text-primary-200" : survival.level === "at_risk" ? "bg-[#5a461e] text-[#ffe2a8]" : "bg-[#5a241e] text-[#ffc9b8]"}`}>{words.chance[survival.level]}</span>
                ) : null}
                {survival?.hearts != null ? <SurvivalHearts hearts={survival.hearts} max={survival.heartsMax} label={words.hearts} /> : null}
                {asleep ? <span className="text-[13px] font-semibold text-[#c9d6ff]">{asleep}</span> : null}
                {!compact && animalId ? <Link href={`/ark?focus=${encodeURIComponent(animalId)}&follow=1`} data-testid="survival-show" className={`ml-auto text-sm font-bold text-primary-300 underline-offset-4 hover:underline ${FOCUS}`}>{words.boarding.show}</Link> : null}
            </div>

            {card.earned && (card.earned.perDay > 0 || card.earned.total > 0) ? (
                <div className="mt-3" data-testid="survival-credits">
                    <p className="flex items-baseline gap-x-4">
                        <span className={LABEL}>{words.credits}</span>
                        <span className="text-sm text-white/65">{words.today} <b className={`${compact ? "text-base" : "text-2xl"} font-black tabular-nums text-white`}>{survivalCredits(card.earned.today, locale)}</b></span>
                        <span className="text-sm text-white/65">{words.total} <b className={`${compact ? "text-base" : "text-2xl"} font-black tabular-nums text-white`}>{survivalCredits(card.earned.total, locale)}</b></span>
                    </p>
                    {card.earned.reason ? <p className="text-[13px] leading-snug text-white/65">{words.reason[card.earned.reason]}</p> : null}
                </div>
            ) : card.earned?.reason ? (
                <p className="mt-2 text-[13px] leading-snug text-white/65" data-testid="survival-no-earnings">{words.reason[card.earned.reason]}</p>
            ) : null}

            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] leading-snug text-white/75">
                {survival?.daysLeft != null ? <span data-testid="survival-days">{fill(words.daysLeft, {n: survival.daysLeft})}</span> : null}
                {card.danger ? <span data-testid="survival-danger" className="font-semibold text-[#ffc9b8]">{fill(card.danger.near ? words.near : words.far, {animal: card.danger.name})}</span> : null}
                {card.upkeep ? <span data-testid="survival-upkeep">{fill(words.upkeep, {n: card.upkeep.credits, days: card.upkeep.periodDays})}</span> : null}
                {card.releaseAt && releaseDays ? <span data-testid="survival-release-in">{fill(words.releaseIn, {n: releaseDays})}</span> : null}
            </p>
            {card.plan ? <p className="mt-1.5 text-[13px] font-semibold leading-snug text-primary-200" data-testid="survival-plan">{card.plan}</p> : null}

            {card.stats.length || card.level !== null ? (
                <dl className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-white/65" data-testid="survival-stats">
                    {card.level !== null ? <div className="font-bold text-white">{fill(words.level, {n: card.level})}</div> : null}
                    {card.stats.map((stat) => (
                        <div key={stat.key} className="flex gap-1">
                            <dt>{words.stats[stat.key]}</dt>
                            <dd className="font-bold tabular-nums text-white">{stat.value}</dd>
                        </div>
                    ))}
                </dl>
            ) : null}

            {card.improve.length ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5" data-testid="survival-helps">
                    <span className={LABEL}>{words.helps}</span>
                    {card.improve.map((helpKey) => <span key={helpKey} className="rounded-full border border-white/15 px-2.5 py-1 text-[12.5px] font-semibold">{words.help[helpKey]}</span>)}
                </div>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center gap-2">
                {onTalk
                    ? <button type="button" onClick={onTalk} className={talkClass} data-testid="survival-talk">{words.talk}</button>
                    : slug ? <Link href={`/talk/${slug}`} className={talkClass} data-testid="survival-talk">{words.talk}</Link> : null}
                {card.releaseNow && animalId ? <button type="button" className={SECOND} disabled={busy} onClick={askRelease} data-testid="survival-release">{words.releaseNow}</button> : null}
                {card.goWild ? <button type="button" className={SECOND} disabled={busy} onClick={() => { setProblem(null); setAsking("wild"); }} data-testid="survival-go-wild">{words.goWild}</button> : null}
                {card.goHome ? <button type="button" className={SECOND} disabled={busy} onClick={() => void run("home")} data-testid="survival-go-home">{words.goHome}</button> : null}
            </div>
            {asking ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-2" data-testid="survival-confirm">
                    <p className="w-full text-sm font-semibold text-[#ffe2a8]">{words.goWildConfirm}</p>
                    <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run(asking)} data-testid="survival-confirm-yes">
                        {asking === "release" ? words.releaseNow : words.goWild}
                        {asking === "release" && price > 0 ? <span className="ml-2 text-sm font-bold opacity-70">{fill(words.price, {n: price})}</span> : null}
                    </button>
                    <button type="button" className={SECOND} disabled={busy} onClick={() => setAsking(null)}>{words.cancel}</button>
                </div>
            ) : null}
            {problemLine}
        </section>
    );
}

function Boarding({card, words, since, shell, onClose}: {card: SurvivalCard; words: SurvivalWords; since: string | null; shell: string; onClose: (() => void) | null}) {
    const step = card.boarding?.step ?? "boarding";
    const done = survivalStepsDone(step);
    const [now, setNow] = useState<number | null>(null);
    const opened = useRef<number | null>(null);
    useEffect(() => {
        opened.current = Date.now();
        setNow(Date.now());
        const timer = window.setInterval(() => setNow(Date.now()), 30_000);
        return () => window.clearInterval(timer);
    }, []);
    const made = since ? Date.parse(since) : NaN;
    const slow = now !== null && now - (Number.isFinite(made) ? made : opened.current ?? now) > SURVIVAL_SLOW_MS;
    const line = step === "waiting_model" ? words.boarding.waiting_model
        : step === "cannot" ? words.boarding.cannot
            : slow ? words.boarding.slow
                : fill(words.boarding.minutes, {n: Math.max(Math.round((card.boarding?.typicalSeconds ?? 120) / 60), 1)});
    const labels = [words.boarding.found, words.boarding.boarding, words.boarding.aboard];
    return (
        <section className={shell} data-testid="survival-boarding" data-step={step} aria-label={words.place.boarding}>
            <ol className="grid grid-cols-3 gap-1">
                {labels.map((label, index) => (
                    <li key={label} aria-current={index === done - 1 ? "step" : undefined}>
                        <span aria-hidden="true" className={`block h-1.5 rounded-full ${index < done ? "bg-primary-400" : "bg-white/15"} ${index === done - 1 && step !== "cannot" ? "motion-safe:animate-pulse" : ""}`} />
                        <span className={`mt-1 block text-[12px] font-bold ${index < done ? "text-white" : "text-white/45"}`}>{label}</span>
                    </li>
                ))}
            </ol>
            <div className="mt-2 flex items-center justify-between gap-3">
                <p role="status" className="text-sm font-semibold text-white/80">{line}</p>
                {onClose ? <button type="button" onClick={onClose} className={SECOND}>{words.boarding.close}</button> : null}
            </div>
        </section>
    );
}
