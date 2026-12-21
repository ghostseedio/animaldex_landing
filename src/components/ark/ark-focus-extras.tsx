"use client";

/**
 * The focus panel's sections that close the gaps with the web card (iOS ArkFocusExtraSections; the web-match pass, 2026-12-19, FOCUS-GAPS): the
 * last of its kind or a lone founder, its lives and restoring a heart (its owner), what its card earned on the Ark, its brood, care from visitors,
 * how it came aboard (who brought it or whom it was born to, the photo, its founder's story, its generation, its line and its family), overheard
 * lines. Most are the web card's own parts (`ark-card-care`, `ark-lives`, `ark-card-practise`, `ark-card-photo`, the brood line, the lineage
 * line), fed by the same reads, in the Ark's own words (`/api/ark/words`); where the web had no read for someone else's animal, the
 * any-animal `ark-around-me` is it (its broods and its practice). Each draws nothing until it has something true to say.
 */

import {lazy, Suspense, useEffect, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {ArkLivesRow} from "@/app/[locale]/(composited)/ark/ark-lives";
import ArkCardCare from "@/app/[locale]/(composited)/ark/ark-card-care";
import ArkCardPractise from "@/app/[locale]/(composited)/ark/ark-card-practise";
import {FocusRow, FocusSection, FOCUS_NEON} from "@/components/ark/ark-focus-parts";
import ArkOverheardSlot from "@/components/ark/ark-overheard-slot";
import {ArkFounderStoryBlock} from "@/components/ark/ark-founder-bits";
import {arkAroundSay, type ArkAroundBrood} from "@/lib/ark-around-me";
import {arkHeartsWords, decodeArkOwnerHearts, arkWithHearts, type ArkOwnerHearts} from "@/lib/ark-hearts";
import {arkBringerLabel, type ArkLife, type ArkStepSkill} from "@/lib/ark-life";
import {arkBroodFamilyParts, arkBroodPanelLine} from "@/lib/ark-panel-lines";
import {arkLineageHasAny, arkLineageLine} from "@/lib/ark-thrive";
import {arkPhotoShownOn} from "@/lib/ark-photo-label";
import {decodeArkCapturePhoto, type ArkCapturePhoto} from "@/lib/ark-capture-photo";
import {ARK_STAT_GAIN_STATS, arkGrewTotal, arkGrewWords, decodeArkStatGains} from "@/lib/ark-stat-gains";
import type {ArkFounder} from "@/lib/ark-founders";
import type {ArkWords} from "@/lib/ark-words";
import type {MatchWords} from "@/lib/match-words";

/** The photo block (the thumb, and its enlarged view), lazy: it only matters once an animal has a photo. */
const ArkCardPhoto = lazy(() => import("@/app/[locale]/(composited)/ark/ark-card-photo"));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMBER = "#FFD27A";

// -- The last of its kind, or a lone founder ---------------------------------------------------------------------------------

export function FocusRarityNote({lastOfKind, lone, words}: {lastOfKind: boolean; lone: boolean; words: MatchWords}) {
    if (!lastOfKind && !lone) return null;
    return (
        <div className="flex items-start gap-3" data-testid="ark-focus-rarity" data-kind={lastOfKind ? "last" : "lone"}>
            <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center" style={{color: AMBER}} aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d={lastOfKind ? "M12 4l9 16H3zM12 10v4M12 17v.5" : "M12 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 21c0-4 3-7 7-7s7 3 7 7M12 11v3"} /></svg>
            </span>
            <div className="min-w-0">
                <p className="text-[15px] font-extrabold leading-5" style={{color: "#FFE2A8"}}>{lastOfKind ? words.focusLastOfKind : words.focusLone}</p>
                <p className="text-[13px] leading-[18px] text-white/65">{lastOfKind ? words.focusLastOfKindLine : words.focusLoneLine}</p>
            </div>
        </div>
    );
}

// -- Its lives (its owner's card) ---------------------------------------------------------------------------------------------

const HEARTS_FRESH_MS = 30_000;
let heartsRead: {at: number; value: Promise<ArkOwnerHearts | null>} | null = null;

function readOwnerHearts(): Promise<ArkOwnerHearts | null> {
    if (heartsRead && Date.now() - heartsRead.at < HEARTS_FRESH_MS) return heartsRead.value;
    const value = fetch("/api/ark/hearts", {cache: "no-store", credentials: "same-origin"})
        .then((response) => (response.ok ? response.json() as Promise<{hearts?: unknown; rules?: unknown}> : null))
        .then((body) => decodeArkOwnerHearts(body?.hearts, body?.rules), () => null);
    heartsRead = {at: Date.now(), value};
    return value;
}

/** ♥♥♡ "2 lives in the Ark", recovering, and "Restore a heart" (the card's existing heal), behind hearts as Ark lives; nothing for anyone else's. */
export function FocusLivesRow({animalId, locale, bundle}: {animalId: string; locale: string; bundle: ArkWords | null}) {
    const [hearts, setHearts] = useState<ArkOwnerHearts | null>(null);
    useEffect(() => {
        let live = true;
        void readOwnerHearts().then((value) => {
            if (live) setHearts(value);
        });
        return () => {
            live = false;
        };
    }, [animalId]);
    const entry = hearts?.animals[animalId.toLowerCase()] ?? null;
    if (!hearts || !entry) return null;
    return (
        <div data-testid="ark-focus-lives">
            <ArkLivesRow
                entry={entry}
                words={arkHeartsWords(bundle?.hearts, hearts.rules ?? null)}
                locale={locale}
                cost={hearts.healCost}
                onRestored={(captureId, next) => {
                    heartsRead = null;
                    setHearts((current) => (current ? arkWithHearts(current, captureId, next) : current));
                }}
            />
        </div>
    );
}

// -- What its card earned, and Practise its Power -------------------------------------------------------------------------------

/** "+2 from the Ark · Earned by its animal on the Ark: +1 Speed · +1 Size" (STATS-GROW), only where its card earned something. */
export function FocusGainsRow({life, bundle, locale}: {life: ArkLife | null; bundle: ArkWords | null; locale: string}) {
    const gains = decodeArkStatGains(life?.stat_gains);
    if (!gains || gains.total <= 0) return null;
    const grew = arkGrewWords(bundle?.grew);
    const capital = (value: string) => (value ? value.charAt(0).toLocaleUpperCase(locale) + value.slice(1) : value);
    const stats = ARK_STAT_GAIN_STATS.filter((stat) => gains[stat] > 0).map((stat) => `+${gains[stat].toLocaleString(locale)} ${capital(grew.stats[stat])}`).join(" \u00b7 ");
    return (
        <div className="flex items-start gap-3" data-testid="ark-focus-gains">
            <span className="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center" style={{color: FOCUS_NEON}} aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></svg>
            </span>
            <p className="min-w-0">
                <span className="block text-[15px] font-extrabold leading-5" style={{color: FOCUS_NEON}}>{arkGrewTotal(gains.total, grew, locale)}</span>
                <span className="block text-[13px] leading-[18px] text-white/65">{`${grew.note}: ${stats}`}</span>
            </p>
        </div>
    );
}

/**
 * Practise its Power (the web card's own `ArkCardPractise`): its owner's, while the server's `step_skill` is on. "Practise it" goes to its chat
 * (the panel's own way there, or its Talk page).
 */
export function FocusPractise({name, stepSkill, slug, bundle, onOpen}: {name: string; stepSkill: ArkStepSkill | null; slug: string | null; bundle: ArkWords | null; onOpen: (() => void) | null}) {
    if (!stepSkill) return null;
    return <ArkCardPractise name={name} stepSkill={stepSkill} words={bundle?.life?.practise} href={slug ? `/talk/${slug}` : null} link={Link} onOpen={onOpen} />;
}

// -- Its brood ----------------------------------------------------------------------------------------------------------------

/**
 * Its clutch or litter as a parent: the any-animal read's broods, in the card's own words. IOS-PANEL: a live one says its stage and the time to the
 * next ("Pregnant · due in about 3 hours", "Eggs in the nest: 4" over "Hatching in about 2 days"); one that ended, what became of the others.
 * `arkDay`: the Ark day now (`arkAroundDayNow`), so "laying in about 3 hours" counts down between reads.
 */
export function FocusBroodSection({broods, arkDay, bundle, locale, words}: {broods: ArkAroundBrood[]; arkDay: number | null; bundle: ArkWords | null; locale: string; words: MatchWords}) {
    if (broods.length === 0) return null;
    const article = (name: string): string => {
        if (!bundle?.replay) return name;
        const an = /^[aeiou]/i.test(name) && !/^(uni|eu|one|use|usu|ura)/i.test(name);
        return (an ? bundle.replay.an : bundle.replay.a).replace("{animal}", name);
    };
    return (
        <FocusSection title={words.focusBroodTitle} testId="ark-focus-brood">
            <div className="flex flex-col gap-2.5">
                {broods.map((brood) => {
                    const line = arkBroodPanelLine(brood, {arkDay, broodWords: bundle?.broods, words, locale, article});
                    return (
                        <FocusRow key={brood.id} icon={brood.stage === "egg" ? "egg" : "family"} text={line.head} detail={line.notes.length ? line.notes.join(" \u00b7 ") : null} tint={brood.outcome === null ? "#F3A6C8" : "rgba(255,255,255,0.65)"} />
                    );
                })}
            </div>
        </FocusSection>
    );
}

// -- Care from visitors -------------------------------------------------------------------------------------------------------

/** What visitors gave it and, for someone else's animal, the care the reader could give: the card's own block (`ark-card-care`). */
export function FocusCare({animalId, bundle, locale}: {animalId: string; bundle: ArkWords | null; locale: string}) {
    if (!UUID.test(animalId)) return null;
    return <ArkCardCare animalId={animalId} words={bundle?.care} locale={locale} />;
}

// -- How it came aboard -------------------------------------------------------------------------------------------------------

const photos = new Map<string, Promise<ArkCapturePhoto | null>>();

function usePhoto(animalId: string, enabled: boolean): ArkCapturePhoto | null {
    const [state, setState] = useState<{id: string; photo: ArkCapturePhoto | null} | null>(null);
    useEffect(() => {
        if (!enabled || !UUID.test(animalId)) return undefined;
        let read = photos.get(animalId);
        if (!read) {
            read = fetch(`/api/ark/photo/${encodeURIComponent(animalId)}`)
                .then((response) => (response.ok ? response.json() as Promise<{photo?: unknown}> : {photo: null}))
                .then((body) => decodeArkCapturePhoto(body.photo ? {...(body.photo as object), animal_id: animalId} : null, animalId), () => null);
            photos.set(animalId, read);
        }
        let live = true;
        void read.then((photo) => {
            if (live) setState({id: animalId, photo});
        });
        return () => {
            live = false;
        };
    }, [animalId, enabled]);
    return state?.id === animalId ? state.photo : null;
}

function named(founder: ArkFounder | null | undefined, label: string | null | undefined, former: string | undefined): string {
    if (founder) return founder.display_name || `@${founder.handle}`;
    return label ? arkBringerLabel(label, former) : "";
}

/**
 * Who brought it, or whom it was born to; the photo that brought it (an ancestor's on one born aboard, always said so); its founder's own story
 * when they shared it; its generation, its line and its family (the public life story, the same for everyone).
 */
export function FocusOriginSection({animalId, species, life, bundle, locale, words, broods = [], arkDay = null}: {
    animalId: string;
    species: string;
    life: ArkLife | null;
    bundle: ArkWords | null;
    locale: string;
    words: MatchWords;
    /** IOS-PANEL: its live broods: eggs and chicks are not animals yet (the lineage counts only those that are), so "Its family" says them too, never "None yet" beside a clutch. */
    broods?: ArkAroundBrood[];
    arkDay?: number | null;
}) {
    const born = life?.origin.kind === "born";
    const photo = arkPhotoShownOn(usePhoto(animalId, Boolean(life)), born);
    if (!life) return null;
    const former = bundle?.formerVoyager;
    const origin = life.origin;
    const how = origin.kind === "born" ? (origin.from_egg ? words.focusHatchedAboard : words.focusBornAboard) : origin.source === "capture" ? words.focusCameWithCapture : words.focusCameAfterTrial;
    let by: string | null = null;
    if (origin.kind === "born") {
        const names = Array.from(new Set(origin.born_to.map((label, index) => named(life.founders.born_to[index], label, former)).filter(Boolean)));
        if (names.length) {
            let list: string;
            try {
                list = new Intl.ListFormat(locale, {style: "long", type: "conjunction"}).format(names);
            } catch {
                list = names.join(", ");
            }
            by = arkAroundSay(words.focusBornTo, {who: list});
        }
    } else {
        const who = named(life.founders.brought_by, origin.brought_by, former);
        by = who ? arkAroundSay(words.focusBroughtBy, {who}) : null;
    }
    const ancestor = born && life.generation >= 2 ? named(life.founders.ancestor, life.ancestor_brought_by, former) : "";
    // "Eggs in the nest: 4 · 2 young · 2 alive now": its live broods first (eggs, chicks, a pregnancy), then the young that are animals already.
    // Nothing when there is no lineage read and no brood; "None yet" only when there is truly nothing.
    const lineageWords = bundle?.life ?? null;
    const lineage = life.lineage && lineageWords ? life.lineage : null;
    const familyParts = arkBroodFamilyParts(broods, {arkDay, broodWords: bundle?.broods, words, locale});
    if (lineage && lineageWords && arkLineageHasAny(lineage)) familyParts.push(arkLineageLine(lineage, lineageWords, locale));
    const family = familyParts.length > 0 ? familyParts.join(" \u00b7 ") : lineage && lineageWords ? arkLineageLine(lineage, lineageWords, locale) : null;
    return (
        <FocusSection title={words.focusOriginTitle} testId="ark-focus-origin">
            <div className="flex flex-col gap-3">
                <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                        <FocusRow icon={born ? "sparkle" : "boat"} text={how} detail={by} tint={FOCUS_NEON} />
                        {life.generation > 0 ? <FocusRow icon="branch" text={arkAroundSay(words.focusGeneration, {n: life.generation.toLocaleString(locale)})} /> : null}
                        {ancestor ? <FocusRow icon="uturn" text={arkAroundSay(words.focusLine, {who: ancestor})} /> : null}
                    </div>
                    {photo && bundle ? (
                        <div className="shrink-0" data-testid="ark-focus-photo">
                            <Suspense fallback={null}>
                                <ArkCardPhoto part="thumb" photo={photo} species={species} words={bundle} />
                            </Suspense>
                        </div>
                    ) : null}
                </div>
                {!born && life.founder_story ? <ArkFounderStoryBlock story={life.founder_story} founder={life.founders.brought_by} title={words.focusHowAboard} clamp={false} /> : null}
                {family ? <FocusRow icon="family" text={words.focusFamilyTitle} detail={family} tint="#F3A6C8" /> : null}
            </div>
        </FocusSection>
    );
}

// -- Overheard ----------------------------------------------------------------------------------------------------------------

/** Conversations overheard where it lives (behind `ark_animal_dialogues`): the card's own strip and player. */
export function FocusOverheard({animalId, locale}: {animalId: string; locale: string}) {
    if (!UUID.test(animalId)) return null;
    return (
        <div data-testid="ark-focus-overheard">
            <ArkOverheardSlot animalId={animalId} locale={locale} />
        </div>
    );
}
