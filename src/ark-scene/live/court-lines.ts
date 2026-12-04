/**
 * COURTSHIP and CONTESTS in the live log (lane STRUGGLE, coordinator 70 2026-12-03; AnimalDex `courtship_choice`,
 * `_shared/ark-ecology/courtship-choice.ts`, read by migration 20270111140000): the record's rows.
 *
 * - `courting` (animal: the male, other: the female; `court {until, accepted, attempt, rebond}`): a courtship window
 *   opens. The engine has already decided whether she accepts him at its end (`accepted`); the mating follows on its own
 *   `mated` row. Said "A Red Deer is courting" (a pair bred before: "is courting its mate again").
 * - `contest` (animal: the winner; `contest {rivals, system}`, system contest | rut | lek | harem): the males' contest
 *   that set her order, the winner first. Said "A Red Deer won a rut contest".
 *
 * Both are acted in the live world (`live-courts.ts`) from the record's time: the male's display to her, then her
 * acceptance or her walk away; the rivals' clash, then the loser leaving. Never an outcome the row does not carry.
 * Read here from the server's rows as they come (as `escape-lines.ts`): never in the Ark page's static JavaScript.
 */

import {arkWithArticle, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";
import {arkActStart} from "@/lib/ark-act-hold";

export type ContestSystem = "contest" | "rut" | "lek" | "harem";

const ENGLISH = {
    // (The seen lines' own word, translated in all 45 languages: "A Red Deer is courting".)
    courting: "{aAnimal} is courting",
    courtingAgain: "{aAnimal} is courting its mate again",
    contestWon: "{aAnimal} won a contest with a rival",
    contestRut: "{aAnimal} won a rut contest",
    contestLek: "{aAnimal} won the lek",
    contestHarem: "{aAnimal} won a fight over a harem",
    contestRivals: "{line} against {n} rivals"
} as const;

type Animal = {id?: unknown; name?: unknown; species_profile_id?: unknown; model_slug?: unknown; zone?: unknown};
type Row = {id?: unknown; kind?: unknown; at?: unknown; animal?: Animal | null; other?: Animal | null; court?: unknown; contest?: unknown; payload?: {court?: unknown; contest?: unknown} | null};

const ID = /^[0-9a-f-]{8,64}$/i;
const rowsOf = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : []);
const named = (a: Animal | null | undefined) => (a && typeof a.name === "string" && a.name ? a.name.slice(0, 120) : "");
const idOf = (a: Animal | null | undefined) => (a && typeof a.id === "string" && ID.test(a.id) ? a.id : null);
const speciesOf = (a: Animal) => (typeof a.species_profile_id === "string" && a.species_profile_id ? a.species_profile_id : `slug:${String(a.model_slug ?? "")}`);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export type CourtRecord = {key: string; male: string; female: string; t0: number; accepted: boolean; attempt: number; rebond: boolean; until: number | null};
export type ContestRecord = {key: string; winner: string; rivals: string[]; system: ContestSystem; t0: number};

function court(row: Row): {accepted: boolean; attempt: number; rebond: boolean; until: number | null} | null {
    const c = obj(row.court) ?? obj(row.payload?.court);
    if (!c || typeof c.accepted !== "boolean") return null;
    return {accepted: c.accepted, attempt: typeof c.attempt === "number" && c.attempt >= 1 ? Math.floor(c.attempt) : 1, rebond: c.rebond === true, until: typeof c.until === "number" && Number.isFinite(c.until) ? c.until : null};
}

function contest(row: Row): {rivals: string[]; system: ContestSystem} | null {
    const c = obj(row.contest) ?? obj(row.payload?.contest);
    if (!c) return null;
    const rivals = Array.isArray(c.rivals) ? c.rivals.filter((r): r is string => typeof r === "string" && ID.test(r)).slice(0, 8) : [];
    const system = c.system === "rut" || c.system === "lek" || c.system === "harem" || c.system === "contest" ? c.system : null;
    return rivals.length && system ? {rivals, system} : null;
}

