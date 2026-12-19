"use client";

/**
 * The Ark opened on one animal is about that animal (iOS ArkFocusPanel's sections; the web-match pass, 2026-12-19; owner: "when I click the Ark CTA
 * from an animal card or chat, shouldn't the Ark interface prioritise info about that specific animal? Its life so far in the Ark, dangers nearby,
 * its goals, its progress, condition, how effective its lesson is, its frequency alignment"). The sections, top to bottom, in the owner's order:
 *
 *   Right now      what it is doing, where, its needs (its own card's reads); someone else's animal: its condition from its life story
 *   Dangers nearby the hunters of its kind and the animals it fears around it, nearest first, with "Run away"; then the radar (Around me)
 *   Its goals      its orders today with their ETA, when it hunts, and the server's order ideas ("Try asking")
 *   Its lesson     its kind's Lesson and how well it is working for this animal (its condition band), its level; "Learn its lesson"
 *   Its rhythm     its kind's day in the Ark against its System Dynamics, in this animal's condition (its frequency alignment)
 *   Its day        Around me's day track
 *   Life so far    its recorded moments, newest first (the web card's own list)
 *   Its life       Around me's lifetime bar
 *
 * Reads only, nothing new on the server: `voyage_animal_life_v1` (`/api/ark/life/<id>`), the moments list (`/api/ark/moments/<id>`), the species
 * card and sample day (`/api/ark/species-card`, `/api/ark/sd-day`), and Around me's `ark-around-me`, `ark-animal-now`, `ark-order-hints` (the chat's `/api/ask/order-hints`). Every
 * read is optional: an older server, a refusal or a failure draws nothing of that section. Someone else's animal has no radar, day, goals or life
 * bar (those reads are own-card only). Buttons never send anything: they hand an order, an idea or a mention to the chat (`lib/ark-focus.ts`),
 * which puts it in its message bar or sends it as the person's own message through the normal Orders flow. Loaded lazily (the Ark page's static
 * JavaScript stays inside its budget).
 */

