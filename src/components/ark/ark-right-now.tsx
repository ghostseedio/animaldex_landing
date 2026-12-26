"use client";

/**
 * "Right now" at the top of the Ark pill's sheet (the owner, 2026-12-19, as iOS's ArkRightNowSection: a tap on the pill should say
 * how the animal is, not only how old it is and where it lives). It holds what the chat already reads for its needs strip, so
 * there is no new call for the bars:
 *
 *   where   the habitat ("The grassland": `ark_talk_open_v1`'s public header, which answers with the switch off) and the place
 *           the card already knows ("Wild" or "Zoo", S7)
 *   needs   hunger, fear and energy as three pips with the server's word and an icon (`voyage_animal_needs_v1`, the same read
 *           as the strip); trust in words only, once the person has given it a warning (the server sends no trust row until then)
 *
 * SURVIVAL-ODDS (owner 2026-12-19; iOS ArkRightNowSection): for the reader's own animal, the server's "Chance of surviving the next Ark day" card with
 * "Do a Trial" sits above the needs (the one place numbers are said: the server's own words, `ark-survival-card.tsx`).
 *
 * Never numbers. Pips are a shape, the word says which way it reads and the icon is its own shape per need, so colour is never the
 * only signal. Draws nothing until it has something true to say. The needs are last known (greyed, with the strip's own note)
 * while the read is offline.
 */

import {Suspense, lazy, useEffect, useState} from "react";
import ArkChanceLoading from "@/components/ark/ark-chance-loading";
import {NeedsRows} from "@/components/companions/bond-needs";
import type {ArkAroundMentionRequest} from "@/components/ark/ark-around-panel";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkNeedsCard} from "@/lib/ark-cards/types";
import {decodeArkTalkOpen} from "@/lib/ark-talk";

/** Its life, who lives around it and its day (AROUND-ME): fetched only when the sheet shows an animal that is aboard, so /ark's first load never carries it. */
const ArkAroundPanelLazy = lazy(() => import("@/components/ark/ark-around-panel").then((module) => ({default: module.ArkAroundPanel})));

/** SURVIVAL-ODDS: its chance of surviving the next Ark day and "Do a Trial", above its needs (its own chunk, with the read it shares with the radar). */
const ArkRightNowInjuriesLazy = lazy(() => import("@/components/ark/ark-injuries").then((module) => ({default: module.ArkRightNowInjuries})));
const ArkSurvivalSectionLazy = lazy(() => import("@/components/ark/ark-survival-card").then((module) => ({default: module.ArkSurvivalSection})));

/** The habitat as the Ark's public header words it, kept for ten minutes: it does not change by the minute. */
const KEEP_MS = 10 * 60_000;
const RETRY_MS = 60_000;
const zones = new Map<string, {label: string | null; at: number}>();
const inFlight = new Map<string, Promise<string | null>>();

async function readZone(animalId: string, locale: string): Promise<string | null> {
    const kept = zones.get(animalId);
    if (kept && Date.now() - kept.at < KEEP_MS) return kept.label;
    const pending = inFlight.get(animalId);
    if (pending) return pending;
    const call = (async () => {
        try {
            const response = await fetch(`/api/ark/talk/open?animal=${encodeURIComponent(animalId)}&locale=${encodeURIComponent(locale)}`, {credentials: "same-origin", cache: "no-store"});
            if (!response.ok) throw new Error("unavailable");
            const body = await response.json() as {open?: unknown};
            const label = decodeArkTalkOpen(body.open)?.zoneLabel ?? null;
            zones.set(animalId, {label, at: Date.now()});
            return label;
        } catch {
            // Nothing is drawn for a failure; the next open after a minute asks again.
            zones.set(animalId, {label: kept?.label ?? null, at: Date.now() - KEEP_MS + RETRY_MS});
            return kept?.label ?? null;
        } finally {
            inFlight.delete(animalId);
        }
    })();
    inFlight.set(animalId, call);
    return call;
}

/** The animal's habitat label ("The woodland"), or null while unknown or where the Ark's talk read is off. */
export function useArkZoneLabel(animalId: string | null | undefined, locale: string): string | null {
    const [label, setLabel] = useState<string | null>(() => (animalId ? zones.get(animalId)?.label ?? null : null));
    useEffect(() => {
        if (!animalId) {
            setLabel(null);
            return undefined;
        }
        let cancelled = false;
        void readZone(animalId, locale).then((value) => {
            if (!cancelled) setLabel(value);
        });
        return () => {
            cancelled = true;
        };
    }, [animalId, locale]);
    return label;
}

/** What the server says the animal is doing now (`ark-animal-now`: asleep, dormant, resting, hunting or awake, in the reader's language), kept 45 s. */
const NOW_KEEP_MS = 45_000;
const activities = new Map<string, {value: {activity: string; word: string} | null; at: number}>();

