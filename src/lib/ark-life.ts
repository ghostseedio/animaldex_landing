/**
 * Ark life v2 on the web: the server's event log and life stories, read and
 * turned into what /ark shows. THE RULE: the server decides everything and
 * writes the log; this only reads it. Nothing here decides an outcome.
 *
 * The shapes are the server's, exactly (life v2 contract, section 4.1):
 * - `decodeArkEvents`: `voyage_events_since_v1(p_since, p_limit)`'s
 *   `{events, next_since, more, as_of}` (or its `events` array).
 * - `planArkReplay`: "while you were away", the acts the scene plays (at
 *   most a handful, the rarest first) and the counts for the summary line.
 * - `decodeArkLife`: `voyage_animal_life_v1(p_animal_id)`, the tap card's
 *   life story (life audit section 3.3), its `story_public` only when the
 *   server's flag lets it through.
 */

import {isArkLeftKind, type ArkLeftKind} from "@/lib/ark-kept";
import type {ArkArea, ArkArrivalSource, ArkIsland, ArkSnapshot, ArkSociality, ArkThrive, ArkZone} from "@/ark-scene/types";
import {arkArea, arkArrivalSource} from "@/ark-scene/thrive";
import {decodeArkLineage, decodeArkThriveField, type ArkLineage} from "@/lib/ark-thrive";
import {ARK_ZONES} from "@/ark-scene/types";
import {arkActivity, type ArkActivity} from "@/lib/ark-daylight";
import {decodeArkStory, type ArkAnimalStory} from "@/lib/ark-story";
import {arkPlaceholderSlug} from "@/ark-scene/placeholder-icon";
import {arkLabelHasFounderKey, arkLabelText, decodeArkFounder, decodeArkFounderStory, type ArkFounder, type ArkFounderStory} from "@/lib/ark-founders";

/**
 * The log's kinds. `starved`: a predator dead of long hunger (owner decision
 * 2026-11-10). `swatted` (behind the server's `swatting`): a mosquito killed by the host it came to bite;
 * `animal` the mosquito, `other` the host. `laid`: an egg-layer laid a clutch (A9); its young come later
 * as `birth` rows with `payload.from_egg`. Eggs are never food. `revised`
 * (A3): the step that brought an animal was revised after it arrived; the
 * animal stays. Counted in its life story, never acted out.
 */
export const ARK_EVENT_KINDS = ["arrival", "milestone", "meal", "birth", "laid", "death_old", "starved", "swatted", "eaten", "extinction", "hungry", "fed", "revised", "mated", "revived", "revive_failed", "crisis", "saved", "extinct_wild", "returned_to_care", "hunt_abandoned", "went_to"] as const;
/* Orders (lane orders-scene; ~/AnimalDex-work/animal-commands/DESIGN.md §6, orders-db 20270204140000): `hunt_abandoned` (a hunter
 * gave up on a herd on the alert: animal = the hunter, other = the animal that raised the alarm, payload {reason: "herd_alert",
 * by}) and `went_to` (an order walked it to a place: payload {place}). Decoded only while the app switch `ark_orders` is on
 * (`setArkOrdersEvents`, the live log turns it on when its flag reads yes): off, the decoded events are exactly as before. The
 * public feed never carries order_settled / order_done / alarm_checked (nobody learns a person gave an order). */
/* `revived` / `revive_failed` (hearts are lives, AnimalDex docs/ark/HEARTS-LIVES-DESIGN.md section 6): an animal back
 * from recovering at its home spot (`payload {cause, heartsLeft, ageReset, revive}`), or one whose revive could not
 * happen (`{reason, cause}`): said in the live log; the scene walks a revived one out of its home. */
/* The crisis layer (AnimalDex E4, `docs/ark/crises-e4.md`, behind `voyage_config.crises`): `crisis` (a kind fell to two
 * or one in the wild, or moved between the two), `saved` (that crisis ended: the kind is out of danger), `extinct_wild`
 * (the last wild animal of a kind is gone: it may live on in the zoo) and `returned_to_care` (a recovering animal came
 * back into the zoo's care, not the wild). The public read sends none of their payload (no band, no count, no cause):
 * a line says only the kind and what happened, in the live log and Ark Lite's "Latest on the Ark"; the replay does not
 * act them. Never a person, never a place, never a sex. */
/* `mated` (owner, 2026-11-11, the live log): a pair bred, `parents: [id, id]`, written just before its litter's
 * `birth` rows or its clutch's `laid` row. Said in the live log; not acted out in the replay. */
export type ArkEventKind = typeof ARK_EVENT_KINDS[number];

export type ArkAnimalStatus = "present" | "eaten" | "died_old" | "starved" | "swatted";

/**
 * An animal an event names, as the server sends it (`voyage_event_animal`):
 * enough to act it out when it is no longer aboard, its place included.
 */
export type ArkEventAnimal = {
    id: string;
    species_profile_id: string;
    name: string;
    model_slug: string;
    zone: ArkZone;
    /** When it came aboard (or was born). */
    arrived_at: string | null;
    origin: "arrived" | "born" | null;
    generation: number | null;
    /** Where it stands (or stood): decided by the server when it came aboard. */
    slot: number | null;
    slot_rank: number | null;
    activity: ArkActivity | null;
    sociality: ArkSociality | null;
    /** As it is now (an eaten one is `eaten`). */
    status: ArkAnimalStatus | null;
    /** Captures + thrive: how well kept it is now, and its area (placement only); null from an older server (absent where it is made by hand). */
    thrive?: ArkThrive | null;
    area?: ArkArea | null;
    /**
     * Part C: its island, as the server sends it (only while islands is on). On an event with a `place` (ARK-LOG-FOOD),
     * the island and area it was on WHEN the event happened, not where it lives now; absent: the island from its area.
     */
    island?: ArkIsland | null;
};

/**
 * ARK-LOG-FOOD: where an event happened (the read's `place`, from `payload.island` / `payload.area`: the engine stamps
 * every event about an animal with it while islands is on, and every death since 2026-11-20). Animals move between the
 * islands and the kept areas (release_to_wild, a return to care), so the log says where it was, not where it is now.
 */
export type ArkEventPlace = {island: ArkIsland; area: ArkArea | null};