import {lazy, Suspense, useEffect, useState, useSyncExternalStore, type ReactNode} from "react";
import ArkLifeSoFar from "@/app/[locale]/(composited)/ark/ark-life-so-far";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {useAppShellChrome, useArkLifeWords, useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {arkIconUrl} from "@/ark-scene/placeholder-icon";
import {ArkAroundPanel} from "@/components/ark/ark-around-panel";
import {arkAroundDirectionWord, ARK_AROUND_TINT} from "@/components/ark/ark-around-radar";
import {useArkCapturePlace} from "@/components/ark/ark-places";
import ArkRightNow, {useArkActivityNow, useArkZoneLabel} from "@/components/ark/ark-right-now";
import {useArkAround} from "@/components/ark/use-ark-around";
import {useArkNeeds} from "@/components/ark/use-ark-cards";
import {arkAroundArtSlug, arkAroundClock, arkAroundDangers, arkAroundDisplayName, arkAroundMetres, arkAroundSay, type ArkAroundDot, type ArkAroundMentionRequest, type ArkAroundRead} from "@/lib/ark-around-me";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import {
    arkChatRequestsAccepted, arkFocusBand, arkFocusCondition, arkFocusEffect, arkFocusHunt, arkFocusOpenOrders, arkFocusRhythmDayFor, arkFocusRhythmKept, arkFocusSectionsFor, decodeArkFocusRhythm,
    emitArkChatRequest, watchArkChatRequests, type ArkFocusBand, type ArkFocusIdea, type ArkFocusRhythm, type ArkFocusSection
} from "@/lib/ark-focus";
import {decodeArkLife, type ArkLife} from "@/lib/ark-life";
import {decodeOrderHints} from "@/lib/ark-order-hints";
import {ARK_LIFE_SO_FAR_ENGLISH, type ArkLifeSoFarWords} from "@/lib/ark-life-so-far";
import {decodeArkSpeciesCard, type ArkSpeciesCard} from "@/lib/ark-species-card";
import type {MatchWords} from "@/lib/match-words";

/** The card's level row (its level chip and the sheet it opens), lazy: only an animal of the reader's own has one. */
const LevelChip = lazy(() => import("@/components/card-level/level-chip"));

export type ArkFocusSubject = {
    /** The animal aboard (its id on the Ark). */
    animalId: string;
    /** The reader's own card whose animal it is; null for someone else's animal. */
    captureId: string | null;
    speciesProfileId: string | null;
    /** The card's nickname (its own) or its kind's name. */
    name: string;
    /** Its kind's name ("Red Fox"). */
    kind: string;
    /** Its Ark model's slug, for its art. */
    modelSlug: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEADING = "text-[10.5px] font-extrabold uppercase leading-4 tracking-[0.14em] text-white/55";
const NEON = "#A7F432";

// -- The reads --------------------------------------------------------------------------------------------------------------

const LIFE_FRESH_MS = 60_000;
const lifeReads = new Map<string, {at: number; life: ArkLife | null}>();

/** Its life story (`voyage_animal_life_v1`): its condition band (how well its lesson works) and its condition; asked again after a minute. */
export function useFocusLife(animalId: string): ArkLife | null {
    const key = animalId.toLowerCase();
    const [life, setLife] = useState<ArkLife | null>(() => lifeReads.get(key)?.life ?? null);
    useEffect(() => {
        if (!UUID.test(key)) return undefined;
        const kept = lifeReads.get(key);
        if (kept && Date.now() - kept.at < LIFE_FRESH_MS) {
            setLife(kept.life);
            return undefined;
        }
        let live = true;
        void fetch(`/api/ark/life/${encodeURIComponent(key)}`, {credentials: "same-origin"})
            .then((response) => (response.ok ? response.json() as Promise<{life?: unknown}> : null))
            .then((body) => {
                const value = decodeArkLife(body?.life ?? null);
                lifeReads.set(key, {at: Date.now(), life: value});
                if (live) setLife(value);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [key]);
    return life;
}

type SpeciesReads = {lesson: ArkSpeciesCard | null; rhythm: ArkFocusRhythm | null};
const speciesReads = new Map<string, Promise<SpeciesReads>>();

/** Its kind's Lesson and sample day (species facts, the same for everyone; read once per kind per visit). */
function useSpeciesReads(speciesProfileId: string | null): SpeciesReads | null {
    const key = speciesProfileId?.toLowerCase() ?? null;
    const [state, setState] = useState<{key: string; reads: SpeciesReads} | null>(null);
    useEffect(() => {
        if (!key || !UUID.test(key)) return undefined;
        let read = speciesReads.get(key);
        if (!read) {
            const json = (url: string) => fetch(url).then((response) => (response.ok ? response.json() : null), () => null);
            read = Promise.all([json(`/api/ark/species-card?id=${encodeURIComponent(key)}`), json(`/api/ark/sd-day?speciesProfileId=${encodeURIComponent(key)}`)])
                .then(([card, day]) => ({lesson: decodeArkSpeciesCard(card), rhythm: decodeArkFocusRhythm(day)}));
            speciesReads.set(key, read);
        }
        let live = true;
        void read.then((reads) => {
            if (live) setState({key, reads});
        });
        return () => {
            live = false;
        };
    }, [key]);
    return key && state?.key === key ? state.reads : null;
}

const ideaReads = new Map<string, {at: number; value: {title: string; ideas: ArkFocusIdea[]} | null}>();

/** "Try asking": the server's order ideas for its own animal (`/api/ask/order-hints`, the chat's own read), kept 30 s. */
function useOrderIdeas(captureId: string | null, speciesProfileId: string | null): {title: string; ideas: ArkFocusIdea[]} | null {
    const [value, setValue] = useState<{title: string; ideas: ArkFocusIdea[]} | null>(() => (captureId ? ideaReads.get(captureId)?.value ?? null : null));
    useEffect(() => {
        if (!captureId) return undefined;
        const kept = ideaReads.get(captureId);
        if (kept && Date.now() - kept.at < 30_000) {
            setValue(kept.value);
            return undefined;
        }
        let live = true;
        void fetch("/api/ask/order-hints", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({capture_id: captureId, species_profile_id: speciesProfileId}),
            credentials: "same-origin",
            cache: "no-store"
        })
            .then((response) => (response.ok ? response.json() : null))
            .then((body) => {
                const read = decodeOrderHints(body);
                const decoded = read ? {title: read.title, ideas: read.hints.map((hint) => ({id: hint.id, text: hint.words}))} : null;
                ideaReads.set(captureId, {at: Date.now(), value: decoded});
                if (live) setValue(decoded);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [captureId, speciesProfileId]);
    return value;
}

const arkWords = new Map<string, Promise<Partial<ArkLifeSoFarWords> | null>>();

/** The Ark's own words for "Life so far" in the reader's language (`/api/ark/words`, cached for everyone); English where a language lacks one. */
function useLifeSoFarWords(locale: string): Partial<ArkLifeSoFarWords> {
    const [words, setWords] = useState<Partial<ArkLifeSoFarWords>>(ARK_LIFE_SO_FAR_ENGLISH);
    useEffect(() => {
        if (locale === "en") return undefined;
        let read = arkWords.get(locale);
        if (!read) {
            read = fetch(`/api/ark/words?lang=${encodeURIComponent(locale)}`)
                .then((response) => (response.ok ? response.json() as Promise<{ark?: {lifeSoFar?: Partial<ArkLifeSoFarWords>}}> : null))
                .then((body) => body?.ark?.lifeSoFar ?? null, () => null);
            arkWords.set(locale, read);
        }
        let live = true;
        void read.then((found) => {
            if (live && found) setWords(found);
        });
        return () => {
            live = false;
        };
    }, [locale]);
    return words;
}

/** True while a chat is listening for orders, ideas and mentions: the buttons that need it are drawn only then. */
export function useArkChatListening(): boolean {
    return useSyncExternalStore(watchArkChatRequests, arkChatRequestsAccepted, () => false);
}

// -- Small parts ------------------------------------------------------------------------------------------------------------

function Section({title, testId, children}: {title: string; testId: string; children: ReactNode}) {
    return (
        <section aria-label={title} className="flex flex-col gap-2.5" data-testid={testId}>
            <h3 className={HEADING}>{title}</h3>
            {children}
        </section>
    );
}

type Icon = "check" | "house" | "map" | "fork" | "hourglass" | "leaf" | "flag" | "bolt" | "uturn";
const ICONS: Record<Icon, string> = {
    check: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5L16 9.5",
    house: "M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5",
    map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
    fork: "M7 3v6a2 2 0 0 0 2 2v10M11 3v6M5 3v5M17 3c-2 2-3 5-3 8h3v10",
    hourglass: "M6 3h12M6 21h12M7 3v3a5 5 0 0 0 2.5 4.3L12 12l2.5 1.7A5 5 0 0 1 17 18v3M17 3v3a5 5 0 0 1-2.5 4.3L12 12l-2.5 1.7A5 5 0 0 0 7 18v3",
    leaf: "M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c3-4 6-6 9-8",
    flag: "M5 21V4M5 4h11l-2 4 2 4H5",
    bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
    uturn: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"
};

function Glyph({name, className = "h-4 w-4"}: {name: Icon; className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d={ICONS[name]} />
        </svg>
    );
}

function Row({icon, text, detail, tint}: {icon: Icon; text: string; detail?: string | null; tint?: string}) {
    return (
        <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center text-white/60" style={tint ? {color: tint} : undefined}><Glyph name={icon} /></span>
            <p className="min-w-0 text-[15px] font-semibold leading-5 text-white">
                {text}
                {detail ? <span className="mt-0.5 block text-[13px] font-normal leading-[18px] text-white/65">{detail}</span> : null}
            </p>
        </div>
    );
}

// -- Right now --------------------------------------------------------------------------------------------------------------

function RightNowOwn({subject, locale, words}: {subject: ArkFocusSubject & {captureId: string}; locale: string; words: MatchWords}) {
    const lifeWords = useArkLifeWords();
    const cardWords = useAppShellChrome().companionWords?.ark.cards ?? ARK_CARD_WORDS_EN;
    const zone = useArkZoneLabel(subject.animalId, locale);
    const activity = useArkActivityNow(subject.captureId, locale);
    const place = useArkCapturePlace(subject.captureId);
    const needs = useArkNeeds({captureId: subject.captureId, locale, enabled: true, pushed: null});
    const placeText = [zone, place?.place === "wild" ? lifeWords.tileWild : place?.place === "zoo" ? lifeWords.tileZoo : null].filter((part): part is string => Boolean(part)).join(" \u00b7 ") || null;
    return <ArkRightNow title={words.rightNow} placeText={placeText} activity={activity} card={needs.card} stale={needs.stale} words={cardWords} locale={locale} />;
}

function conditionWord(condition: NonNullable<ReturnType<typeof arkFocusCondition>>, words: MatchWords): string {
    return condition === "well_fed" ? words.focusWellFed : condition === "hungry" ? words.focusHungry : words.focusOld;
}

function RightNowOther({life, words}: {life: ArkLife | null; words: MatchWords}) {
    const condition = arkFocusCondition(life?.condition);
    if (!condition) return null;
    return (
        <Section title={words.rightNow} testId="ark-focus-right-now">
            <Row icon={condition === "hungry" ? "fork" : condition === "old" ? "hourglass" : "leaf"} text={conditionWord(condition, words)} tint={condition === "well_fed" ? NEON : "#FFB454"} />
        </Section>
    );
}

// -- Dangers nearby ---------------------------------------------------------------------------------------------------------

function DangerRow({dot, read, words, locale, onMention}: {dot: ArkAroundDot; read: ArkAroundRead; words: MatchWords; locale: string; onMention: ((request: ArkAroundMentionRequest) => void) | null}) {
    const parts = [arkAroundSay(words.focusAway, {distance: arkAroundMetres(dot.distanceM, locale)}), arkAroundDirectionWord(dot.bearingDeg, words)];
    if (dot.withinReach) parts.push(words.aroundWithinReach);
    if (dot.tie === "feared") parts.push(words.aroundTieFeared);
    const name = arkAroundDisplayName(dot, {named: words.aroundNamed, animal: words.aroundAnimal});
    const canRun = read.mentionsAllowed && Boolean(dot.captureId) && dot.count === 1 && onMention !== null;
    return (
        <div className="flex items-center gap-3" data-testid="ark-focus-danger">
            <span aria-hidden="true" className="grid h-[34px] w-[34px] shrink-0 place-items-center overflow-hidden rounded-full border-[1.5px] bg-[#f6f1e7]" style={{borderColor: ARK_AROUND_TINT.predator}}>
                <ArkSpeciesIcon src={arkIconUrl(arkAroundArtSlug(dot.kindName ?? name))} size={34} className="h-[82%] w-[82%] object-contain" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold leading-5 text-white">{dot.count > 1 ? `${name} ${arkAroundSay(words.aroundMany, {count: dot.count})}` : name}</p>
                <p className="text-[13px] leading-[18px]" style={{color: dot.withinReach ? ARK_AROUND_TINT.predator : "rgba(255,255,255,0.65)"}}>{parts.join(" \u00b7 ")}</p>
            </div>
            {canRun ? (
                <button
                    type="button"
                    onClick={() => dot.captureId && onMention?.({action: "flee", captureId: dot.captureId, speciesProfileId: dot.speciesProfileId, kindName: dot.kindName, name: dot.name, isOwn: dot.isOwn})}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-full px-1 text-[12.5px] font-extrabold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300"
                    data-testid="ark-focus-run-away"
                >
                    <span className="inline-flex min-h-[34px] items-center rounded-full bg-white/12 px-3 hover:bg-white/20">{words.aroundRunAway}</span>
                </button>
            ) : null}
        </div>
    );
}

function Dangers({captureId, locale, words, onMention}: {captureId: string; locale: string; words: MatchWords; onMention: ((request: ArkAroundMentionRequest) => void) | null}) {
    const {read} = useArkAround(captureId, locale);
    if (!read) return null;
    const dangers = read.around ? arkAroundDangers(read.around.dots) : [];
    return (
        <Section title={words.focusDangers} testId="ark-focus-dangers">
            {read.around ? (
                dangers.length === 0 ? (
                    <Row icon="check" text={words.focusNoHunters} tint={NEON} />
                ) : (
                    <div className="flex flex-col gap-2.5">
                        {dangers.slice(0, 3).map((dot) => <DangerRow key={dot.id} dot={dot} read={read} words={words} locale={locale} onMention={onMention} />)}
                    </div>
                )
            ) : (
                <Row icon={read.aroundReason === "kept" ? "house" : "map"} text={read.aroundReason === "kept" ? words.aroundKept : words.aroundNoMap} />
            )}
        </Section>
    );
}

// -- Its goals --------------------------------------------------------------------------------------------------------------

function Goals({subject, locale, words, listening, onTaken}: {subject: ArkFocusSubject & {captureId: string}; locale: string; words: MatchWords; listening: boolean; onTaken: () => void}) {
    const {read} = useArkAround(subject.captureId, locale);
    const hints = useOrderIdeas(subject.captureId, subject.speciesProfileId);
    const day = read?.day ?? null;
    if (!day && !hints) return null;
    const open = arkFocusOpenOrders(day);
    const hunt = arkFocusHunt(day);
    const huntText = hunt ? (hunt.kind === "due" ? words.dayHuntDue : arkAroundSay(words.dayHuntAt, {time: arkAroundClock(hunt.at, locale)})) : null;
    return (
        <Section title={words.focusGoals} testId="ark-focus-goals">
            <div className="flex flex-col gap-2.5">
                {open.map((order) => (
                    <Row key={order.id} icon="flag" tint={NEON} text={arkAroundSay(words.dayOrder, {act: order.act.replace(/_/g, " ")})} detail={order.etaAt !== null ? arkAroundSay(words.dayEtaAt, {time: arkAroundClock(order.etaAt, locale)}) : null} />
                ))}
                {huntText ? <Row icon="fork" text={huntText} /> : null}
                {open.length === 0 && !huntText ? <p className="text-[13px] leading-5 text-white/65">{words.focusNoOrders}</p> : null}
                {hints && hints.ideas.length > 0 ? (
                    <div className="flex flex-col gap-2">
                        {hints.title ? <p className="text-[13px] font-semibold leading-[18px] text-white/65">{hints.title}</p> : null}
                        <div className="flex flex-wrap gap-2" data-testid="ark-focus-ideas">
                            {hints.ideas.map((idea) => listening ? (
                                <button
                                    key={idea.id}
                                    type="button"
                                    onClick={() => {
                                        if (emitArkChatRequest({kind: "idea", captureId: subject.captureId, text: idea.text})) onTaken();
                                    }}
                                    className="inline-flex min-h-11 items-center rounded-full px-0.5 text-[13px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300"
                                >
                                    <span className="inline-flex min-h-9 items-center rounded-full border border-primary-400/60 px-3.5 hover:bg-primary-400/10">{idea.text}</span>
                                </button>
                            ) : (
                                <span key={idea.id} className="inline-flex min-h-9 items-center rounded-full border border-white/15 px-3.5 text-[13px] font-semibold text-white/80">{idea.text}</span>
                            ))}
                        </div>
                    </div>
                ) : null}
            </div>
        </Section>
    );
}

// -- Its lesson -------------------------------------------------------------------------------------------------------------

const BAND_TONE: Record<ArkFocusBand, string> = {ordinary: "#B8BFB9", good: "#FFD36B", prime: NEON};
const BAND_GLYPH: Record<ArkFocusBand, string> = {
    prime: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l3 3 5-6",
    good: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 3a9 9 0 0 1 0 18z",
    ordinary: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"
};

function WorkingChip({band, words}: {band: ArkFocusBand; words: MatchWords}) {
    const effect = arkFocusEffect(band);
    const text = effect === "working" ? words.focusWorking : effect === "partly" ? words.focusPartly : words.focusNotYet;
    return (
        <span className="inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-extrabold" style={{color: BAND_TONE[band], backgroundColor: `${BAND_TONE[band]}24`}} data-testid="ark-focus-working" data-band={band}>
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={band === "ordinary" ? "3 3" : undefined} aria-hidden="true" focusable="false"><path d={BAND_GLYPH[band]} /></svg>
            {text}
        </span>
    );
}

function Lesson({subject, band, lesson, words, onLearn}: {subject: ArkFocusSubject; band: ArkFocusBand | null; lesson: ArkSpeciesCard | null; words: MatchWords; onLearn: (() => void) | null}) {
    const name = lesson?.power?.name ?? null;
    if (!name && !band) return null;
    const line = lesson?.power ? lesson.power.how ?? lesson.power.lesson : null;
    const effect = band ? arkFocusEffect(band) : null;
    return (
        <Section title={words.focusLesson} testId="ark-focus-lesson">
            <div className="flex flex-col gap-2.5">
                {name ? (
                    <div className="flex items-baseline gap-2">
                        <span className="grid h-[16px] w-4 shrink-0 translate-y-0.5 place-items-center" style={{color: NEON}}><Glyph name="bolt" className="h-3.5 w-3.5" /></span>
                        <p className="min-w-0 flex-1 text-[15px] font-extrabold leading-5 text-white">{name}</p>
                        {band ? <WorkingChip band={band} words={words} /> : null}
                    </div>
                ) : band ? <div><WorkingChip band={band} words={words} /></div> : null}
                {name && line ? <p className="text-[15px] leading-5 text-white/65">{line.charAt(0).toLocaleUpperCase() + line.slice(1)}</p> : null}
                {effect ? <p className="text-[13px] leading-[18px] text-white/65">{effect === "working" ? words.focusWorkingLine : effect === "partly" ? words.focusPartlyLine : words.focusNotYetLine}</p> : null}
                {subject.captureId ? (
                    <Suspense fallback={null}>
                        <div className="flex items-center gap-2" data-testid="ark-focus-level">
                            <LevelChip captureId={subject.captureId} xp={null} own name={subject.name} kind={subject.kind || subject.name} />
                        </div>
                    </Suspense>
                ) : null}
                {onLearn && band !== "prime" ? (
                    <button type="button" onClick={onLearn} className="inline-flex min-h-11 items-center gap-2 self-start text-[15px] font-extrabold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300" style={{color: NEON}} data-testid="ark-focus-learn">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5" /></svg>
                        {words.focusLearn}
                    </button>
                ) : null}
            </div>
        </Section>
    );
}

// -- Its rhythm -------------------------------------------------------------------------------------------------------------

const RHYTHM_TONE = {in: NEON, slightly: "#FFD36B", out: "#FF6B5E"} as const;

function Bars({line, ghost, tint}: {line: number[]; ghost: number[] | null; tint: string}) {
    const bars = (values: number[], color: string, testId: string) => (
        <div className="absolute inset-0 flex items-end gap-0.5" data-testid={testId}>
            {values.map((value, index) => <span key={index} className="min-w-0 flex-1" style={{height: `${Math.max(4.5, value * 100)}%`, backgroundColor: color}} />)}
        </div>
    );
    return (
        <div aria-hidden="true">
            <div className="relative h-11 w-full">
                {ghost ? bars(ghost, "rgba(255,255,255,0.16)", "ark-focus-rhythm-ghost") : null}
                {bars(line, `${tint}d9`, "ark-focus-rhythm-line")}
            </div>
            <div className="mt-1 flex items-center justify-between text-white/45">
                <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>
                <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>
                <svg viewBox="0 0 24 24" className="h-2.5 w-2.5" fill="currentColor"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>
            </div>
        </div>
    );
}

function Rhythm({rhythm, band, words}: {rhythm: ArkFocusRhythm; band: ArkFocusBand | null; words: MatchWords}) {
    const day = arkFocusRhythmDayFor(rhythm, band);
    const {showsKept, trialBringsBack} = arkFocusRhythmKept(rhythm, band);
    const tint = RHYTHM_TONE[day.state];
    const state = day.state === "in" ? words.focusRhythmIn : day.state === "slightly" ? words.focusRhythmSlightly : words.focusRhythmOut;
    const tempoWords = rhythm.tempo === "LOW" ? words.focusTempoLow : rhythm.tempo === "MID" ? words.focusTempoMid : rhythm.tempo === "HIGH" ? words.focusTempoHigh : null;
    return (
        <Section title={words.focusRhythm} testId="ark-focus-rhythm">
            <div className="flex flex-col gap-2.5">
                <p className="flex items-center gap-2 text-[15px] font-extrabold leading-5" style={{color: tint}} data-state={day.state}>
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={day.state === "out" ? "M12 4l9 16H3zM12 10v4M12 17v.5" : day.state === "in" ? "M2 12h4l3-7 4 14 3-7h6" : "M2 12h5l2-4 3 8 2-4h8"} /></svg>
                    {state}
                </p>
                <Bars line={day.line} ghost={showsKept && rhythm.ordinary ? rhythm.kept.line : null} tint={tint} />
                {showsKept ? (
                    <div className="flex items-center gap-3.5 text-[11.5px] leading-4 text-white/65">
                        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5" style={{backgroundColor: tint}} />{words.dayNow}</span>
                        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 bg-white/30" />{words.focusKeptWell}</span>
                    </div>
                ) : null}
                {tempoWords ? <p className="text-[13px] font-semibold leading-[18px] text-white">{arkAroundSay(words.focusTempo, {words: tempoWords})}</p> : null}
                {trialBringsBack ? <Row icon="uturn" text={words.focusTrialBringsBack} tint={NEON} /> : null}
                <p className="text-[11.5px] leading-4 text-white/45">{words.focusRhythmNote}</p>
            </div>
        </Section>
    );
}

// -- The panel's body -------------------------------------------------------------------------------------------------------

export type ArkFocusSectionsProps = {
    subject: ArkFocusSubject;
    /** "Learn its lesson" (its own animal's chat); absent: no button. */
    onLearn?: (() => void) | null;
    /** A button's request was taken by the chat: the panel steps aside where it covers the chat (a phone). */
    onTaken?: () => void;
    className?: string;
};

export function ArkFocusSections({subject, onLearn = null, onTaken, className = ""}: ArkFocusSectionsProps) {
    const words = useMatchWords();
    const locale = useShellLocale();
    const life = useFocusLife(subject.animalId);
    const reads = useSpeciesReads(subject.speciesProfileId);
    const listening = useArkChatListening();
    const soFarWords = useLifeSoFarWords(locale);
    const band = arkFocusBand(life?.thrive);
    const own = subject.captureId !== null ? {...subject, captureId: subject.captureId} : null;
    const taken = onTaken ?? (() => undefined);
    const onMention = own && listening
        ? (mention: ArkAroundMentionRequest) => {
            if (emitArkChatRequest({kind: "mention", captureId: own.captureId, mention})) taken();
        }
        : null;
    const sections = arkFocusSectionsFor(own !== null);
    const draw = (section: ArkFocusSection) => {
        switch (section) {
            case "rightNow":
                return own ? <RightNowOwn key={section} subject={own} locale={locale} words={words} /> : <RightNowOther key={section} life={life} words={words} />;
            case "dangers":
                return own ? <Dangers key={section} captureId={own.captureId} locale={locale} words={words} onMention={onMention} /> : null;
            case "around":
                return own ? <ArkAroundPanel key={section} captureId={own.captureId} focus="around" compact={false} centreName={subject.name} centreArt={subject.kind || subject.name ? arkIconUrl(arkAroundArtSlug(subject.kind || subject.name)) : null} onMention={onMention ?? undefined} /> : null;
            case "goals":
                return own ? <Goals key={section} subject={own} locale={locale} words={words} listening={listening} onTaken={taken} /> : null;
            case "lesson":
                return <Lesson key={section} subject={subject} band={band} lesson={reads?.lesson ?? null} words={words} onLearn={own ? onLearn : null} />;
            case "rhythm":
                return reads?.rhythm ? <Rhythm key={section} rhythm={reads.rhythm} band={band} words={words} /> : null;
            case "day":
                return own ? <ArkAroundPanel key={section} captureId={own.captureId} focus="day" compact={false} /> : null;
            case "lifeSoFar":
                return UUID.test(subject.animalId) ? (
                    <div key={section} data-testid="ark-focus-life-so-far">
                        <ArkLifeSoFar part="list" animalId={subject.animalId} self={subject.kind || subject.name} locale={locale} words={soFarWords} />
                    </div>
                ) : null;
            case "life":
                return own ? <ArkAroundPanel key={section} captureId={own.captureId} focus="life" compact={false} /> : null;
            default:
                return null;
        }
    };
    return (
        <div className={`flex flex-col gap-6 ${className}`} data-testid="ark-focus-sections" data-mine={own ? "1" : "0"}>
            {sections.map(draw)}
        </div>
    );
}

export default ArkFocusSections;
