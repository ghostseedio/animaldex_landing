/**
 * POWERS IN THE ARK (coordinator 70, 12-05): a kind's AnimalDex Power, said when the animal acts out the behaviour it is
 * matched to (`power-behaviours.json`, built by `scripts/ark-power-behaviours.mts`, each match with its source in
 * `data/ark/power-behaviours.json`; kinds with no honest match have none and are never said).
 *
 * Server-first, the same for every viewer: a line comes only from the server's own rows (a saved signature move of the
 * matched recipe, a meal its hunter made, a courtship, a contest it won with the matched recipe, an escape), never from
 * what one browser happens to draw. The line: in English the kind's own "how it shows here" ("A Komodo Dragon shows
 * Apex Patience: waits motionless by the trail, then strikes"), in every other language "{aAnimal} shows its Power:
 * {power}" (`ark.live.powerShown`); the Power's name is the catalog's, English everywhere, as the card shows it.
 *
 * Steering (`powerMomentOf`): the steered animal's button or hunt that is its Power's behaviour says "Power moment".
 *
 * Loaded on its own (`import()` from the live controller and the steering panels), never in /ark's first JavaScript.
 */

import table from "@/ark-scene/power-behaviours.json";
import {huntActOf, LIVE_HUNT_ACTS} from "@/ark-scene/hunt-acts";
import {arkWithArticle, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";
import {fillArkWords} from "@/lib/ark-words";

export type ArkPowerTrigger = "hunt" | "court" | "contest" | "escape" | `recipe:${string}` | `defence:${string}`;
export type ArkKindPower = {name: string; on: readonly string[]; how: string};

const SPECIES = (table as unknown as {species: Record<string, [string, string, string]>}).species;
const cache = new Map<string, ArkKindPower | null>();

export const POWER_ENGLISH = {powerShown: "{aAnimal} shows its lesson: {power}", powerShownHow: "{aAnimal} shows {power}: {how}", powerMoment: "Lesson moment: {power}"};

/** A kind's Power and the behaviours matched to it, or null (no Power, or no honest match). */
export function arkKindPower(slug: string | null | undefined): ArkKindPower | null {
    if (!slug) return null;
    if (!cache.has(slug)) {
        const row = SPECIES[slug];
        cache.set(slug, row ? {name: row[0], on: row[1].split(",").filter(Boolean), how: row[2]} : null);
    }
    return cache.get(slug) ?? null;
}

/** Whether this behaviour (a recipe id, its variant's "recipe~variant" alike) is the kind's Power. */
export function arkPowerShownBy(slug: string | null | undefined, trigger: ArkPowerTrigger): ArkKindPower | null {
    const power = arkKindPower(slug);
    if (!power) return null;
    const key = trigger.startsWith("recipe:") ? `recipe:${trigger.slice(7).split("~")[0]}` : trigger;
    if (power.on.includes(key)) return power;
    // (Any of its defence moves when the match is its escape, and the other way round: both are its getting away.)
    if (key.startsWith("defence:") && power.on.includes("escape")) return power;
    return null;
}

/**
 * Honest lines (coordinator 70, 12-05: "the Power's own line only when the act shown IS the matched act; otherwise
 * plain 'Its Power: X'"): whether the Ark plays this matched behaviour as the kind's own, so that its "how" is what is
 * seen. A recipe, a courtship, a contest, an escape and a defence move are played as themselves; a hunt only where its
 * kind's own hunt act is one the page plays (`hunt-acts.ts` LIVE_HUNT_ACTS: the others are the generic chase until
 * their frames read), so a hover-hunter's "hangs in the wind" is never said over a chase on the ground.
 */
export function arkPowerActPlayed(slug: string | null | undefined, trigger: ArkPowerTrigger): boolean {
    if (trigger !== "hunt") return true;
    const act = slug ? huntActOf(slug) : null;
    return act !== null && LIVE_HUNT_ACTS.has(act);
}

/** The card's "how it shows here": its line where some behaviour matched to its Power is played as its own, else null. */
export function arkPowerHowPlayed(slug: string | null | undefined): string | null {
    const power = arkKindPower(slug);
    if (!power) return null;
    return power.on.some((key) => key !== "hunt" || arkPowerActPlayed(slug, "hunt")) ? power.how : null;
}

/** How many kinds have a Power matched (the coverage the report counts). */
export function arkPowerKindsMatched(): number {
    return Object.keys(SPECIES).length;
}

type Animal = {id?: unknown; name?: unknown; species_profile_id?: unknown; model_slug?: unknown; zone?: unknown};
type Row = {id?: unknown; kind?: unknown; at?: unknown; animal?: Animal | null; other?: Animal | null; sig?: {recipe?: unknown} | null; recipe?: unknown; reason?: unknown};

const rowsOf = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {events?: unknown}).events) ? (raw as {events: Row[]}).events : []);
const speciesOf = (a: Animal) => (typeof a.species_profile_id === "string" && a.species_profile_id ? a.species_profile_id : `slug:${String(a.model_slug ?? "")}`);