/** The read's `place`, checked; undefined for an older event (it then falls back to the animal's place now). */
export function decodeArkEventPlace(value: unknown): ArkEventPlace | undefined {
    const row = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
    if (!row || (row.island !== "wild" && row.island !== "town")) return undefined;
    return {island: row.island, area: arkArea(row.area) ?? null};
}

/** The animal as it was at the event: its island and area from the event's place (the rest is the animal as sent). */
export function arkAnimalAtPlace(animal: ArkEventAnimal | null, place: ArkEventPlace | undefined): ArkEventAnimal | null {
    return animal && place ? {...animal, island: place.island, area: place.area} : animal;
}

export type ArkEvent = {
    id: string;
    kind: ArkEventKind;
    at: string;
    ark_day: number | null;
    /** The animal it is about (the eater, for a meal; the eaten, for its `eaten` row; the young, for a birth). */
    animal: ArkEventAnimal | null;
    /** The other one (the eaten, for a meal; the eater, for `eaten`). */
    other: ArkEventAnimal | null;
    /** The event's species (an extinction names only this). */
    species: {id: string; name: string} | null;
    /** The stored diet phrase a meal came from, verbatim. */
    phrase: string | null;
    /** A birth's parents (animal ids) and the young's born-to labels; empty otherwise. */
    parents: string[];
    bringers: string[];
    /** The named bringers behind `bringers` (null for a Voyager), for their @username links. */
    bringer_founders?: Array<ArkFounder | null>;
    /** A birth that hatched from an egg (`payload.from_egg`). */
    from_egg: boolean;
    /** A `laid` row's clutch: how many eggs (`payload.eggs`), when the server says. */
    eggs: number | null;
    /** On a `milestone` (a worked step): the band the step left the person's animals in; else null. */
    thrive: ArkThrive | null;
    /** On an `arrival`: how it came aboard (a capture, or before them a step); on a `fed`, `step` for a step's meal; else null. */
    source: ArkArrivalSource | null;
    /**
     * On a `meal` under encounter hunting (AnimalDex docs/ark/encounter-hunting.md): where the hunter found its prey,
     * from the server's shared position module (the events read's `encounter`, or `payload.encounter`). Absent for a
     * pool meal: the scene then acts it out from today's places.
     */
    encounter?: ArkMealEncounter;
    /**
     * Hearts (behind the server's `ark_hearts`): on a death (`eaten`, `death_old`, `starved`, `swatted`), `payload.lives`: the
     * hearts its card has left and, while it recovers, the Ark day it is back; `final` when it is gone. On `revived`,
     * the hearts left and whether it came back a young adult (old age). Absent with hearts off.
     */
    lives?: ArkEventLives;
    /**
     * A heart is a survived attack (behind the server's `hearts_escape`, docs/ark/hearts-escape.md): a `fed` row the server says
     * is a rescue (`rescued: true`): the animal was found starving and taken into care, and `lives` says its hearts left and
     * when it returns. Absent otherwise. (A wounded `escaped` row is not decoded here, `escaped` is not one of `ARK_EVENT_KINDS`:
     * `ark-scene/live/escape-lines.ts` reads its `wounded` and `lives` from the raw row.)
     */
    rescued?: true;
    /**
     * AGE-RISK (AnimalDex docs/ark/age-risk.md, behind the server's `age_risk`): a `death_old` row whose cause the Ark does not
     * know (`unknown: true`: it died by its clock, but the clock cannot be called old age), and one that was a survived close call
     * (`closeCall: true`, with `unknown` and `lives` not final): nothing died, a heart was spent and it lies up. Said "died,
     * cause not known" and "came close to dying; the cause is not known; it pulled through", never "of old age".
     */
    unknown?: true;
    /** Half hearts: that end was its wounds (`wounds: true`, beside `unknown`, which an older reader knows): said "died of its wounds". */
    wounds?: true;
    closeCall?: true;
    /**
     * On an `extinction` row (AnimalDex migration 20270111170000): only one animal of its kind was ever aboard, a lone
     * capture that lived out its life ("the last of its kind aboard"), so it was never a population. Set only when the
     * server says so (`lone_life: true`); absent from an older server, and the row is then a kind lost as before.
     */
    lone_life?: true;
    /**
     * REAL-REPRODUCTION (AnimalDex decision 440, behind the server's `real_reproduction`): a `mated` row's way of breeding
     * (`payload.way`: broadcast, brooding, spawn_pair, amplexus, male_pregnancy...), a birth's `alone` (a split or a bud
     * off one parent) or `pouch` (from a father's pouch). Absent with it off, or when the read sends no payload.
     */
    way?: string;
    /** ARK-LOG-FOOD: where it happened (the animal's island and area then); absent on an older event. `animal` already carries it. */
    place?: ArkEventPlace;
    /**
     * ARK-WEBS: a `meal` the engine says was caught in the hunter's web (behind `web_traps`): the read's `trap: "web"` (a
     * town catch, AnimalDex 20261229130000), or its encounter's `web` (a wild one).
     */
    web?: true;
    /**
     * A `meal` that was not a kill (`payload.when`): `carrion`, a scavenger eating from a carcass (AnimalDex
     * docs/ark/ark-food-only.md 3.4: `other` the dead animal, `encounter.prey` where its carcass lies); `wound`, a
     * wounded animal's biter eating it where it fell (the wounded strike). Absent: a kill.
     */
    when?: "carrion" | "wound";
    /**
     * On a `swatted` row (AnimalDex migration 20270117190000, behind the server's `swatting`): what the host's species was
     * (`hostSpecies`), whether the mosquito was still on its way ("approach") or already feeding ("feeding"), and when (`t`,
     * epoch seconds). Each only when the server sends it; the scene's swat is acted from these.
     */
    swat?: {hostSpecies: string | null; phase: "approach" | "feeding" | null; t: number | null};
};

export type ArkEventLives = {heartsLeft: number; returnsDay: number | null; final: boolean; ageReset: boolean; cause: "eaten" | "starved" | "died_old" | "deforested" | "swatted" | null};

