/**
 * MATE-FINDING in the live log (AnimalDex decision 432, docs/ark/mate-finding.md): the record's `mate_found` rows, a wild
 * animal that travelled to a far partner ("A Geometer Moth travelled 220 m to find a mate"), and the trips the scene acts
 * out (`live-journeys.ts`). The engine decides the find and moves the home; this only says it and hands the trip on. No
 * person: the row carries none.
 *
 * WILD-SURVIVE-2 (AnimalDex decision 691): the engine's general `journey` rows ride the same path: a wild animal that
 * moved (hungry, to where its prey is; or fled, a flood, a fire, settling) as a trip, not a jump. Its `journey.seconds` is
 * the animal's own pace on the shared clock, and a trip that ended in a catch is drawn only to where it was met.
 *
 * Read here from the server's rows as they come, with their own words (as `release-lines.ts`): with the scene, never in
 * the Ark page's static JavaScript.
 */

import {arkWithArticle, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";

const ENGLISH = "{aAnimal} travelled {distance} m to find a mate";
const ENGLISH_FOOD = "{aAnimal} was hungry and moved {distance} m to where its food is";
const ENGLISH_HOME = "{aAnimal} moved {distance} m to a new home";

export type JourneyWay = "air" | "water" | "ground";
export type Journey = {
    key: string;
    id: string;
    from: {x: number; z: number};
    to: {x: number; z: number};
    distance: number;
    way: JourneyWay;
    t0: number;
    /** A `journey` row's (WILD-SURVIVE-2): "food" when it was hungry, else "move"; none: a mate's trip (as before). */
    purpose?: "food" | "move";
    /** The engine's own seconds for the trip (distance over the animal's pace); none: the scene's paces (a mate's trip). */
    seconds?: number;
    /** A trip that ended in a catch: how far along (0..1) it was met, where the drawing stops (the catch row draws the rest). */
    endShare?: number;
};

type Animal = {id?: unknown; name?: unknown; species_profile_id?: unknown; model_slug?: unknown; zone?: unknown};
type Row = {id?: unknown; kind?: unknown; at?: unknown; animal?: Animal | null; journey?: unknown};

const rowsOf = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : []);
const point = (p: unknown): {x: number; z: number} | null => {
    const o = p && typeof p === "object" ? (p as Record<string, unknown>) : null;
    return o && typeof o.x === "number" && typeof o.z === "number" && Number.isFinite(o.x) && Number.isFinite(o.z) ? {x: o.x, z: o.z} : null;
};

/** A trip's metres as said: to the nearest 10 m (5 m under 50). Pure. */
export function journeyMetres(distance: number): number {
    return distance < 50 ? Math.max(5, Math.round(distance / 5) * 5) : Math.round(distance / 10) * 10;
}

/**
 * The rows' trips: `mate_found` and `journey` (WILD-SURVIVE-2) with a usable `journey` (from and to in metres), at or after
 * `from` (ms). Pure.
 */
export function journeysOf(raw: unknown, from = -Infinity): Journey[] {
    const out: Journey[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || (row.kind !== "mate_found" && row.kind !== "journey")) continue;
        const j = row.journey && typeof row.journey === "object" ? (row.journey as Record<string, unknown>) : null;
        const a = point(j?.from), b = point(j?.to);
        const id = typeof row.animal?.id === "string" ? row.animal.id : null;
        const t0 = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        if (!j || !a || !b || !id || !Number.isFinite(t0) || t0 < from) continue;
        const way: JourneyWay = j.way === "air" || j.way === "water" ? j.way : "ground";
        const distance = typeof j.distance === "number" && j.distance > 0 ? j.distance : Math.hypot(b.x - a.x, b.z - a.z);
        if (row.kind === "mate_found") {
            out.push({key: `mate_found:${String(row.id)}`, id, from: a, to: b, distance, way, t0: t0 / 1000});
            continue;
        }
        // (A `journey` row: the engine's seconds at the animal's pace, or its distance over its pace; none of either, no trip.)
        const pace = typeof j.pace === "number" && j.pace > 0 ? j.pace : NaN;
        const seconds = typeof j.seconds === "number" && j.seconds > 0 ? j.seconds : distance / pace;
        if (!(distance > 0) || !Number.isFinite(seconds) || seconds <= 0) continue;
        // (Caught on the way: drawn to the share where it was met. Safe, escaped or wounded: all the way.)
        const risk = j.risk && typeof j.risk === "object" ? (j.risk as Record<string, unknown>) : null;
        const at = risk?.outcome === "caught" && risk.at && typeof risk.at === "object" ? (risk.at as Record<string, unknown>) : null;
        const share = typeof at?.share === "number" && Number.isFinite(at.share) ? Math.min(Math.max(at.share, 0), 1) : null;
        out.push({key: `journey:${String(row.id)}`, id, from: a, to: b, distance, way, t0: t0 / 1000, purpose: j.reason === "hungry" ? "food" : "move", seconds, ...(share === null ? {} : {endShare: share})});
    }
    return out;
}