/** The rows' courtships for the scene to act (a male and a female, the window's outcome as the record has it). */
export function courtActs(raw: unknown, from: number): CourtRecord[] {
    const out: CourtRecord[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "courting") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const male = idOf(row.animal);
        const female = idOf(row.other);
        const c = court(row);
        if (!male || !female || !c || !Number.isFinite(at) || at < from) continue;
        out.push({key: `courting:${String(row.id)}`, male, female, t0: arkActStart(at / 1000, null, `courting:${String(row.id)}`), ...c});
    }
    return out;
}

/** The rows' contests for the scene to act (the winner and his rivals). */
export function contestActs(raw: unknown, from: number): ContestRecord[] {
    const out: ContestRecord[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "contest") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const winner = idOf(row.animal);
        const c = contest(row);
        if (!winner || !c || !Number.isFinite(at) || at < from) continue;
        out.push({key: `contest:${String(row.id)}`, winner, rivals: c.rivals.filter((r) => r !== winner), system: c.system, t0: arkActStart(at / 1000)});
    }
    return out.filter((c) => c.rivals.length > 0);
}

/** Every `courting` row's time (world s), acted or not, of any age: the record says courtships are flowing. */
export function courtTimes(raw: unknown): number[] {
    const out: number[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "courting") continue;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        if (Number.isFinite(at)) out.push(at / 1000);
    }
    return out;
}

/** The rows' courtships and contests as log items, oldest first. `from` (ms): none older; `said`: ids already said. */
export function courtItems(raw: unknown, from: number, said: (key: string) => boolean): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || (row.kind !== "courting" && row.kind !== "contest")) continue;
        const id = `event:${String(row.id)}`;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const name = named(row.animal);
        if (!name || !Number.isFinite(at) || at < from || said(id)) continue;
        const animal = row.animal!;
        const zone = typeof animal.zone === "string" ? (animal.zone as ArkLiveItem["focus"]["zone"]) : null;
        const focus = {animalId: idOf(animal), speciesId: speciesOf(animal), zone};
        if (row.kind === "courting") {
            const c = court(row);
            if (!c || !idOf(row.other)) continue;
            // (Its own line, never folded.)
            items.push({id, kind: "courting", say: "courting", source: "server", key: `courting:${String(row.id)}`, animal: name, other: named(row.other) || null, count: 1, eggs: null, ...(c.rebond ? {court: {again: true}} : {}), focus});
        } else {
            const c = contest(row);
            if (!c) continue;
            items.push({id, kind: "contest", say: "contest", source: "server", key: `contest:${String(row.id)}`, animal: name, other: null, count: 1, eggs: null, court: {system: c.system, rivals: c.rivals.length}, focus});
        }
    }
    return items;
}

/** A courtship's or a contest's line words, or null for any other line. */
export function courtText(line: Pick<ArkLiveItem, "animal"> & Partial<Pick<ArkLiveItem, "say" | "court">>, words: ArkLiveText, locale = "en"): string | null {
    if (line.say !== "courting" && line.say !== "contest") return null;
    const live = {...ENGLISH, ...((words.live ?? {}) as Partial<Record<keyof typeof ENGLISH, string>>)};
    const aAnimal = arkWithArticle(line.animal, words);
    let text: string;
    if (line.say === "courting") text = fillArkWords(line.court?.again ? live.courtingAgain : live.courting, {aAnimal});
    else {
        const system = line.court?.system;
        text = fillArkWords(system === "rut" ? live.contestRut : system === "lek" ? live.contestLek : system === "harem" ? live.contestHarem : live.contestWon, {aAnimal});
        const n = line.court?.rivals ?? 1;
        if (n > 1) text = fillArkWords(live.contestRivals, {line: text, n: n.toLocaleString(locale)});
    }
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}
