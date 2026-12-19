"use client";

import {arkIsHuman} from "@/lib/ark-human";
import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useHeaderAuth} from "@/app/[locale]/(composited)/_components/header-auth-provider";
import ArkPopulationHud, {ArkAboardFooter} from "@/app/[locale]/(composited)/ark/ark-population-hud";
import {openArkMenu, useArkMenuHowHref} from "@/app/[locale]/(composited)/_components/header-ark-section";
import {ArkPoster, ArkToast, ArkWorldTools, ARK_GLASS} from "@/app/[locale]/(composited)/ark/ark-world-tools";
import {useArkLive} from "@/app/[locale]/(composited)/ark/use-ark-live";
import ArkLiteLayer from "@/app/[locale]/(composited)/ark/ark-lite-layer";
// (The chooser alone: Lite's model and words load with Lite, not with the page, C34-ARKLITE.)
import {ARK_LITE_OFFER_MS, ARK_VIEW_KEY, arkChooseView, arkIsPhone, type ArkView} from "@/lib/ark-lite-choose";
import {readArkPopulationThen, type ArkPopulationThen} from "@/lib/ark-population-change";
import type {ArkPageSummary} from "@/lib/ark-page-summary";
import {arkNewArrivals} from "@/lib/ark-new-arrivals";
import {fetchArkHunting} from "@/lib/ark-hunting";
import {fetchArkCarcasses} from "@/lib/ark-carcasses";
import {arkSyncMeals} from "@/ark-scene/live-hunt-feed";
import {arkReloadForRestoredContext} from "@/lib/ark-context-restore";
import {ArkFilled, useCardFocus} from "@/app/[locale]/(composited)/ark/ark-card-focus";
import type {ArkAnimal, ArkHerdInfo, ArkIsland, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";
import type {ArkArchipelagoHandle} from "@/ark-scene/islands/archipelago";
import {arkIslandCounts, arkIslandOf, arkIslandSnapshot, arkLooksLikeAnimalId, arkOpeningIsland, arkTwoIslands} from "@/lib/ark-islands";
import {controlLine, offersControl, type ArkLiveConfig} from "@/lib/ark-live-config";
import type {ArkControlNote} from "@/ark-scene/control/scene-live";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkIconFallback, arkIconUrl, isArkPlaceholderSlug, noteArkIconless} from "@/ark-scene/placeholder-icon";
import {arkFocusAnimals, arkLookKey, arkPairStatus, arkPickAnimal, arkSpeciesKey, type ArkSpeciesRow} from "@/lib/ark-population";
import {arkRankedSpecies} from "@/lib/ark-population-change";
import type {ArkBehaviourState} from "@/ark-scene/behaviour-state";
import {cardSaysAsleep} from "@/ark-scene/behaviour-card";
import {arkJoinLabels, arkSinceWhen, decodeArkEvents, decodeArkLife, isQuietArkReplay, planArkReplay, readArkLastVisit, writeArkLastVisit, type ArkAct, type ArkLife, type ArkReplaySummary} from "@/lib/ark-life";
import {fixtureArkStory} from "@/lib/ark-story";
import {ARK_NO_FOUNDERS, decodeArkFounders, type ArkFounders} from "@/lib/ark-founders";
import {ArkBringerNames, type ArkBringerEntry} from "@/components/ark/ark-founder-bits";
import {ARK_REPLAY_LONE_ENGLISH, fillArkWords, type ArkWords} from "@/lib/ark-words";
import {arkLostWords} from "@/lib/ark-extinct";
import {arkSelectionExtras} from "@/lib/ark-selection-extras";
import {arkAsksForPhoto, decodeArkCapturePhoto, type ArkCapturePhoto} from "@/lib/ark-capture-photo";
import {postArkOpenProfile} from "@/lib/ark-profile-link";
import {useParams} from "next/navigation";
import ArkAgeAsk from "@/components/ark/ark-age-ask";
import {arkTalkTargetOf, closeArkTalk, openArkTalk, setArkTalkStage} from "@/components/ark/ark-talk-store";
import * as arkTalkStore from "@/components/ark/ark-talk-store";
import {arkGuideDanger, onArkGuideRequest, setArkGuide, setArkGuideDanger, setArkGuideWaiting, useArkGuideDanger, type ArkGuideMode, type ArkGuideRequest} from "@/lib/ark-guide";
import {ARK_STEER_AWAY_EVENT} from "@/ark-scene/control/steer-chrome";
import type {ArkStepSkill} from "@/lib/ark-life";
import {ARK_SOUND_STORAGE_KEY, initialSoundPreference, storedSoundPreference} from "@/lib/ark-sound";
import {ARK_RELATION_LINES_EVENT, arkRelationLinesOn, arkSetRelationLinesOn} from "@/lib/ark-relation-lines-pref";
import ArkLoaderCard, {type ArkLoaderNewest} from "@/app/[locale]/(composited)/ark/ark-loader";
import {ARK_LOAD_START, ARK_LOST_CONTEXT_WAIT_MS, arkAnimalsShare, arkFailureText, arkLoadAnimals, arkLoadStage, arkLoadStep, arkNewestArrival, arkWhenSettled, markArkLoad, type ArkLoadState, type ArkLoadStep} from "@/lib/ark-loading";
import {arkPageSource, type ArkSource} from "@/lib/ark-measure";
import {noteArkArrivalsSeen, startArkSession, trackArk} from "@/lib/ark-measure-client";
import {arkPerfCountRender, arkPerfCountSceneMount} from "@/ark-scene/runtime/perf-count";
import {ArkRecoveringCard} from "@/app/[locale]/(composited)/ark/ark-lives";
import {arkAgeRisk, decodeArkHeartsRules} from "@/lib/ark-hearts-rules";
import {controlEndMoment, ANIMAL_END_REASONS, END_HOLD_MS, type ControlEndMoment} from "@/lib/ark-control-end";
import dynamic from "next/dynamic";
import {arkHeartsForScene, arkHeartsWords, arkRecoveringAnimals, arkTrueArrivals, arkWithHearts, decodeArkOwnerHearts, type ArkOwnerHearts} from "@/lib/ark-hearts";

export type {ArkWords} from "@/lib/ark-words";

/** Development's fixture: the event log and life stories as the server's reads would answer. */
export type ArkFixtureLife = {events: unknown; lives: Record<string, unknown>};

type Props = {
    locale: string;
    /**
     * The Ark handed over as props: development's modes only (fixtures, `?snapshot=`, the recorder). Otherwise null,
     * and the client reads the live Ark itself after the first paint (decision 246: it was 4 MB of inline payload).
     */
    initial: ArkSnapshot | null;
    /** The counts and the islands' sizes for the first paint, before the Ark is read (`lib/ark-page-summary.ts`). */
    summary?: ArkPageSummary | null;
    /**
     * The named founders and shared stories beside the snapshot (founders
     * contract): none while the server's `founder_names` switch is off.
     */
    founders?: ArkFounders;
    /** Development's `?fixture=grow`: the whole fixture, handed out a few at a time. */
    growFrom: ArkSnapshot | null;
    fixture: boolean;
    /**
     * Development's `?snapshot=`: a local file read as the Ark's answer (real data). It stays as read: the 45 s
     * refresh from the live Ark would replace it. The live log still reads the real event log.
     */
    local?: boolean;
    signedIn: boolean;
    words: ArkWords;
    talkTitles: {a: string; an: string};
    modelBase: string;
    /** Development's `?rig=`: another rig folder, or null for no rigs; absent: beside the model set. */
    rigBase?: string | null;
    /** `?focus=`: an animal's id, a species_profile_id or slug to fly to once the Ark is in view (on its island). */
    focus?: string | null;
    /** See it in the Ark (`?follow=1`, `?arrival=1`): the camera follows the focused animal, and its arrival is acted out first (the first time). */
    follow?: boolean;
    /** ARK-PERIL "Guide it live" (`?focus=<own animal id>&guide=1`): once the Ark and the live room are ready, control of that animal
     * starts (the reader's own animal only; the server's ticket decides as for the card's Control button). */
    guide?: boolean;
    arrival?: boolean;
    /** Part C, `?island=wild|town`: the island to open on (else decision 26: the one with most of the viewer's animals). */
    island?: string | null;
    fixtureLife?: ArkFixtureLife | null;
    /** Development's `?hour=`: the light's hour pinned; otherwise the reader's clock. */
    hours?: number | null;
    /** Development's `?since=`: replay from then, instead of the last visit. */
    since?: string | null;
    /** Development: the fixture's public-debate stories let through, as the server's `public_story` flag would. */
    publicStory?: boolean;
    /** The page's own path ("/ark", "/id/ark"): where a share link points. */
    shareLocalePath?: string;
    /** Development's live feed for the live log and bars (`?fixture=1&feed=1`, `?fixture=live`, `?fixture=grow`). */
    liveFeed?: boolean;
    /** The newest arrival (the server's "Latest aboard", first): the loading card's line from the first paint. */
    newest?: ArkLoaderNewest | null;
    /** Development's `&hearts=1`: an owner's hearts read in the contract's shapes (`lib/ark-hearts-fixture.ts`). */
    fixtureHearts?: ArkOwnerHearts | null;
};

/** The owner's hearts are read again at most this often, when a refresh changed who is aboard. */
const HEARTS_REFRESH_MS = 30_000;

/** The contract's refresh: every 45 s while the tab is in front. */
const REFRESH_MS = 45_000;
const GROW_REFRESH_MS = 8_000;
/** Under this many animals the Ark reads as just beginning. */
const BEGINNING_BELOW = 24;
/** The 24-hour change is worked out this long after the world is up, so its read never competes with the scene's. */
const CHANGE_READ_AFTER_MS = 1500;
/** ...and this long after the page opened when the world is slow to come up (a slow device). */
const CHANGE_READ_ANYWAY_MS = 8000;
/** The lighter view (A18), when the reader chose: "1" on, "0" off; absent: decided by the device. */
const LITE_KEY = "ark.lite";
/** The loading card asks the scene how the opening view's models are coming this often, after the first frame... */
const ANIMALS_POLL_MS = 300;
/** ...and stops waiting for them after this long (the scene's own quiet bar at the foot takes over then). */
const ANIMALS_WAIT_MS = 30_000;

/** A tapped animal's life story (`voyage_animal_life_v1`): fetched once per animal per visit. */
type LifeState = {id: string; life: ArkLife | null; loading: boolean};

/** The replay playing now: its acts, which one, and the summary to show after. */
type ReplayState = {acts: ArkAct[]; index: number; summary: string};

/**
 * The tapped animal's card (ark-animal-card.tsx, with its rhythm, thrive and status words: ~30 KB): a lazy chunk, so the
 * page's first JavaScript stays inside its budget (ark-page-weight.test.ts, docs/ark/lazy-loading.md). Nothing shows a
 * card before an animal is tapped; the chunk is fetched once the browser is idle after the first paint (the same idle
 * the scene's code waits for), so it is there long before the first tap.
 */
const loadArkAnimalCard = () => import("@/app/[locale]/(composited)/ark/ark-animal-card");
/** Practice mode (decision 534): its own chunk, fetched only once the server says this reader may (`/api/ark/practice`). */
type ArkPracticeHost = typeof import("@/ark-practice/practice-host").default;
/** The longest the 3D scene waits for the page's load event before it starts anyway (the scene-start effect below). */
const ARK_SCENE_START_CEILING_MS = 4000;
type ArkAnimalCardModule = Awaited<ReturnType<typeof loadArkAnimalCard>>;
/** Only for a tap before the idle preload is in; once it is, the page renders the loaded card itself (no suspend), so
 * the card is in the DOM on the same render as before and the band's height (`--ark-card-h`, the view inset) is read at once. */
const ArkAnimalCardLazy = lazy(() => loadArkAnimalCard().then((module) => ({default: module.ArkAnimalCard})));
/** PC-FEEL (resume12): the steered animal's relation lines while it is steered (its card is closed then). */
/** GUIDE-MERGE: guide mode's bar (lazy: only once guiding starts). */
const ArkGuideBar = lazy(() => import("@/components/ark/ark-guide-bar"));
/** GUIDE-MERGE: how long guiding waits for a typed order to be acted before it resumes anyway (ms). */
const GUIDE_ORDER_WAIT_MS = 180_000;
const ArkSteerLines = lazy(() => import("@/app/[locale]/(composited)/ark/ark-steer-lines"));
/** GROWTH (items 3-5): the clip button, the Pro offer, photo mode's gate, the service worker; one module, after the page. */
const ArkGrowth = lazy(() => import("@/app/[locale]/(composited)/ark/ark-growth"));
/**
 * Every Talk on this page (the card's buttons, the 3D box's chat link, a herd's, Ark Lite's rows) comes here and opens the
 * site's ONE chat panel (`ask-animaldex-surface` mounts it; `components/ark/ark-talk-host.tsx` draws it): docked on the
 * right of the Ark, or over a phone's screen. The animal itself where `ark_talk_others` allows, else its kind. None of them
 * navigates, so the scene (`mountRef`, mounted once below) is never rebuilt by a chat.
 */
const talkToAnimal = (animal: ArkAnimal, kindOnly?: boolean) => openArkTalk(arkTalkTargetOf(animal, kindOnly));

