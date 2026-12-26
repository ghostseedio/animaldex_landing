"use client";

/**
 * The Survival panel (~/AnimalDex-work/survival/SPEC.md), one component for the web card and the web Ark's animal panel:
 * place, hearts, Credits today and in total, its chance as a word, upkeep, stats, "What helps", a big Talk button, and
 * release / go wild / stay home; a dead animal's death card; the boarding steps while it is on its way. Drawn only
 * from `survival_card_v1`, which is null while `survival_flow` is off.
 */

import React, {useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {HeartIcon} from "@/app/[locale]/(composited)/ark/ark-heart-icons";
import {heartFill, heartsAria, heldHearts} from "@/lib/heart-numbers";
import {arkReleaseKey, arkReleaseQuoteFromApi} from "@/lib/ark-release";
import {fillPluralWords} from "@/lib/plural-words";
import {survivalBoarding, survivalCredits, survivalDaysUntil, survivalStepsDone, SURVIVAL_SLOW_MS, type SurvivalCard} from "@/lib/survival";
import {useSurvivalOn} from "@/components/survival/survival-config";
import {useZooWait, useZooWaitPageWords} from "@/components/ark/use-zoo-wait";
import ZooWaitAfter from "@/components/ark/zoo-wait-after";
import ZooWaitBar, {releaseForPrice} from "@/components/ark/zoo-wait-bar";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {survivalReplayHref} from "@/lib/survival-replay";
import {fill, survivalWords, type SurvivalWords} from "@/lib/survival-words";
import {survival36Words} from "@/lib/survival-36-words";
import {useSurvivalWords} from "@/components/survival/use-survival-words";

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
    /** "What helps": open its Trial, and the card's hearts. Without them the button opens the card. */
    onTrial?: (() => void) | null;
    onHeart?: (() => void) | null;
    /** Whether Credits are earned yet (`survival_economy`): off hides the Credits band. Read from the config when not given. */
    economy?: boolean;
};

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";
const BAND = `flex min-h-14 w-full items-center justify-center gap-2 px-5 text-base font-black transition-colors disabled:opacity-50 ${FOCUS}`;
const PRIMARY = `${BAND} bg-primary-400 text-black hover:bg-primary-300`;
const SECOND = `${BAND} bg-white/[0.08] text-white hover:bg-white/[0.14]`;
const LABEL = "text-[13px] font-bold text-white/55";
/** The chance as a word, its colour and how much of the bar it fills (as iOS). */
const CHANCE = {safe: {text: "text-primary-300", bar: "bg-primary-400", width: "100%"}, at_risk: {text: "text-[#ffd400]", bar: "bg-[#ffd400]", width: "55%"}, in_danger: {text: "text-[#ff4d4d]", bar: "bg-[#ff4d4d]", width: "22%"}} as const;
const STAT_ORDER = ["dominance", "speed", "size", "intelligence", "rarity"] as const;
const STAT_COLOUR = {dominance: "#ff4550", speed: "#ffd400", size: "#d62ff0", intelligence: "#3fd2ff", rarity: "#ff9231"} as const;
const HELP_ICON = {
    trial: <path d="M5 21V4m0 1c4-3 8 3 14 0v9c-6 3-10-3-14 0" />,
    heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
    order: <path d="M4 10v4h3l9 5V5l-9 5H4zm15-1.5a5 5 0 0 1 0 7M8 14l1.5 6" />,
    move: <path d="M5 12h14m-6-6 6 6-6 6" />
} as const;

function Art({slug, size, grey = false}: {slug: string | null; size: string; grey?: boolean}) {
    if (!slug) return null;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={arkNamedIconUrl(slug)} alt="" className={`${size} shrink-0 rounded-full bg-white/[0.06] object-contain p-1.5 ring-1 ring-white/15 ${grey ? "opacity-70 grayscale" : ""}`} />;
}

