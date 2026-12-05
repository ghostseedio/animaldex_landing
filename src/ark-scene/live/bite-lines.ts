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

const ENGLISH = {bloodMeal: "{aAnimal} bit {aOther}"} as const;

type Animal = {id?: unknown; name?: unknown; species_profile_id?: unknown; model_slug?: unknown; zone?: unknown};
type Row = {id?: unknown; kind?: unknown; at?: unknown; t?: unknown; hostSpecies?: unknown; animal?: Animal | null; other?: Animal | null; payload?: {t?: unknown; hostSpecies?: unknown} | null};

const ID = /^[0-9a-f-]{8,64}$/i;
const rowsOf = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : []);
const named = (a: Animal | null | undefined) => (a && typeof a.name === "string" && a.name ? a.name.slice(0, 120) : "");
const idOf = (a: Animal | null | undefined) => (a && typeof a.id === "string" && ID.test(a.id) ? a.id : null);
const slugOf = (a: Animal | null | undefined) => (a && typeof a.model_slug === "string" && a.model_slug ? a.model_slug : null);
const speciesOf = (a: Animal) => (typeof a.species_profile_id === "string" && a.species_profile_id ? a.species_profile_id : `slug:${String(a.model_slug ?? "")}`);

/** A bite as the scene acts it: the mosquito and its host, and the act's start on the shared clock (epoch s). */
export type BiteRecord = {key: string; mosquito: string; host: string; mosquitoSlug: string | null; hostSlug: string | null; t0: number};

/** The bite's own moment (epoch s): the row's `t`, else its payload's (an older read), else null. */
export function biteMoment(row: Row): number | null {
    const t = typeof row.t === "number" ? row.t : typeof row.payload?.t === "number" ? row.payload.t : NaN;
    return Number.isFinite(t) ? t : null;
}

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
        out.push({key, mosquito, host, mosquitoSlug: slugOf(row.animal), hostSlug: slugOf(row.other), t0: arkActStart(at / 1000, biteMoment(row), key)});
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
