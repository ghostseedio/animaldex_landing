"use client";

/**
 * The Ark opened on one animal is about that animal (iOS ArkFocusPanel's sections; the web-match pass, 2026-12-19; owner: "when I click the Ark CTA
 * from an animal card or chat, shouldn't the Ark interface prioritise info about that specific animal? Its life so far in the Ark, dangers nearby,
 * its goals, its progress, condition, how effective its lesson is, its frequency alignment"). The sections, top to bottom, in the owner's order:
 *
 *   Survival       (its own animal) its chance of surviving the next Ark day, what a Trial today adds, and "Do a Trial" (SURVIVAL-ODDS)
 *   Right now      what it is doing, where, its needs (its own card's reads); someone else's animal: its condition from its life story
 *   Injuries       INJURIES: its open injuries (chip, line, who), the life its lasting ones took, "Look after it" for its own card
 *   Dangers nearby the hunters of its kind and the animals it fears around it, nearest first, with "Run away"; then the radar (Around me)
 *   Its goals      its orders today with their ETA, when it hunts, and the server's order ideas ("Try asking")
 *   Its lesson     its kind's Lesson and how well it is working for this animal (its condition band), its level; "Learn its lesson"
 *   Its rhythm     its kind's day in the Ark against its System Dynamics, in this animal's condition (its frequency alignment)
 *   Its day        Around me's day track
 *   Life so far    its recorded moments, newest first (the web card's own list)
 *   Its life       Around me's lifetime bar
 *
 * FOCUS-GAPS (iOS b2f95ef39): the panel draws for ANY animal aboard, not only the reader's own card: someone else's gets the radar (no
 * buttons), its day, its life and its last 24 hours from the any-animal `ark-around-me` (`{animal_id}`, public facts only), and the sections
 * the web card already had (`ark-focus-extras.tsx`): a rarity note on top, its lives and restoring a heart, what its card earned,
 * Practise its Power, care from visitors, its brood, how it came aboard, overheard lines. The order is iOS's: rarity, Right now (+ lives),
 * dangers, the radar, goals, lesson, rhythm, its day, care, brood, life so far, origin, overheard, its life.
 *
 * Reads only, nothing new on the server: `voyage_animal_life_v1` (`/api/ark/life/<id>`), the moments list (`/api/ark/moments/<id>`), the species
 * card and sample day (`/api/ark/species-card`, `/api/ark/sd-day`), and Around me's `ark-around-me`, `ark-animal-now`, `ark-order-hints` (the chat's `/api/ask/order-hints`). Every
 * read is optional: an older server, a refusal or a failure draws nothing of that section. Someone else's animal has no radar, day, goals or life
 * bar (those reads are own-card only). Buttons never send anything: they hand an order, an idea or a mention to the chat (`lib/ark-focus.ts`),
 * which puts it in its message bar or sends it as the person's own message through the normal Orders flow. Loaded lazily (the Ark page's static
 * JavaScript stays inside its budget).
 */