/** The behaviour a server row shows of its first animal, or null. */
export function arkRowTrigger(row: Row): ArkPowerTrigger | null {
    switch (row.kind) {
        case "meal": return row.other ? "hunt" : null;
        case "courting": return "court";
        case "contest": return "contest";
        case "escaped": return row.reason === "shelter" ? null : "escape";
        case "signature": {
            const recipe = row.sig?.recipe;
            return typeof recipe === "string" && /^[a-z_~]{1,40}$/.test(recipe) ? `recipe:${recipe}` : null;
        }
        default: return null;
    }
}

/** The kind's Power that a server row shows, or null (with the trigger it matched). */
export function arkRowPower(row: Row): {power: ArkKindPower; trigger: ArkPowerTrigger; played: boolean} | null {
    const trigger = arkRowTrigger(row);
    const slug = typeof row.animal?.model_slug === "string" ? row.animal.model_slug : null;
    if (!trigger || !slug) return null;
    const power = arkPowerShownBy(slug, trigger);
    // (`played`: the act the scene plays for this row is the matched one, so its "how" may be said.)
    return power ? {power, trigger, played: arkPowerActPlayed(slug, trigger)} : null;
}

/** The rows' Power moments as log items, oldest first, each after its event's own line (`power:<event id>`). */
export function powerItems(raw: unknown, from: number, said: (key: string) => boolean): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const row of rowsOf(raw)) {
        if (!row || typeof row !== "object") continue;
        const hit = arkRowPower(row);
        if (!hit) continue;
        const id = `power:${String(row.id)}`;
        const at = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        const a = row.animal!;
        const name = typeof a.name === "string" ? a.name.slice(0, 120) : "";
        if (!name || !Number.isFinite(at) || at < from || said(id)) continue;
        const speciesId = speciesOf(a);
        items.push({
            id, kind: "doing", say: "power", source: "server", key: `power:${speciesId}`, animal: name, other: null, count: 1, eggs: null,
            power: {name: hit.power.name, how: hit.played ? hit.power.how : null},
            focus: {animalId: typeof a.id === "string" ? a.id : null, speciesId, zone: typeof a.zone === "string" ? (a.zone as ArkLiveItem["focus"]["zone"]) : null}
        });
    }
    return items;
}

const english = (locale: string) => !locale || locale === "en" || locale.startsWith("en-");

/** A Power line's words, or null for any other line. */
export function powerText(line: Pick<ArkLiveItem, "animal"> & Partial<Pick<ArkLiveItem, "say" | "power">>, words: ArkLiveText, locale: string): string | null {
    if (line.say !== "power" || !line.power) return null;
    const aAnimal = arkWithArticle(line.animal, words);
    const live = words.live as unknown as Partial<Record<"powerShown", string>>;
    const text = english(locale) && line.power.how
        ? fillArkWords(POWER_ENGLISH.powerShownHow, {aAnimal, power: line.power.name, how: line.power.how})
        : fillArkWords(live.powerShown ?? POWER_ENGLISH.powerShown, {aAnimal, power: line.power.name});
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}

/** Steering: the "Power moment" prompt for this behaviour of the steered kind, or null. */
export function powerMomentOf(slug: string | null | undefined, trigger: ArkPowerTrigger, words?: {powerMoment?: string} | null): string | null {
    const power = arkPowerShownBy(slug, trigger);
    return power ? fillArkWords(words?.powerMoment ?? POWER_ENGLISH.powerMoment, {power: power.name}) : null;
}