export function SurvivalHearts({hearts, half = false, max, label}: {hearts: number; /** One of them is a half now. */ half?: boolean; max: number; label: string}) {
    const held = heldHearts(hearts, half);
    return (
        <span role="img" aria-label={`${label}: ${heartsAria("{n}/{max}", held, max)}`} data-testid="survival-hearts" className="inline-flex items-center gap-0.5 text-[#ff8f8f]">
            {Array.from({length: max}, (_, index) => <HeartIcon key={index} fill={heartFill(index, held)} className="h-4 w-4" />)}
        </span>
    );
}

type Write = "release" | "wild" | "home" | "heart";

export default function SurvivalPanel({card, captureId, animalId, name, slug, locale, variant, onTalk = null, onChanged, since = null, onTrial = null, onHeart = null, economy}: SurvivalPanelProps) {
    useSurvivalWords(locale);
    const words = survivalWords(locale);
    const more = survival36Words(locale);
    const configEconomy = useSurvivalOn(economy === undefined, "economy");
    const [asking, setAsking] = useState<"release" | "wild" | null>(null);
    /** What the release's own quote says it costs; null until it is there: the card's number stands. */
    const [quoted, setQuoted] = useState<number | null>(null);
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
    const zooWait = useZooWait(card.place === "zoo" && !gone && !boarding ? captureId : null);
    const releaseCredits = !gone && !boarding && !zooWait && animalId ? card.releaseCredits : null;
    const releaseCost = quoted ?? releaseCredits ?? 0;
    // The zoo bar's own words: "Release now · N Credits" reads the same in both, also with 0 Credits.
    const zooWords = useZooWaitPageWords(locale, zooWait !== null || releaseCredits !== null);
    const zooAfter = zooWords?.zooWait.after ?? "";

    const run = async (what: Write) => {
        if (busy) return;
        setBusy(true);
        setProblem(null);
        const post = (url: string, body: unknown) => fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
        let failure: "failed" | "noCredits" | null = "failed";
        try {
            if (what === "release") {
                // Only at the price on the button; another price is read again and shown first.
                const answer = animalId ? await releaseForPrice(animalId, releaseCost, key) : "failed";
                failure = typeof answer !== "string" ? null : answer === "noCredits" ? "noCredits" : "failed";
                if (answer === "notNow") readQuote();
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

    const readQuote = () => {
        if (!animalId) return;
        void fetch(`/api/ark/release?animal=${encodeURIComponent(animalId)}`, {cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {quote?: unknown} | null) => {
                const quote = arkReleaseQuoteFromApi(body?.quote);
                if (live.current) setQuoted(quote?.credits ?? null);
            })
            .catch(() => undefined);
    };
    const askRelease = () => {
        setProblem(null);
        setQuoted(null);
        setAsking("release");
        readQuote();
    };

    const shell = compact ? "font-sans text-white" : "divide-y divide-black/60 border-y border-white/[0.08] bg-[#111714] font-sans text-white";
    const pad = compact ? "py-2" : "px-5 py-4";
    // Talk stays at the foot: fixed above the tab bar on a phone's card, stuck to the foot of the Ark panel's scroll.
    const talkDock = compact ? "sticky bottom-0 bg-canvas-950 pt-1" : "fixed inset-x-0 bottom-[var(--app-tabbar-h,0px)] z-30 lg:static";
    const talkClass = `${PRIMARY} ${compact ? "!min-h-11 rounded-full" : ""}`;
    const talk = onTalk
        ? <button type="button" onClick={onTalk} className={talkClass} data-testid="survival-talk">{words.talk}</button>
        : slug ? <Link href={`/talk/${slug}`} className={talkClass} data-testid="survival-talk">{words.talk}</Link> : null;

    if (boarding) {
        if (closed) return null;
        return <Boarding card={card} words={words} since={since} shell={shell} pad={pad} name={name} slug={slug} compact={compact} onClose={compact ? null : () => setClosed(true)} />;
    }

    const problemLine = problem ? (
        <p role="alert" className={`${pad} text-sm font-semibold text-[#ffc9b8]`}>
            {problem === "noCredits" ? <Link href="/app/credits#credits" className="underline underline-offset-2">{words.noCredits}</Link> : words.failed}
        </p>
    ) : null;

    if (gone) {
        const death = card.death;
        const cause = death
            ? death.cause === "eaten" && death.by ? fill(words.death.eatenBy, {animal: death.by})
                : death.cause === "fight" && death.by ? fill(words.death.fightBy, {animal: death.by})
                    : death.cause === "unknown" ? more.causeUnknown : death.cause === "wounds" ? more.causeWounds : words.death[death.cause]
            : words.place.gone;
        const revive = card.revive;
        return (
            <section className={shell} data-testid="survival-death" aria-label={words.place.gone}>
                <div className={`${pad} flex flex-col items-center text-center`}>
                    {compact ? null : <Art slug={slug} size="h-40 w-40" grey />}
                    <h2 className="mt-3 font-display text-2xl font-extrabold leading-tight">{name}</h2>
                    <p className="mt-1 text-base font-semibold">{cause}</p>
                    {death?.neededLevel != null ? <p className="mt-1 text-sm font-semibold text-[#ffd400]" data-testid="survival-would-have">{fill(death.cause === "fight" ? words.wouldHaveWon : words.wouldHave, {n: death.neededLevel})}</p> : null}
                    {death?.daysLived != null ? <p className="mt-0.5 text-sm text-white/60">{fill(words.daysLived, {n: death.daysLived})}</p> : null}
                </div>
                {death?.replayId ? <Link href={survivalReplayHref(death.replayId, death.at, death.daysLived)} className={`${BAND} bg-white text-black`} data-testid="survival-replay">{words.watch}</Link> : null}
                {revive ? (
                    <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run("heart")} data-testid="survival-revive">
                        {words.useHeart} · {revive.freeHearts > 0 ? words.free : fill(words.price, {n: revive.credits})}
                    </button>
                ) : null}
                {revive?.autoAt ? <p className={`${pad} text-center text-sm text-white/70`} data-testid="survival-auto">{new Date(revive.autoAt).toDateString() === new Date().toDateString() ? words.comesBackSoon : words.comesBack}</p> : null}
                {/* "Catch another" says no to the saved heart first, so it is not spent by itself; the camera opens either way. */}
                <Link href="/app/capture" onClick={() => {
                    if (revive?.autoAt) void fetch("/api/survival/let-go", {method: "POST", keepalive: true, headers: {"Content-Type": "application/json"}, body: JSON.stringify({captureId})}).catch(() => undefined);
                }} className={SECOND} data-testid="survival-catch-another">{words.catchAnother}</Link>
                {problemLine}
            </section>
        );
    }

    const survival = card.survival;
    const chance = survival?.level ? CHANCE[survival.level] : null;
    const releaseDays = survivalDaysUntil(card.releaseAt, Date.now());
    const wakes = card.wakesAt ? new Date(card.wakesAt) : null;
    const asleep = card.asleep ? (wakes && !Number.isNaN(wakes.getTime()) ? fill(words.asleepUntil, {time: wakes.toLocaleTimeString(locale, {hour: "numeric", minute: "2-digit"})}) : words.asleep) : null;
    const days = [
        survival?.daysLeft != null ? fill(words.daysLeft, {n: survival.daysLeft}) : null,
        survival?.daysLived != null ? fill(words.daysLived, {n: survival.daysLived}) : null
    ].filter(Boolean).join(" · ");
    const showCredits = (economy ?? configEconomy) && card.earned;
    const stats = STAT_ORDER.flatMap((key) => card.stats.filter((stat) => stat.key === key));
    const helpAct = {trial: onTrial, heart: onHeart, order: onTalk, move: onTalk};
    const pet = card.homeOrWild;
    return (
        <section className={shell} data-testid="survival-panel" data-place={card.place} aria-label={name}>
            <div className={`${pad} flex items-center gap-4`}>
                {compact ? null : <Art slug={slug} size="h-24 w-24" />}
                <div className="min-w-0">
                    {compact ? null : <h2 className="truncate font-display text-2xl font-extrabold leading-tight">{name}</h2>}
                    <div className={`flex gap-x-3 gap-y-1 ${compact ? "flex-wrap items-center" : "mt-0.5 flex-col items-start"}`}>
                        <span className="text-sm font-bold text-white/70" data-testid="survival-place">{words.place[card.place]}</span>
                        {survival?.hearts != null ? <SurvivalHearts hearts={survival.hearts} half={survival.heartsHalf} max={survival.heartsMax} label={words.hearts} /> : null}
                        {survival?.heartsHalf && (survival.hearts ?? 0) > 0 ? <span className="text-sm text-white/60" data-testid="survival-wound">{words.wound}</span> : null}
                        {asleep ? <span className="text-sm text-white/60">{asleep}</span> : null}
                    </div>
                </div>
            </div>

            {zooWait && zooWords ? <ZooWaitBar wait={zooWait} captureId={captureId} name={name} locale={locale} words={zooWords.zooWait} lifeWords={zooWords.lives} className={pad} onReleased={onChanged} /> : null}

            {pet ? (
                <div className={pad} data-testid="survival-home-or-wild">
                    <p className={LABEL} id={`home-or-wild-${captureId}`}>{more.homeOrWild}</p>
                    <div role="radiogroup" aria-labelledby={`home-or-wild-${captureId}`} className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-white/[0.08] p-1">
                        {(["home", "wild"] as const).map((place) => (
                            <button
                                key={place}
                                type="button"
                                role="radio"
                                aria-checked={pet.now === place}
                                disabled={busy || pet.blocked}
                                onClick={() => {
                                    if (pet.now === place) return;
                                    setProblem(null);
                                    if (place === "wild") setAsking("wild");
                                    else void run("home");
                                }}
                                className={`min-h-11 rounded-full text-sm font-black transition-colors disabled:cursor-default ${pet.now === place ? "bg-white text-black" : "text-white/70 hover:text-white disabled:opacity-50"} ${FOCUS}`}
                                data-testid={`survival-switch-${place}`}
                            >{more[place]}</button>
                        ))}
                    </div>
                    <p className="mt-2 text-sm text-white/70" data-testid="survival-switch-line">{pet.now === "wild" ? more.wildLine : pet.homeCredits > 0 ? fill(more.homeCosts, {n: pet.homeCredits}) : more.homeFree}</p>
                    {pet.blocked ? <p className="mt-1 text-sm font-semibold text-white/80" data-testid="survival-switch-blocked">{more.cantMove}</p> : null}
                </div>
            ) : null}

            {chance || days || card.danger || card.lastEvent ? (
                <div className={pad}>
                    {chance ? (
                        <>
                            <p data-testid="survival-chance" data-level={survival!.level} className={`font-display font-extrabold leading-none ${compact ? "text-2xl" : "text-4xl"} ${chance.text}`}>{words.chance[survival!.level!]}</p>
                            <span aria-hidden="true" className="mt-2 block h-2.5 overflow-hidden rounded-full bg-white/[0.14]"><span className={`block h-full rounded-full ${chance.bar}`} style={{width: chance.width}} /></span>
                        </>
                    ) : null}
                    {days ? <p className="mt-2 text-sm text-white/85" data-testid="survival-days">{days}</p> : null}
                    {card.lastEvent ? <LastEvent event={card.lastEvent} words={words} /> : null}
                    {card.danger ? <p data-testid="survival-danger" className="mt-1 text-sm font-semibold text-white">⚠ {fill(card.danger.near ? words.near : words.far, {animal: card.danger.name})}</p> : null}
                </div>
            ) : null}

            {!compact && animalId ? <Link href={`/ark?focus=${encodeURIComponent(animalId)}&follow=1`} data-testid="survival-show" className={PRIMARY}>{words.boarding.show}</Link> : null}

            {card.improve.length ? (
                <div className={pad} data-testid="survival-helps">
                    <p className={LABEL}>{words.helps}</p>
                    <div className="mt-2 grid auto-cols-fr grid-flow-col gap-2">
                        {card.improve.map((key) => {
                            const face = <><svg viewBox="0 0 24 24" className={`${compact ? "h-5 w-5" : "h-7 w-7"} text-primary-300`} fill={key === "heart" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{HELP_ICON[key]}</svg><span>{words.help[key]}</span></>;
                            const tile = `flex flex-col items-center justify-center gap-1.5 bg-white/[0.08] px-2 text-sm font-bold hover:bg-white/[0.14] ${compact ? "py-2" : "py-4"} ${FOCUS}`;
                            const act = helpAct[key];
                            if (key === "trial" && zooWait) return <button key={key} type="button" disabled className={`${tile} disabled:pointer-events-none`} data-testid="survival-help-trial"><span className="flex flex-col items-center gap-1.5 opacity-50">{face}</span><ZooWaitAfter after={zooAfter} /></button>;
                            return act
                                ? <button key={key} type="button" onClick={act} className={tile} data-testid={`survival-help-${key}`}>{face}</button>
                                : <Link key={key} href={key === "order" || key === "move" ? `/talk/${slug ?? ""}` : `/app/capture/${captureId}`} className={tile} data-testid={`survival-help-${key}`}>{face}</Link>;
                        })}
                    </div>
                </div>
            ) : null}

            {showCredits ? (
                <div className={pad} data-testid="survival-credits">
                    <p className={LABEL}>{words.credits}</p>
                    <div className="mt-1 flex gap-8">
                        {([["today", card.earned!.today], ["total", card.earned!.total]] as const).map(([key, value]) => (
                            <p key={key}><span className={`block font-display font-extrabold tabular-nums ${compact ? "text-xl" : "text-3xl"}`}>{survivalCredits(value, locale)}</span><span className="text-sm text-white/60">{words[key]}</span></p>
                        ))}
                    </div>
                    {card.earned!.reason ? <p className="mt-1 text-sm text-white/60">{words.reason[card.earned!.reason]}</p> : null}
                </div>
            ) : null}

            {card.upkeep ? <p className={`${pad} text-sm font-semibold`} data-testid="survival-upkeep">{fill(words.upkeep, {n: card.upkeep.credits, days: card.upkeep.periodDays})}</p> : null}
            {card.plan ? <p className={`${pad} text-sm font-semibold text-white`} data-testid="survival-plan">{card.plan}</p> : null}

            {stats.length || card.level !== null ? (
                <div className={pad} data-testid="survival-stats">
                    {card.level !== null ? <p className={LABEL}>{fill(words.level, {n: card.level})}</p> : null}
                    <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm">
                        {stats.map((stat) => (
                            <React.Fragment key={stat.key}>
                                <dt className="text-white/65">{words.stats[stat.key]}</dt>
                                <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-white/[0.14]"><span className="block h-full rounded-full" style={{width: `${Math.min(stat.value, 100)}%`, background: STAT_COLOUR[stat.key]}} /></span>
                                <dd className="text-right font-bold tabular-nums">{stat.value}</dd>
                            </React.Fragment>
                        ))}
                    </dl>
                </div>
            ) : null}

            {card.releaseBlocked ? <p className={`${pad} text-sm font-semibold text-white/80`} data-testid="survival-release-blocked">{words.blocked[card.releaseBlocked]}</p> : null}
            {/* (While it waits the bar above says when, and the way to release it now is the bar's own.) */}
            {card.releaseAt && releaseDays && !zooWait ? <p className={`${pad} text-sm font-semibold`} data-testid="survival-release-in">{fill(words.releaseIn, {n: releaseDays})}</p> : null}
            {/* (While it asks, the question below holds the same words: one of them at a time.) */}
            {releaseCredits !== null && zooWords && asking !== "release" ? <button type="button" className={SECOND} disabled={busy} onClick={askRelease} data-testid="survival-release">{fillPluralWords(zooWords.zooWait.now, {credits: releaseCredits}, locale)}</button> : null}
            {asking === "wild" ? (
                <div role="alertdialog" aria-label={fill(more.letGoTitle, {name})} data-testid="survival-confirm">
                    <div className={pad}>
                        <p className="font-display text-xl font-extrabold leading-tight">{fill(more.letGoTitle, {name})}</p>
                        <p className="mt-1 text-sm font-semibold text-[#ffe2a8]">{fill(more.letGoBody, {name})}</p>
                    </div>
                    <button type="button" className={PRIMARY} disabled={busy} onClick={() => setAsking(null)} data-testid="survival-confirm-no">{more.stayHome}</button>
                    <button type="button" className={SECOND} disabled={busy} onClick={() => void run("wild")} data-testid="survival-confirm-yes">{more.goWild}</button>
                </div>
            ) : null}
            {asking === "release" && releaseCredits !== null && zooWords ? (
                <div data-testid="survival-confirm">
                    <p className={`${pad} text-sm font-semibold text-[#ffe2a8]`}>{words.goWildConfirm}</p>
                    <button type="button" className={PRIMARY} disabled={busy} onClick={() => void run(asking)} data-testid="survival-confirm-yes">
                        {fillPluralWords(zooWords.zooWait.now, {credits: releaseCost}, locale)}
                    </button>
                    <button type="button" className={SECOND} disabled={busy} onClick={() => setAsking(null)}>{words.cancel}</button>
                </div>
            ) : null}
            {problemLine}
            {talk ? <div className={talkDock}>{talk}</div> : null}
        </section>
    );
}

/** The last thing that happened to it, and what saved it, in one line; it opens that moment when there is one. */
function LastEvent({event, words}: {event: NonNullable<SurvivalCard["lastEvent"]>; words: SurvivalWords}) {
    const line = (
        <>
            {fill(words.events[event.kind], {animal: event.other, a: /^[aeiou]/i.test(event.other) ? "an" : "a", A: /^[aeiou]/i.test(event.other) ? "An" : "A"})}
            {event.saved ? <span className="text-primary-300"> · {words.savedBy[event.saved]}</span> : null}
        </>
    );
    const look = "mt-1.5 block text-sm font-semibold";
    return event.replayId
        ? <Link href={survivalReplayHref(event.replayId, event.at)} className={`${look} underline underline-offset-4 ${FOCUS}`} data-testid="survival-event">{line}</Link>
        : <p className={look} data-testid="survival-event">{line}</p>;
}

function Boarding({card, words, since, shell, pad, name, slug, compact, onClose}: {card: SurvivalCard; words: SurvivalWords; since: string | null; shell: string; pad: string; name: string; slug: string | null; compact: boolean; onClose: (() => void) | null}) {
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
            {compact ? null : (
                <div className={`${pad} flex flex-col items-center`}>
                    <Art slug={slug} size="h-36 w-36" />
                    <h2 className="mt-3 font-display text-2xl font-extrabold leading-tight">{name}</h2>
                </div>
            )}
            <div className={pad}>
                <div className="relative flex h-12 items-center" aria-hidden="true">
                    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-white/15"><span className="block h-full bg-primary-400" style={{width: `${(done - 1) * 50}%`}} /></span>
                    <span className="absolute -translate-x-1/2" style={{left: `clamp(1.5rem, ${(done - 1) * 50}%, calc(100% - 1.5rem))`}}>
                        <Art slug={slug} size={`h-12 w-12 !ring-2 !ring-primary-400 ${step === "cannot" ? "" : "motion-safe:animate-pulse"}`} grey={step === "cannot"} />
                    </span>
                </div>
                <ol className="mt-1 grid grid-cols-3 text-[13px] font-bold">
                    {labels.map((label, index) => (
                        <li key={label} aria-current={index === done - 1 ? "step" : undefined} className={`${index === 1 ? "text-center" : index === 2 ? "text-right" : ""} ${index < done ? "text-white" : "text-white/45"}`}>{label}</li>
                    ))}
                </ol>
                <p role="status" className="mt-2 text-sm text-white/70">{line}</p>
            </div>
            {onClose ? <button type="button" onClick={onClose} className={SECOND}>{words.boarding.close}</button> : null}
        </section>
    );
}