import {requestArkGuide, setArkGuideDanger, useArkGuideDanger} from "@/lib/ark-guide";
import {ARK_GUIDE_DANGER, arkGuideLabel, arkGuideWords, type ArkGuideWords} from "@/lib/ark-guide-words";
import {lazy, Suspense, useEffect, useState, useSyncExternalStore} from "react";
import ArkLifeSoFar from "@/app/[locale]/(composited)/ark/ark-life-so-far";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {useAppShellChrome, useArkLifeWords, useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {arkIconUrl} from "@/ark-scene/placeholder-icon";
import {ArkAroundPanel} from "@/components/ark/ark-around-panel";
import {arkAroundDirectionWord, ARK_AROUND_TINT} from "@/components/ark/ark-around-radar";
import {useArkCapturePlace} from "@/components/ark/ark-places";
import ArkRightNow, {useArkActivityNow, useArkZoneLabel} from "@/components/ark/ark-right-now";
import {FocusGlyph as Glyph, FocusRow as Row, FocusSection as Section, FOCUS_NEON} from "@/components/ark/ark-focus-parts";
import ArkFocusPeril from "@/components/ark/ark-focus-peril";
import {ArkFocusPostSection} from "@/components/ask-animaldex/animal-post-entry";
import {ArkFocusInjuries} from "@/components/ark/ark-injuries";
import {FocusBroodSection, FocusCare, FocusGainsRow, FocusLivesRow, FocusOriginSection, FocusOverheard, FocusRarityNote} from "@/components/ark/ark-focus-extras";
import {ArkFocusLiveRhythm, ArkFocusSyncChart, ArkFocusSyncSummary} from "@/components/ark/ark-focus-live-rhythm";
import {ArkSurvivalSection} from "@/components/ark/ark-survival-card";
import {arkAroundDayNow} from "@/lib/ark-panel-lines";
import {arkAroundAnimal, arkAroundCard, useArkAround} from "@/components/ark/use-ark-around";
import {useArkBundle} from "@/components/ark/use-ark-bundle";
import {useArkNeeds} from "@/components/ark/use-ark-cards";
import {arkAroundArtSlug, arkAroundClock, arkAroundDangerRows, arkAroundDangers, arkAroundDisplayName, arkAroundMetres, arkAroundSay, type ArkAroundDot, type ArkAroundMentionRequest, type ArkAroundRead, type ArkAroundSubject} from "@/lib/ark-around-me";
import {useCardXp} from "@/components/card-level/use-card-level";
import {arkIsReleased} from "@/lib/ark-capture-place";
import {levelProgress} from "@/lib/card-level";
import {readCardLevel} from "@/lib/card-level-client";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import {
    arkChatRequestsAccepted, arkFocusBand, arkFocusCondition, arkFocusEffect, arkFocusHunt, arkFocusOpenOrders, arkFocusRhythmDayFor, arkFocusRhythmKept, ARK_FOCUS_SECTIONS, decodeArkFocusRhythm,
    emitArkChatRequest, watchArkChatRequests, type ArkFocusBand, type ArkFocusIdea, type ArkFocusRhythm, type ArkFocusSection
} from "@/lib/ark-focus";
import {decodeArkLife, type ArkLife, type ArkStepSkill} from "@/lib/ark-life";
import {decodeOrderHints} from "@/lib/ark-order-hints";
import {decodeArkSpeciesCard, type ArkSpeciesCard} from "@/lib/ark-species-card";
import {decodeArkStatGains} from "@/lib/ark-stat-gains";
import type {ArkWords} from "@/lib/ark-words";
import type {ArkLiveRhythm} from "@/lib/ark-around-me";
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
    /** The last of its kind aboard, or a lone founder (the snapshot's `last_of_kind` / `lone`). */
    lastOfKind?: boolean;
    lone?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEON = FOCUS_NEON;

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

/** True while a chat is listening for orders, ideas and mentions: the buttons that need it are drawn only then. */
export function useArkChatListening(): boolean {
    return useSyncExternalStore(watchArkChatRequests, arkChatRequestsAccepted, () => false);
}

// -- Right now --------------------------------------------------------------------------------------------------------------

function RightNowOwn({subject, locale, words}: {subject: ArkFocusSubject & {captureId: string}; locale: string; words: MatchWords}) {
    const lifeWords = useArkLifeWords();
    const cardWords = useAppShellChrome().companionWords?.ark.cards ?? ARK_CARD_WORDS_EN;
    const zone = useArkZoneLabel(subject.animalId, locale);
    const activity = useArkActivityNow(subject.captureId, locale);
    const place = useArkCapturePlace(subject.captureId);
    const needs = useArkNeeds({captureId: subject.captureId, locale, enabled: true, pushed: null});
    const placeText = [zone, place ? (arkIsReleased(place) ? lifeWords.zooToWild : place.place === "wild" ? lifeWords.tileWild : place.place === "zoo" ? lifeWords.tileZoo : null) : null].filter((part): part is string => Boolean(part)).join(" \u00b7 ") || null;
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

/**
 * `reaches`: SURVIVAL-ODDS, the server's measure of whether this hunter's own hunting reach covers the animal's home (the distance is
 * tinted red then); absent: the radar's order reach, as before.
 */
function DangerRow({dot, read, words, locale, onMention, reaches}: {dot: ArkAroundDot; read: ArkAroundRead; words: MatchWords; locale: string; onMention: ((request: ArkAroundMentionRequest) => void) | null; reaches?: boolean}) {
    const alert = reaches ?? dot.withinReach;
    const parts = [arkAroundSay(words.focusAway, {distance: arkAroundMetres(dot.distanceM, locale)}), arkAroundDirectionWord(dot.bearingDeg, words)];
    if (reaches === undefined && dot.withinReach) parts.push(words.aroundWithinReach);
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
                <p className="text-[13px] leading-[18px]" style={{color: alert ? ARK_AROUND_TINT.predator : "rgba(255,255,255,0.65)"}} data-reaches={reaches === undefined ? undefined : reaches ? "1" : "0"}>{parts.join(" \u00b7 ")}</p>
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

function Dangers({subject, locale, words, onMention}: {subject: ArkAroundSubject; locale: string; words: MatchWords; onMention: ((request: ArkAroundMentionRequest) => void) | null}) {
    const {read} = useArkAround(subject, locale);
    if (!read) return null;
    // SURVIVAL-ODDS: the server's one danger list (every hunter of its kind in its part of the Ark, measured; each is also a radar dot), the
    // ones that can reach it first. "No hunters" only when that list is empty. An older server sends none: the radar's dots, as before.
    const listed = read.around && read.dangers ? arkAroundDangerRows(read.dangers, read.around.dots) : null;
    const dangers = read.around ? arkAroundDangers(read.around.dots) : [];
    return (
        <Section title={words.focusDangers} testId="ark-focus-dangers">
            {listed ? (
                listed.length === 0 ? (
                    <Row icon="check" text={words.focusNoHunters} tint={NEON} />
                ) : (
                    <div className="flex flex-col gap-2.5">
                        {listed.map(({hunter, dot}) => <DangerRow key={dot.id} dot={dot} read={read} words={words} locale={locale} onMention={onMention} reaches={hunter.canReach} />)}
                    </div>
                )
            ) : read.around ? (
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

/** What it has been asked to do today and when it hunts. Someone else's animal: only when it is due to hunt (its orders are its owner's own). */
function Goals({subject, around, locale, words, listening, onTaken}: {subject: ArkFocusSubject; around: ArkAroundSubject; locale: string; words: MatchWords; listening: boolean; onTaken: () => void}) {
    const mine = subject.captureId !== null;
    const {read} = useArkAround(around, locale);
    const hints = useOrderIdeas(subject.captureId, subject.speciesProfileId);
    const day = read?.day ?? null;
    if (mine ? !day && !hints : !arkFocusHunt(day)) return null;
    const open = mine ? arkFocusOpenOrders(day) : [];
    const hunt = arkFocusHunt(day);
    const huntText = hunt ? (hunt.kind === "due" ? words.dayHuntDue : arkAroundSay(words.dayHuntAt, {time: arkAroundClock(hunt.at, locale)})) : null;
    return (
        <Section title={words.focusGoals} testId="ark-focus-goals">
            <div className="flex flex-col gap-2.5">
                {open.map((order) => (
                    <Row key={order.id} icon="flag" tint={NEON} text={arkAroundSay(words.dayOrder, {act: order.act.replace(/_/g, " ")})} detail={order.etaAt !== null ? arkAroundSay(words.dayEtaAt, {time: arkAroundClock(order.etaAt, locale)}) : null} />
                ))}
                {huntText ? <Row icon="fork" text={huntText} /> : null}
                {mine && open.length === 0 && !huntText ? <p className="text-[13px] leading-5 text-white/65">{words.focusNoOrders}</p> : null}
                {hints && hints.ideas.length > 0 ? (
                    <div className="flex flex-col gap-2">
                        {hints.title ? <p className="text-[13px] font-semibold leading-[18px] text-white/65">{hints.title}</p> : null}
                        <div className="flex flex-wrap gap-2" data-testid="ark-focus-ideas">
                            {hints.ideas.map((idea) => listening ? (
                                <button
                                    key={idea.id}
                                    type="button"
                                    onClick={() => {
                                        if (subject.captureId && emitArkChatRequest({kind: "idea", captureId: subject.captureId, text: idea.text})) onTaken();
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

function Lesson({subject, band, lesson, life, stepSkill, bundle, locale, words, onLearn}: {
    subject: ArkFocusSubject;
    band: ArkFocusBand | null;
    lesson: ArkSpeciesCard | null;
    life: ArkLife | null;
    /** Practise its Power: its owner's, while the server's `step_skill` is on. */
    stepSkill: ArkStepSkill | null;
    bundle: ArkWords | null;
    locale: string;
    words: MatchWords;
    onLearn: (() => void) | null;
}) {
    const name = lesson?.power?.name ?? null;
    const gains = decodeArkStatGains(life?.stat_gains);
    const earned = Boolean(gains && gains.total > 0);
    if (!name && !band && !earned && !stepSkill) return null;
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
                <FocusGainsRow life={life} bundle={bundle} locale={locale} />
                {/* (GUIDE-MERGE: Practise its lesson is one option inside guide mode's practice now, `ark-guide-bar.tsx`.) */}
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

/** Its card's level, for its own animal (the level chip's own number: the page's XP for the card, `levelProgress`); null for anyone else's. */
function useOwnLevel(captureId: string | null): number | null {
    const xp = useCardXp(captureId);
    useEffect(() => {
        if (captureId) void readCardLevel(captureId);
    }, [captureId]);
    return captureId && xp !== null ? levelProgress(xp).level : null;
}

function Rhythm({rhythm, live, speciesProfileId, band, words, locale, captureId}: {rhythm: ArkFocusRhythm | null; live: ArkLiveRhythm | null; speciesProfileId: string | null; band: ArkFocusBand | null; words: MatchWords; locale: string; captureId: string | null}) {
    const level = useOwnLevel(captureId);
    if (!rhythm && !live) return null;
    // IOS-PANEL: a kind with a rhythm cycle: its kind's 1-9 cycle against its last 24 hours and how in sync it was, which says all that the kind's sample
    // day (in / slightly / out of rhythm, its tempo, "kept well by Trials") and the notes under it said, so those are for kinds with no cycle yet.
    const sync = live?.sync ?? null;
    if (live && sync) {
        return (
            <Section title={words.focusRhythm} testId="ark-focus-rhythm">
                <div className="flex flex-col gap-2.5" data-sync="1">
                    <ArkFocusSyncSummary sync={sync} level={level} isMine={captureId !== null} words={words} locale={locale} />
                    <ArkFocusSyncChart rhythm={live} sync={sync} words={words} locale={locale} />
                </div>
            </Section>
        );
    }
    const day = rhythm ? arkFocusRhythmDayFor(rhythm, band) : null;
    const {showsKept, trialBringsBack} = rhythm ? arkFocusRhythmKept(rhythm, band) : {showsKept: false, trialBringsBack: false};
    const tint = day ? RHYTHM_TONE[day.state] : NEON;
    const state = day ? (day.state === "in" ? words.focusRhythmIn : day.state === "slightly" ? words.focusRhythmSlightly : words.focusRhythmOut) : null;
    const tempoWords = rhythm?.tempo === "LOW" ? words.focusTempoLow : rhythm?.tempo === "MID" ? words.focusTempoMid : rhythm?.tempo === "HIGH" ? words.focusTempoHigh : null;
    const note = live ? `${words.focusLiveNote}${day ? ` ${words.focusKindStateNote}` : ""}` : words.focusRhythmNote;
    return (
        <Section title={words.focusRhythm} testId="ark-focus-rhythm">
            <div className="flex flex-col gap-2.5">
                {day && state ? (
                    <p className="flex items-center gap-2 text-[15px] font-extrabold leading-5" style={{color: tint}} data-state={day.state}>
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={day.state === "out" ? "M12 4l9 16H3zM12 10v4M12 17v.5" : day.state === "in" ? "M2 12h4l3-7 4 14 3-7h6" : "M2 12h5l2-4 3 8 2-4h8"} /></svg>
                        {state}
                    </p>
                ) : null}
                {live ? (
                    <ArkFocusLiveRhythm rhythm={live} speciesProfileId={speciesProfileId} words={words} locale={locale} />
                ) : day && rhythm ? (
                    <>
                        <Bars line={day.line} ghost={showsKept ? rhythm.kept.line : null} tint={tint} />
                        {showsKept ? (
                            <div className="flex items-center gap-3.5 text-[11.5px] leading-4 text-white/65">
                                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5" style={{backgroundColor: tint}} />{words.dayNow}</span>
                                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 bg-white/30" />{words.focusKeptWell}</span>
                            </div>
                        ) : null}
                    </>
                ) : null}
                {tempoWords ? <p className="text-[13px] font-semibold leading-[18px] text-white">{arkAroundSay(words.focusTempo, {words: tempoWords})}</p> : null}
                {trialBringsBack ? <Row icon="uturn" text={words.focusTrialBringsBack} tint={NEON} /> : null}
                <p className="text-[11.5px] leading-4 text-white/45">{note}</p>
            </div>
        </Section>
    );
}

// -- Guide (GUIDE-MERGE) ----------------------------------------------------------------------------------------------------

/** Its owner's one "Guide {name}" (the word alone where the name does not fit); in a peril the danger colour. */
function FocusGuideButton({name, words, danger, onGuide}: {name: string; words: Partial<ArkGuideWords> | null; danger: boolean; onGuide: () => void}) {
    const label = arkGuideLabel(words, name);
    const hint = arkGuideWords(words).danger;
    return (
        <button
            type="button"
            onClick={onGuide}
            title={danger ? `${label} · ${hint}` : label}
            data-testid="ark-focus-guide"
            data-danger={danger ? "" : undefined}
            className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-extrabold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 ${danger ? "text-black motion-safe:animate-pulse" : "border text-white"}`}
            style={danger ? {backgroundColor: ARK_GUIDE_DANGER} : {borderColor: NEON, color: NEON}}
        >
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5" /><path d="M12.8 7.2 11 11l-3.8 1.8L9 9z" /></svg>
            <span className="truncate">{label}</span>
        </button>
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
    const bundle = useArkBundle(locale);
    const band = arkFocusBand(life?.thrive);
    const own = subject.captureId !== null ? {...subject, captureId: subject.captureId} : null;
    // Its own card's read (its orders, its mentions), or any animal's public one.
    const around = own ? arkAroundCard(own.captureId) : arkAroundAnimal(subject.animalId);
    const {read} = useArkAround(around, locale);
    const taken = onTaken ?? (() => undefined);
    const onMention = own && listening
        ? (mention: ArkAroundMentionRequest) => {
            if (emitArkChatRequest({kind: "mention", captureId: own.captureId, mention})) taken();
        }
        : null;
    // Practise its Power: the any-animal read's `step_skill` (its owner only), else the life story's.
    const stepSkill = own ? read?.stepSkill ?? life?.step_skill ?? null : null;
    // GUIDE-MERGE: its owner's one "Guide {name}", first; the danger colour while a hunter is on it now (the escape).
    const liveDanger = Boolean(own && read?.dangers?.some((hunter) => hunter.live));
    useEffect(() => {
        if (liveDanger) setArkGuideDanger(subject.animalId, true);
    }, [liveDanger, subject.animalId]);
    const guideDanger = useArkGuideDanger(own ? subject.animalId : null);
    const guide = own ? (
        <FocusGuideButton
            name={subject.name}
            words={bundle?.guide ?? null}
            danger={guideDanger}
            onGuide={() => {
                const request = {kind: "start" as const, animalId: subject.animalId, escape: guideDanger, skill: stepSkill};
                if (requestArkGuide(request)) taken();
                else window.location.assign(`/ark?focus=${encodeURIComponent(subject.animalId.toLowerCase())}&guide=1`);
            }}
        />
    ) : null;
    const centreArt = subject.kind || subject.name ? arkIconUrl(arkAroundArtSlug(subject.kind || subject.name)) : null;
    const draw = (section: ArkFocusSection) => {
        switch (section) {
            case "survival":
                // SURVIVAL-ODDS: its chance of surviving the next Ark day and what a Trial adds, first (its own animal's only; the server's words).
                return own ? <ArkSurvivalSection key={section} captureId={own.captureId} locale={locale} onTaken={taken} /> : null;
            case "rarity":
                return <FocusRarityNote key={section} lastOfKind={subject.lastOfKind === true} lone={subject.lone === true} words={words} />;
            case "rightNow":
                return (
                    <div key={section} className="flex flex-col gap-3">
                        {own ? <RightNowOwn subject={own} locale={locale} words={words} /> : <RightNowOther life={life} words={words} />}
                        {own ? <FocusLivesRow animalId={subject.animalId} locale={locale} bundle={bundle} /> : null}
                    </div>
                );
            case "injuries":
                // INJURIES: its open injuries, the life they took and, for its own card, "Look after it" (the server's words; none: nothing).
                return <ArkFocusInjuries key={section} subject={around} captureId={own ? own.captureId : null} locale={locale} />;
            case "dangers":
                return <Dangers key={section} subject={around} locale={locale} words={words} onMention={onMention} />;
            case "peril":
                // ARK-PERIL: its own animal's self-reliance, danger now, food here and its homes (the server's words; off: nothing).
                return own ? <ArkFocusPeril key={section} captureId={own.captureId} locale={locale} /> : null;
            case "post":
                // ANIMAL-POST: its friends on the Ark who can carry a note, and "Send a message through {name}" (its own animal's; none: nothing).
                return own ? <ArkFocusPostSection key={section} captureId={own.captureId} name={subject.name} /> : null;
            case "around":
                // (Someone else's animal: the radar without buttons; a mention is made from one's own animal's chat.)
                return <ArkAroundPanel key={section} subject={around} focus="around" compact={false} centreName={subject.name} centreArt={centreArt} onMention={onMention ?? undefined} />;
            case "goals":
                return <Goals key={section} subject={subject} around={around} locale={locale} words={words} listening={listening} onTaken={taken} />;
            case "lesson":
                return <Lesson key={section} subject={subject} band={band} lesson={reads?.lesson ?? null} life={life} stepSkill={stepSkill} bundle={bundle} locale={locale} words={words} onLearn={own ? onLearn : null} />;
            case "rhythm":
                return <Rhythm key={section} rhythm={reads?.rhythm ?? null} live={read?.rhythm ?? null} speciesProfileId={subject.speciesProfileId} band={band} words={words} locale={locale} captureId={subject.captureId} />;
            case "day":
                // IOS-PANEL: "Its day" is the rhythm chart's now (its day, half hour by half hour, against its kind's) for a kind with a cycle: not drawn twice.
                return read?.rhythm?.sync ? null : <ArkAroundPanel key={section} subject={around} focus="day" compact={false} />;
            case "care":
                return <FocusCare key={section} animalId={subject.animalId} bundle={bundle} locale={locale} />;
            case "brood":
                return <FocusBroodSection key={section} broods={read?.broods ?? []} arkDay={read ? arkAroundDayNow(read) : null} bundle={bundle} locale={locale} words={words} />;
            case "lifeSoFar":
                return UUID.test(subject.animalId) ? (
                    <div key={section} data-testid="ark-focus-life-so-far">
                        <ArkLifeSoFar part="list" animalId={subject.animalId} self={subject.kind || subject.name} locale={locale} words={bundle?.lifeSoFar ?? null} />
                    </div>
                ) : null;
            case "origin":
                return <FocusOriginSection key={section} animalId={subject.animalId} species={subject.kind || subject.name} life={life} bundle={bundle} locale={locale} words={words} broods={read?.broods ?? []} arkDay={read ? arkAroundDayNow(read) : null} />;
            case "overheard":
                return <FocusOverheard key={section} animalId={subject.animalId} locale={locale} />;
            case "life":
                return <ArkAroundPanel key={section} subject={around} focus="life" compact={false} />;
            default:
                return null;
        }
    };
    return (
        <div className={`flex flex-col gap-6 ${className}`} data-testid="ark-focus-sections" data-mine={own ? "1" : "0"}>
            {guide}
            {ARK_FOCUS_SECTIONS.map(draw)}
        </div>
    );
}

export default ArkFocusSections;
