/**
 * BLOOD MEALS in the live log and the live world (the owner 12-05: mosquitoes "should be able to live amongst humans
 * and suck them also"; coordinator 70, mosquito brief item 4, the scene side). The engine (AnimalDex
 * `_shared/ark-ecology/blood-meals.ts`, switch `blood_meals`) writes one `blood_meal` row when a female mosquito bites
 * a host: `animal` the mosquito, `other` the host (both full records), `t` the bite's own keyed moment (epoch s, its
 * `encounterSeconds`) and `hostSpecies` (the host's species profile), as `voyage_events_since_v1` sends them (AnimalDex
 * migration 20270117170000). The host loses nothing: no line says it was hurt.
 *
 * Said "A Yellow Fever Mosquito bit a Human" (`ark.live.bloodMeal`, all 45 languages), and acted from the record's time
 * (`ark-act-hold.ts`: held until the row is out, then at the bite's own second in the minute, `arkActSpread`) by
 * `live-bites.ts`. Read here from the server's rows as they come (as `court-lines.ts`): never in the Ark page's static
 * JavaScript.
 */

import {arkWithArticle, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";
import {arkActStart} from "@/lib/ark-act-hold";
import type {ArkEventAnimal} from "@/lib/ark-life";

const ENGLISH = {bloodMeal: "{aAnimal} bit {aOther}"} as const;

type Animal = {id?: unknown; name?: unknown; species_profile_id?: unknown; model_slug?: unknown; zone?: unknown};
type Row = {id?: unknown; kind?: unknown; at?: unknown; t?: unknown; hostSpecies?: unknown; phase?: unknown; animal?: Animal | null; other?: Animal | null; payload?: {t?: unknown; hostSpecies?: unknown; phase?: unknown} | null};

const ID = /^[0-9a-f-]{8,64}$/i;
const rowsOf = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : []);
const named = (a: Animal | null | undefined) => (a && typeof a.name === "string" && a.name ? a.name.slice(0, 120) : "");
const idOf = (a: Animal | null | undefined) => (a && typeof a.id === "string" && ID.test(a.id) ? a.id : null);
const slugOf = (a: Animal | null | undefined) => (a && typeof a.model_slug === "string" && a.model_slug ? a.model_slug : null);
const speciesOf = (a: Animal) => (typeof a.species_profile_id === "string" && a.species_profile_id ? a.species_profile_id : `slug:${String(a.model_slug ?? "")}`);

/** A bite as the scene acts it: the mosquito and its host, and the act's start on the shared clock (epoch s). */
export type BiteRecord = {key: string; mosquito: string; host: string; mosquitoSlug: string | null; hostSlug: string | null; t0: number; /** The bite's own moment (epoch s, the row's `t`), when it says. */ moment?: number | null; /** A film of the record: she starts close to her host. */ near?: boolean};

/**
 * SWATTING (ANIMATIONS' `swatted` record, AnimalDex migration 20270117190000, switch `swatting`): a biting female killed
 * by her host's blow. `phase` "approach": as she came in (no `blood_meal` row for that bite; `moment` the bite's own
 * moment); "feeding": as she fed (the `blood_meal` row first, the same step and host; `moment` its bite moment plus
 * FEED_SECONDS, 30 s). A person swats with a hand; a mammal flicks its tail or twitches its skin, a bird snaps (on the
 * approach only). Said by the live log (ANIMATIONS' line); her body afterwards is `live-deaths.ts`'. `animal`: her record as sent.
 */
export type SwatRecord = BiteRecord & {phase: "approach" | "feeding"; animal: ArkEventAnimal | null};

/** The bite's own moment (epoch s): the row's `t`, else its payload's (an older read), else null. */
export function biteMoment(row: Row): number | null {
    const t = typeof row.t === "number" ? row.t : typeof row.payload?.t === "number" ? row.payload.t : NaN;
    return Number.isFinite(t) ? t : null;
}

const phaseOf = (row: Row): "approach" | "feeding" => ((row.phase ?? row.payload?.phase) === "feeding" ? "feeding" : "approach");
/** Her record as sent, when it is whole enough to stand her in (`ArkEventAnimal`'s own fields). */
function eventAnimal(a: Animal | null | undefined): ArkEventAnimal | null {
    if (!a || !idOf(a) || typeof a.model_slug !== "string" || !a.model_slug || typeof a.species_profile_id !== "string" || typeof a.zone !== "string") return null;
    return a as unknown as ArkEventAnimal;
}

/** The rows' swats for the scene to act (`from`, ms: none older). */
export function swatActs(raw: unknown, from: number): SwatRecord[] {
    const out: SwatRecord[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "swatted") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const mosquito = idOf(row.animal);
        const host = idOf(row.other);
        if (!mosquito || !host || mosquito === host || !Number.isFinite(at) || at < from) continue;
        const key = `swatted:${String(row.id)}`;
        const moment = biteMoment(row);
        out.push({key, mosquito, host, mosquitoSlug: slugOf(row.animal), hostSlug: slugOf(row.other), t0: arkActStart(at / 1000, moment, key), moment, phase: phaseOf(row), animal: eventAnimal(row.animal)});
    }
    return out;
}

/** Whether a host is a person (by its model): a hand's swat; any other host's blow is a flick or a snap. */
export const swatByHand = (slug: string | null | undefined) => Boolean(slug && (slug === "human" || /(^|-)(human|person)(-|$)/.test(slug)));

/** The rows' bites for the scene to act (`from`, ms: none older). */
export function biteActs(raw: unknown, from: number): BiteRecord[] {
    const out: BiteRecord[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "blood_meal") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const mosquito = idOf(row.animal);
        const host = idOf(row.other);
        if (!mosquito || !host || mosquito === host || !Number.isFinite(at) || at < from) continue;
        const key = `blood_meal:${String(row.id)}`;
        const moment = biteMoment(row);
        out.push({key, mosquito, host, mosquitoSlug: slugOf(row.animal), hostSlug: slugOf(row.other), t0: arkActStart(at / 1000, moment, key), moment});
    }
    return out;
}

/** The rows' bites as log items, oldest first. `from` (ms): none older; `said`: ids already said. */
export function biteItems(raw: unknown, from: number, said: (key: string) => boolean): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "blood_meal") continue;
        const id = `event:${String(row.id)}`;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const name = named(row.animal);
        const host = named(row.other);
        if (!name || !host || !Number.isFinite(at) || at < from || said(id)) continue;
        const animal = row.animal!;
        const zone = typeof animal.zone === "string" ? (animal.zone as ArkLiveItem["focus"]["zone"]) : null;
        // (Its own line, never folded: each bite names its host.)
        items.push({id, kind: "bite", say: "bloodMeal", source: "server", key: `blood_meal:${String(row.id)}`, animal: name, other: host, count: 1, eggs: null, focus: {animalId: idOf(animal), speciesId: speciesOf(animal), zone}});
    }
    return items;
}

/** A bite's line words ("A Yellow Fever Mosquito bit a Human"), or null for any other line. */
export function biteText(line: Pick<ArkLiveItem, "animal"> & Partial<Pick<ArkLiveItem, "say" | "other">>, words: ArkLiveText): string | null {
    if (line.say !== "bloodMeal") return null;
    const live = {...ENGLISH, ...((words.live ?? {}) as Partial<Record<keyof typeof ENGLISH, string>>)};
    const text = fillArkWords(live.bloodMeal, {aAnimal: arkWithArticle(line.animal, words), aOther: arkWithArticle(line.other ?? "", words)});
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}
