/**
 * A recorded event, replayed at its own time (V2; AnimalDex docs/ark/audits/ecosystem-audit-2026-11-18.md §2.4, §5
 * P0-7; decision 389). Pure: from the server's event log (`/api/ark/events`, the public read) and the Ark's read, the
 * plan of one event's replay: when it happened, everyone it names (with the server's own record of each, so whoever
 * is gone now can stand in: `cast.ts`), and what the scene's own live layers are fed to act it.
 *
 * THE RULES
 * - The record decides. Nothing here decides an outcome, picks a partner or moves a time: the event's row is the plan.
 * - No look-ahead (decision 389). Only an event the server has already released is replayed: it must be in the public
 *   log that was read (the drip releases a decided day in pieces; an unreleased piece is not in that read) and its
 *   time must not be after `now`. Everything else the plan reads is at or before the event's own time.
 * - No parallel acting. The plan feeds the layers the live world uses, with the keys the live log gives them
 *   (`live/controller.ts`): `addMatings`, `addBirths`, `addDeaths`, `setMeals`, `addEscapes`, and the scene's own
 *   replay (`play`) for a hatching. The same record, the same key, the same act for every viewer.
 *
 * The kinds: `mated`, `birth`, `death` (`death_old`, `starved`, `swatted`), `extinct` (`extinction`, with the death or meal that
 * caused it), `meal`, `escaped`, `courting` and `contest` (GROWTH v3) are the server's (`voyage_events.kind`). `last_stand` and `released` are NOT written by
 * the server yet (the crisis layer and Release to the Wild, the audit's P0-4 and P1-8): their rows' shape here is
 * provisional and marked so (`provisional`), to be matched to the server's when it writes them.
 * `bout` (GROWTH v4) is no row at all: a wild pair's play bout or contest as the scene's own schedule draws it
 * (`planArkBoutReplay`), a pure function of the shared clock, so the same at that time for every viewer.
 */

import type {ArkSnapshot, ArkAnimal} from "@/ark-scene/types";
import type {ArkCastRecord} from "@/ark-scene/replay/cast";
import {arkActStart, arkActStartOf} from "@/lib/ark-act-hold";
import {escapeHearts, escapeWounded} from "@/ark-scene/live/escape-lines";
import {contestActs, courtActs, type ContestRecord, type CourtRecord} from "@/ark-scene/live/court-lines";
import {biteActs, type BiteRecord} from "@/ark-scene/live/bite-lines";
import {arkEventRows, decodeArkEvents, decodeArkMealEncounter, planArkReplay, type ArkAct, type ArkEvent, type ArkEventAnimal, type ArkMealEncounter} from "@/lib/ark-life";

export const ARK_REPLAY_KINDS = ["mated", "birth", "death", "extinct", "meal", "escaped", "last_stand", "released", "courting", "contest", "bout", "bite"] as const;
export type ArkReplayKind = (typeof ARK_REPLAY_KINDS)[number];

/** The server's kinds a replay can be made of, and the replay each is. */
const KIND_OF: Record<string, ArkReplayKind> = {mated: "mated", birth: "birth", death_old: "death", starved: "death", swatted: "death", extinction: "extinct", meal: "meal", escaped: "escaped", last_stand: "last_stand", released: "released", courting: "courting", contest: "contest", blood_meal: "bite"};
/** Not written by the server yet: the rows are the harness's (and the shape provisional). */
const PROVISIONAL = new Set<ArkReplayKind>(["last_stand", "released"]);

export function isArkReplayKind(value: unknown): value is ArkReplayKind {
    return typeof value === "string" && (ARK_REPLAY_KINDS as readonly string[]).includes(value);
}

export type ArkReplayRole = "pair" | "parent" | "young" | "subject" | "last" | "predator" | "prey" | "rival" | "host";

export type ArkReplayMember = {role: ArkReplayRole; record: ArkCastRecord; /** In the Ark's read now (else it stands in). */ aboard: boolean};