/** The rows' finds as log items, oldest first. `from` (ms): none older; `said`: ids already said. */
export function mateItems(raw: unknown, from: number, said: (key: string) => boolean): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "mate_found") continue;
        const id = `event:${String(row.id)}`;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const animal = row.animal;
        const name = animal && typeof animal.name === "string" && animal.name ? animal.name.slice(0, 120) : "";
        const j = row.journey && typeof row.journey === "object" ? (row.journey as Record<string, unknown>) : null;
        const distance = typeof j?.distance === "number" && j.distance > 0 ? j.distance : NaN;
        if (!animal || !name || !Number.isFinite(at) || at < from || !Number.isFinite(distance) || said(id)) continue;
        const species = typeof animal.species_profile_id === "string" && animal.species_profile_id ? animal.species_profile_id : `slug:${String(animal.model_slug ?? "")}`;
        const zone = typeof animal.zone === "string" ? (animal.zone as ArkLiveItem["focus"]["zone"]) : null;
        // (Its queue place and dot are an arrival's: it has come to its partner. `count` carries the metres as said.)
        items.push({id, kind: "arrival", say: "mate_found", source: "server", key: `mate_found:${String(row.id)}`, animal: name, other: null, count: journeyMetres(distance), eggs: null, focus: {animalId: typeof animal.id === "string" ? animal.id : null, speciesId: species, zone}});
    }
    return items;
}

/** A find's line words, or null for any other line. */
export function mateText(line: Pick<ArkLiveItem, "animal" | "count"> & Partial<Pick<ArkLiveItem, "say">>, words: ArkLiveText): string | null {
    if (line.say !== "mate_found") return null;
    const text = fillArkWords(words.live.mateFound ?? ENGLISH, {aAnimal: arkWithArticle(line.animal, words), distance: String(line.count)});
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}

/**
 * The rows' `journey` moves as log items, oldest first (WILD-SURVIVE-2, decision 691): hungry, "was hungry and moved 180 m
 * to where its food is"; any other reason, "moved 180 m to a new home". `from` (ms): none older; `said`: ids already said.
 */
export function journeyItems(raw: unknown, from: number, said: (key: string) => boolean): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object" || row.kind !== "journey") continue;
        const id = `event:${String(row.id)}`;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const animal = row.animal;
        const name = animal && typeof animal.name === "string" && animal.name ? animal.name.slice(0, 120) : "";
        const j = row.journey && typeof row.journey === "object" ? (row.journey as Record<string, unknown>) : null;
        const distance = typeof j?.distance === "number" && j.distance > 0 ? j.distance : NaN;
        if (!animal || !name || !Number.isFinite(at) || at < from || !Number.isFinite(distance) || said(id)) continue;
        const species = typeof animal.species_profile_id === "string" && animal.species_profile_id ? animal.species_profile_id : `slug:${String(animal.model_slug ?? "")}`;
        const zone = typeof animal.zone === "string" ? (animal.zone as ArkLiveItem["focus"]["zone"]) : null;
        items.push({id, kind: "arrival", say: j?.reason === "hungry" ? "food_journey" : "home_journey", source: "server", key: `journey:${String(row.id)}`, animal: name, other: null, count: journeyMetres(distance), eggs: null, focus: {animalId: typeof animal.id === "string" ? animal.id : null, speciesId: species, zone}});
    }
    return items;
}

/** A move's line words, or null for any other line. */
export function journeyText(line: Pick<ArkLiveItem, "animal" | "count"> & Partial<Pick<ArkLiveItem, "say">>, words: ArkLiveText): string | null {
    if (line.say !== "food_journey" && line.say !== "home_journey") return null;
    const own = line.say === "food_journey" ? words.live.foodJourney ?? ENGLISH_FOOD : words.live.homeJourney ?? ENGLISH_HOME;
    const text = fillArkWords(own, {aAnimal: arkWithArticle(line.animal, words), distance: String(line.count)});
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}