export function useArkActivityNow(captureId: string | null | undefined, locale: string): {activity: string; word: string} | null {
    const key = captureId ? `${captureId.toLowerCase()}|${locale}` : null;
    const [value, setValue] = useState<{activity: string; word: string} | null>(() => (key ? activities.get(key)?.value ?? null : null));
    useEffect(() => {
        if (!key || !captureId) {
            setValue(null);
            return undefined;
        }
        const kept = activities.get(key);
        if (kept && Date.now() - kept.at < NOW_KEEP_MS) {
            setValue(kept.value);
            return undefined;
        }
        let cancelled = false;
        void fetch(`/api/ark/animal-now?capture=${encodeURIComponent(captureId)}&locale=${encodeURIComponent(locale)}`, {credentials: "same-origin", cache: "no-store"})
            .then((response) => (response.ok ? response.json() as Promise<{ok?: boolean; activity?: string; word?: string}> : null))
            .then((body) => {
                const found = body?.ok && body.word ? {activity: body.activity ?? "", word: body.word} : null;
                activities.set(key, {value: found, at: Date.now()});
                if (!cancelled) setValue(found);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [key, captureId, locale]);
    return value;
}

/** A shape for it beside the word (colour is never the only signal); the place pin when only the place is known. */
function ActivityIcon({activity}: {activity: string | null}) {
    const common = {viewBox: "0 0 24 24", width: 16, height: 16, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: "false" as const};
    if (activity === "asleep" || activity === "dormant") return <svg {...common}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>;
    if (activity === "resting") return <svg {...common}><path d="M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" /></svg>;
    if (activity === "hunting") return <svg {...common}><circle cx="6.5" cy="10" r="1.6" /><circle cx="11" cy="6.5" r="1.6" /><circle cx="16" cy="7.5" r="1.6" /><circle cx="19" cy="12" r="1.6" /><path d="M8.5 19c0-3 2-5.2 4.2-5.2s4.2 2.2 4.2 5.2c0 1.2-1 1.8-2.1 1.5-1-.3-1.5-.4-2.1-.4s-1.1.1-2.1.4c-1.1.3-2.1-.3-2.1-1.5Z" /></svg>;
    if (activity === "awake") return <svg {...common}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>;
    return <PinIcon />;
}

function PinIcon() {
    return (
        <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.4" />
        </svg>
    );
}

export default function ArkRightNow({title, placeText, activity = null, card, stale, words = ARK_CARD_WORDS_EN, locale, captureId = null, centreName = "", centreArt = null, chance = false, onAroundMention, onSurvivalTaken}: {
    /** "Right now". */
    title: string;
    /** "The grassland · Wild": the habitat, then the place the card knows; null while neither is known. */
    placeText: string | null;
    /** What it is doing now, when the server knows ("Resting"): the first words of the line, with its own icon. */
    activity?: {activity: string; word: string} | null;
    /** The needs read; null where there is none (the switch is off, or it has nothing for this animal). */
    card: ArkNeedsCard | null;
    stale: boolean;
    words?: ArkCardWords;
    locale: string;
    /**
     * AROUND-ME (iOS: the drawer's Right now section draws its life in real days, who lives around it and its day under the needs):
     * the reader's own card whose animal is aboard. Absent: the section is as it was. The three draw nothing until the server has
     * something true to say.
     */
    captureId?: string | null;
    /** The animal's name and icon art, for the radar's centre. */
    centreName?: string;
    centreArt?: string | null;
    /** It lives where it can be hunted: its chance of reaching old age has its title and a bar until the Ark's answer is in. */
    chance?: boolean;
    /** A radar dot's "Make friends" / "Run away": the chat puts the @mention in its message bar. Absent: no buttons. */
    onAroundMention?: (request: ArkAroundMentionRequest) => void;
    /** SURVIVAL-ODDS: the chat took "Do a Trial" (the sheet that holds this steps aside, so the chat shows it was sent). */
    onSurvivalTaken?: () => void;
}) {
    const rows = card && card.items.length > 0 ? card : null;
    const line = [activity?.word, placeText].filter((part): part is string => Boolean(part)).join(" \u00b7 ") || null;
    const around = captureId ? (
        <div className="mt-5" data-testid="ark-right-now-around">
            <Suspense fallback={null}>
                <ArkAroundPanelLazy captureId={captureId} centreName={centreName} centreArt={centreArt} onMention={onAroundMention} />
            </Suspense>
        </div>
    ) : null;
    const survival = captureId ? (
        <div className="mt-3" data-testid="ark-right-now-survival">
            <Suspense fallback={chance ? <ArkChanceLoading /> : null}>
                <ArkSurvivalSectionLazy captureId={captureId} locale={locale} onTaken={onSurvivalTaken} waits={chance} />
            </Suspense>
        </div>
    ) : null;
    // INJURIES (iOS order: the place line, the survival card, then its open injuries, then the needs): a chip and its line for each.
    const injuries = captureId ? (
        <div className="mt-3 empty:hidden" data-testid="ark-right-now-injuries">
            <Suspense fallback={null}>
                <ArkRightNowInjuriesLazy captureId={captureId} locale={locale} />
            </Suspense>
        </div>
    ) : null;
    if (!line && !rows) {
        return (
            <>
                {survival}
                {injuries}
                {around}
            </>
        );
    }
    return (
        <>
            <section aria-label={title} className="mt-4" data-testid="ark-right-now">
                <h3 className="font-display text-[15px] font-extrabold leading-5 text-white">{title}</h3>
                {line ? (
                    <p className="mt-2.5 flex items-start gap-3 text-[15px] font-semibold leading-5 text-white" data-testid="ark-right-now-place" data-activity={activity?.activity ?? undefined}>
                        <span className="grid h-6 w-6 shrink-0 place-items-center text-white/60"><ActivityIcon activity={activity?.activity ?? null} /></span>
                        <span>{line}</span>
                    </p>
                ) : null}
                {survival}
                {injuries}
                {rows ? (
                    <div className={`mt-3 ${stale ? "opacity-60" : ""}`} data-testid="ark-right-now-needs">
                        <NeedsRows card={rows} locale={locale} now={Date.now()} edge="px-0" />
                        {stale ? <p className="mt-1.5 text-[12px] leading-4 text-white/55" role="status">{words.needs.offline}</p> : null}
                    </div>
                ) : null}
            </section>
            {around}
        </>
    );
}