/** `payload.lives` (a death) or the `revived` payload itself, checked; null when there is none. */
export function decodeArkEventLives(kind: string, payload: Record<string, unknown>): ArkEventLives | null {
    const source = kind === "revived" ? payload : payload.lives && typeof payload.lives === "object" && !Array.isArray(payload.lives) ? payload.lives as Record<string, unknown> : null;
    if (!source) return null;
    const left = typeof source.heartsLeft === "number" && Number.isFinite(source.heartsLeft) ? Math.min(Math.max(Math.round(source.heartsLeft), 0), 3) : null;
    if (left === null) return null;
    const returns = typeof source.returnsDay === "number" && Number.isFinite(source.returnsDay) ? source.returnsDay : null;
    const cause = source.cause === "eaten" || source.cause === "starved" || source.cause === "died_old" || source.cause === "deforested" || source.cause === "swatted" ? source.cause : null;
    return {heartsLeft: left, returnsDay: returns, final: source.final === true, ageReset: source.ageReset === true, cause};
}

/** A meal's geometry (scene metres, the axes of `placement.ts`): the step's time, the hunter's waypoint, the prey's disc. */
export type ArkMealEncounter = {
    /** Epoch seconds of the encounter step. */
    t?: number;
    /** The 15-Ark-minute step (k: Ark day k / 96) and the island, when the server says. */
    step?: number;
    island?: string;
    predator: {x: number; z: number};
    prey: {x: number; z: number; r: number};
    /** The hunter's distance from the middle of the prey's disc (m). */
    d?: number;
    /** ARK-WEBS: caught in the hunter's web (the engine's web traps, behind `web_traps`), not run down. */
    web?: boolean;
    /**
     * STRUGGLE (requested of the engine, not sent yet): how the catch was subdued, the method (`kill-methods.json`) and
     * its scene seconds, so every viewer draws the record's own. Absent: the scene's cited table (`subdue.ts`).
     */
    subdue?: {m: string; s: number};
    /**
     * CARCASSES (AnimalDex `struggle_records`, docs/ark/struggle-records.md): on a carrion meal, the carcass's death and
     * its end on the Ark's clock (Ark days; `ark-food-only.ts` carcassDays), so its decay stage is the engine's own; and
     * `left`, its meat (kg) after this meal.
     */
    carcass?: {died: number; until: number; left?: number};
    /**
     * SENSES (engine dc767273b, app DECISIONS 602, `scent_trails`): found by a trail: where the tracker picked it up
     * (scene metres), its freshness (0–1) and age (steps of 1/96 Ark day). The scene plays it nose-down from there.
     */
    trail?: {x: number; z: number; fresh: number; age: number};
    /**
     * SCAVENGER CROWDS (AnimalDex `scavenger_crowds`, app DECISIONS 650): on a carrion meal at a large carcass, how many
     * feed at it with this one, itself counted (2 to 12): its place round the carcass. Absent: alone, or the switch off.
     */
    crowd?: number;
};

/** `encounter` as the server writes it, checked: finite numbers only, else nothing (the scene falls back to its places). */
export function decodeArkMealEncounter(value: unknown): ArkMealEncounter | undefined {
    const row = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
    const point = (v: unknown) => {
        const p = v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
        return p && typeof p.x === "number" && Number.isFinite(p.x) && typeof p.z === "number" && Number.isFinite(p.z) ? p : null;
    };
    const predator = point(row?.predator);
    const prey = point(row?.prey);
    if (!row || !predator || !prey || typeof prey.r !== "number" || !Number.isFinite(prey.r) || prey.r < 0) return undefined;
    const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
    const out: ArkMealEncounter = {predator: {x: predator.x as number, z: predator.z as number}, prey: {x: prey.x as number, z: prey.z as number, r: prey.r}};
    const t = finite(row.t);
    if (t !== undefined) out.t = t;
    const step = finite(row.step);
    if (step !== undefined && Number.isInteger(step) && step >= 0) out.step = step;
    if (typeof row.island === "string" && /^[a-z][a-z0-9_]{0,23}$/.test(row.island)) out.island = row.island;
    const d = finite(row.d);
    if (d !== undefined && d >= 0) out.d = d;
    if (row.web === true) out.web = true;
    const subdue = row.subdue && typeof row.subdue === "object" && !Array.isArray(row.subdue) ? row.subdue as Record<string, unknown> : null;
    const subdueS = finite(subdue?.s);
    if (subdue && typeof subdue.m === "string" && /^[a-z_]{1,24}$/.test(subdue.m) && subdueS !== undefined && subdueS >= 0 && subdueS <= 600) out.subdue = {m: subdue.m, s: subdueS};
    const carcass = row.carcass && typeof row.carcass === "object" && !Array.isArray(row.carcass) ? row.carcass as Record<string, unknown> : null;
    const died = finite(carcass?.died);
    const until = finite(carcass?.until);
    const left = finite(carcass?.left);
    if (died !== undefined && until !== undefined && until > died) out.carcass = {died, until, ...(left !== undefined && left >= 0 ? {left} : {})};
    const trail = point(row.trail);
    const fresh = finite(trail?.fresh);
    const age = finite(trail?.age);
    if (trail && fresh !== undefined && fresh >= 0 && fresh <= 1 && age !== undefined && age >= 0) out.trail = {x: trail.x as number, z: trail.z as number, fresh, age};
    const crowd = finite(row.crowd);
    if (crowd !== undefined && Number.isInteger(crowd) && crowd >= 2 && crowd <= 12) out.crowd = crowd;
    return out;
}

const ZONES = new Set<string>(ARK_ZONES);
/** Orders' kinds: decoded only while `ark_orders` is on (`setArkOrdersEvents`). */
const ORDER_KINDS: ReadonlySet<string> = new Set(["hunt_abandoned", "went_to"]);
let ordersEvents = false;
/** Orders: decode `hunt_abandoned` and `went_to` rows (the app switch `ark_orders` read yes). Off by default. */
export function setArkOrdersEvents(on: boolean): void {
    ordersEvents = on;
}
/**
 * The kinds the decoder takes. Exported as a set the environment layer extends at run time (lane ark-env-scene,
 * `src/ark-scene/env/lines.ts` setEnvKinds: drought_*, fire_*, burned, mast_*, emergence), and only once the app switch
 * `ark_environment` reads on; nothing here names them, so the Ark page's static JavaScript is as it was (an exported
 * binding costs no bytes in the page's bundle). Off: exactly `ARK_EVENT_KINDS`.
 */