/** What the scene's live layers are fed (each its own input's shape, with the live log's keys). */
export type ArkReplayFeed = {
    matings?: Array<{key: string; a: string; b: string; t0: number}>;
    births?: Array<{key: string; parents: string[]; young: string[]; t0: number}>;
    deaths?: Array<{key: string; animal: ArkEventAnimal; t0: number; cause?: "old" | "starved" | "swatted" | "wounds"}>;
    meals?: Array<Extract<ArkAct, {kind: "meal"}>>;
    /** `hurt`, `hearts`: a wounded escape (a heart spent on a survived attack, `hearts_escape`) and the hearts it has left, for the headline only. */
    escapes?: Array<{key: string; prey: string; predator: string; t0: number; encounter?: ArkMealEncounter; hurt?: true; hearts?: number}>;
    /** A hatching: the scene's own replay act (`play`), a clutch that hatches where the young stand. */
    play?: ArkAct[];
    /**
     * GROWTH v3: a courtship (his display to her, `live-courts.ts`, with the record's outcome when its window closes at
     * once) and a contest (the winner and his rivals, the kind's own clash), each its live row's act (`court-lines.ts`).
     */
    courts?: CourtRecord[];
    contests?: ContestRecord[];
    /**
     * GROWTH v4: a wild pair's play bout or contest, the scene's own schedule's (`ArkSceneHandle.pairBouts`): nothing is
     * fed; the clock pinned to it, the pair meets and plays or spars as it does for every viewer at that time.
     */
    bout?: {recipe: string; activity: "playing" | "sparring"; t1: number};
    /** BLOOD MEALS: a mosquito's bite (`live-bites.ts`), its live row's act (`bite-lines.ts`): she flies to her host, feeds, leaves. */
    bites?: BiteRecord[];
    /** A release: the animal comes ashore at its wild home with the entrance an arrival has; `from`: its record in the zoo it left. */
    release?: {id: string; from: ArkCastRecord | null};
};

export type ArkEventReplay = {
    eventId: string;
    kind: ArkReplayKind;
    /** The server's kind of the row (`death_old`, `extinction`…). */
    eventKind: string;
    /** The event's own time: ISO, and epoch seconds (a meal's or an escape's encounter step when the server gives it). */
    at: string;
    t0: number;
    arkDay: number | null;
    species: {id: string; name: string};
    /** Everyone the event names, the one the camera is about first. */
    cast: ArkReplayMember[];
    /** The last of its kind (the soft ring). */
    marks: string[];
    feed: ArkReplayFeed;
    /** A kind the server does not write yet (see the file's comment). */
    provisional: boolean;
    /** On an extinction: the row that ended the kind (a death's or a meal's event id). */
    causeEventId: string | null;
    /** What the plan could not find (a parent with no record in the log given): said in the recorder's log, never hidden. */
    notes: string[];
    /** On a death: the Ark does not know its cause (AGE-RISK `unknown`): the headline says "cause not known", never old age. */
    unknownCause?: true;
    /** Half hearts: its wounds ended it: the headline says so (with `unknownCause`, which the read still sends beside it). */
    woundsCause?: true;
    /** On a swatted mosquito's death: the host's species name (the row's `other`), for the headline ("A Human swatted a Yellow Fever Mosquito"). */
    hostName?: string;
};

/** Why an event cannot be replayed: `code` for the caller, the message for a person. */
export class ArkReplayUnavailable extends Error {
    constructor(readonly code: "unknown_event" | "not_released" | "not_replayable" | "no_animals", message: string) {
        super(message);
        this.name = "ArkReplayUnavailable";
    }
}

type Row = Record<string, unknown>;
const rowOf = (value: unknown): Row | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Row : null);
const idOf = (row: Row | null): string => (row && (typeof row.id === "number" || typeof row.id === "string") ? String(row.id) : "");
const timeOf = (row: Row | null): number => (row && typeof row.at === "string" ? Date.parse(row.at) : NaN);

/** The public read's `island` and `enclosure` of an event's animal: `ArkEventAnimal` does not carry them. */
function withPlace(record: ArkEventAnimal, raw: unknown): ArkCastRecord {
    const row = rowOf(raw);
    const island = row?.island === "town" || row?.island === "wild" ? row.island : null;
    const enclosure = typeof row?.enclosure === "string" && row.enclosure ? row.enclosure.slice(0, 80) : null;
    const sex = row?.sex === "m" || row?.sex === "f" || row?.sex === null ? row.sex : undefined;
    return {...record, island, enclosure, ...(sex !== undefined ? {sex} : {})};
}