function storage(): Storage | null {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

/** "a Plains Zebra", "an Arctic Fox", as the Talk titles do it. */
function withArticle(name: string, words: ArkWords): string {
    const an = /^[aeiou]/i.test(name) && !/^(uni|eu|one|use|usu|ura)/i.test(name);
    return (an ? words.replay.an : words.replay.a).replace("{animal}", name);
}

function capitalised(text: string): string {
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}

/**
 * One quiet line per act: what the server says happened. A birth names its bringers as their @usernames, linked
 * to their profiles (owner, 2026-11-11), or their Voyager labels.
 */
function actCaption(act: ArkAct, words: ArkWords, locale: string, animals: ArkAnimal[], founders: ArkFounders = ARK_NO_FOUNDERS): React.ReactNode {
    const w = words.replay;
    // (A lone life, the server's `lone_life`, is not a kind lost: "the last X aboard, the only one ever here".)
    const gone = (name: string, extinct: boolean, lone?: boolean) => (extinct ? ` · ${fillArkWords(lone ? w.lastGoneLone ?? ARK_REPLAY_LONE_ENGLISH.lastGoneLone : w.lastGone, {animal: name})}` : "");
    switch (act.kind) {
        case "arrival":
            return fillArkWords(w.arrival, {aAnimal: capitalised(withArticle(act.animal.name, words))});
        case "birth": {
            // The event's bringers, else the parents' (the snapshot's labels, and their founders beside it).
            const entries: ArkBringerEntry[] = act.bringers.length
                ? act.bringers.map((label, index) => ({label, founder: act.bringerFounders?.[index] ?? null}))
                : act.parents.flatMap((id) => {
                    const parent = animals.find((animal) => animal.id === id);
                    return parent ? [{label: parent.brought_by.label, founder: founders.animals[id]?.brought_by ?? null}] : [];
                });
            const first = act.young[0];
            // Hatched from a clutch (A9).
            const template = act.fromEgg
                ? act.young.length === 1 ? w.hatchedOne : w.hatchedOther
                : act.young.length === 1 ? w.birthOne : w.birthOther;
            const filled = fillArkWords(template, act.young.length === 1
                ? {aAnimal: capitalised(withArticle(first.name, words))}
                : {count: act.young.length.toLocaleString(locale), animal: first.name});
            if (!entries.some((entry) => entry.founder)) return fillArkWords(filled, {bringers: arkJoinLabels(entries.map((entry) => entry.label), locale, words.formerVoyager)});
            return <ArkFilled template={filled} name="bringers"><ArkBringerNames entries={entries} locale={locale} former={words.formerVoyager} /></ArkFilled>;
        }
        case "laid": {
            const aAnimal = capitalised(withArticle(act.animal.name, words));
            if (act.eggs === 1) return fillArkWords(w.laidOne, {aAnimal});
            return act.eggs ? fillArkWords(w.laidOther, {aAnimal, count: act.eggs.toLocaleString(locale)}) : fillArkWords(w.laidSome, {aAnimal});
        }
        case "meal":
            return fillArkWords(w.meal, {predator: act.predator.name, aPrey: withArticle(act.prey.name, words)})
                + (act.phrase ? ` · ${fillArkWords(w.mealPhrase, {phrase: act.phrase})}` : "")
                + gone(act.prey.name, act.extinct, act.loneLife);
        case "death":
            // (AGE-RISK: a clock death the Ark cannot call old age is said so, never "of old age".)
            return fillArkWords(act.cause === "starved" ? w.starved : act.cause === "swatted" ? w.swatted ?? "The {animal} was swatted" : act.unknown ? w.deathUnknown ?? "The {animal} died. The cause is not known" : arkIsHuman(act.animal) ? w.deathPeaceful ?? "The {animal} died peacefully of old age" : w.death, {animal: act.animal.name}) + gone(act.animal.name, act.extinct, act.loneLife);
        case "extinction":
            return fillArkWords(act.loneLife ? w.extinctionLone ?? ARK_REPLAY_LONE_ENGLISH.extinctionLone : w.extinction, {animal: act.species});
    }
}

/** "3 arrivals, 1 meal, 2 births since Tuesday". */
function replaySummary(summary: ArkReplaySummary, since: Date, words: ArkWords, locale: string): string {
    const w = words.replay;
    const lost = arkLostWords(words.lost);
    const part = (count: number, one: string, other: string) => (count ? counted(count, one, other, locale) : null);
    const parts = [
        part(summary.arrivals, w.arrivalsOne, w.arrivalsOther),
        part(summary.laid, w.laidCountOne, w.laidCountOther),
        part(summary.hatched, w.hatchedCountOne, w.hatchedCountOther),
        part(summary.births - summary.hatched, w.birthsOne, w.birthsOther),
        part(summary.meals, w.mealsOne, w.mealsOther),
        part(summary.deaths, w.deathsOne, w.deathsOther),
        part(summary.unknownDeaths ?? 0, w.deathsUnknownOne ?? "1 death, cause not known", w.deathsUnknownOther ?? "{count} deaths, cause not known"),
        part(summary.starved, w.starvedOne, w.starvedOther),
        part(summary.swatted ?? 0, w.swattedOne ?? "1 swatted", w.swattedOther ?? "{count} swatted"),
        part(summary.extinctions, w.extinctionsOne, w.extinctionsOther),
        // Lone lives ended (the server's `lone_life`) are counted on their own, never among the kinds gone.
        part(summary.loneLives ?? 0, lost.loneLivesOne, lost.loneLivesOther)
    ].filter((p): p is string => Boolean(p));
    const when = arkSinceWhen(since, new Date(), locale, {today: w.today, yesterday: w.yesterday, weekday: w.weekday, date: w.date});
    return capitalised(fillArkWords(w.summary, {parts: parts.join(", "), when}));
}

const pill = "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 font-sans text-sm font-bold leading-none transition-colors duration-200 [transition-timing-function:cubic-bezier(.2,.8,.2,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none";

function counted(count: number, one: string, other: string, locale: string): string {
    return count === 1 ? one : other.replace("{count}", count.toLocaleString(locale));
}

/** "Talk to a Komodo Dragon", "Talk to an Arctic Fox", as the Talk pages say it. */
function talkTitle(name: string, titles: {a: string; an: string}): string {
    const template = /^[aeiou]/i.test(name) && !/^(uni|eu|one|use|usu|ura)/i.test(name) ? titles.an : titles.a;
    return template.replace("{animal}", name);
}

function sameAnimals(a: ArkSnapshot | null, b: ArkSnapshot | null): boolean {
    if (!a || !b || a.animals.length !== b.animals.length) return false;
    return a.animals.every((animal, i) => animal.id === b.animals[i].id && animal.mine === b.animals[i].mine);
}

/** Lane LOOK photo mode: its own chunk, loaded when the Photo button is first pressed. */
const ArkPhotoMode = dynamic(() => import("@/app/[locale]/(composited)/ark/ark-photo-mode"), {ssr: false});

export default function ArkView({locale, initial, summary: pageSummary = null, founders: initialFounders = ARK_NO_FOUNDERS, growFrom, fixture, local = false, signedIn, words: wordsGiven, talkTitles, modelBase, rigBase, focus: focusOn = null, follow: followAsked = false, guide: guideAsked = false, arrival: arrivalAsked = false, island: islandAsked = null, fixtureLife = null, hours = null, since = null, publicStory = false, shareLocalePath = "/ark", liveFeed = false, newest: newestAboard = null, fixtureHearts = null}: Props) {
    arkPerfCountRender();
    // AGE-RISK (the server's `age_risk`, read with the hearts rule from /api/ark/rules): while a free animal's end is a risk, not a date,
    // the life bar's help says so. Off, or until the rule is read, the words are the page's own, untouched.
    const [ageRisk, setAgeRisk] = useState(false);
    const words = useMemo(() => (ageRisk && wordsGiven.lifeHelp?.endRisk ? {...wordsGiven, lifeHelp: {...wordsGiven.lifeHelp, end: wordsGiven.lifeHelp.endRisk}} : wordsGiven), [wordsGiven, ageRisk]);
    const wordsRef = useRef(words);
    wordsRef.current = words;
    useEffect(() => {
        if (fixture || local) return;
        let stopped = false;
        void fetch("/api/ark/rules")
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {rules?: unknown} | null) => {
                if (!stopped) setAgeRisk(arkAgeRisk(decodeArkHeartsRules(body?.rules)));
            })
            .catch(() => undefined);
        return () => {
            stopped = true;
        };
    }, [fixture, local]);
    const {session} = useHeaderAuth();
    const mountRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<ArkSceneHandle | null>(null);
    const sceneOf = useCallback(() => sceneRef.current, []);
    // Leaving the Ark ends a chat started on it.
    useEffect(() => () => {
        setArkTalkStage(null);
        closeArkTalk();
    }, []);
    const [snapshot, setSnapshot] = useState<ArkSnapshot | null>(initial);
    const [founders, setFounders] = useState<ArkFounders>(initialFounders);
    /** The founders now, for the box over the selected animal's bars ("Brought by @handle"), which the scene asks for. */
    const foundersRef = useRef(founders);
    foundersRef.current = founders;
    /** The site's locale for its links (`/id/u/…`), not the Ark's language (`?lang=` may be any app language). */
    const siteLocale = useParams<{locale?: string}>()?.locale ?? null;
    const snapshotRef = useRef(snapshot);
    const hasSnapshot = Boolean(snapshot);
    /** The client's read of the live Ark failed (or the Ark is not there yet): "opens soon". */
    const [unavailable, setUnavailable] = useState(false);
    const [selected, setSelected] = useState<ArkAnimal | null>(null);
    /** What the selected animal is doing now, as the scene animates it (never worked out here from a clock of the page's own). */
    const [selectedState, setSelectedState] = useState<{id: string; state: ArkBehaviourState} | null>(null);
    const onBehaviour = useCallback((id: string, state: ArkBehaviourState) => setSelectedState({id, state}), []);
    /** How the selected animal rests now (the sleep lane's status: "Asleep in its den"), as the scene draws it. */
    const [selectedRest, setSelectedRest] = useState<{id: string; rest: string | null} | null>(null);
    const onRest = useCallback((id: string, rest: string | null) => setSelectedRest({id, rest}), []);
    const [mineOnly, setMineOnly] = useState(false);
    // Hearts are lives (behind the server's `ark_hearts`): the reader's own animals' hearts, null while off or unread.
    const [ownerHearts, setOwnerHearts] = useState<ArkOwnerHearts | null>(fixtureHearts);
    const ownerHeartsRef = useRef(ownerHearts);
    ownerHeartsRef.current = ownerHearts;
    const [recoveringOpen, setRecoveringOpen] = useState(false);
    // (A heart a survived attack, `hearts_escape`: the hearts' words follow the rule the server reads out with them.)
    const heartsRules = ownerHearts?.rules ?? null;
    const heartsWords = useMemo(() => arkHeartsWords(words.hearts, heartsRules), [words, heartsRules]);
    // Part C: the island loaded now, and whether a crossing is under way (one island at a time; `islands/archipelago.ts`).
    const [island, setIsland] = useState<ArkIsland>("wild");
    const [crossing, setCrossing] = useState(false);
    /** Part C: the panel shows the island loaded, or both islands (counts from data; a species on the other island crosses to it). */
    const [panelScope, setPanelScope] = useState<"island" | "both">("island");
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);
    // The loading card (lib/ark-loading.ts): the load's real steps as they happen, each marked once for a trace.
    const [load, setLoad] = useState<ArkLoadState>(() => (initial ? arkLoadStep(ARK_LOAD_START, "data") : ARK_LOAD_START));
    const [loadGaveUp, setLoadGaveUp] = useState(false);
    /** The world's first good frame (the second drawn: `arkWhenSettled`): the poster gives way to it. */
    const [settled, setSettled] = useState(false);
    /** Lane LOOK photo mode: open (every other control hidden: the section's `data-ark-photo`). */
    const [photoOn, setPhotoOn] = useState(false);
    // FULL SCREEN (owner via coordinator 70, 12-05): the world and its HUD alone on the screen through the Fullscreen API
    // (Esc or the button leaves); where an element cannot go full screen (an iPhone's Safari), an immersive layout over
    // the page's chrome (no Home Screen hint: the owner, 12-05).
    const [full, setFull] = useState<"" | "screen" | "immersive">("");
    useEffect(() => {
        const sync = () => setFull((now) => (document.fullscreenElement ? "screen" : now === "screen" ? "" : now));
        document.addEventListener("fullscreenchange", sync);
        return () => document.removeEventListener("fullscreenchange", sync);
    }, []);
    useEffect(() => {
        if (full !== "immersive") return;
        const root = document.documentElement.style;
        const before = root.overflow;
        root.overflow = "hidden";
        return () => {
            root.overflow = before;
        };
    }, [full]);
    const toggleFull = () => {
        const world = worldRef.current;
        if (full === "screen") void document.exitFullscreen().catch(() => setFull(""));
        else if (full) setFull("");
        else if (world && document.fullscreenEnabled && world.requestFullscreen) world.requestFullscreen({navigationUI: "hide"}).catch(() => setFull("immersive"));
        else setFull("immersive");
    };
    const marked = useRef(new Set<string>());
    const stepLoad = useCallback((step: ArkLoadStep | "animals") => {
        if (!marked.current.has(step)) {
            marked.current.add(step);
            markArkLoad(step);
        }
        if (step !== "animals") setLoad((state) => arkLoadStep(state, step));
    }, []);
    const [arrival, setArrival] = useState<ArkAnimal | null>(null);
    /** The toolbar's More menu asks the Clip button to film (a new number each time). */
    const [clipAsk, setClipAsk] = useState(0);
    const aboutHref = useArkMenuHowHref() ?? "/ark/how-it-works";
    /** Each species' count 24 hours ago, from the event log (decision 239); null until read, or when it can't be. */
    const [then, setThen] = useState<ArkPopulationThen | null>(null);
    const [life, setLife] = useState<LifeState | null>(null);
    const livesRef = useRef(new Map<string, ArkLife | null>());
    /** The tapped animal's capture photo (`/api/ark/photo/<id>`, docs/ark/CAPTURE-MEDIA-CONTRACT.md): once per animal per visit. */
    const [photo, setPhoto] = useState<{id: string; photo: ArkCapturePhoto | null} | null>(null);
    const photosRef = useRef(new Map<string, ArkCapturePhoto | null>());
    const [following, setFollowing] = useState(false);
    /** WATCH (`lib/ark-watch.ts`): the camera director on; its cuts select animals, which are not the reader's taps. */
    const [watching, setWatching] = useState(false);
    const watchingRef = useRef(false);
    const [storyOpen, setStoryOpen] = useState(false);
    const [replay, setReplay] = useState<ReplayState | null>(null);
    const [summary, setSummary] = useState<string | null>(null);
    const replayRef = useRef<{skip: () => void} | null>(null);
    const replayAsked = useRef(false);
    const worldRef = useRef<HTMLDivElement | null>(null);
    // The keyboard is the world's while it fills the view (owner 11-30: "im clicking up and down on the keyboard and it's
    // scrolling the page"): ↑ ↓, Space and Page Up/Down steer, pan or zoom the Ark, never scroll the page under it. Once
    // the page is scrolled down to the words below, the keys scroll as usual; a field being typed in keeps its keys.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (!/^(ArrowUp|ArrowDown|Space|PageUp|PageDown)$/.test(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
            const target = event.target as HTMLElement | null;
            if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
            const world = worldRef.current;
            if (!world) return;
            const box = world.getBoundingClientRect();
            if (box.bottom > window.innerHeight * 0.5) event.preventDefault();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
    // A herd (A14): a species so popular it is drawn as representatives and a count; tapping it gives the species.
    const [herd, setHerd] = useState<ArkHerdInfo | null>(null);
    // The lighter view (A18): the reader's choice (null: the device decides) and whether it is on now.
    const [liteChoice, setLiteChoice] = useState<boolean | null>(null);
    const [liteOn, setLiteOn] = useState(false);
    const [reducedMotion, setReducedMotion] = useState(false);
    // Sound (liveliness): always off until a tap. A remembered "on" only means the first tap on the world turns it on.
    const [soundOn, setSoundOn] = useState(false);
    // The "Around it" lines' switch over the world (lane ARK-SIMPLE): the viewer's choice, told to the card by an event.
    const [linesOn, setLinesOn] = useState(true);
    useEffect(() => {
        setLinesOn(arkRelationLinesOn());
        const told = (event: Event) => setLinesOn((event as CustomEvent<boolean>).detail !== false);
        window.addEventListener(ARK_RELATION_LINES_EVENT, told);
        return () => window.removeEventListener(ARK_RELATION_LINES_EVENT, told);
    }, []);
    const soundRemembered = useRef(false);
    const [creditsOpen, setCreditsOpen] = useState(false);
    const [credits, setCredits] = useState<Array<{text: string; page: string | null; license: string}>>([]);
    // What a screen reader hears: arrivals, what was selected, the replay's summary.
    const [announcement, setAnnouncement] = useState("");
    // Where focus goes back to when a card opened from the keyboard (the panel's row) closes.
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const lastMetRef = useRef<string | null>(null);
    // The species drawn as herds (A14), worked out by the scene's own rule, loaded with it (not in the page's first JavaScript).
    const [herdKeys, setHerdKeys] = useState<ReadonlySet<string>>(() => new Set());
    // The animal card's chunk (`loadArkAnimalCard`): fetched once the browser is idle after the first paint, in 3D and lite alike.
    const [cardModule, setCardModule] = useState<ArkAnimalCardModule | null>(null);
    const ArkAnimalCard = cardModule?.ArkAnimalCard ?? ArkAnimalCardLazy;
    useEffect(() => {
        let gone = false;
        const load = () => void loadArkAnimalCard().then((module) => { if (!gone) setCardModule(module); }).catch(() => undefined);
        const idle = window.requestIdleCallback ? window.requestIdleCallback(load, {timeout: 1500}) : null;
        const timer = idle === null ? window.setTimeout(load, 150) : null;
        return () => {
            gone = true;
            if (idle !== null) window.cancelIdleCallback?.(idle);
            if (timer !== null) clearTimeout(timer);
        };
    }, []);
    useEffect(() => {
        const animals = snapshot?.animals;
        if (!animals?.length) return;
        let stale = false;
        void import("@/ark-scene/herds").then(({arkHerdKeys}) => {
            if (!stale) setHerdKeys(arkHerdKeys(animals));
        });
        return () => {
            stale = true;
        };
    }, [snapshot]);
    // The selected herd's row in the panel: its kind's (A1).
    const herdAnimal = herd ? snapshot?.animals.find((animal) => arkLookKey(animal) === herd.key) ?? null : null;
    const herdSpeciesKey = herdAnimal ? arkSpeciesKey(herdAnimal) : null;
    // The live log over the world (owner, 2026-11-11): the Ark's record as it happens, and what is seen near the camera.
    const {hostRef: liveHostRef, observe: observeLive} = useArkLive({sceneRef, snapshotRef, setSnapshot, ready, words, locale, fixture, feed: liveFeed, growFrom, covered: Boolean(selected || herd || recoveringOpen), reducedMotion});

    useEffect(() => {
        try {
            const stored = window.localStorage.getItem(LITE_KEY);
            if (stored === "1" || stored === "0") setLiteChoice(stored === "1");
        } catch {
            // No storage: the device decides.
        }
        const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
        if (!query) return;
        setReducedMotion(query.matches);
        const changed = () => {
            setReducedMotion(query.matches);
            sceneRef.current?.setReducedMotion(query.matches);
        };
        query.addEventListener?.("change", changed);
        return () => query.removeEventListener?.("change", changed);
    }, []);

    // Ark measurement (lib/ark-measure): how the reader got here (`?from=capture` from a capture card, `?from=share` from a shared link).
    const sourceRef = useRef<ArkSource>("ark_page");
    const autoSelecting = useRef(false);
    const replaySkipped = useRef(false);
    const onSelect = useCallback((animal: ArkAnimal | null) => {
        setSelected(animal);
        if (animal && !autoSelecting.current && !watchingRef.current) trackArk("ark_animal_tap", {source: sourceRef.current, species_profile_id: animal.species_profile_id, is_mine: animal.mine});
    }, []);
    useEffect(() => {
        if (hasSnapshot) stepLoad("data");
    }, [hasSnapshot, stepLoad]);
    useEffect(() => {
        // Only a real Ark is a visit: not the "opens soon" page before the migration.
        if (!hasSnapshot) return;
        try {
            sourceRef.current = arkPageSource(new URLSearchParams(window.location.search).get("from"));
        } catch {
            sourceRef.current = "ark_page";
        }
        return startArkSession(sourceRef.current);
        // One visit per page (from the moment the Ark is read).
    }, [hasSnapshot]);

    const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, {day: "numeric", month: "long", year: "numeric"}), [locale]);
    const hasMine = Boolean(snapshot?.animals.some((animal) => animal.mine));
    // Practice mode (decision 534): asked once the Ark is up; the server checks its private allow-list (`practice`) and
    // the public "Try steering" switch (`trial`, SURFACES resume15: the first-visit funnel, newcomers own no animals).
    // Either way the small host chunk (`practice-host.tsx`); the panel's 2 MB at once for an allowed reader, else on a tap.
    const [practice, setPractice] = useState<{Host: ArkPracticeHost; allowed: boolean; trial: boolean} | null>(null);
    const practiceAsked = useRef(false);
    useEffect(() => {
        if (!ready || practiceAsked.current) return;
        practiceAsked.current = true;
        void fetch("/api/ark/practice", {cache: "no-store"})
            .then((response) => (response.ok ? (response.json() as Promise<{practice?: unknown; trial?: unknown}>) : null))
            .then((answer) => {
                const allowed = answer?.practice === true;
                const trial = answer?.trial === true;
                if (allowed || trial) return import("@/ark-practice/practice-host").then((module) => setPractice({Host: module.default, allowed, trial}));
            })
            .catch(() => undefined);
    }, [ready]);
    // The card's "Steer": the panel takes the ask and starts, or says why not.
    const [practiceAsk, setPracticeAsk] = useState<{id: string; n: number} | null>(null);
    // Player control, stage 1 (lane PC-WEB-UI; contract §5): the live-config read once the Ark is up, for a signed-in
    // reader only (signed out is never offered Control). Control shows on the reader's own animal's card while ark-control
    // is reachable and their own answer allows it (or asks the age first); with player_control off, never.
    const [liveConfig, setLiveConfig] = useState<ArkLiveConfig | null>(null);
    const [controlling, setControlling] = useState<string | null>(null);
    /** The animal practice steers now (`practice-panel.tsx` onSteering): the toolbar keeps its lines' switch then. */
    const [practiceSteering, setPracticeSteering] = useState<string | null>(null);
    const [controlNote, setControlNote] = useState<string | null>(null);
    const controlNoteTimer = useRef<number | undefined>(undefined);
    // PC-FEEL item 5: the moment an ended session's animal died, spent a heart or was caught (`ark-control-end.ts`).
    const [controlEnd, setControlEnd] = useState<ControlEndMoment | null>(null);
    const sayControl = useCallback((line: string | null, seconds = 4) => {
        window.clearTimeout(controlNoteTimer.current);
        setControlNote(line);
        if (line) controlNoteTimer.current = window.setTimeout(() => setControlNote(null), seconds * 1000);
    }, []);
    // (Localhost: asked signed out too, the dev server's ARK_LIVE_DEV answering; production builds drop the clause.)
    const controlSignedIn = signedIn || Boolean(session.user) || process.env.NODE_ENV === "development";
    // (PC-FEEL, launch blocker 12-04: asked signed out too, so every viewer watches other players' steered animals; asked
    // again once a sign-in shows, for the reader's own answer.)
    const liveConfigFor = useRef<boolean | null>(null);
    useEffect(() => {
        if (!ready || liveConfigFor.current === controlSignedIn) return;
        liveConfigFor.current = controlSignedIn;
        let cancelled = false;
        void fetch("/api/ark/live-config", {cache: "no-store"})
            .then((response) => (response.ok ? (response.json() as Promise<ArkLiveConfig>) : null))
            .then((config) => {
                if (config && !cancelled) setLiveConfig(config);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [ready, controlSignedIn]);
    // (PC-FEEL, launch blocker 12-04: the room reachable and control on (or this reader allowed): other players' steered
    // animals are drawn live from its watcher feed, `scene-watch.ts`.)
    useEffect(() => {
        const watch = Boolean(liveConfig?.reachable && (liveConfig.on || liveConfig.allowed));
        sceneRef.current?.watchLive?.(watch);
    }, [liveConfig, ready]);
    // (Animal Bond, lane bond-live step 2: an intent chip this reader just tapped, in this tab or another, is acknowledged by
    // the animal in the scene, `intent-ack.ts`. The switch `ark_intent_autopilot` is read only when one arrives.)
    // (Loaded with its own import once the scene is ready, so it stays out of the page's first JavaScript; acks told
    // before it loads are kept in storage and heard first.)
    useEffect(() => {
        if (!ready) return;
        let stop: (() => void) | null = null;
        let disposed = false;
        void import("@/ark-scene/intent-ack").then(({ackGate, listenIntentAcks, readIntentAutopilotFlag}) => {
            if (disposed) return;
            const gate = ackGate(() => readIntentAutopilotFlag());
            stop = listenIntentAcks((ack) => gate(ack, (a) => void sceneRef.current?.intentAck?.(a.animalId, a.intent)));
        });
        return () => {
            disposed = true;
            stop?.();
        };
    }, [ready]);
    const controlOffered = offersControl(liveConfig);
    /** GUIDE-MERGE: `guideSwitch` (declared with the guide below), for the session notes. */
    const guideSwitchRef = useRef<React.MutableRefObject<{to: "practice" | "live" | "wait"; animal: ArkAnimal} | null> | null>(null);
    const steered = useMemo(() => (controlling ? snapshot?.animals.find((animal) => animal.id === controlling) ?? null : null), [controlling, snapshot]);
    // (The scene's notes: the HUD has the session itself; the page says only a refusal or an end.)
    const onControlNote = useCallback((note: ArkControlNote) => {
        if (note.kind === "started") {
            setControlling(note.animalId);
            sayControl(null);
        } else if (note.kind === "denied") {
            if (process.env.NODE_ENV !== "production") console.info(`[ark control] refused: ${note.reason}`);
            setControlling(null);
            sayControl(controlLine("refused", note.reason));
        } else if (note.kind === "ended") {
            setControlling(null);
            // (GUIDE-MERGE: our own end, to practise the same animal or to let an order be acted: no "ended" line.)
            const next = guideSwitchRef.current?.current ?? null;
            if (next && note.reason === "player" && next.animal.id.toLowerCase() === note.animalId.toLowerCase()) {
                if (guideSwitchRef.current) guideSwitchRef.current.current = null;
                sayControl(null);
                if (next.to === "practice") setPracticeAsk({id: next.animal.id, n: Date.now()});
                return;
            }
            if (ANIMAL_END_REASONS.has(note.reason)) {
                sayControl(null);
                void showControlEndRef.current(note.animalId, note.reason);
            } else sayControl(controlLine("ended", note.reason));
        } else if (note.kind === "line") {
            sayControl(note.text, 3);
        } else if (note.kind === "status" && note.status === "closed") {
            sayControl("Reconnecting to the Ark…", 3);
        }
    }, [sayControl]);
    // (Its hearts read again at once, past the 30 s refresh: the moment says what the server did with its life.)
    const showControlEnd = useCallback(async (animalId: string, reason: string, given?: ArkOwnerHearts | null) => {
        const id = animalId.toLowerCase();
        const animal = snapshotRef.current?.animals.find((a) => a.id.toLowerCase() === id) ?? null;
        let hearts = given !== undefined ? given : ownerHeartsRef.current;
        if (given === undefined && !fixture && !local) {
            const body = await fetch("/api/ark/hearts", {cache: "no-store"})
                .then((response) => (response.ok ? (response.json() as Promise<{hearts?: unknown; rules?: unknown}>) : null))
                .catch(() => null);
            if (body) {
                hearts = decodeArkOwnerHearts(body.hearts, body.rules);
                heartsReadAt.current = Date.now();
                setOwnerHearts(hearts);
            }
        } else if (given !== undefined) setOwnerHearts(given);
        const species = animal?.name ?? hearts?.animals[id]?.name ?? "animal";
        const moment = controlEndMoment(reason, {
            name: `Your ${species}`,
            species,
            hearts: hearts?.animals[id] ?? null,
            rules: hearts?.rules ?? null,
            heartsWords: arkHeartsWords(wordsRef.current.hearts, hearts?.rules ?? null),
            now: Date.now(),
            locale
        });
        if (!moment) return;
        setControlEnd(moment);
        // (A heart spent: after the camera's beat on the spot, its recovering card, as the card shows it from now on.)
        if (moment.tone === "loss") {
            window.setTimeout(() => {
                sceneRef.current?.select(null);
                setRecoveringOpen(true);
            }, END_HOLD_MS);
        }
    }, [fixture, local, locale]);
    // (Development: `__arkControlEnd(reason, hearts?)` ends as the server would for the selected (or first own) animal,
    // with a hearts read of its own (`{hearts, status, cause, returnsAt}` for it), for the stills of each state.)
    useEffect(() => {
        if (process.env.NODE_ENV === "production") return;
        (window as unknown as {__arkControlEnd?: unknown}).__arkControlEnd = (reason: string, fake?: {hearts?: number; status?: "present" | "recovering"; cause?: string; returnsAt?: string; escape?: boolean} | null, animalId?: string) => {
            const id = animalId ?? snapshotRef.current?.animals.find((a) => a.mine)?.id ?? snapshotRef.current?.animals[0]?.id;
            if (!id) return false;
            const given = fake === undefined ? undefined : fake === null ? null : decodeArkOwnerHearts({healCost: 5, animals: {[id]: {captureId: "00000000-0000-4000-8000-00000000c0de", hearts: fake.hearts ?? 2, status: fake.status ?? "recovering", cause: fake.cause ?? null, returnsAt: fake.returnsAt ?? new Date(Date.now() + 26 * 3_600_000).toISOString(), revives: 0}}}, fake.escape ? {hearts: true, escape: true} : undefined);
            setControlling(null);
            void showControlEnd(id, reason, given);
            return id;
        };
    }, [showControlEnd]);
    const showControlEndRef = useRef(showControlEnd);
    showControlEndRef.current = showControlEnd;
    const onControlNoteRef = useRef(onControlNote);
    onControlNoteRef.current = onControlNote;
    const startControl = useCallback(async (animal: ArkAnimal) => {
        const config = liveConfig;
        if (!offersControl(config) || controlling) return;
        sayControl("Starting control…", 10);
        const two = snapshotRef.current ? arkTwoIslands(snapshotRef.current) : false;
        const asked = arkIslandOf(animal, two);
        type TicketAnswer = {ok?: boolean; ticket?: string; island?: string; reason?: string};
        const answer: TicketAnswer = await fetch("/api/ark/control-ticket", {
            method: "POST",
            headers: {"content-type": "application/json"},
            body: JSON.stringify({animalId: animal.id, slug: animal.model_slug, zone: animal.zone, island: asked})
        })
            .then((response) => response.json() as Promise<TicketAnswer>)
            .catch((): TicketAnswer => ({ok: false, reason: "network"}));
        if (!answer.ok || !answer.ticket || (answer.island !== "wild" && answer.island !== "town")) {
            sayControl(controlLine("refused", answer.reason));
            return;
        }
        const scene = sceneRef.current;
        const asking = await scene?.startControl?.({
            animalId: animal.id,
            slug: animal.model_slug,
            name: animal.name,
            zone: animal.zone,
            area: animal.area ?? null,
            enclosure: animal.enclosure ?? null,
            island: answer.island,
            ticket: answer.ticket,
            // (Stage 1, walking: every act flag is off, so no act button shows. They come from the reader's own answer.)
            acts: {hunting: config?.allowed ? config.hunting : false, signatures: config?.allowed ? config.signatures : false, mating: config?.allowed ? config.mating : false}
        });
        if (!asking) sayControl(controlLine("refused", "not_here"));
    }, [liveConfig, controlling, sayControl]);
    // ARK-PERIL "Guide it live" (`?guide=1` with `?focus=<its id>`): the peril card's button opens the Ark on the animal and starts
    // steering it, once, when the room offers control. Only the reader's own animal; anything else is the plain focus.
    // (Kept small: the page's static JavaScript is at its budget, ark-page-weight.test.ts. The id is the animal's own, lowercase.)
    const guideDone = useRef(false);
    /** GUIDE-MERGE: the live session now is the escape from a peril (the bar and the chat say so). */
    const guideEscape = useRef(false);
    // GUIDE-MERGE: the peril card's "Guide {name}" is the escape: its animal is in danger (its button is the danger colour).
    useEffect(() => {
        if (guideAsked && focusOn) setArkGuideDanger(focusOn, true);
    }, [guideAsked, focusOn]);
    useEffect(() => {
        const animal = guideAsked && !guideDone.current && ready && offersControl(liveConfig) ? snapshot?.animals.find((a) => a.mine && a.id === focusOn) : null;
        if (!animal) return;
        guideDone.current = true;
        guideEscape.current = true;
        void startControl(animal);
    }, [guideAsked, ready, focusOn, liveConfig, snapshot, startControl]);

    // Part C: two islands once the server's switch is on; the panel shows the island loaded (its own slice of the read).
    // (Before the Ark is read, the page's summary says: decision 246.)
    const twoIslands = snapshot ? arkTwoIslands(snapshot) : Boolean(pageSummary?.islands);
    const islandCounts = useMemo(() => (snapshot ? (twoIslands ? arkIslandCounts(snapshot) : null) : pageSummary?.islands ?? null), [snapshot, twoIslands, pageSummary]);
    const shown = useMemo(() => (snapshot && twoIslands ? arkIslandSnapshot(snapshot, island) : snapshot), [snapshot, twoIslands, island]);
    const crossTo = (next: ArkIsland) => {
        const scene = sceneRef.current as ArkArchipelagoHandle | null;
        if (!scene?.crossTo || next === island || crossing) return;
        void scene.crossTo(next);
    };
    const islandWords = {wild: words.islands?.wild ?? "Wild island", town: words.islands?.town ?? "Town and zoo", label: words.islands?.label ?? "Islands"};
    const showMineToggle = hasMine && (signedIn || Boolean(session.user) || fixture);
    // The population overlay lists the island shown or both (biggest first), or with "My animals" on only the reader's own.
    const listedAll = panelScope === "both" || !twoIslands ? snapshot : shown;
    const listed = useMemo(() => (listedAll && mineOnly ? {...listedAll, animals: listedAll.animals.filter((animal) => animal.mine)} : listedAll), [listedAll, mineOnly]);

    // MARK: The scene

    // Ark Lite (decision 358, `lib/ark-lite.ts`): the view chosen on the client (null until then: the 3D Ark waits for
    // it). Lite is shown over the world; "Open the 3D Ark" builds it, "Switch to Ark Lite" (after 20 s without the 3D
    // Ark's first frame) shows Lite while the 3D Ark goes on loading behind.
    const [arkView, setArkView] = useState<ArkView | null>(null);
    /** A phone (D2, set with the view): "Open the 3D Ark" warns first (Lite's own `lib/ark-lite-warning.ts`). */
    const phoneRef = useRef(false);
    const isPhone = useCallback(() => phoneRef.current, []);
    const [liteShown, setLiteShown] = useState(false);
    useEffect(() => setArkTalkStage({scene: sceneOf}), [sceneOf]);
    const [liteOffer, setLiteOffer] = useState(false);
    const rememberView = useCallback((view: ArkView) => {
        try {
            window.localStorage.setItem(ARK_VIEW_KEY, view);
        } catch {
            // (Not remembered: the device decides next time.)
        }
    }, []);
    useEffect(() => {
        let cancelled = false;
        const apply = (view: ArkView) => {
            if (cancelled) return;
            setArkView(view);
            setLiteShown(view === "lite");
        };
        let stored: string | null = null;
        try {
            stored = window.localStorage.getItem(ARK_VIEW_KEY);
        } catch {
            stored = null;
        }
        const memoryGB = (navigator as Navigator & {deviceMemory?: number}).deviceMemory ?? null;
        // The phone rule (D2): a phone browser opens Lite at once, after an asked view and its own last choice.
        const phone = arkIsPhone({
            userAgent: navigator.userAgent,
            coarse: window.matchMedia?.("(pointer: coarse)").matches ?? null,
            shortSide: Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0) || null
        });
        phoneRef.current = phone;
        const first = arkChooseView({asked: new URLSearchParams(window.location.search).get("view"), stored, memoryGB, phone});
        if (first.why !== "default") apply(first.view);
        else void import("@/ark-scene/runtime/pace").then(({arkCpuScore}) => apply(arkChooseView({memoryGB, cpuMs: arkCpuScore()}).view)).catch(() => apply("3d"));
        return () => {
            cancelled = true;
        };
    }, []);
    const open3d = useCallback(() => {
        rememberView("3d");
        setLiteShown(false);
        setArkView("3d");
    }, [rememberView]);
    const switchToLite = useCallback(() => {
        rememberView("lite");
        setLiteShown(true);
    }, [rememberView]);

    // MARK: Guide (GUIDE-MERGE, owner 2026-12-19: ONE "Guide {name}" button where Control, Steer and Practise it were)

    /** Switching the same animal between live and practice (the bar's toggle), or pausing for an order: the end that comes next is ours. */
    const guideSwitch = useRef<{to: "practice" | "live" | "wait"; animal: ArkAnimal} | null>(null);
    guideSwitchRef.current = guideSwitch;
    const selectedDanger = useArkGuideDanger(selected?.id ?? null);
    /** Practise its lesson inside practice: the guided animal's `step_skill` (its card's life read, or the Lite panel's). */
    const [guideSkill, setGuideSkill] = useState<{id: string; skill: ArkStepSkill} | null>(null);
    /** A typed order of the guided animal is being acted: guiding waits, then resumes (or after `GUIDE_ORDER_WAIT_MS`). */
    const [guideWait, setGuideWait] = useState<{orderId: string; animal: ArkAnimal; mode: ArkGuideMode; until: number} | null>(null);
    const [guideBack, setGuideBack] = useState(false);
    /** A guide asked from elsewhere (the Lite panel, a request) before the Ark could take it: started once it can. */
    const [guidePending, setGuidePending] = useState<{animalId: string; escape: boolean; skill: ArkStepSkill | null} | null>(null);
    const guidedId = controlling ?? practiceSteering ?? guideWait?.animal.id ?? null;
    const guided = useMemo(() => (guidedId ? (guideWait?.animal.id === guidedId ? guideWait.animal : snapshot?.animals.find((animal) => animal.id === guidedId) ?? null) : null), [guidedId, guideWait, snapshot]);
    const guideMode: ArkGuideMode | null = controlling ? (guideEscape.current ? "escape" : "live") : practiceSteering ? "practice" : guideWait?.mode ?? null;
    // (The chat's `guided`: what it guides and what it is doing now, from the scene's own status line.)
    useEffect(() => {
        if (!guided || !guideMode) {
            setArkGuide(null);
            return;
        }
        const id = guided.id;
        setArkGuide({animalId: id, name: guided.name, mode: guideMode, own: guided.mine === true}, () => {
            const status = sceneRef.current?.animalStatus?.(id) ?? null;
            if (!status) return null;
            return status.line ?? (status.activity ? wordsRef.current.activity[status.activity] ?? null : null);
        });
    }, [guided, guideMode]);
    useEffect(() => () => setArkGuide(null), []);
    // (Seamless talk while guiding: the open chat steps aside to its slim bar and the words go over the animal's head, lane
    // SPEECH-BUBBLES' `setArkTalkCollapsed`, where that build has it; put back as it was when guiding stops.)
    const guideCollapsed = useRef(false);
    useEffect(() => {
        const collapse = (arkTalkStore as {setArkTalkCollapsed?: (on: boolean) => void}).setArkTalkCollapsed;
        if (!collapse) return;
        if (guidedId && !guideCollapsed.current && arkTalkStore.arkTalkNow().target) {
            guideCollapsed.current = true;
            collapse(true);
        } else if (!guidedId && guideCollapsed.current) {
            guideCollapsed.current = false;
            collapse(false);
        }
    }, [guidedId]);
    /** Guide this animal: live where its owner may steer it on the shared Ark, else a practice run where practice is offered. */
    const startGuide = useCallback((animal: ArkAnimal, options: {escape?: boolean; practice?: boolean; skill?: ArkStepSkill | null} = {}) => {
        if (options.skill) setGuideSkill({id: animal.id, skill: options.skill});
        setGuideBack(false);
        if (!options.practice && animal.mine && offersControl(liveConfig)) {
            guideEscape.current = options.escape ?? arkGuideDanger(animal.id);
            void startControl(animal);
            return true;
        }
        if (practice) {
            setPracticeAsk({id: animal.id, n: Date.now()});
            return true;
        }
        return false;
    }, [liveConfig, startControl, practice]);
    const stopPractice = useCallback(() => window.dispatchEvent(new CustomEvent(ARK_STEER_AWAY_EVENT, {detail: null})), []);
    /** The bar's toggle: the same animal, live and practice. */
    const guidePractice = useCallback((on: boolean) => {
        const animal = guided;
        if (!animal) return;
        if (on && controlling) {
            guideSwitch.current = {to: "practice", animal};
            sceneRef.current?.stopControl?.("player");
        } else if (!on && practiceSteering && animal.mine && offersControl(liveConfig)) {
            guideSwitch.current = {to: "live", animal};
            stopPractice();
        }
    }, [guided, controlling, practiceSteering, liveConfig, stopPractice]);
    const stopGuide = useCallback(() => {
        guideSwitch.current = null;
        setGuideWait(null);
        setArkGuideWaiting(null);
        if (controlling) sceneRef.current?.stopControl?.("player");
        else if (practiceSteering) stopPractice();
    }, [controlling, practiceSteering, stopPractice]);
    // (The toggle's other half: once practice has ended, live starts; once live has ended, practice starts: `onControlNote`.)
    useEffect(() => {
        const next = guideSwitch.current;
        if (!next || next.to !== "live" || practiceSteering || controlling) return;
        guideSwitch.current = null;
        guideEscape.current = arkGuideDanger(next.animal.id);
        void startControl(next.animal);
    }, [practiceSteering, controlling, startControl]);
    /** Guiding again after an order: as it was (live, escape or practice), with "Back to you" for a moment. */
    const resumeGuide = useCallback((wait: {animal: ArkAnimal; mode: ArkGuideMode}) => {
        setGuideWait(null);
        setArkGuideWaiting(null);
        setGuideBack(true);
        window.setTimeout(() => setGuideBack(false), 3000);
        if (wait.mode === "practice") setPracticeAsk({id: wait.animal.id, n: Date.now()});
        else {
            guideEscape.current = wait.mode === "escape";
            void startControl(wait.animal);
        }
    }, [startControl]);
    useEffect(() => {
        if (!guideWait) return;
        const timer = window.setTimeout(() => resumeGuide(guideWait), Math.max(0, guideWait.until - Date.now()));
        return () => window.clearTimeout(timer);
    }, [guideWait, resumeGuide]);
    // Asks from elsewhere: "guide this one" (the Lite focus panel), and an order card of the guided animal (a typed order overrides the
    // current guiding step: the live session ends so the room can act it; guiding resumes when it settles).
    const guideAsk = useRef<(request: ArkGuideRequest) => boolean>(() => false);
    guideAsk.current = (request) => {
        if (request.kind === "start") {
            if (!snapshotRef.current?.animals.some((animal) => animal.id.toLowerCase() === request.animalId.toLowerCase())) return false;
            setGuidePending({animalId: request.animalId.toLowerCase(), escape: request.escape === true, skill: request.skill ?? null});
            if (liteShown) open3d();
            return true;
        }
        if (request.kind === "order") {
            const animal = guided;
            if (!animal || animal.id.toLowerCase() !== request.animalId || !guideMode || guideWait) return false;
            const wait = {orderId: request.orderId, animal, mode: guideMode, until: Date.now() + GUIDE_ORDER_WAIT_MS};
            setGuideWait(wait);
            setArkGuideWaiting({orderId: wait.orderId, animalId: animal.id, until: wait.until});
            guideSwitch.current = {to: "wait", animal};
            if (controlling) sceneRef.current?.stopControl?.("player");
            else if (practiceSteering) stopPractice();
            return true;
        }
        if (guideWait && guideWait.orderId === request.orderId) {
            resumeGuide(guideWait);
            return true;
        }
        return false;
    };
    useEffect(() => onArkGuideRequest((request) => guideAsk.current(request)), []);
    useEffect(() => {
        if (!guidePending || !ready || liteShown || controlling || practiceSteering) return;
        const animal = snapshot?.animals.find((a) => a.id.toLowerCase() === guidePending.animalId) ?? null;
        setGuidePending(null);
        if (animal) startGuide(animal, {escape: guidePending.escape, skill: guidePending.skill});
    }, [guidePending, ready, liteShown, controlling, practiceSteering, snapshot, startGuide]);

    useEffect(() => {
        const el = mountRef.current;
        const first = snapshotRef.current;
        if (!el || !first || arkView !== "3d") return;
        let disposed = false;
        let handle: ArkSceneHandle | null = null;
        let settleCancel: (() => void) | null = null;
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        let storedLite: boolean | null = null;
        try {
            const stored = window.localStorage.getItem(LITE_KEY);
            if (stored === "1" || stored === "0") storedLite = stored === "1";
        } catch {
            // The device decides.
        }
        // Behind the poster (decision 246): the scene's code is fetched and run once the browser is idle after the first
        // paint, never in the page's first JavaScript.
        // (WORLD-LAYOUT: the server's switch picks both islands, v3 or today's, before the scene's modules load: the town's
        // layout is fixed as its module loads.)
        const start = () => import("@/ark-scene/gpu/load-ports").then(({arkGpuReady}) => arkGpuReady()).then(() => import("@/ark-scene/islands/wild-default"))
            .then(({arkChooseWorlds}) => {
                const asked = snapshotRef.current ?? first;
                if (arkTwoIslands(asked)) arkChooseWorlds(asked.world_layout, undefined, location.search);
                return import("@/ark-scene/islands/archipelago");
            })
            .then(async ({mountArchipelago}) => {
                if (disposed) return;
                stepLoad("code");
                // (The mount's heavy seeded work runs in the runtime's worker first, inside the archipelago: docs/ark/runtime.md §7.)
                const opening = snapshotRef.current ?? first;
                const focusedFirst = arkPickAnimal(arkFocusAnimals(opening, focusOn), null);
                try {
                    handle = mountArchipelago(el, {
                        // Part C: the island to open on (decision 26), the island shown as it changes.
                        openOn: arkOpeningIsland(opening, {asked: islandAsked, focus: focusedFirst}),
                        onIsland: (next, moving) => {
                            setIsland(next);
                            setCrossing(moving);
                        },
                        snapshot: snapshotRef.current ?? first,
                        // Player control (contract §5): the room on the site's own origin. Inert until the page's Control
                        // (shown only by the live-config read) asks for a session.
                        live: {url: arkLiveUrl()},
                        onControl: (note) => onControlNoteRef.current(note),
                        modelBase,
                        ...(rigBase !== undefined ? {rigBase} : {}),
                        // Development: `?behaviour=0` turns the behaviour schedule off (the placed spots, as before).
                        ...(process.env.NODE_ENV !== "production" && new URLSearchParams(window.location.search).get("behaviour") === "0" ? {behaviour: false} : {}),
                        // Development only (WORLD-LAYOUT, coordinator 2026-12-02): `?hour=HH` pins the island's hour, for stills by day.
                        ...(process.env.NODE_ENV !== "production" && Number.isFinite(Number(new URLSearchParams(window.location.search).get("hour") ?? "x")) ? {hours: Number(new URLSearchParams(window.location.search).get("hour"))} : {}),
                        iconUrl: arkIconUrl,
                        onSelect,
                        onBehaviour,
                        onRest,
                        // Over the selected animal's bars: "Brought by @handle" when the server names its founder, "Born on
                        // the Ark", its Talk link (docs/ark/CAPTURE-MEDIA-CONTRACT.md). The links navigate as links do; inside
                        // the apps' web view a tapped @handle tells the app instead (as the card's does).
                        selectionExtras: (animal) => arkSelectionExtras({
                            animal,
                            founder: foundersRef.current.animals[animal.id]?.brought_by ?? null,
                            words: {broughtBy: words.founders.card.broughtBy, bornAboard: words.life.bornAboard, talkA: talkTitles.a, talkAn: talkTitles.an, male: words.sex?.male, female: words.sex?.female},
                            locale: siteLocale
                        }),
                        onSelectionLink: (link) => {
                            if (link.kind === "profile") return postArkOpenProfile(window as unknown as Parameters<typeof postArkOpenProfile>[0], link.handle);
                            // The box's chat link opens the Ark's own chat panel; the Talk page (which would leave the world) is only its fallback.
                            const animal = snapshotRef.current?.animals.find((candidate) => candidate.id === link.animalId);
                            if (!animal) return false;
                            talkToAnimal(animal);
                            return true;
                        },
                        onHerd: setHerd,
                        herdBadge: (count) => fillArkWords(words.herd.badge, {count: count.toLocaleString(locale)}),
                        canvasLabel: words.a11y.scene,
                        resetLabel: words.a11y.resetView,
                        lite: storedLite,
                        onTier: (_tier, lite) => setLiteOn(lite),
                        mineOnly: false,
                        regionLabels: words.regions,
                        wildIslandRegionLabels: words.wildIslandRegions,
                        reducedMotion,
                        hours,
                        onFollowEnd: () => setFollowing(false),
                        watchIdle: true,
                        onWatch: (on) => {
                            watchingRef.current = on;
                            setWatching(on);
                        },
                        onSoundCredits: () => setCredits(sceneRef.current?.sound().credits ?? []),
                        // A lost WebGL context, back: it comes back empty, so the page starts over (`ark-context-restore.ts`).
                        onContextRestored: () => void arkReloadForRestoredContext(),
                        onReady: () => {
                            setReady(true);
                            settleCancel = arkWhenSettled(sceneRef.current, () => {
                                if (disposed) return;
                                stepLoad("frame");
                                setSettled(true);
                            });
                        }
                    });
                    sceneRef.current = handle;
                    arkPerfCountSceneMount();
                    // The island's seeded work done in its worker and the scene made (before its first frame).
                    // (A Galaxy A02s, 2026-11-15: an error while the island was made, three's "Error creating WebGL
                    // context" or the mount's own, was swallowed and the card waited for good. Now: the list, as without WebGL.)
                    void (handle as ArkArchipelagoHandle).mounted?.().then(
                        () => {
                            if (!disposed) stepLoad("prepared");
                        },
                        (error: unknown) => {
                            console.error("[ark] the Ark could not be built:", arkFailureText(error));
                            if (!disposed) setFailed(true);
                        }
                    );
                    // "See it in the Ark" (`?focus=`): straight to that animal or species, the reader's own first, on its island.
                    const focused = arkPickAnimal(arkFocusAnimals(snapshotRef.current ?? first, focusOn), null);
                    if (focused) {
                        // The page's own flight to `?focus=` is not a tap.
                        autoSelecting.current = true;
                        if ((followAsked || arrivalAsked) && focusOn && arkLooksLikeAnimalId(focusOn)) {
                            // See it in the Ark: followed, and its arrival acted out first (loaded only when asked: `ark-scene/see-it.ts`).
                            const animal = focused;
                            void import("@/ark-scene/see-it").then(({arkSeeIt}) => {
                                if (disposed) return;
                                autoSelecting.current = true;
                                arkSeeIt(handle as ArkArchipelagoHandle, {id: animal.id, closeUp: true, follow: true, arrival: arrivalAsked}, animal, reducedMotion);
                                autoSelecting.current = false;
                                setFollowing(true);
                            });
                        } else handle.select(focused.id);
                        autoSelecting.current = false;
                    }
                    if (process.env.NODE_ENV !== "production") {
                        (window as unknown as {__arkScene?: ArkSceneHandle}).__arkScene = handle;
                        (window as unknown as {__arkSnapshot?: ArkSnapshot | null}).__arkSnapshot = snapshotRef.current ?? first;
                        // Development: every act in the fixture's log, to play one by hand (`__arkScene.play([__arkActs[i]])`).
                        if (fixtureLife) (window as unknown as {__arkActs?: ArkAct[]}).__arkActs = planArkReplay(decodeArkEvents(fixtureLife.events, snapshotRef.current ?? first), 1000).acts;
                    }
                } catch (error) {
                    console.warn("[ark] the scene could not start", error);
                    setFailed(true);
                }
            })
            .catch(() => setFailed(true));
        // After the page's own load (SEO pass 2, 2026-11-21): the scene's code no longer competes with the poster,
        // the fonts and the first paint's images for the network and the main thread; then the browser's first idle
        // moment, as before. ARK_SCENE_START_CEILING_MS is the latest it waits for a load event that is slow to come.
        let idle: number | null = null;
        let timer: number | null = null;
        let started = false;
        const begin = () => {
            if (started || disposed) return;
            started = true;
            window.removeEventListener("load", schedule);
            if (ceiling !== null) clearTimeout(ceiling);
            idle = window.requestIdleCallback ? window.requestIdleCallback(() => void start(), {timeout: 1500}) : null;
            timer = idle === null ? window.setTimeout(() => void start(), 150) : null;
        };
        function schedule() {
            begin();
        }
        const ceiling: number | null = document.readyState === "complete" ? null : window.setTimeout(begin, ARK_SCENE_START_CEILING_MS);
        if (document.readyState === "complete") begin();
        else window.addEventListener("load", schedule);
        return () => {
            disposed = true;
            settleCancel?.();
            window.removeEventListener("load", schedule);
            if (ceiling !== null) clearTimeout(ceiling);
            if (idle !== null) window.cancelIdleCallback?.(idle);
            if (timer !== null) clearTimeout(timer);
            handle?.dispose();
            sceneRef.current = null;
        };
        // The scene is built once, when the Ark is first read and the 3D Ark is wanted; later snapshots go through update().
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hasSnapshot, arkView]);

    // The offer on the loading card once the 3D Ark has kept the reader waiting without its first frame.
    useEffect(() => {
        if (arkView !== "3d" || settled || failed) return;
        const timer = setTimeout(() => setLiteOffer(true), ARK_LITE_OFFER_MS);
        return () => clearTimeout(timer);
    }, [arkView, settled, failed]);

    // A context lost before the first frame: the browser may hand one back (the page then reloads, `ark-context-restore.ts`);
    // if not within the wait, the Ark cannot be drawn here: the list, as without WebGL (a Galaxy A02s, 2026-11-15).
    useEffect(() => {
        if (settled || failed) return;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const lost = () => {
            if (timer === null) timer = setTimeout(() => setFailed(true), ARK_LOST_CONTEXT_WAIT_MS);
        };
        document.addEventListener("webglcontextlost", lost, true);
        return () => {
            document.removeEventListener("webglcontextlost", lost, true);
            if (timer !== null) clearTimeout(timer);
        };
    }, [settled, failed]);

    useEffect(() => {
        sceneRef.current?.setMineOnly(mineOnly);
    }, [mineOnly]);

    // After the first frame, the opening view's models as they come (the runtime's numbers): the card's last stage.
    // Done when the runtime says the view is complete, or once something was asked for and nothing has been pending
    // for about a second.
    useEffect(() => {
        if (!settled) return;
        let most = 0;
        let quiet = 0;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const since = performance.now();
        const tick = () => {
            const stats = sceneRef.current?.runtime?.();
            if (stats) {
                most = Math.max(most, stats.pending);
                quiet = stats.pending === 0 ? quiet + 1 : 0;
                const done = stats.viewComplete || (most > 0 && quiet >= 3);
                setLoad((state) => arkLoadAnimals(state, arkAnimalsShare(stats.pending, most), done));
                if (done) {
                    stepLoad("animals");
                    return;
                }
            }
            if (performance.now() - since > ANIMALS_WAIT_MS) {
                setLoadGaveUp(true);
                return;
            }
            timer = setTimeout(tick, ANIMALS_POLL_MS);
        };
        timer = setTimeout(tick, ANIMALS_POLL_MS);
        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [settled, stepLoad]);

    // The tap card covers the foot of the world: the view moves up so the animal (and its bars) stay above it (on a
    // desktop too since decision 240: the world there is short enough for the card to cover the animal).
    // (And the overlays over the world keep clear of it: `--ark-card-h`, decision 239.) The recovering card is a band
    // there too: the overlays keep clear of it, but the view stays (its animal is not on the map).
    const bandRef = useRef<HTMLDivElement | null>(null);
    const recoveringBand = recoveringOpen && !selected && !herd;
    useEffect(() => {
        const band = bandRef.current;
        const scene = sceneRef.current;
        const card = (height: number) => worldRef.current?.style.setProperty("--ark-card-h", `${Math.round(height)}px`);
        if (!(selected || herd || recoveringBand) || !band) {
            card(0);
            scene?.setViewInset(0);
            return;
        }
        if (!scene && !recoveringBand) return;
        const phone = window.matchMedia("(max-width: 767px)");
        const apply = () => {
            const height = band.getBoundingClientRect().height;
            card(height);
            scene?.setViewInset(recoveringBand ? 0 : height);
        };
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(band);
        phone.addEventListener?.("change", apply);
        return () => {
            observer.disconnect();
            phone.removeEventListener?.("change", apply);
        };
        // cardModule: a card tapped before its chunk was in is measured once it mounts.
    }, [selected, herd, recoveringBand, cardModule]);

    // The page's top chrome covers the top of the world at home: the scene fits the island below it (LOOK brief 4: a
    // phone's opening showed the island under the toolbar). The notices column starts where the chrome ends.
    const notesRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const notes = notesRef.current;
        if (!ready || !notes?.parentElement) return;
        const top = () => sceneRef.current?.setViewTop?.(notes.offsetTop);
        top();
        const observer = new ResizeObserver(top);
        for (const row of Array.from(notes.parentElement.children)) observer.observe(row);
        return () => observer.disconnect();
    }, [ready]);

    // MARK: Its life story

    useEffect(() => {
        setStoryOpen(false);
        setFollowing(false);
        if (!selected) {
            setLife(null);
            return;
        }
        const id = selected.id;
        if (fixture) {
            const told = decodeArkLife(fixtureLife?.lives[id]);
            // The fixture's public stories only when asked, as the server's flag would let them through.
            const story = publicStory ? fixtureArkStory(selected, snapshotRef.current?.animals ?? []) : null;
            setLife({id, life: told ? {...told, story_public: story} : null, loading: false});
            return;
        }
        const known = livesRef.current;
        if (known.has(id)) {
            setLife({id, life: known.get(id) ?? null, loading: false});
            return;
        }
        setLife({id, life: null, loading: true});
        const controller = new AbortController();
        fetch(`/api/ark/life/${encodeURIComponent(id)}`, {signal: controller.signal})
            .then((response) => (response.ok ? response.json() : {life: null}))
            .then((body: {life?: unknown}) => {
                // The route decodes it already; decoded again here, as nothing from the network is trusted.
                const told = decodeArkLife(body.life);
                known.set(id, told);
                setLife({id, life: told, loading: false});
            })
            .catch(() => {
                if (!controller.signal.aborted) setLife({id, life: null, loading: false});
            });
        return () => controller.abort();
    }, [selected, fixture, fixtureLife, publicStory]);

    // MARK: The photo that brought it aboard (a named founder's public capture; the server decides, or null). An animal
    // born on the Ark asks too: the server answers its recorded ancestor's photo, of its species, and says whose it is.

    useEffect(() => {
        // A Human that arrived by capture shows its capture photo like any animal (owner decision 385b), through this same
        // route and its gates; the server answers null for one born aboard, which asks nothing here (arkAsksForPhoto).
        if (!selected || !arkAsksForPhoto(selected)) return;
        const id = selected.id;
        const known = photosRef.current;
        if (known.has(id)) {
            setPhoto({id, photo: known.get(id) ?? null});
            return;
        }
        const controller = new AbortController();
        fetch(`/api/ark/photo/${encodeURIComponent(id)}`, {signal: controller.signal})
            .then((response) => (response.ok ? response.json() : {photo: null}))
            .then((body: {photo?: unknown}) => {
                // The route decodes it already; decoded again here, as nothing from the network is trusted.
                const told = decodeArkCapturePhoto(body.photo ? {...(body.photo as object), animal_id: id} : null, id);
                known.set(id, told);
                setPhoto({id, photo: told});
            })
            .catch(() => undefined);
        return () => controller.abort();
    }, [selected]);

    // What a screen reader hears when a card opens (A18).
    useEffect(() => {
        if (selected) setAnnouncement(fillArkWords(words.a11y.selected, {animal: selected.name}));
    }, [selected, words]);
    useEffect(() => {
        if (herd) setAnnouncement(fillArkWords(words.a11y.herdSelected, {animal: herd.name, count: herd.count.toLocaleString(locale)}));
    }, [herd, words, locale]);
    useEffect(() => {
        if (arrival) setAnnouncement(words.newArrival.replace("{animal}", arrival.name));
    }, [arrival, words]);
    useEffect(() => {
        if (summary) setAnnouncement(summary);
    }, [summary]);

    /** A card closed: focus back where it came from (the panel's row), else the world. */
    const closeCard = useCallback(() => {
        const scene = sceneRef.current;
        if (selected) scene?.select(null);
        if (herd) scene?.selectHerd(null);
        setAnnouncement(words.a11y.closed);
        const back = returnFocusRef.current;
        returnFocusRef.current = null;
        // (SEE-IT: without moving the page: a log row's tap that closed a card scrolled the page to the panel's row.)
        if (back && document.contains(back)) back.focus({preventScroll: true});
        else if (back) mountRef.current?.querySelector("canvas")?.focus({preventScroll: true});
    }, [selected, herd, words]);

    // MARK: Hearts

    // The reader's own animals' hearts (`/api/ark/hearts`): once signed in and the Ark is read, then again when a refresh
    // changes who is aboard (a death, a return), at most every 30 s. Null (off, signed out, absent): nothing shows.
    const heartsSignedIn = signedIn || Boolean(session.user);
    const aboardKey = snapshot ? `${snapshot.animals.length}:${snapshot.animals.filter((animal) => animal.mine).map((animal) => animal.id).join(",")}` : "";
    const heartsReadAt = useRef(0);
    useEffect(() => {
        if (fixture || local || !heartsSignedIn || !aboardKey) return;
        const wait = Math.max(heartsReadAt.current + HEARTS_REFRESH_MS - Date.now(), 0);
        let stopped = false;
        const timer = setTimeout(() => {
            heartsReadAt.current = Date.now();
            void fetch("/api/ark/hearts", {cache: "no-store"})
                .then((response) => (response.ok ? response.json() : null))
                .then((body: {hearts?: unknown; rules?: unknown} | null) => {
                    if (!stopped) setOwnerHearts(decodeArkOwnerHearts(body?.hearts, body?.rules));
                })
                .catch(() => undefined);
        }, wait);
        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    }, [fixture, local, heartsSignedIn, aboardKey]);
    // The bars' hearts row: the scene's copy of them.
    useEffect(() => {
        if (ready) sceneRef.current?.setHearts?.(arkHeartsForScene(ownerHearts));
    }, [ready, ownerHearts]);
    const recovering = useMemo(() => arkRecoveringAnimals(ownerHearts), [ownerHearts]);
    /** Ark Lite's hearts by animal (one object per read, not per render: the Lite page redraws on a change). */
    const liteHearts = useMemo(() => arkHeartsForScene(ownerHearts), [ownerHearts]);
    useEffect(() => {
        if (!recovering.length) setRecoveringOpen(false);
    }, [recovering.length]);
    // A notice's tap (`/ark?focus=<slug>`) for an animal of the reader's that is away: its recovering card, once.
    const focusRecoveringDone = useRef(false);
    useEffect(() => {
        if (focusRecoveringDone.current || !focusOn || !recovering.length || !snapshot) return;
        const wanted = focusOn.toLowerCase();
        const away = recovering.some((entry) => entry.id === wanted || entry.modelSlug === wanted);
        const here = snapshot.animals.some((animal) => animal.mine && (animal.id === wanted || animal.model_slug === wanted));
        focusRecoveringDone.current = true;
        if (away && !here) setRecoveringOpen(true);
    }, [focusOn, recovering, snapshot]);
    const onHeartRestored = useCallback((captureId: string, next: number) => {
        setOwnerHearts((current) => (current ? arkWithHearts(current, captureId, next) : current));
    }, []);
    const selectedLives = selected && selected.mine ? ownerHearts?.animals[selected.id.toLowerCase()] ?? null : null;

    useEffect(() => {
        try {
            soundRemembered.current = initialSoundPreference(window.localStorage.getItem(ARK_SOUND_STORAGE_KEY), false).remembered;
        } catch {
            // No storage: off, and nothing remembered.
        }
    }, []);
    /** Sound on or off: only ever from this tap (the audio is made inside it). */
    const setSound = (next: boolean) => {
        const scene = sceneRef.current;
        if (!scene) return;
        const ok = scene.setSound(next);
        setSoundOn(next && ok);
        setCredits(scene.sound().credits);
        if (!next) setCreditsOpen(false);
        try {
            window.localStorage.setItem(ARK_SOUND_STORAGE_KEY, storedSoundPreference({on: next && ok, volume: 0.7}));
        } catch {
            // For this visit.
        }
        soundRemembered.current = false;
    };
    /** The first tap on the world, when sound was left on last time: it comes back on with that tap. */
    // Lane LOOK photo mode: P opens it (and closes it) on a keyboard, as the toolbar's camera does.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.code !== "KeyP" || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
            const target = event.target as HTMLElement | null;
            if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
            if (!ready || !sceneRef.current?.photo?.()) return;
            setPhotoOn((on) => !on);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [ready]);

    const worldTapped = () => {
        if (soundRemembered.current && !soundOn) setSound(true);
    };

    const toggleLite = () => {
        const next = !(liteChoice ?? liteOn);
        setLiteChoice(next);
        try {
            window.localStorage.setItem(LITE_KEY, next ? "1" : "0");
        } catch {
            // For this visit.
        }
        sceneRef.current?.setLite(next);
    };

    const toggleFollow = () => {
        const scene = sceneRef.current;
        if (!scene || !selected) return;
        const next = !following;
        scene.follow(next ? selected.id : null);
        setFollowing(next);
        if (next) trackArk("ark_follow_animal", {source: sourceRef.current, species_profile_id: selected.species_profile_id});
    };

    // MARK: While you were away

    useEffect(() => {
        if (!ready || replayAsked.current) return;
        replayAsked.current = true;
        const store = storage();
        const last = since ?? readArkLastVisit(store);
        writeArkLastVisit(store, new Date());
        // A first visit shows the Ark as it is, with no replay.
        if (!last) return;
        const from = Date.parse(last);
        const read: Promise<unknown> = fixtureLife
            ? Promise.resolve(fixtureLife.events)
            : fetch(`/api/ark/events?since=${encodeURIComponent(new Date(from).toISOString())}`, {cache: "no-store"})
                .then((response) => (response.ok ? response.json() : {events: []}))
                .then((body: {events?: unknown}) => body.events ?? [])
                .catch(() => []);
        void read.then(async (raw) => {
            const events = decodeArkEvents(raw, snapshotRef.current).filter((event) => Date.parse(event.at) > from);
            const plan = planArkReplay(events);
            if (isQuietArkReplay(plan.summary)) return;
            const line = replaySummary(plan.summary, new Date(from), words, locale);
            const scene = sceneRef.current;
            // `?focus=` (the capture page's link) goes straight to its animal, and reduced motion means no acting out: just the line.
            const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
            if (!scene || focusOn || still || !plan.acts.length) {
                setSummary(line);
                return;
            }
            // Runtime: the departed animals placed in the places worker first, so the replay's start does not build the
            // map's sampler on the main thread (~1 s on a phone).
            await scene.prepareReplay?.(plan.acts);
            if (sceneRef.current !== scene) return;
            setReplay({acts: plan.acts, index: 0, summary: line});
            replaySkipped.current = false;
            const run = scene.play(plan.acts, {onAct: (index) => setReplay((now) => (now ? {...now, index} : now))});
            replayRef.current = run;
            void run.done.then(() => {
                trackArk("ark_replay_viewed", {events_count: events.length, skipped: replaySkipped.current});
                replayRef.current = null;
                setReplay(null);
                setSummary(line);
            });
        });
    }, [ready, since, fixtureLife, focusOn, words, locale]);

    // The population overlay's 24-hour change (decision 239): the event log read once per page load (kept a few minutes
    // per device), a moment after the world is up, or a while after the page opened if the world is slow to come up.
    // Development's fixtures: their own log, whatever its times.
    const changeAsked = useRef(false);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    useEffect(() => {
        if (changeAsked.current || !hasSnapshot) return;
        const timer = setTimeout(() => {
            const now = snapshotRef.current;
            if (!now || changeAsked.current) return;
            changeAsked.current = true;
            const done = (read: ArkPopulationThen | null) => {
                if (mounted.current) setThen(read);
            };
            if (fixtureLife) {
                void import("@/lib/ark-population-change").then(({arkPopulationThen}) => done(arkPopulationThen(now, fixtureLife.events, Date.now(), "")));
                return;
            }
            if (fixture) return;
            void readArkPopulationThen("/api/ark/events", now, {fetch: (url) => fetch(url), storage: storage()}).then(done);
        }, ready ? CHANGE_READ_AFTER_MS : CHANGE_READ_ANYWAY_MS);
        return () => clearTimeout(timer);
    }, [ready, hasSnapshot, fixture, fixtureLife]);

    // The reader's own animals aboard, once the world is on screen: their arrival seen (and again after a refresh brings one).
    useEffect(() => {
        if (ready && snapshot && !fixture) noteArkArrivalsSeen(snapshot.animals, sourceRef.current);
    }, [ready, snapshot, fixture]);

    useEffect(() => {
        if (!summary) return;
        const timer = setTimeout(() => setSummary(null), 14000);
        return () => clearTimeout(timer);
    }, [summary]);

    // MARK: Refresh

    const apply = useCallback((next: ArkSnapshot) => {
        observeLive(next);
        const before = snapshotRef.current;
        // (LOCATION M5: player control's rests from every read, the same animals or not: a release changes no roster.)
        sceneRef.current?.setPlayerRests?.(next.player_rests ?? null);
        if (sameAnimals(before, next)) return;
        // The notice is for arrivals only: the young born on the Ark are the live log's (`arkNewArrivals`).
        // (One back from recovering keeps its old `arrived_at`: it is not a new arrival.)
        const fresh = arkTrueArrivals(arkNewArrivals(before?.animals ?? [], next.animals), before?.as_of ?? null);
        snapshotRef.current = next;
        setSnapshot(next);
        sceneRef.current?.update(next);
        if (before && fresh.length) setArrival(fresh[fresh.length - 1]);
    }, [observeLive]);

    // The live Ark, read by the client after the first paint (decision 246), as the visitor (their own come back `mine`):
    // never handed over as props in production.
    useEffect(() => {
        if (initial) return;
        let stopped = false;
        const read = () => fetch("/api/ark/voyage")
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {snapshot?: unknown; founders?: unknown; noIcon?: unknown} | null) => {
                const next = decodeArkSnapshot(body?.snapshot);
                if (stopped) return;
                if (!next) {
                    if (!snapshotRef.current) setUnavailable(true);
                    return;
                }
                setFounders(decodeArkFounders(body?.founders));
                // (Before the rows and the scene ask for icons: the species with no icon art show the generic figure.)
                noteArkIconless(body?.noIcon);
                apply(next);
            })
            .catch(() => {
                if (!stopped && !snapshotRef.current) setUnavailable(true);
            });
        // Once the page has loaded (the poster painted) and the browser is idle: the read's parse (thousands of animals)
        // never holds up the first paint.
        let idle: number | null = null;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const whenIdle = () => {
            if (window.requestIdleCallback) idle = window.requestIdleCallback(() => void read(), {timeout: 1000});
            else timer = setTimeout(() => void read(), 50);
        };
        if (document.readyState === "complete") whenIdle();
        else window.addEventListener("load", whenIdle, {once: true});
        return () => {
            stopped = true;
            window.removeEventListener("load", whenIdle);
            if (idle !== null) window.cancelIdleCallback?.(idle);
            if (timer) clearTimeout(timer);
        };
        // Once per page; the refresh below keeps it current.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if ((fixture && !growFrom) || liveFeed || local) return;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let lastRead = Date.now();
        let stopped = false;
        const every = growFrom ? GROW_REFRESH_MS : REFRESH_MS;

        const read = async () => {
            lastRead = Date.now();
            if (growFrom) {
                const current = snapshotRef.current?.animals.length ?? 0;
                if (current >= growFrom.animals.length) return;
                const animals = growFrom.animals.slice(0, current + 6);
                apply({
                    ...growFrom,
                    animals,
                    counts: {animals: animals.length, species: new Set(animals.map((a) => a.kind_species_profile_id || a.species_profile_id)).size, founders: new Set(animals.map((a) => a.brought_by.label)).size}
                });
                return;
            }
            try {
                const response = await fetch("/api/ark/voyage", {cache: "no-store"});
                if (!response.ok) return;
                const body = await response.json() as {snapshot?: unknown; founders?: unknown; noIcon?: unknown};
                const next = decodeArkSnapshot(body.snapshot);
                if (next && !stopped) {
                    noteArkIconless(body.noIcon);
                    apply(next);
                    // A story shared (or a name shown) can change with the same animals aboard.
                    const named = decodeArkFounders(body.founders);
                    setFounders((current) => (JSON.stringify(current) === JSON.stringify(named) ? current : named));
                }
            } catch {
                // Offline: the Ark stays as it was until the next refresh.
            }
        };
        const schedule = () => {
            if (stopped) return;
            timer = setTimeout(async () => {
                if (document.visibilityState === "visible") await read();
                schedule();
            }, every);
        };
        const onVisible = () => {
            if (document.visibilityState === "visible" && Date.now() - lastRead >= every) void read();
        };
        document.addEventListener("visibilitychange", onVisible);
        schedule();
        return () => {
            stopped = true;
            if (timer) clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [apply, fixture, growFrom, liveFeed, local]);

    // Encounter hunting (`voyage_hunting_v1`): the server's read at the refresh's pace, from the moment the world is up.
    // Nothing (the pool, the read missing, development's fixtures) leaves every animal on its schedule as before.
    useEffect(() => {
        if (!ready || fixture || liveFeed || local) return;
        let stopped = false;
        const run = () => {
            if (document.visibilityState !== "visible") return;
            void fetchArkHunting().then((read) => {
                if (stopped) return;
                sceneRef.current?.setHunting?.(read);
                arkSyncMeals(sceneRef.current, read, {snapshot: snapshotRef.current});
            });
            // CARCASSES (lane STRUGGLE): the engine's lying dead, at the same pace (none while the read is off).
            void fetchArkCarcasses().then((read) => {
                if (!stopped) sceneRef.current?.setCarcasses?.(read);
            });
        };
        run();
        const timer = setInterval(run, REFRESH_MS);
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [ready, fixture, liveFeed, local]);

    useEffect(() => {
        if (!arrival) return;
        const timer = setTimeout(() => setArrival(null), 9000);
        return () => clearTimeout(timer);
    }, [arrival]);

    // MARK: Words

    const status = (() => {
        const counts = snapshot?.counts ?? pageSummary?.counts ?? null;
        if (!counts) return unavailable ? words.unavailable : words.loading;
        const {animals, species, founders} = counts;
        if (animals === 0) return words.empty;
        const values = {
            animals: counted(animals, words.animalsOne, words.animalsOther, locale),
            species: counted(species, words.speciesOne, words.speciesOther, locale),
            founders: counted(founders, words.foundersOne, words.foundersOther, locale)
        };
        const template = animals < BEGINNING_BELOW ? words.beginning : words.aboard;
        return template.replace(/\{(\w+)\}/g, (match, key: keyof typeof values) => values[key] ?? match);
    })();

    // The loading card's newest arrival: the server's, else the Ark's own once read (real data either way).
    const newestFromArk = useMemo(() => {
        if (newestAboard || !snapshot) return null;
        const animal = arkNewestArrival(snapshot.animals);
        return animal ? {name: animal.name, slug: animal.model_slug, at: animal.arrived_at} : null;
    }, [newestAboard, snapshot]);
    const loadStage = arkLoadStage(load);
    const loaderShown = !liteShown && !failed && !(unavailable && !snapshot) && !loadGaveUp && loadStage !== "done";

    // A tap in a list off the world (the reader scrolled down): the world comes back into view.
    const showWorld = () => {
        const world = worldRef.current;
        if (!world || !window.matchMedia("(max-width: 767px)").matches) return;
        const top = world.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * 0.4) window.scrollTo({top: window.scrollY + top - 64, behavior: "smooth"});
    };

    const pickSpecies = (row: ArkSpeciesRow) => {
        // From the panel: focus comes back to its row when the card closes.
        returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        // A herd (A14): the species, with its count (a kind's row: its herd of a breed, A1).
        const herdKey = [row.key, ...row.breeds.map((breed) => breed.key)].find((key) => herdKeys.has(key));
        if (herdKey && sceneRef.current?.selectHerd(herdKey)) {
            showWorld();
            return;
        }
        const animal = arkPickAnimal(row.animals, selected?.id ?? null);
        if (!animal) return;
        sceneRef.current?.select(animal.id);
        showWorld();
    };

    /** "Meet one" on a herd's card: the next of its animals, the reader's own first. */
    const meetOne = () => {
        if (!herd || !snapshot) return;
        const members = snapshot.animals.filter((animal) => arkLookKey(animal) === herd.key).sort((a, b) => b.arrived_at.localeCompare(a.arrived_at));
        const animal = arkPickAnimal(members, lastMetRef.current);
        if (!animal) return;
        lastMetRef.current = animal.id;
        sceneRef.current?.select(animal.id);
    };

    return (
        <div>
            {/* The world fills the screen under the site's header and the band over it (`ark-intro.tsx`, which holds the
                page's heading); the counts line stays for a screen reader (the counts are also the overlay's heading). */}
            <p className="sr-only" aria-live="polite">{status}</p>

            {/* What a screen reader hears as it happens (A18): arrivals, a card opening, the replay's summary. */}
            <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
            {snapshot || pageSummary ? (
                <a href="#ark-aboard" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:m-2 focus:rounded-full focus:bg-primary-400 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-canvas-950">
                    {words.a11y.skipToList}
                </a>
            ) : null}

            {/* The world, edge to edge and as tall as the screen under the header; who is aboard over it. */}
            <section ref={worldRef} aria-label={words.eyebrow} data-ark-loading={loaderShown ? "" : undefined} data-ark-photo={photoOn ? "" : undefined} data-ark-full={full || undefined} className={`${full === "immersive" ? "fixed inset-0 z-[80] h-[100dvh]" : "relative h-[calc(100svh-4.0625rem-var(--ark-intro-h,0px))] min-h-[30rem]"} w-[calc(100%-var(--ark-talk-dock,0px))] overflow-hidden bg-[#ecdcc4] [&:fullscreen_.ark-card-glass]:right-[var(--ark-talk-dock,0px)] [&[data-ark-photo]>:not([data-ark-photo-keep])]:invisible`}>
                {snapshot && !failed ? <div ref={mountRef} data-ark-photo-keep="" className="absolute inset-0" onPointerUp={worldTapped} /> : null}
                {photoOn && sceneRef.current?.photo?.() ? <ArkPhotoMode api={sceneRef.current.photo()!} onClose={() => setPhotoOn(false)} localePath={shareLocalePath} words={words.photoMode} /> : null}
                {snapshot && !failed ? <div ref={liveHostRef} className="pointer-events-none absolute inset-0" /> : null}
                {practice && ready && !failed ? <practice.Host allowed={practice.allowed} trial={practice.trial ? {signedIn: signedIn || Boolean(session.user)} : null} sceneRef={sceneRef} all={snapshot?.animals ?? []} recovering={recovering} ask={practiceAsk} steerWords={words.steer} onSteering={setPracticeSteering} /> : null}
                {/* GUIDE-MERGE: one bar while guiding, live or practice: the practice toggle, its lesson's practice, Stop, an order's wait. */}
                {guided && guideMode && ready && !failed ? (
                    <Suspense fallback={null}>
                        <ArkGuideBar
                            name={guided.name}
                            mode={guideMode}
                            own={guided.mine === true}
                            canLive={guided.mine === true && controlOffered}
                            waiting={Boolean(guideWait)}
                            back={guideBack}
                            words={words.guide}
                            lifeWords={words.life.practise}
                            stepSkill={guideSkill?.id === guided.id ? guideSkill.skill : null}
                            slug={guided.model_slug}
                            onPractise={() => talkToAnimal(guided, false)}
                            onPractice={guidePractice}
                            onStop={stopGuide}
                        />
                    </Suspense>
                ) : null}

                {/* A real render of the Ark's opening view until the world is up (decision 246): the page's largest paint. */}
                {!failed && !(unavailable && !snapshot) ? <ArkPoster ready={settled} /> : null}

                {!snapshot && unavailable ? (
                    <div className="absolute inset-0 flex items-center justify-center px-4 text-center">
                        <p className="max-w-md font-display text-xl font-bold text-[#3d3829]">{words.unavailable}</p>
                    </div>
                ) : null}

                {failed && snapshot ? (
                    <div className="absolute inset-0 overflow-y-auto bg-canvas-950 px-4 py-6 md:px-8">
                        <p className="text-sm text-ink-200">{words.noWebgl}</p>
                        {/* By species with its count (a thousand of one kind is one row, A14). */}
                        <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                            {arkRankedSpecies(snapshot).map((row) => (
                                <li key={row.key} className="flex items-baseline justify-between gap-3 border-b border-line-300 py-2 text-sm">
                                    <span className="min-w-0"><span className="font-bold text-white">{row.name}</span> <span className="text-ink-400">· {words.zones[row.zone]}</span></span>
                                    <span className="shrink-0 tabular-nums text-ink-200">{fillArkWords(words.hud.countStatus, {count: row.count.toLocaleString(locale), status: words.hud[row.status]})}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}

                {/* Ark Lite over everything in the world's frame (decision 358). */}
                {liteShown && (snapshot || !unavailable) ? (
                    <ArkLiteLayer
                        snapshot={snapshot}
                        hearts={liteHearts}
                        words={words}
                        locale={locale}
                        linkLocale={siteLocale}
                        talk={talkTitles}
                        ready3d={settled}
                        onOpen3d={open3d}
                        eventsUrl={fixture ? null : "/api/ark/events"}
                        founders={founders}
                        phone={isPhone}
                    />
                ) : null}

                {/* Over the world (decision 239): the toolbar (top start), the notices under it, who is aboard (top end; under
                    the toolbar on a phone). Clear of the live log and the reset button at the foot, and of an open card
                    (`--ark-card-h`, from the band's height). */}
                {(snapshot || pageSummary) && !failed ? (
                    <div className={`pointer-events-none absolute inset-0 z-[2] grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto_minmax(0,1fr)] gap-2 p-3 pb-[calc(4rem+var(--ark-card-h,0px))] md:grid-rows-[auto_minmax(0,1fr)] md:gap-x-3 ${full === "immersive" ? "pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))]" : ""}`}>
                        <ArkWorldTools
                            words={words}
                            locale={locale}
                            islands={twoIslands && islandCounts ? {island, counts: islandCounts, crossing, names: islandWords, onCross: crossTo} : null}
                            lite={{on: liteChoice ?? liteOn, auto: liteChoice === null && liteOn, onToggle: toggleLite}}
                            sound={{on: soundOn, onToggle: () => setSound(!soundOn)}}
                            photo={ready && sceneRef.current?.photo?.() ? {onOpen: () => setPhotoOn(true)} : null}
                            fullscreen={{on: Boolean(full), onToggle: toggleFull, label: full ? words.fullscreen?.exit ?? "Exit full screen" : words.fullscreen?.label ?? "Full screen", hint: words.fullscreen?.hint ?? "The Ark alone on your screen (Esc to leave)."}}
                            lines={selected || controlling || practiceSteering ? {on: linesOn, onToggle: () => arkSetRelationLinesOn(!linesOn), label: `${words.relations?.title ?? "Around it"}: ${words.relations?.lines ?? "Lines"}`, hint: words.relations?.note ?? "Shows who could, never who will."} : null}
                            more={{
                                words: {label: words.more?.label ?? "More", view: words.more?.view ?? "View", watch: words.watch?.start ?? "Watch", about: words.seo.aboutEyebrow},
                                watch: ready && !replay && !reducedMotion ? {on: watching, label: watching ? words.watch?.stop ?? "Stop watching" : words.watch?.start ?? "Watch", onToggle: () => sceneRef.current?.watch?.(!watching)} : null,
                                clip: ready && !replay ? {label: words.clip?.label ?? "Clip", onStart: () => setClipAsk((n) => n + 1)} : null,
                                footer: <ArkAboardFooter words={words} locale={locale} />,
                                about: {href: aboutHref, onOpen: openArkMenu}
                            }}
                        />

                        <div ref={notesRef} className="pointer-events-none col-span-2 row-start-3 flex min-w-0 flex-col items-start gap-2 self-start md:col-span-1 md:row-start-2">
                            {/* The loading card (decision rows, loading lane): the load's stages, the bar, the newest arrival. */}
                            {!failed && !(unavailable && !snapshot) && !loadGaveUp ? <ArkLoaderCard state={load} words={words} newest={newestAboard ?? newestFromArk} locale={locale} offer={liteOffer && !settled && !liteShown ? {label: words.liteView?.switchLite?.trim() || "Switch to Ark Lite", onPick: switchToLite} : null} /> : null}
                            {replay ? (
                                <ArkToast role="status" aria-live="polite">
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#c8fa63]">
                                            {words.replay.title}
                                            <span className="ml-2 font-semibold normal-case tracking-normal text-white/50">{fillArkWords(words.replay.progress, {n: replay.index + 1, total: replay.acts.length})}</span>
                                        </p>
                                        <p key={replay.index} className="rows-in mt-0.5 text-[13px] font-semibold leading-snug [text-wrap:balance]">{actCaption(replay.acts[replay.index], words, locale, snapshot?.animals ?? [], founders)}</p>
                                    </div>
                                    <button type="button" onClick={() => {
                                        replaySkipped.current = true;
                                        replayRef.current?.skip();
                                    }} className="inline-flex h-9 shrink-0 items-center rounded-full border border-white/20 px-3.5 text-[12.5px] font-bold transition-colors hover:border-[#c8fa63] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63]">
                                        {words.replay.skip}
                                    </button>
                                </ArkToast>
                            ) : null}

                            {summary && !replay && !selected && !herd ? (
                                <ArkToast>
                                    <p className="min-w-0 flex-1 text-[13px] leading-snug">
                                        <span className="mr-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#c8fa63]">{words.replay.title}</span>
                                        <span className="font-semibold">{summary}</span>
                                        {reducedMotion ? <span className="mt-0.5 block text-[12px] text-white/55">{words.a11y.motionReduced}</span> : null}
                                    </p>
                                    <button type="button" onClick={() => setSummary(null)} aria-label={words.replay.dismiss} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63]">
                                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                                    </button>
                                </ArkToast>
                            ) : null}

                            {/* WATCH: the camera director (any touch of the view stops it too). Started from the toolbar's More menu; on
                                the screen only while it runs, to stop it (the owner's UI clean-up, 12-05). */}
                            {ready && !replay && !reducedMotion && watching ? (
                                <button
                                    type="button"
                                    data-testid="ark-watch"
                                    aria-pressed={watching}
                                    onClick={() => sceneRef.current?.watch?.(!watching)}
                                    className={`${ARK_GLASS} pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full px-3 text-[12.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63] md:h-8 ${watching ? "text-[#c8fa63]" : "text-white/85 hover:text-white"}`}
                                >
                                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        {watching ? <path d="M7 7h10v10H7z" /> : <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="2.6" /></>}
                                    </svg>
                                    <span>{watching ? words.watch?.stop ?? "Stop watching" : words.watch?.start ?? "Watch"}</span>
                                </button>
                            ) : null}

                            {/* GROWTH: Share this moment (a vertical clip with the mark, free), and the Pro offer under it when one shows. */}
                            {ready && !replay ? (
                                <Suspense fallback={null}>
                                    <ArkGrowth scene={sceneOf} subject={steered?.name ?? selected?.name ?? null} locale={locale} fixture={fixture} glass={ARK_GLASS} track={trackArk} words={words} clipAsk={clipAsk} />
                                </Suspense>
                            ) : null}

                            {arrival && !selected && !herd && !replay && !summary ? (
                                <ArkToast className="!w-auto">
                                    <p className="min-w-0 truncate text-[13px] font-semibold">{words.newArrival.replace("{animal}", arrival.name)}</p>
                                    <button type="button" onClick={() => sceneRef.current?.select(arrival.id)} className="inline-flex h-9 shrink-0 items-center rounded-full px-2.5 text-[13px] font-bold text-[#c8fa63] underline-offset-4 hover:underline">
                                        {words.showMe}
                                    </button>
                                </ArkToast>
                            ) : null}

                            {controlNote ? (
                                <ArkToast role="status" aria-live="polite" className="!w-auto" data-testid="ark-control-note">
                                    <p className="min-w-0 text-[13px] font-semibold">{controlNote}</p>
                                </ArkToast>
                            ) : null}

                            {steered ? (
                                <Suspense fallback={null}>
                                    <ArkSteerLines key={steered.id} animal={steered} snapshot={snapshot} scene={sceneOf} words={words} />
                                </Suspense>
                            ) : null}

                            {controlEnd ? (
                                <ArkToast role="status" aria-live="polite" className="!flex-col !items-stretch !gap-2 !py-3 !pr-3" data-testid="ark-control-end" data-tone={controlEnd.tone}>
                                    <div className="flex items-start gap-2">
                                        <p className={`min-w-0 flex-1 text-[14px] font-semibold leading-snug ${controlEnd.tone === "final" ? "text-[#ffb4a8]" : controlEnd.tone === "loss" ? "text-[#ffd9a0]" : ""}`}>{controlEnd.line}</p>
                                        <button type="button" onClick={() => setControlEnd(null)} aria-label={words.close} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[16px] text-white/70 hover:text-white">
                                            ×
                                        </button>
                                    </div>
                                    {/* (Right-aligned: the practice launcher sits over this column's left edge.) */}
                                    <div className="flex flex-wrap justify-end gap-2">
                                        {controlEnd.moves.map((move) =>
                                            move.kind === "get_hearts" || move.kind === "capture" ? (
                                                <Link key={move.kind} href={move.href} className="inline-flex h-9 items-center rounded-full bg-[#c8fa63] px-3.5 text-[13px] font-bold text-[#0e140e] hover:bg-[#dcff9a]">
                                                    {move.label}
                                                </Link>
                                            ) : (
                                                <button
                                                    key={move.kind}
                                                    type="button"
                                                    onClick={() => {
                                                        setControlEnd(null);
                                                        // (Another of theirs: the panel shows only the reader's own, each with its Control.)
                                                        if (move.kind === "steer_other") setMineOnly(true);
                                                    }}
                                                    className={`inline-flex h-9 items-center rounded-full px-3.5 text-[13px] font-bold ${move.kind === "steer_other" ? "bg-[#c8fa63] text-[#0e140e] hover:bg-[#dcff9a]" : "bg-white/10 text-white hover:bg-white/20"}`}
                                                >
                                                    {move.label}
                                                </button>
                                            )
                                        )}
                                    </div>
                                </ArkToast>
                            ) : null}

                            {/* "Name now, ask age after": once, for someone signed in whose @username shows and whose year isn't stored. */}
                            <div className="pointer-events-auto w-full max-w-[26rem] overflow-hidden rounded-2xl bg-[rgba(14,20,14,0.9)] backdrop-blur-xl">
                                {signedIn || Boolean(session.user) ? <ArkAgeAsk words={words.age} className="rounded-2xl" /> : <ArkAgeAskDev words={words.age} />}
                            </div>
                        </div>

                        <ArkPopulationHud
                            snapshot={snapshot}
                            counts={snapshot?.counts ?? pageSummary?.counts ?? {animals: 0, species: 0, founders: 0}}
                            listed={listed}
                            scope={panelScope === "both" || !twoIslands ? "both" : island}
                            then={mineOnly ? null : then}
                            totalThen={then}
                            words={words}
                            locale={locale}
                            selectedKey={selected ? arkSpeciesKey(selected) : herdSpeciesKey}
                            selectedId={selected?.id}
                            herdKeys={herdKeys}
                            arrivalKey={arrival ? arkSpeciesKey(arrival) : null}
                            onSpecies={pickSpecies}
                            shareLocalePath={shareLocalePath}
                            footer={false}
                            filters={twoIslands || showMineToggle || recovering.length ? (
                                <>
                                    {twoIslands ? (
                                        <div role="group" aria-label={islandWords.label} className="flex rounded-full bg-white/[0.07] p-0.5">
                                            {(["island", "both"] as const).map((id) => (
                                                <button
                                                    key={id}
                                                    type="button"
                                                    aria-pressed={panelScope === id}
                                                    onClick={() => setPanelScope(id)}
                                                    className={`inline-flex h-10 items-center rounded-full px-3 text-[12px] font-semibold transition-colors motion-reduce:transition-none md:h-7 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63] ${panelScope === id ? "bg-white/[0.16] text-white" : "text-white/60 hover:text-white"}`}
                                                >
                                                    {id === "both" ? words.islands?.both ?? "Both islands" : islandWords[island]}
                                                </button>
                                            ))}
                                        </div>
                                    ) : null}
                                    {showMineToggle ? (
                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={mineOnly}
                                            onClick={() => setMineOnly((value) => !value)}
                                            className={`inline-flex h-11 items-center rounded-full px-3 text-[12px] font-semibold transition-colors motion-reduce:transition-none md:h-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63] ${mineOnly ? "bg-[#a7f432] text-canvas-950" : "bg-white/[0.07] text-white/70 hover:text-white"}`}
                                        >
                                            {words.myAnimals}
                                        </button>
                                    ) : null}
                                    {recovering.length ? (
                                        <button
                                            type="button"
                                            aria-expanded={recoveringOpen}
                                            data-testid="ark-recovering-chip"
                                            onClick={() => {
                                                if (selected) sceneRef.current?.select(null);
                                                if (herd) sceneRef.current?.selectHerd(null);
                                                setRecoveringOpen((open) => !open);
                                            }}
                                            className={`inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors motion-reduce:transition-none md:h-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8fa63] ${recoveringOpen ? "bg-[#c9d6ff] text-canvas-950" : "bg-white/[0.07] text-[#c9d6ff] hover:text-white"}`}
                                        >
                                            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
                                            {recovering.length === 1 ? heartsWords.recoveringOne : fillArkWords(heartsWords.recoveringOther, {count: recovering.length.toLocaleString(locale)})}
                                        </button>
                                    ) : null}
                                </>
                            ) : null}
                        />
                    </div>
                ) : null}

                {selected ? (
                    <Suspense fallback={null}>
                        <ArkAnimalCard
                            bandRef={bandRef}
                            animal={selected}
                            words={words}
                            locale={locale}
                            talk={talkTitle(selected.name, talkTitles)}
                            onTalkAnimal={talkToAnimal}
                            arrived={dateFormat.format(new Date(selected.arrived_at))}
                            life={life?.id === selected.id ? life : null}
                            founders={founders.animals[selected.id] ?? null}
                            photo={photo?.id === selected.id ? photo.photo : null}
                            arkDay={snapshot?.ark_day ?? null}
                            voyageStart={snapshot?.voyage.started_at ?? null}
                            scene={sceneOf}
                            asleep={cardSaysAsleep(selectedState?.id === selected.id ? selectedState.state : sceneRef.current?.behaviour(selected.id))}
                            rest={selectedRest?.id === selected.id ? selectedRest.rest : sceneRef.current?.rest(selected.id) ?? null}
                            following={following}
                            onFollow={toggleFollow}
                            // GUIDE-MERGE: the one "Guide {name}": its owner's live (the escape in a peril), else a practice run.
                            onGuide={!controlling && !guideWait && ((controlOffered && selected.mine) || practice) ? () => {
                                const animal = selected;
                                const skill = life?.id === animal.id ? life.life?.step_skill ?? null : null;
                                closeCard();
                                startGuide(animal, {skill});
                            } : undefined}
                            guideDanger={selectedDanger}
                            storyOpen={storyOpen}
                            onStory={() => setStoryOpen((open) => !open)}
                            onClose={closeCard}
                            focusOnOpen={Boolean(returnFocusRef.current)}
                            share={{
                                localePath: shareLocalePath,
                                text: fillArkWords(words.share.textAnimal, {animal: selected.name, count: (snapshot?.animals.filter((animal) => arkSpeciesKey(animal) === arkSpeciesKey(selected)).length ?? 1).toLocaleString(locale)})
                            }}
                            lives={selectedLives && ownerHearts ? {entry: selectedLives, words: heartsWords, cost: ownerHearts.healCost, onRestored: onHeartRestored, rules: ownerHearts.rules ?? null} : null}
                            snapshot={snapshot}
                            mineOnly={mineOnly}
                        />
                    </Suspense>
                ) : null}

                {recoveringOpen && recovering.length && !selected && !herd && ownerHearts ? (
                    <ArkRecoveringCard bandRef={bandRef} entries={recovering} words={heartsWords} locale={locale} cost={ownerHearts.healCost} onRestored={onHeartRestored} onClose={() => setRecoveringOpen(false)} closeLabel={words.close} />
                ) : null}

                {herd && !selected ? (
                    <ArkHerdBand
                        bandRef={bandRef}
                        herd={herd}
                        zone={snapshot?.animals.find((animal) => arkLookKey(animal) === herd.key)?.zone ?? null}
                        words={words}
                        locale={locale}
                        talk={isArkPlaceholderSlug(herd.slug) ? null : talkTitle(herd.name, talkTitles)}
                        onTalk={() => {
                            // A herd's chat is its kind's, in the Ark's panel; one of the herd stands in for the mouth that moves.
                            const member = snapshot?.animals.find((animal) => arkLookKey(animal) === herd.key);
                            if (member) talkToAnimal(member, true);
                        }}
                        onMeet={meetOne}
                        onClose={closeCard}
                        focusOnOpen={Boolean(returnFocusRef.current)}
                    />
                ) : null}
            </section>

            {/* Band 3: how an animal comes aboard, and the way to start. */}
            <section aria-labelledby="ark-how" className="border-b border-line-200">
                <div className="mx-auto grid w-full max-w-[86rem] grid-cols-1 items-center gap-6 px-4 py-10 md:grid-cols-[minmax(0,1fr)_auto] md:px-8 md:py-14">
                    <div className="max-w-2xl">
                        <h2 id="ark-how" className="font-display text-2xl font-extrabold tracking-tight text-white md:text-3xl">{words.howTitle}</h2>
                        <p className="mt-3 text-base leading-relaxed text-ink-200">{words.howBody}</p>
                        <p className="mt-2 text-base font-semibold leading-relaxed text-white">{words.howThrive}</p>
                    </div>
                    <Link href="/talk" className={`${pill} bg-primary-400 text-canvas-950 hover:bg-primary-100 md:min-h-12 md:px-7 md:text-base`}>
                        {words.howCta}
                        <span aria-hidden="true">→</span>
                    </Link>
                </div>
                {/* Sound credits: kept off the world, a quiet line at the foot of the page (owner 11-30). */}
                {soundOn || credits.length ? (
                    <div className="mx-auto w-full max-w-[86rem] px-4 pb-4 md:px-8">
                        <button type="button" aria-expanded={creditsOpen} aria-controls="ark-sound-credits" onClick={() => setCreditsOpen((open) => !open)} className="text-[11px] text-ink-400 underline-offset-2 hover:text-ink-200 hover:underline">
                            {words.sound.credits}
                        </button>
                        {creditsOpen ? (
                            <div id="ark-sound-credits" className="mt-1.5 max-w-xl text-[11px] leading-relaxed text-ink-400">
                                {credits.length ? (
                                    <ul>
                                        {credits.map((line) => (
                                            <li key={line.text}>{line.page ? <a href={line.page} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:underline">{line.text}</a> : line.text}</li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p>{words.sound.empty}</p>
                                )}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </section>
        </div>
    );
}

/**
 * A herd's card (A14): the species, how many are aboard and how many are
 * the reader's, its pair status, and the way to meet one of them.
 */
function ArkHerdBand({bandRef, herd, zone, words, locale, talk, onTalk, onMeet, onClose, focusOnOpen}: {bandRef: React.Ref<HTMLDivElement>; herd: ArkHerdInfo; zone: ArkAnimal["zone"] | null; words: ArkWords; locale: string; talk: string | null; onTalk: () => void; onMeet: () => void; onClose: () => void; focusOnOpen: boolean}) {
    const {headingRef, onKeyDown} = useCardFocus(herd.key, focusOnOpen, onClose);
    const count = herd.count.toLocaleString(locale);
    const status = arkPairStatus(herd.count);
    return (
        <div ref={bandRef} onKeyDown={onKeyDown} className="rows-in absolute inset-x-0 bottom-0 border-t border-line-200 bg-canvas-950/[0.95] backdrop-blur-xl" role="region" aria-labelledby="ark-herd-title">
            <div className="mx-auto w-full max-w-[86rem] px-4 py-3.5 md:px-8 md:py-4">
                <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-start gap-x-3 md:grid-cols-[4rem_minmax(0,1fr)_auto] md:gap-x-5">
                    <span className="flex h-[3.25rem] w-[3.25rem] items-center justify-center overflow-hidden rounded-full bg-[#f6f1e7] md:h-16 md:w-16">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={arkIconUrl(herd.slug)} alt="" onError={arkIconFallback} width={64} height={64} className="h-[82%] w-[82%] object-contain" />
                    </span>
                    <div className="min-w-0">
                        <h2 id="ark-herd-title" ref={headingRef} tabIndex={-1} className="truncate font-display text-lg font-extrabold leading-tight text-white outline-none focus-visible:underline md:text-xl">{fillArkWords(words.herd.title, {animal: herd.name})}</h2>
                        <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px]">
                            <div className="flex gap-1.5"><dt className="sr-only">{words.hud.statAnimals}</dt><dd className="font-display text-base font-extrabold tabular-nums text-white">{fillArkWords(words.herd.count, {count})}</dd></div>
                            {zone ? <div className="flex gap-1.5"><dt className="text-ink-400">{words.lives}</dt><dd className="font-semibold text-ink-100">{words.zones[zone]}</dd></div> : null}
                        </dl>
                        <p className="mt-1.5 flex flex-wrap gap-1.5">
                            <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[12px] font-semibold text-ink-100">{words.hud[status]}</span>
                            {herd.mine > 0 ? <span className="rounded-full bg-primary-400/15 px-2 py-0.5 text-[12px] font-semibold text-primary-200">{herd.mine === 1 ? words.herd.mineOne : fillArkWords(words.herd.mineOther, {count: herd.mine.toLocaleString(locale)})}</span> : null}
                        </p>
                        <p className="mt-1.5 text-[13px] leading-snug text-ink-200">{words.herd.note}</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label={words.close} className="flex h-10 w-10 items-center justify-center rounded-full text-ink-200 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 md:pl-[5.25rem]">
                    <button type="button" onClick={onMeet} className={`${pill} flex-1 bg-primary-400 text-canvas-950 hover:bg-primary-100 sm:flex-none`}>
                        {words.herd.meet}
                    </button>
                    {talk ? (
                        <button type="button" onClick={onTalk} data-testid="ark-herd-talk" className={`${pill} flex-1 border border-line-100 px-4 text-ink-100 hover:border-primary-400 sm:flex-none`}>
                            {talk}
                            <span aria-hidden="true">→</span>
                        </button>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

/** Development's `?arkage=1` without a session: the same question, nothing sent (the component shows only then). */
function ArkAgeAskDev({words}: {words: ArkWords["age"]}) {
    if (process.env.NODE_ENV !== "development") return null;
    return <ArkAgeAsk words={words} className="rounded-2xl" />;
}

/**
 * Player control's room (contract §5): `wss://<the page's own origin>/live/v1/live`. A development build takes
 * `?live=ws://…` (a local ark-control), else `ws://<host>:8787/v1/live`; production ignores any `?live=`.
 */
function arkLiveUrl(): string {
    if (process.env.NODE_ENV !== "production") {
        const asked = new URLSearchParams(window.location.search).get("live");
        if (asked && /^wss?:\/\/[^\s]+$/.test(asked)) return asked;
        return `ws://${window.location.hostname}:8787/v1/live`;
    }
    return `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/live/v1/live`;
}