export const ARK_EVENT_KIND_SET = new Set<string>(ARK_EVENT_KINDS);
const KINDS = ARK_EVENT_KIND_SET;

function text(value: unknown, max = 200): string | null {
    if (typeof value !== "string") return null;
    const clean = value.replace(/\s+/g, " ").trim();
    if (!clean) return null;
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function number(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function whole(value: unknown): number | null {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/**
 * `[{label, named, founder?}]` → the labels as the reader reads them (never a user id: the server sends only
 * labels): a named bringer's @username (owner, 2026-11-11), else the label ("Voyager 5").
 */
function labels(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.map((item) => arkLabelText(item)).filter((label): label is string => Boolean(label)).slice(0, 4);
}

function label(value: unknown): string | null {
    return arkLabelText(value);
}

/** The named bringers behind `labels` (null for a Voyager), in the same order, for links. */
function labelFounders(value: unknown): Array<ArkFounder | null> {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => Boolean(arkLabelText(item))).slice(0, 4).map((item) => decodeArkFounder(record(item)?.founder));
}

function status(value: unknown): ArkAnimalStatus | null {
    return value === "present" || value === "eaten" || value === "died_old" || value === "starved" || value === "swatted" ? value : null;
}

/** One animal of an event row (`animal` or `other`); a species with no model yet takes the snapshot's, else it is left out. */
function eventAnimal(value: unknown, aboard: Map<string, ArkSnapshot["animals"][number]>): ArkEventAnimal | null {
    const row = record(value);
    const id = text(row?.id, 80);
    if (!row || !id) return null;
    const known = aboard.get(id);
    // A species with no Ark model (A13): the placeholder's slug, as the snapshot decodes it.
    const slug = text(row.model_slug, 120) ?? known?.model_slug ?? (row.placeholder === true || "model_slug" in row ? arkPlaceholderSlug(text(row.species_profile_id, 80) ?? "", id) : null);
    const name = text(row.name, 120) ?? known?.name ?? null;
    if (!slug || !name) return null;
    const zone = text(row.zone, 40);
    const sociality = row.sociality;
    return {
        id,
        species_profile_id: text(row.species_profile_id, 80) ?? "",
        name,
        model_slug: slug,
        zone: zone && ZONES.has(zone) ? zone as ArkZone : "farm_garden",
        arrived_at: text(row.arrived_at, 40),
        origin: row.origin === "arrived" || row.origin === "born" ? row.origin : null,
        generation: whole(row.generation),
        slot: whole(row.slot),
        slot_rank: whole(row.slot_rank),
        activity: arkActivity(row.activity),
        sociality: sociality === "solitary" || sociality === "pair" || sociality === "group" ? sociality : null,
        status: status(row.status),
        thrive: decodeArkThriveField(row.thrive),
        area: arkArea(row.area),
        ...(row.island === "wild" || row.island === "town" ? {island: row.island} : {})
    };
}

/** A `swatted` row's host species, phase and time (the read's own fields, else the payload's), each checked. */
function decodeArkSwat(row: Record<string, unknown>, payload: Record<string, unknown>): NonNullable<ArkEvent["swat"]> {
    const phase = row.phase ?? payload.phase;
    const at = number(row.t ?? payload.t);
    return {hostSpecies: text(row.hostSpecies ?? payload.hostSpecies, 80), phase: phase === "approach" || phase === "feeding" ? phase : null, t: at};
}

/** The events of a `voyage_events_since_v1` answer (or its `events` array). */
export function arkEventRows(raw: unknown): unknown[] {
    if (Array.isArray(raw)) return raw;
    const events = record(raw)?.events;
    return Array.isArray(events) ? events : [];
}

/** `voyage_events_since_v1`'s events, checked: a malformed row is dropped, never the whole list. Oldest first. */
export function decodeArkEvents(raw: unknown, snapshot: ArkSnapshot | null): ArkEvent[] {
    const aboard = new Map((snapshot?.animals ?? []).map((animal) => [animal.id, animal]));
    const events: Array<ArkEvent & {serial: number}> = [];
    arkEventRows(raw).forEach((item, index) => {
        const row = record(item);
        if (!row) return;
        const kind = text(row.kind, 20);
        const at = text(row.at, 40);
        if (!kind || !KINDS.has(kind) || (!ordersEvents && ORDER_KINDS.has(kind)) || !at || Number.isNaN(Date.parse(at))) return;
        const serial = whole(row.id);
        const speciesId = text(row.species_profile_id, 80);
        const speciesName = text(row.species, 120);
        const payload = record(row.payload) ?? {};
        const parents = (Array.isArray(row.parents) ? row.parents : Array.isArray(payload.parents) ? payload.parents : [])
            .map((id) => text(id, 80))
            .filter((id): id is string => Boolean(id));
        const eggs = whole(payload.eggs ?? payload.clutch ?? row.eggs);
        const encounter = kind === "meal" ? decodeArkMealEncounter(row.encounter ?? payload.encounter) : undefined;
        // The hearts: a read's own `lives` field when it sends one, else the payload's (the public read sends neither
        // today, and the lines then say no count: never a made-up one).
        const livesRow = record(row.lives);
        const livesSource = livesRow ? (kind === "revived" ? livesRow : {lives: livesRow}) : payload;
        // (A rescue, `fed` with `rescued`: found starving, taken into care; its hearts left ride on it as a death's do.)
        const rescued = kind === "fed" && (row.rescued === true || payload.rescued === true);
        const closeCall = kind === "death_old" && (row.closeCall === true || payload.closeCall === true);
        const unknownCause = kind === "death_old" && (closeCall || row.unknown === true || payload.unknown === true);
        const lives = kind === "revived" || kind === "eaten" || kind === "death_old" || kind === "starved" || kind === "swatted" || rescued ? decodeArkEventLives(kind, livesSource) : null;
        const way = payload.pouch === true || row.pouch === true ? "pouch" : text(row.way ?? payload.way, 24);
        // ARK-LOG-FOOD: where it happened (the read's `place`, or a payload that carries it); else the animal as it is now.
        const place = decodeArkEventPlace(row.place ?? payload);
        events.push({
            id: serial !== null ? String(serial) : `${at}-${index}`,
            serial: serial ?? Number.MAX_SAFE_INTEGER,
            kind: kind as ArkEventKind,
            at,
            ark_day: number(row.ark_day),
            animal: arkAnimalAtPlace(eventAnimal(row.animal, aboard), place),
            other: eventAnimal(row.other, aboard),
            species: speciesId || speciesName ? {id: speciesId ?? "", name: speciesName ?? ""} : null,
            phrase: text(row.phrase, 160),
            parents: Array.from(new Set(parents)).slice(0, 2),
            bringers: labels(row.bringers),
            bringer_founders: labelFounders(row.bringers),
            from_egg: payload.from_egg === true || row.from_egg === true,
            eggs: eggs !== null && eggs > 0 ? Math.min(eggs, 9999) : null,
            thrive: kind === "milestone" ? decodeArkThriveField(row.thrive ?? payload.band) : null,
            // (A `fed` row's too: a step that worked fed its person's animals, AnimalDex docs/ark/step-feeds.md.)
            source: kind === "arrival" || kind === "fed" ? arkArrivalSource(row.source ?? payload.source) : null,
            ...(encounter ? {encounter} : {}),
            ...(kind === "swatted" ? {swat: decodeArkSwat(row, payload)} : {}),
            ...(kind === "meal" && (encounter?.web || row.trap === "web" || payload.trap === "web") ? {web: true as const} : {}),
            ...(kind === "meal" && (row.when === "carrion" || payload.when === "carrion") ? {when: "carrion" as const} : kind === "meal" && (row.when === "wound" || payload.when === "wound") ? {when: "wound" as const} : {}),
            ...(lives ? {lives} : {}),
            ...(rescued ? {rescued: true as const} : {}),
            ...(unknownCause ? {unknown: true as const} : {}),
            ...(unknownCause && !closeCall && (row.wounds === true || Boolean(payload.wounds)) ? {wounds: true as const} : {}),
            ...(closeCall ? {closeCall: true as const} : {}),
            ...(kind === "extinction" && (row.lone_life === true || payload.lone_life === true) ? {lone_life: true as const} : {}),
            ...(way && (kind === "mated" || kind === "birth") ? {way} : {}),
            ...(place ? {place} : {})
        });
    });
    // A meal's prey died where its own `eaten` row says (the meal's place is the hunter's).
    const eatenAt = new Map<string, ArkEventPlace>();
    for (const event of events) if (event.kind === "eaten" && event.animal && event.place) eatenAt.set(event.animal.id, event.place);
    if (eatenAt.size) for (const event of events) if (event.kind === "meal" && event.other && eatenAt.has(event.other.id)) event.other = arkAnimalAtPlace(event.other, eatenAt.get(event.other.id));
    return events
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.serial - b.serial)
        .map(({serial: _serial, ...event}) => event);
}

// MARK: The replay

/** What the scene acts out for one or more events. */
export type ArkAct =
    | {kind: "arrival"; at: string; animal: ArkEventAnimal}
    /** `fromEgg`: the young hatch from a nest or clutch (A9), the one laid earlier in the replay when it is in it. */
    | {kind: "birth"; at: string; young: ArkEventAnimal[]; parents: string[]; bringers: string[]; /** The named ones behind `bringers`, for links. */ bringerFounders?: Array<ArkFounder | null>; fromEgg: boolean}
    /** An egg-layer laid a clutch (A9): a nest or clutch appears beside it. `eggs` when the server counts them. */
    | {kind: "laid"; at: string; animal: ArkEventAnimal; eggs: number | null; nest: string; parents: string[]}
    /** `encounter`: under encounter hunting, where the hunter found its prey (the chase runs between those places). */
    | {kind: "meal"; at: string; predator: ArkEventAnimal; prey: ArkEventAnimal; phrase: string | null; extinct: boolean; encounter?: ArkMealEncounter; /** ARK-WEBS: caught in its web (`ArkEvent.web`). */ web?: true; /** Not a kill (`ArkEvent.when`): a scavenger at a carcass, or a wounded animal's biter where it fell. */ when?: "carrion" | "wound"; /** SIG-EVENTS: the engine saved this catch as a cache (`signature` food_cache by the predator just after it): carried off and buried, not eaten. */ cached?: boolean; /** The `extinct` that rode on it was a lone life (`ArkEvent.lone_life`): the only one of its kind ever aboard. */ loneLife?: true}
    /** Old age, or (`starved`) long hunger, or (`swatted`) a mosquito swatted by its host: acted out quietly, it lies still and fades, never a chase. */
    | {kind: "death"; at: string; animal: ArkEventAnimal; cause: "old" | "starved" | "swatted"; extinct: boolean; /** AGE-RISK: a clock death the Ark cannot call old age (`ArkEvent.unknown`): said "died, cause not known". */ unknown?: true; /** Its wounds (`ArkEvent.wounds`): said "died of its wounds". */ wounds?: true; /** The `extinct` that rode on it was a lone life (`ArkEvent.lone_life`): the only one of its kind ever aboard. */ loneLife?: true}
    /** `loneLife`: the server says (`lone_life`) it was the only one of its kind ever aboard, so not a population lost. */
    | {kind: "extinction"; at: string; species: string; loneLife?: true};

export type ArkReplaySummary = {arrivals: number; births: number; meals: number; deaths: number; /** AGE-RISK: deaths whose cause is not known (not counted in `deaths`, which are of old age). */ unknownDeaths?: number; /** Deaths by wounds: in neither of those. */ woundDeaths?: number; starved: number; /** Mosquitoes swatted by the host they came to bite (`swatted`). Absent from a hand-made summary. */ swatted?: number; /** Populations lost: extinctions the server does not call a lone life. */ extinctions: number; /** Lone lives ended: extinctions with `lone_life` (a lone capture that lived out its life, never a population). Absent from a hand-made summary. */ loneLives?: number; /** Clutches laid (A9). */ laid: number; /** Of the births, the young that hatched. */ hatched: number};

export type ArkReplayPlan = {acts: ArkAct[]; summary: ArkReplaySummary; total: number};

/** The replay stays short: at most this many acts; the summary counts everything. */
export const ARK_REPLAY_MAX_ACTS = 8;

const RARITY: Record<ArkAct["kind"], number> = {extinction: 0, meal: 1, death: 2, birth: 3, laid: 3, arrival: 4};

/**
 * The nest a clutch is laid in, and the young that hatch come from: one per
 * laying parent and day of the Ark, so a hatch finds the nest it was laid in.
 */
export function arkNestKey(parentIds: string[], at: string): string {
    return `${[...parentIds].sort().join(",")}@${at.slice(0, 10)}`;
}

/**
 * The acts for "while you were away", oldest first. A meal and the eaten
 * animal's own `eaten` row are one act, a litter is one act, an extinction
 * right after the meal or death that caused it rides on that act. When there
 * is more than fits, the rarest kinds stay (extinctions, meals, deaths,
 * births) and the newest arrivals; the summary still counts them all.
 */
export function planArkReplay(events: ArkEvent[], maxActs = ARK_REPLAY_MAX_ACTS): ArkReplayPlan {
    const summary: ArkReplaySummary = {arrivals: 0, births: 0, meals: 0, deaths: 0, starved: 0, extinctions: 0, laid: 0, hatched: 0};
    const acts: ArkAct[] = [];
    const births = new Map<string, Extract<ArkAct, {kind: "birth"}>>();
    const endedBy = new Map<string, Extract<ArkAct, {kind: "meal"} | {kind: "death"}>>();
    for (const event of events) {
        switch (event.kind) {
            case "arrival":
                summary.arrivals++;
                if (event.animal) acts.push({kind: "arrival", at: event.at, animal: event.animal});
                break;
            case "birth": {
                summary.births++;
                if (event.from_egg) summary.hatched++;
                if (!event.animal) break;
                const key = `${event.at}|${[...event.parents].sort().join(",")}|${event.from_egg ? "egg" : ""}`;
                const litter = births.get(key);
                if (litter) litter.young.push(event.animal);
                else {
                    const act = {kind: "birth" as const, at: event.at, young: [event.animal], parents: event.parents, bringers: event.bringers, bringerFounders: event.bringer_founders, fromEgg: event.from_egg};
                    births.set(key, act);
                    acts.push(act);
                }
                break;
            }
            case "laid": {
                summary.laid++;
                if (!event.animal) break;
                const parents = event.parents.length ? event.parents : [event.animal.id];
                const act = {kind: "laid" as const, at: event.at, animal: event.animal, eggs: event.eggs, nest: arkNestKey([event.animal.id], event.at), parents};
                acts.push(act);
                break;
            }
            case "meal": {
                summary.meals++;
                if (!event.animal || !event.other) break;
                const act = {kind: "meal" as const, at: event.at, predator: event.animal, prey: event.other, phrase: event.phrase, extinct: false, ...(event.encounter ? {encounter: event.encounter} : {}), ...(event.web ? {web: true as const} : {}), ...(event.when ? {when: event.when} : {})};
                endedBy.set(event.other.species_profile_id || event.other.model_slug, act);
                acts.push(act);
                break;
            }
            case "death_old":
            case "starved":
            case "swatted": {
                // A survived close call (AGE-RISK, `closeCall`): nothing died, so it is neither counted nor acted as a death.
                if (event.closeCall) break;
                if (event.kind === "starved") summary.starved++;
                else if (event.kind === "swatted") summary.swatted = (summary.swatted ?? 0) + 1;
                else if (event.wounds) summary.woundDeaths = (summary.woundDeaths ?? 0) + 1;
                else if (event.unknown) summary.unknownDeaths = (summary.unknownDeaths ?? 0) + 1;
                else summary.deaths++;
                if (!event.animal) break;
                const act = {kind: "death" as const, at: event.at, animal: event.animal, cause: event.kind === "starved" ? "starved" as const : event.kind === "swatted" ? "swatted" as const : "old" as const, extinct: false, ...(event.unknown ? {unknown: true as const} : {}), ...(event.wounds ? {wounds: true as const} : {})};
                endedBy.set(event.animal.species_profile_id || event.animal.model_slug, act);
                acts.push(act);
                break;
            }
            case "extinction": {
                // A lone life (the server's `lone_life`) is counted and said on its own, never as a population lost.
                if (event.lone_life) summary.loneLives = (summary.loneLives ?? 0) + 1;
                else summary.extinctions++;
                const key = event.species?.id || event.animal?.species_profile_id || event.animal?.model_slug || "";
                const cause = key ? endedBy.get(key) : undefined;
                if (cause) {
                    cause.extinct = true;
                    if (event.lone_life) cause.loneLife = true;
                } else acts.push({kind: "extinction", at: event.at, species: event.species?.name || event.animal?.name || "", ...(event.lone_life ? {loneLife: true as const} : {})});
                break;
            }
            default:
                // `eaten` is the meal's other half; milestones, revisions (A3), hunger and feeding are not acted out.
                break;
        }
    }
    const total = acts.length;
    const indexed = acts.map((act, index) => ({act, index}));
    // Arrivals are what the Ark is made of: the newest always keeps a place.
    const newestArrival = [...indexed].reverse().find(({act}) => act.kind === "arrival");
    const rest = indexed.filter((item) => item !== newestArrival).sort((a, b) => RARITY[a.act.kind] - RARITY[b.act.kind] || b.index - a.index);
    const kept = (newestArrival && maxActs > 0 ? [newestArrival, ...rest] : rest)
        .slice(0, maxActs)
        .sort((a, b) => a.index - b.index)
        .map(({act}) => act);
    return {acts: kept, summary, total};
}

/** Nothing worth a replay or a summary. */
export function isQuietArkReplay(summary: ArkReplaySummary): boolean {
    return summary.arrivals + summary.births + summary.meals + summary.deaths + (summary.unknownDeaths ?? 0) + (summary.woundDeaths ?? 0) + summary.starved + (summary.swatted ?? 0) + summary.extinctions + (summary.loneLives ?? 0) + summary.laid === 0;
}

/** The clutch a hatch came from, when it was laid in the same replay (the same parent's latest before it). */
export function arkHatchNest(acts: ArkAct[], index: number): Extract<ArkAct, {kind: "laid"}> | null {
    const act = acts[index];
    if (!act || act.kind !== "birth" || !act.fromEgg) return null;
    for (let i = index - 1; i >= 0; i--) {
        const before = acts[i];
        if (before.kind === "laid" && (act.parents.includes(before.animal.id) || before.parents.some((id) => act.parents.includes(id)))) return before;
    }
    return null;
}

// MARK: The last visit

export const ARK_LAST_VISIT_KEY = "ark.lastVisit";

/** The last visit's time (ISO), or null on a first visit or with no storage. */
export function readArkLastVisit(storage: Pick<Storage, "getItem"> | null | undefined): string | null {
    try {
        const value = storage?.getItem(ARK_LAST_VISIT_KEY) ?? null;
        return value && !Number.isNaN(Date.parse(value)) ? value : null;
    } catch {
        return null;
    }
}

export function writeArkLastVisit(storage: Pick<Storage, "setItem"> | null | undefined, at: Date): void {
    try {
        storage?.setItem(ARK_LAST_VISIT_KEY, at.toISOString());
    } catch {
        // No storage (a private window): every visit is a first visit.
    }
}

/**
 * "since Tuesday", "since earlier today", "since 3 November": how the
 * summary names the last visit, in the reader's language and time zone.
 */
export function arkSinceWhen(since: Date, now: Date, locale: string, words: {today: string; yesterday: string; weekday: string; date: string}): string {
    const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const days = Math.round((day(now) - day(since)) / 86_400_000);
    if (days <= 0) return words.today;
    if (days === 1) return words.yesterday;
    if (days < 7) return words.weekday.replace("{day}", new Intl.DateTimeFormat(locale, {weekday: "long"}).format(since));
    return words.date.replace("{date}", new Intl.DateTimeFormat(locale, {day: "numeric", month: "long"}).format(since));
}

// MARK: Life stories

export type ArkBreedingSource = "stored" | "partial" | "estimate";

export type ArkLife = {
    id: string;
    species: string | null;
    model_slug: string | null;
    status: ArkAnimalStatus;
    origin:
        /** `source`: a capture brought it, or (before captures did) a step; null from an older server. */
        | {kind: "arrived"; at: string | null; brought_by: string | null; source: ArkArrivalSource | null}
        | {kind: "born"; at: string | null; parents: string[]; born_to: string[]; breeding_source: ArkBreedingSource | null; /** Hatched from an egg (A9). */ from_egg: boolean};
    generation: number;
    born_ark_day: number | null;
    ark_age_days: number | null;
    ark_age_years: number | null;
    /** Only while it lives. */
    condition: "well_fed" | "hungry" | "old" | null;
    meals: number;
    last_meal: {at: string | null; prey: string; phrase: string | null} | null;
    young_raised: number;
    milestones: {count: number; latest_at: string | null};
    /** The first arrival in its line: who brought its ancestors (a label, anonymous by default). */
    ancestor_brought_by: string | null;
    /** How it ended, when it has. */
    /** `unknown`: AGE-RISK (docs/ark/age-risk.md, migration 20270104120000): a clock death the Ark cannot call old age. */
    died: {at: string | null; kind: "eaten" | "died_old" | "starved" | "swatted" | ArkLeftKind; unknown?: true; /** Half hearts: its wounds ended it. */ wounds?: true} | null;
    /** A3: the latest revision of the step that brought it (`worked`: it reads "worked" again). The animal stays. */
    revision: {at: string | null; worked: boolean} | null;
    /** The public debate it came from: only when the server's `public_story` flag is on. */
    story_public: ArkAnimalStory | null;
    /**
     * Founders (founders contract, section 2): the named founders behind the
     * labels above, each null for a Voyager. `names` when the server sent the
     * `founder` keys (its switch is on); all null and false before.
     */
    founders: {names: boolean; brought_by: ArkFounder | null; born_to: Array<ArkFounder | null>; ancestor: ArkFounder | null};
    /** The story its founder chose to share (what they did, the problem line), or null. */
    founder_story: ArkFounderStory | null;
    /** Captures + thrive: how well kept it is now (null once it has died, or from an older server). */
    thrive: ArkThrive | null;
    /** The house or the farm (placement only), or null: its zone. */
    area: ArkArea | null;
    /** Its descendants ever born, by generation, and how many live (null from an older server). */
    lineage: ArkLineage | null;
    /**
     * The battle tier (S..E) of the capture that brought it aboard: the server's `capture_tier_for_capture`, which
     * /api/ark/life adds to the answer (`capture_tier`). Only for an animal that arrived with a capture of its own: one
     * born on the Ark has none (never its parent's). Absent or null: no chip. Never worked out here from stats.
     */
    capture_tier?: ArkCaptureTier | null;
    /**
     * That capture's hearts (0..3): its lives in the Ark, shown read-only on every card (owner 2026-11-21). The server's
     * `captures.challenge_health`, added by /api/ark/life while `ark_hearts` is on and its bringer holds the card. Null
     * for an animal born on the Ark, or when the server says nothing.
     */
    capture_hearts?: number | null;
    /** One of `capture_hearts` is a half now: a serious wound is still open. Absent: whole hearts. */
    capture_hearts_half?: boolean;
    /**
     * Stats grow from Ark life (STATS-GROW): `voyage_animal_stat_gains_v1`'s answer as the server sent it (the route adds
     * it), decoded by the card's own lazy chunk (`lib/ark-stat-gains.ts`). Null while the switch is off, or nothing earned.
     */
    stat_gains?: unknown;
    /**
     * Practise its Power (owner 12-04; ARK-FOOD's `step_skill`: a done step on the owner's companion of its kind raises
     * its skill on its own, while not steered): sent by /api/ark/life only while that switch is on and only to its
     * owner (incl. its descendants; `ark-step-skill-read.ts`). Absent: no nudge on the card.
     */
    step_skill?: ArkStepSkill | null;
};

/**
 * The owner's practice (`voyage_step_skill.xp`, decayed done steps, 0 for none yet) and its kind's place in the food
 * chain (`voyage_food_links`): practice makes a hunter catch more and prey get caught less (ARK-FOOD measured no change in
 * how long it lives, so the card never says survival).
 */
export type ArkStepSkill = {xp: number; hunts: boolean; hunted: boolean};

export const ARK_CAPTURE_TIERS = ["S", "A", "B", "C", "D", "E"] as const;
export type ArkCaptureTier = (typeof ARK_CAPTURE_TIERS)[number];

/** The server's tier letter, checked: one of S..E, else null. */
export function decodeArkCaptureTier(value: unknown): ArkCaptureTier | null {
    return ARK_CAPTURE_TIERS.find((tier) => tier === value) ?? null;
}

function count(value: unknown): number {
    return whole(value) ?? 0;
}

/** `voyage_animal_life_v1`'s answer, checked. Null when there is none (the function not applied yet, an unknown animal). */
export function decodeArkLife(raw: unknown): ArkLife | null {
    const row = record(raw);
    const id = text(row?.id, 80);
    if (!row || !id) return null;
    const origin = record(row.origin) ?? {};
    const meal = record(row.last_meal);
    const milestones = record(row.milestones);
    const died = record(row.died);
    const revision = record(row.revision);
    const condition = row.condition;
    const ageDays = number(row.ark_age_days);
    const ageYears = number(row.ark_age_years);
    const preyName = text(meal?.prey, 120);
    const breeding = origin.breeding_source;
    const bornTo = (Array.isArray(origin.born_to) ? origin.born_to : []).filter((item) => Boolean(text(record(item)?.label, 60))).slice(0, 4);
    const names = arkLabelHasFounderKey(origin.brought_by) || arkLabelHasFounderKey(row.ancestor_brought_by) || bornTo.some(arkLabelHasFounderKey);
    return {
        id,
        species: text(row.species, 120),
        model_slug: text(row.model_slug, 120),
        status: status(row.status) ?? "present",
        origin: origin.kind === "born"
            ? {
                kind: "born",
                at: text(origin.at, 40),
                parents: Array.from(new Set((Array.isArray(origin.parents) ? origin.parents : []).map((p) => text(p, 80)).filter((p): p is string => Boolean(p)))).slice(0, 2),
                born_to: labels(origin.born_to),
                breeding_source: breeding === "stored" || breeding === "partial" || breeding === "estimate" ? breeding : null,
                from_egg: origin.from_egg === true || record(origin.payload)?.from_egg === true
            }
            : {kind: "arrived", at: text(origin.at, 40), brought_by: label(origin.brought_by), source: arkArrivalSource(origin.source ?? row.source)},
        generation: count(row.generation),
        born_ark_day: number(row.born_ark_day),
        ark_age_days: ageDays !== null && ageDays >= 0 ? ageDays : null,
        ark_age_years: ageYears !== null && ageYears >= 0 ? ageYears : ageDays !== null && ageDays >= 0 ? ageDays / 365 : null,
        condition: condition === "well_fed" || condition === "hungry" || condition === "old" ? condition : null,
        meals: count(row.meals),
        last_meal: preyName ? {at: text(meal?.at, 40), prey: preyName, phrase: text(meal?.phrase, 160)} : null,
        young_raised: count(row.young_raised),
        milestones: {count: count(milestones?.count), latest_at: text(milestones?.latest_at, 40)},
        ancestor_brought_by: label(row.ancestor_brought_by),
        // (Kept populations, decision 444: an animal born aboard that left alive, rehomed, to market or to another zoo.)
        died: died && (died.kind === "eaten" || died.kind === "died_old" || died.kind === "starved" || died.kind === "swatted" || isArkLeftKind(died.kind)) ? {at: text(died.at, 40), kind: died.kind, ...(died.kind === "died_old" && died.unknown === true ? {unknown: true as const, ...(died.wounds === true ? {wounds: true as const} : {})} : {})} : null,
        revision: revision ? {at: text(revision.at, 40), worked: revision.worked === true} : null,
        story_public: decodeArkStory(row.story_public),
        founders: {
            names,
            brought_by: origin.kind === "born" ? null : decodeArkFounder(record(origin.brought_by)?.founder),
            born_to: origin.kind === "born" ? bornTo.map((item) => decodeArkFounder(record(item)?.founder)) : [],
            ancestor: decodeArkFounder(record(row.ancestor_brought_by)?.founder)
        },
        founder_story: origin.kind === "born" ? null : decodeArkFounderStory(row.founder_story),
        // Once it has died it has no condition (the contract's null); the read's band otherwise.
        thrive: died ? null : decodeArkThriveField(row.thrive),
        area: arkArea(row.area),
        lineage: decodeArkLineage(row.lineage),
        // Its own capture's tier only: an animal born aboard never shows one (its parent's is not its own).
        capture_tier: origin.kind === "born" ? null : decodeArkCaptureTier(row.capture_tier),
        capture_hearts: origin.kind !== "born" && typeof row.capture_hearts === "number" && Number.isInteger(row.capture_hearts) && row.capture_hearts >= 0 && row.capture_hearts <= 3 ? row.capture_hearts : null,
        ...(origin.kind !== "born" && row.capture_hearts_half === true ? {capture_hearts_half: true} : {}),
        stat_gains: row.stat_gains ?? null,
        step_skill: decodeStepSkill(row.step_skill)
    };
}

/** ARK-FOOD's step_skill on the life read: an object (the switch on, for its owner); xp a number 0..1000 (else 0). */
function decodeStepSkill(raw: unknown): ArkStepSkill | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const {xp, hunts, hunted} = raw as {xp?: unknown; hunts?: unknown; hunted?: unknown};
    return {xp: typeof xp === "number" && Number.isFinite(xp) && xp > 0 ? Math.min(xp, 1000) : 0, hunts: hunts === true, hunted: hunted === true};
}

/** A deleted account's animals are "brought by" this label (A5): the server's words, said in the reader's language. */
export const ARK_FORMER_VOYAGER = "Former voyager";

/** A bringer's label as the reader reads it: "Former voyager" in their language (A5), a Voyager number as it is. */
export function arkBringerLabel(label: string, former?: string): string {
    return former && label.trim().toLowerCase() === ARK_FORMER_VOYAGER.toLowerCase() ? former : label;
}

/** "Born to the pair brought by Voyager 2 and Voyager 5": the labels joined in the reader's language. */
export function arkJoinLabels(labelsToJoin: string[], locale: string, former?: string): string {
    const unique = Array.from(new Set(labelsToJoin.filter(Boolean).map((label) => arkBringerLabel(label, former))));
    if (unique.length <= 1) return unique[0] ?? "";
    try {
        return new Intl.ListFormat(locale, {style: "long", type: "conjunction"}).format(unique);
    } catch {
        return unique.join(" & ");
    }
}