/** An animal of the read as an event would name it (one a row does not describe: a living parent). */
export function recordOfAboard(animal: ArkAnimal): ArkCastRecord {
    return {
        id: animal.id,
        species_profile_id: animal.species_profile_id,
        name: animal.name,
        model_slug: animal.model_slug,
        zone: animal.zone,
        arrived_at: animal.arrived_at || null,
        origin: animal.origin ?? null,
        generation: animal.generation ?? null,
        slot: animal.slot ?? null,
        slot_rank: animal.slot_rank ?? null,
        activity: animal.activity ?? null,
        sociality: animal.sociality ?? null,
        status: "present",
        thrive: animal.thrive ?? null,
        area: animal.area ?? null,
        island: animal.island ?? null,
        enclosure: animal.enclosure ?? null,
        ...(animal.sex !== undefined ? {sex: animal.sex} : {})
    };
}

/**
 * The plan of one event's replay. `raw`: the event log as the server answers it (`{events}` or the rows), which must
 * hold the event. `now` (ms): nothing after it is replayed. Throws `ArkReplayUnavailable` with the reason.
 */
export function planArkEventReplay(eventId: string | number, raw: unknown, snapshot: ArkSnapshot | null, options: {now: number}): ArkEventReplay {
    const wanted = String(eventId).trim();
    const rows = arkEventRows(raw).map(rowOf).filter((row): row is Row => Boolean(row));
    const row = rows.find((candidate) => idOf(candidate) === wanted) ?? null;
    if (!row || !wanted) throw new ArkReplayUnavailable("unknown_event", `Event ${wanted || "(none)"} is not in the event log that was read (the public log reaches 30 days back, released events only)`);
    const atMs = timeOf(row);
    const rowKind = typeof row.kind === "string" ? row.kind : "";
    // A survived close call (AGE-RISK `closeCall`) is a `death_old` row, but nothing died: there is no dying act to replay.
    if (rowKind === "death_old" && (row.closeCall === true || rowOf(row.payload)?.closeCall === true)) throw new ArkReplayUnavailable("not_replayable", `Event ${wanted} is a close call that was survived: nothing died, so there is no death to replay`);
    const kind = KIND_OF[rowKind];
    if (!kind) throw new ArkReplayUnavailable("not_replayable", `Event ${wanted} is "${rowKind}": only ${Object.keys(KIND_OF).join(", ")} are replayed`);
    // No look-ahead: an event not yet released is never in the public read; one dated after now is refused all the same.
    if (!Number.isFinite(atMs) || atMs > options.now) throw new ArkReplayUnavailable("not_released", `Event ${wanted} is not released yet: nothing ahead of now is replayed`);

    const aboard = new Map((snapshot?.animals ?? []).map((animal) => [animal.id, animal]));
    // (Read as an arrival: the same decoder, `decodeArkEvents`, gives a row's two animals whatever its kind, the ones
    // `ARK_EVENT_KINDS` does not list too: `escaped`, and the provisional kinds.)
    const decodeAnimals = (source: Row): {animal: ArkCastRecord | null; other: ArkCastRecord | null; event: ArkEvent | null} => {
        const event = decodeArkEvents([{...source, kind: "arrival"}], snapshot)[0] ?? null;
        return {animal: event?.animal ? withPlace(event.animal, source.animal) : null, other: event?.other ? withPlace(event.other, source.other) : null, event};
    };
    const decodeOwn = (source: Row): ArkEvent | null => decodeArkEvents([source], snapshot)[0] ?? null;
    const earlier = rows.filter((candidate) => timeOf(candidate) <= atMs).sort((a, b) => timeOf(b) - timeOf(a) || Number(b.id) - Number(a.id));
    const notes: string[] = [];
    /** The newest record of an animal at or before the event (never after it), else as it is aboard now. */
    const recordOf = (id: string): ArkCastRecord | null => {
        for (const candidate of earlier) {
            const animal = rowOf(candidate.animal);
            const other = rowOf(candidate.other);
            if (animal?.id !== id && other?.id !== id) continue;
            const decoded = decodeAnimals(candidate);
            const found = decoded.animal?.id === id ? decoded.animal : decoded.other?.id === id ? decoded.other : null;
            if (found) return found;
        }
        const living = aboard.get(id);
        return living ? recordOfAboard(living) : null;
    };
    const member = (role: ArkReplayRole, record: ArkCastRecord): ArkReplayMember => ({role, record, aboard: aboard.has(record.id)});
    const own = decodeAnimals(row);
    const species = {id: typeof row.species_profile_id === "string" ? row.species_profile_id : own.animal?.species_profile_id ?? "", name: typeof row.species === "string" && row.species ? row.species : own.animal?.name ?? ""};
    const base = {eventId: wanted, kind, eventKind: rowKind, at: new Date(atMs).toISOString(), arkDay: typeof row.ark_day === "number" && Number.isFinite(row.ark_day) ? row.ark_day : null, species, provisional: PROVISIONAL.has(kind), causeEventId: null as string | null, notes};
    const t0 = atMs / 1000;
    const none = (what: string): never => {
        throw new ArkReplayUnavailable("no_animals", `Event ${wanted} (${rowKind}) ${what}`);
    };

    switch (kind) {
        case "mated": {
            const parents = own.event?.parents ?? [];
            const a = own.animal ?? (parents[0] ? recordOf(parents[0]) : null);
            const b = own.other ?? (parents[1] ? recordOf(parents[1]) : null);
            if (!a || !b || a.id === b.id) return none("does not name its two animals");
            return {...base, t0, cast: [member("pair", a), member("pair", b)], marks: [], feed: {matings: [{key: `mated:${wanted}`, a: a.id, b: b.id, t0}]}};
        }
        case "birth": {
            // The litter: every birth row of the same moment and parents (one act, as the live log and the replay make it).
            const event = decodeOwn(row);
            if (!event?.animal) return none("does not name its young");
            const parentsKey = [...event.parents].sort().join(",");
            const litterRows = rows.filter((candidate) => candidate.kind === "birth" && candidate.at === row.at);
            const litter = litterRows.map((candidate) => ({candidate, event: decodeOwn(candidate)})).filter((item) => item.event?.animal && [...item.event.parents].sort().join(",") === parentsKey && item.event.from_egg === event.from_egg);
            const young = litter.map((item) => withPlace(item.event!.animal!, item.candidate.animal));
            const parents: ArkCastRecord[] = [];
            for (const id of event.parents) {
                const record = recordOf(id);
                if (record) parents.push(record);
                else notes.push(`Parent ${id} has no record in the log given and is not aboard: it is not in the cast`);
            }
            const cast = [...parents.map((record) => member("parent", record)), ...young.map((record) => member("young", record))];
            if (event.from_egg) {
                const acts = planArkReplay(litter.map((item) => item.event!), Number.MAX_SAFE_INTEGER).acts.filter((act) => act.kind === "birth");
                return {...base, t0, cast, marks: [], feed: {play: acts}};
            }
            if (!parents.length) return none("names no parent the log given has a record of: a live birth is acted by its mother");
            // (V1: a live birth begins once the record is out, `ark-act-hold.ts`, as the live world acts it.)
            const from = arkActStart(t0, null, `birth:${parentsKey}`);
            return {...base, t0: from, cast, marks: [], feed: {births: [{key: `birth:${event.at}:${parentsKey}`, parents: [...event.parents], young: young.map((record) => record.id), t0: from}]}};
        }
        case "death": {
            if (!own.animal) return none("does not name its animal");
            // (V1: the dying act begins once the record is out, `ark-act-hold.ts`, as the live world acts it.)
            const from = arkActStart(t0, null, `death:${wanted}`);
            const unknown = rowKind === "death_old" && (row.unknown === true || rowOf(row.payload)?.unknown === true);
            const wounds = unknown && (row.wounds === true || Boolean(rowOf(row.payload)?.wounds));
            return {...base, t0: from, cast: [member("subject", own.animal)], marks: [], ...(unknown ? {unknownCause: true as const} : {}), ...(wounds ? {woundsCause: true as const} : {}), ...(rowKind === "swatted" && own.other?.name ? {hostName: own.other.name} : {}), feed: {deaths: [{key: `death:${wanted}`, animal: own.animal, t0: from, ...(rowKind === "starved" ? {cause: "starved" as const} : rowKind === "swatted" ? {cause: "swatted" as const} : {})}]}};
        }
        case "extinct": {
            // The row that ended the kind: its last death or the meal its last one was eaten in, at or just before the extinction.
            const speciesId = species.id;
            const cause = earlier.find((candidate) => {
                if (candidate === row || atMs - timeOf(candidate) > 3_600_000) return false;
                const animal = rowOf(candidate.animal);
                const other = rowOf(candidate.other);
                if (candidate.kind === "death_old" || candidate.kind === "starved" || candidate.kind === "swatted") return Boolean(speciesId) && animal?.species_profile_id === speciesId;
                return candidate.kind === "meal" && Boolean(speciesId) && other?.species_profile_id === speciesId;
            }) ?? null;
            if (!cause) return none(`is the extinction of ${species.name || "a kind"}, and the log given does not hold the death or meal that ended it`);
            const ended = decodeAnimals(cause);
            const causeT = arkActStart(timeOf(cause) / 1000);
            if (cause.kind === "meal") {
                const meal = planArkReplay([decodeOwn(cause)].filter((event): event is ArkEvent => Boolean(event)), 1).acts.find((act): act is Extract<ArkAct, {kind: "meal"}> => act.kind === "meal");
                if (!meal || !ended.animal || !ended.other) return none("ended in a meal that does not name its two animals");
                return {...base, t0: arkActStartOf(meal.at, meal.encounter?.t), causeEventId: idOf(cause), cast: [member("last", ended.other), member("predator", ended.animal)], marks: [ended.other.id], feed: {meals: [{...meal, extinct: true}]}};
            }
            if (!ended.animal) return none("ended in a death that does not name its animal");
            return {...base, t0: causeT, causeEventId: idOf(cause), cast: [member("last", ended.animal)], marks: [ended.animal.id], feed: {deaths: [{key: `death:${idOf(cause)}`, animal: ended.animal, t0: causeT}]}};
        }
        case "meal": {
            const event = decodeOwn(row);
            const meal = event ? planArkReplay([event], 1).acts.find((act): act is Extract<ArkAct, {kind: "meal"}> => act.kind === "meal") : undefined;
            if (!meal || !own.animal || !own.other) return none("does not name the hunter and its prey");
            // (V1: the chase begins once the record is out, `ark-act-hold.ts`, as the live world acts it.)
            return {...base, t0: arkActStartOf(meal.at, meal.encounter?.t), cast: [member("predator", own.animal), member("prey", own.other)], marks: [], feed: {meals: [meal]}};
        }
        case "escaped": {
            // The prey is the row's animal, the hunter its other (`ark-ecology/encounter.ts`).
            if (!own.animal || !own.other) return none("does not name the prey and the hunter");
            const encounter = decodeArkMealEncounter(row.encounter ?? rowOf(row.payload)?.encounter);
            const step = arkActStart(t0, encounter?.t);
            const hurt = escapeWounded(row);
            const hearts = hurt ? escapeHearts(row) : undefined;
            return {...base, t0: step, cast: [member("prey", own.animal), member("predator", own.other)], marks: [], feed: {escapes: [{key: `escaped:${wanted}`, prey: own.animal.id, predator: own.other.id, t0: step, ...(encounter ? {encounter} : {}), ...(hurt ? {hurt: true as const} : {}), ...(hearts !== undefined ? {hearts} : {})}]}};
        }
        case "last_stand": {
            // Provisional: the last of its kind in the wild (the row's animal), and a predator of it in reach when the row names one.
            if (!own.animal) return none("does not name the last animal");
            return {...base, t0, cast: [member("last", own.animal), ...(own.other ? [member("predator", own.other)] : [])], marks: [own.animal.id], feed: {}};
        }
        case "courting": {
            // GROWTH v3: his display to her, as the live world acts the row (the same key, so a live act and a replay are one).
            const court = courtActs([row], 0)[0];
            // (ANIMATIONS 12-05, a peafowl replay: the row says which is which. One the read gives no sex (a stand-in) is
            // drawn as its part, his display to her, never its seeded look (a hen in his blue, or raising a train). A kind
            // the read says breeds otherwise (`reproduction`) is left as it is.)
            const otherwise = (slug: string | null) => (snapshot?.animals ?? []).some((animal) => animal.model_slug === slug && animal.reproduction !== undefined);
            const asPart = (record: ArkCastRecord | null, sex: "m" | "f"): ArkCastRecord | null => (record && record.sex === undefined && !otherwise(record.model_slug) ? {...record, sex} : record);
            const male = court ? asPart(recordOf(court.male), "m") : null;
            const female = court ? asPart(recordOf(court.female), "f") : null;
            if (!court || !male || !female) return none("does not name the pair, or has no courtship of its own");
            return {...base, t0: court.t0, cast: [member("pair", male), member("pair", female)], marks: [], feed: {courts: [court]}};
        }
        case "contest": {
            const contest = contestActs([row], 0)[0];
            const winner = contest ? recordOf(contest.winner) : null;
            const rivals = (contest?.rivals ?? []).map(recordOf).filter((record): record is ArkCastRecord => Boolean(record));
            if (!contest || !winner || !rivals.length) return none("does not name the winner and a rival");
            return {...base, t0: contest.t0, cast: [member("subject", winner), ...rivals.map((record) => member("rival", record))], marks: [], feed: {contests: [contest]}};
        }
        case "bite": {
            // BLOOD MEALS: her flight to her host, the meal and her leaving, as the live world acts the row (the same key).
            const bite = biteActs([row], 0)[0];
            const mosquito = bite ? recordOf(bite.mosquito) : null;
            const host = bite ? recordOf(bite.host) : null;
            if (!bite || !mosquito || !host) return none("does not name the mosquito and her host");
            return {...base, t0: bite.t0, cast: [member("subject", mosquito), member("host", host)], marks: [], feed: {bites: [bite]}};
        }
        case "bout":
            // (No row of the log is a bout: `planArkBoutReplay`.)
            return none("is not a row a replay is made of");
        case "released": {
            // Provisional: the row's animal as it is in the wild now; `payload.from`, its record in the zoo it left.
            if (!own.animal) return none("does not name the animal released");
            const fromRaw = rowOf(rowOf(row.payload)?.from) ?? rowOf(row.from);
            const from = fromRaw ? decodeAnimals({...row, animal: {...fromRaw, id: own.animal.id}, other: null}).animal : null;
            return {...base, t0, cast: [member("subject", own.animal)], marks: [], feed: {release: {id: own.animal.id, from}}};
        }
    }
}

/** GROWTH v4: a wild pair's bout as the scene's schedule draws it (`ArkSceneHandle.pairBouts`, `ArkPairBout`). */
export type ArkBout = {id: string; other: string; recipe: string; activity: "playing" | "sparring"; t0: number; t1: number};

/**
 * GROWTH v4: the replay of a wild pair's play bout or contest at its time (`kind: "bout"`): the two as the Ark's read
 * has them now (the schedule that drew the meeting is today's roster's: no `asOf`), nothing fed. No look-ahead: a bout
 * after `now` is refused, as an unreleased event is.
 */
export function planArkBoutReplay(bout: ArkBout, snapshot: ArkSnapshot | null, options: {now: number}): ArkEventReplay {
    const eventId = `bout-${Math.round(bout.t0)}`;
    if (!Number.isFinite(bout.t0) || bout.t0 * 1000 > options.now) throw new ArkReplayUnavailable("not_released", `Bout ${eventId} is ahead of now: nothing ahead of now is replayed`);
    const aboard = new Map((snapshot?.animals ?? []).map((animal) => [animal.id, animal]));
    const a = aboard.get(bout.id);
    const b = aboard.get(bout.other);
    if (!a || !b || a.id === b.id) throw new ArkReplayUnavailable("no_animals", `Bout ${eventId}: its two animals are not both aboard now`);
    const member = (animal: ArkAnimal): ArkReplayMember => ({role: bout.activity === "sparring" ? "rival" : "pair", record: recordOfAboard(animal), aboard: true});
    return {
        eventId,
        kind: "bout",
        eventKind: bout.recipe,
        at: new Date(bout.t0 * 1000).toISOString(),
        t0: bout.t0,
        arkDay: null,
        species: {id: a.species_profile_id, name: a.name},
        cast: [member(a), member(b)],
        marks: [],
        feed: {bout: {recipe: bout.recipe, activity: bout.activity, t1: bout.t1}},
        provisional: false,
        causeEventId: null,
        notes: []
    };
}

/** Every model the replay's cast needs, each once (asked for before the first frame). */
export function arkReplayModels(replay: ArkEventReplay): string[] {
    return Array.from(new Set(replay.cast.map((member) => member.record.model_slug)));
}

/** The replayable events of a log, newest first: for the recorder's `--replay list` and the harness. Nothing after `now`. */
export function arkReplayableEvents(raw: unknown, now: number): Array<{id: string; kind: ArkReplayKind; eventKind: string; at: string; species: string}> {
    const out: Array<{id: string; kind: ArkReplayKind; eventKind: string; at: string; species: string}> = [];
    for (const item of arkEventRows(raw)) {
        const row = rowOf(item);
        const kind = row && typeof row.kind === "string" ? KIND_OF[row.kind] : undefined;
        const at = timeOf(row);
        if (!row || !kind || !Number.isFinite(at) || at > now || !idOf(row)) continue;
        out.push({id: idOf(row), kind, eventKind: String(row.kind), at: String(row.at), species: typeof row.species === "string" ? row.species : String(rowOf(row.animal)?.name ?? "")});
    }
    return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || Number(b.id) - Number(a.id));
}
