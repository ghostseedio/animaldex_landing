/**
 * The Ark's live log (owner, 2026-11-11: "maybe a log on-screen to show what's happening e.g. any animals getting
 * eaten, any mating happening etc."). Pure: the scene's DOM log (`src/ark-scene/live/log-view.ts`), on /ark and
 * in the apps' embed, draws what this decides.
 *
 * Two sources, never mixed up:
 * - **The Ark's record** (`server`): the server's event log (`voyage_events_since_v1`, decoded by
 *   `decodeArkEvents`): arrivals, pairs that mated (just before their young or eggs), births and hatchings,
 *   clutches laid, meals (the predator named), deaths of old age, starvation, a mosquito swatted, a kind gone. The server decides every one of them; this only says them.
 * - **Seen** (`seen`): behaviour the shared deterministic layers are showing right now near the camera, in view
 *   (the recipes' courtship, rival contests, fishing catches of the ambient fish, nest building; the reactive
 *   layer's alarm calls). Said in the present tense, marked "Seen", never a server fact, and never a change in
 *   who is aboard.
 * - **Now** (`now`, decision 240): the notable moments the behaviour schedule starts anywhere on the Ark, near the
 *   camera or far from it (`src/ark-scene/animal-status.ts` pickMoment: a lion setting out to hunt, a weaver building
 *   its nest, a herd going down to water, a young one playing; under encounter hunting, a predator's forays as the
 *   server's next hunt comes). At most one a few seconds, chosen from the shared clock and the animals' ids, so every
 *   viewer reads the same lines. Marked "Now", lighter than the record, never a server fact.
 *
 * Privacy: a line names species only. Never a bringer's label or name, never a person, never a place.
 *
 * Rate: at most a few lines at once, each fading after a while; repeats within a short window fold into one line
 * with a count ("3 House Sparrows came aboard"), a burst bigger than the log ends in "+N more", and seen lines
 * come no more often than one every few seconds.
 */

import type {ArkHappening, ArkZone} from "@/ark-scene/types";
import type {ScheduleMomentKind} from "@/ark-scene/animal-status";
import type {ArkEvent, ArkEventAnimal} from "@/lib/ark-life";
import {ARK_ACTIVITY_ENGLISH, type ArkActivityKey, type ArkActivityWords} from "@/lib/ark-animal-status";
import {pluralAnimalName} from "@/lib/ark-population";
import {ARK_REPLAY_LONE_ENGLISH, fillArkWords, type ArkWords} from "@/lib/ark-words";
import {ARK_LIVE_ENGLISH} from "@/lib/ark-live-words";

// In its own module so the page's first JavaScript needn't carry the live log (docs/ark/lazy-loading.md).
export {arkNewArrivals} from "@/lib/ark-new-arrivals";

/**
 * (`crisis`, `saved`, `wildGone`, `toCare`: the crisis layer's records (AnimalDex E4), said by `ark-scene/live/crisis-lines.ts`
 * with the scene, never in the Ark page's static JavaScript: a kind down to a few in the wild, out of danger again, none
 * left in the wild, and a recovering animal now in the zoo's care.)
 */
export type ArkLiveServerKind = "arrival" | "mated" | "birth" | "hatched" | "laid" | "meal" | "death" | "starved" | "swatted" | "extinction" | "revived" | "gone" | "crisis" | "saved" | "wildGone" | "toCare" | "bite" | "overheard";
export type ArkLiveSeenKind = "courting" | "contest" | "fishing" | "nest" | "alarm";
export type ArkLiveKind = ArkLiveServerKind | ArkLiveSeenKind | ScheduleMomentKind | "more";
export type ArkLiveSource = "server" | "seen" | "now";

/** Where a line's tap flies the camera: the animal itself when it is aboard, else one of its kind, else its zone. */
export type ArkLiveFocus = {animalId: string | null; speciesId: string | null; zone: ArkZone | null};

export type ArkLiveItem = {
    /** Unique: the event's id, or the seen episode's. */
    id: string;
    kind: ArkLiveKind;
    source: ArkLiveSource;
    /** What folds repeats into one line: the kind and the species (a meal: both species). */
    key: string;
    /** The species' name (the predator's, for a meal; the caller's, for an alarm). */
    animal: string;
    /** The prey, for a meal; the host, for a swatted mosquito (null when the read names none). */
    other: string | null;
    /** How many: young in a litter, animals in a grouped line, events folded in. */
    count: number;
    /** A clutch's eggs, when the server says. */
    eggs: number | null;
    /** A schedule moment's group (a herd going down to water): how many. */
    group?: number | null;
    /** A schedule moment's activity (`ark.activity`): what it set about. */
    activity?: ArkActivityKey | null;
    /**
     * Hearts are lives (behind the server's `ark_hearts`): the hearts its card has left, on a death it recovers from
     * ("· 2 ♥ left") and on its return ("is back, 2 ♥ left"). Absent with hearts off: the line reads as before.
     */
    hearts?: number | null;
    /** A return from old age: a young adult again. */
    young?: boolean;
    /**
     * A heart is a survived attack (behind the server's `hearts_escape`, docs/ark/hearts-escape.md): `hurt`, an `escaped` row the
     * server says is a wounded escape (it lies up and returns; `hearts` are its hearts left); `lost`, a logging recovery
     * said as a lost home, not a death. Absent with the switch off: the lines read as before.
     */
    hurt?: true;
    lost?: true;
    /**
     * AGE-RISK (docs/ark/age-risk.md, behind the server's `age_risk`): a clock death the Ark cannot call old age ("died, cause not
     * known"), never folded with the deaths of old age. A survived close call is its own line, `say: "closeCall"` (`hearts-lines.ts`).
     */
    unknown?: true;
    /** Half hearts: a death by its wounds (`ArkEvent.wounds`), beside `unknown`. */
    wounds?: true;
    /** A human's old-age death (decision 442): said gently, "died peacefully of old age". */
    peaceful?: boolean;
    /** An `extinction` the server says is a lone life (`lone_life`: the only one of its kind ever aboard), not a population lost. */
    loneLife?: true;
    /** REAL-REPRODUCTION (decision 440): a breeding said its kind's own way (a spawning night, a pair's spawn, amplexus, a father's pouch, a split). */
    way?: ArkLiveWay;
    /** A meal that ends a hunt seen setting out (`src/ark-scene/live/hunt-outcome.ts`): said as "caught". */
    hunted?: boolean;
    /** ARK-WEBS: a meal the server says was caught in the hunter's web (`encounter.web`): said as "caught ... in its web". */
    web?: boolean;
    /** A kind's dormant season beginning or ending (`src/ark-scene/live/dormancy-lines.ts`): said with its own words. */
    /** (`signature`: a saved signature move, AnimalDex SIG-EVENTS, `src/ark-scene/live/signature-events.ts`.) */
    say?: "dormant" | "woke" | "escaped" | "rescued" | "closeCall" | "deforested" | "dated" | "moved_in" | "released" | "signature" | "cacheRehidden" | "cacheStolen" | "mate_found" | "food_journey" | "home_journey" | "courting" | "contest" | "power" | "bloodMeal" | "huntAbandoned";
    /** POWERS IN THE ARK (`src/ark-scene/live/power-moments.ts`): the kind's Power its row shows, and how it shows here (English). */
    power?: {name: string; how: string | null};
    /** COURTSHIP and CONTESTS (`src/ark-scene/live/court-lines.ts`): a pair bred before courting again; a contest's system and its rivals' number. */
    court?: {again?: boolean; system?: "contest" | "rut" | "lek" | "harem"; rivals?: number};
    /** A species' own sentence for what it is seen doing (`src/ark-scene/live/signature-lines.ts`): said as it is. */
    line?: string;
    /**
     * V1: how long the line stays once shown (ms), when longer than its kind's own: a line whose act is still to be
     * watched (a held chase begins a minute after its record, `ark-act-hold.ts`) is there to be tapped until it has begun.
     */
    stay?: number;
    focus: ArkLiveFocus;
};

/** A line on screen: an item, when it came in, and when it last grew. */
export type ArkLiveLine = ArkLiveItem & {shownAt: number; updatedAt: number};

// MARK: The Ark's record

function speciesOf(animal: Pick<ArkEventAnimal, "species_profile_id" | "model_slug">): string {
    return animal.species_profile_id || `slug:${animal.model_slug}`;
}

function focusOn(animal: ArkEventAnimal | null): ArkLiveFocus {
    return {animalId: animal?.id ?? null, speciesId: animal ? speciesOf(animal) : null, zone: animal?.zone ?? null};
}

/**
 * The server's events as log items, oldest first. A meal and its `eaten` row are one item (the predator named);
 * a litter is one item with its young counted; milestones, hunger, feeding and revisions are not said.
 */
export function arkLiveServerItems(events: readonly ArkEvent[]): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    const litters = new Map<string, ArkLiveItem>();
    // The eaten one's hearts (its `eaten` row's `payload.lives`) ride on its meal's line.
    const eatenLives = new Map<string, number>();
    for (const event of events) if (event.kind === "eaten" && event.animal && event.lives && !event.lives.final) eatenLives.set(event.animal.id, event.lives.heartsLeft);
    for (const event of events) {
        const animal = event.animal;
        switch (event.kind) {
            case "arrival":
                if (animal) items.push({id: event.id, kind: "arrival", source: "server", key: `arrival:${speciesOf(animal)}`, animal: animal.name, other: null, count: 1, eggs: null, focus: focusOn(animal)});
                break;
            case "birth": {
                if (!animal) break;
                const kind = event.from_egg ? "hatched" : "birth";
                const litterKey = `${kind}|${event.at}|${[...event.parents].sort().join(",")}`;
                const litter = litters.get(litterKey);
                if (litter) {
                    litter.count++;
                    break;
                }
                // (REAL-REPRODUCTION: young from a father's pouch, or split off one parent, are said so.)
                const way = event.way === "pouch" ? "pouchFry" : event.way === "alone" && !event.from_egg ? "split" : null;
                const item: ArkLiveItem = {id: event.id, kind, source: "server", key: `${kind}:${speciesOf(animal)}${way ? `:${way}` : ""}`, animal: animal.name, other: null, count: 1, eggs: null, ...(way ? {way} : {}), focus: focusOn(animal)};
                litters.set(litterKey, item);
                items.push(item);
                break;
            }
            case "mated": {
                // A pair bred: one line, before its young or eggs (the server writes it first).
                const name = animal?.name || event.species?.name || "";
                const species = animal ? speciesOf(animal) : event.species?.id || null;
                const way = arkLiveWayOf(event.way);
                if (name) items.push({id: event.id, kind: "mated", source: "server", key: `mated:${species ?? name}${way ? `:${way}` : ""}`, animal: name, other: null, count: 1, eggs: null, ...(way ? {way} : {}), focus: {animalId: event.parents[0] ?? animal?.id ?? null, speciesId: species, zone: animal?.zone ?? null}});
                break;
            }
            case "laid":
                if (animal) items.push({id: event.id, kind: "laid", source: "server", key: `laid:${speciesOf(animal)}`, animal: animal.name, other: null, count: 1, eggs: event.eggs, focus: {...focusOn(animal), animalId: event.parents[0] ?? animal.id}});
                break;
            case "meal": {
                if (!animal || !event.other) break;
                const hearts = eatenLives.get(event.other.id);
                items.push({id: event.id, kind: "meal", source: "server", key: `meal:${speciesOf(animal)}:${speciesOf(event.other)}${hearts !== undefined ? `:h${event.other.id}` : ""}`, animal: animal.name, other: event.other.name, count: 1, eggs: null, ...(hearts !== undefined ? {hearts} : {}), ...(event.web ? {web: true} : {}), focus: focusOn(animal)});
                break;
            }
            case "swatted": {
                // A mosquito killed by the host it came to bite (`other`): one line per event, its own, the hearts left on one it recovers from.
                if (!animal) break;
                const hearts = event.lives && !event.lives.final ? event.lives.heartsLeft : undefined;
                items.push({id: event.id, kind: "swatted", source: "server", key: `swatted:${speciesOf(animal)}:${event.other ? speciesOf(event.other) : ""}${hearts !== undefined ? `:h${animal.id}` : ""}`, animal: animal.name, other: event.other?.name ?? null, count: 1, eggs: null, ...(hearts !== undefined ? {hearts} : {}), focus: {...focusOn(animal), animalId: null}});
                break;
            }
            case "death_old":
            case "starved": {
                if (!animal) break;
                // One it recovers from is its own line (never folded into "3 died of old age"), with its hearts left.
                const hearts = event.lives && !event.lives.final ? event.lives.heartsLeft : undefined;
                // AGE-RISK: a survived close call is not a death: its own line, alive (`hearts-lines.ts` says it). One whose cause the Ark does not know is said so, never as old age.
                if (event.kind === "death_old" && event.closeCall) {
                    items.push({id: event.id, kind: "revived", say: "closeCall", source: "server", key: `closeCall:${speciesOf(animal)}:${animal.id}`, animal: animal.name, other: null, count: 1, eggs: null, ...(hearts !== undefined ? {hearts} : {}), focus: focusOn(animal)});
                    break;
                }
                const unknown = event.kind === "death_old" && event.unknown === true;
                const wounds = event.kind === "death_old" && event.wounds === true;
                items.push({id: event.id, kind: event.kind === "starved" ? "starved" : "death", source: "server", key: `${wounds ? "death_wounds" : unknown ? "death_unknown" : event.kind}:${speciesOf(animal)}${hearts !== undefined ? `:h${animal.id}` : ""}`, animal: animal.name, other: null, count: 1, eggs: null, ...(hearts !== undefined ? {hearts} : {}), ...(unknown ? {unknown: true as const} : {}), ...(wounds ? {wounds: true as const} : {}), ...(event.kind === "death_old" && animal.model_slug === "human" ? {peaceful: true} : {}), focus: {...focusOn(animal), animalId: null}});
                break;
            }
            case "revived":
                // Back from recovering, at its home: the camera may fly to it (it is aboard again).
                if (animal) items.push({id: event.id, kind: "revived", source: "server", key: `revived:${animal.id}`, animal: animal.name, other: null, count: 1, eggs: null, hearts: event.lives?.heartsLeft ?? null, young: event.lives?.ageReset === true, focus: focusOn(animal)});
                break;
            case "revive_failed":
                if (animal) items.push({id: event.id, kind: "gone", source: "server", key: `gone:${animal.id}`, animal: animal.name, other: null, count: 1, eggs: null, focus: {...focusOn(animal), animalId: null}});
                break;
            case "extinction": {
                const name = event.species?.name || animal?.name || "";
                if (name) items.push({id: event.id, kind: "extinction", source: "server", key: `extinction:${event.species?.id || name}`, animal: name, other: null, count: 1, eggs: null, ...(event.lone_life ? {loneLife: true as const} : {}), focus: {animalId: null, speciesId: null, zone: animal?.zone ?? null}});
                break;
            }
            default:
                // `eaten` is the meal's other half; milestones, hunger, feeding and revisions are not said.
                break;
        }
    }
    return items;
}

/** The animals a snapshot gained, as items: what the log says when the server's event log can't be read. */
export function arkLiveArrivalsFromSnapshot(animals: ReadonlyArray<{id: string; species_profile_id: string; model_slug: string; name: string; zone: ArkZone; origin?: "arrived" | "born"}>): ArkLiveItem[] {
    return animals.map((animal) => {
        const kind = animal.origin === "born" ? "birth" : "arrival";
        const species = animal.species_profile_id || `slug:${animal.model_slug}`;
        return {id: `new:${animal.id}`, kind, source: "server", key: `${kind}:${species}`, animal: animal.name, other: null, count: 1, eggs: null, focus: {animalId: animal.id, speciesId: species, zone: animal.zone}};
    });
}

// MARK: Seen

/** What the scene reports near the camera (`ArkSceneHandle.seen`): visible animals running one of the logged recipes. */
export type ArkSeenAct = {id: string; name: string; speciesId: string; zone: ArkZone; recipe: string; episode: string; block: string; /** It has a fish now (the catch came off, or it carries one). */ fish: boolean; /** Its species' own sentence for this recipe (`src/ark-scene/live/signature-lines.ts`), when it has one. */ line?: string; /** ARK-ANTS: said in the reader's words (`ark.live[key]`, 45 languages), `other` the food's name. */ words?: {key: string; other: string | null}};
/** An alarm call by a visible animal near the camera (the reactive layer), with what it called about when known. */
export type ArkSeenAlarm = {id: string; name: string; speciesId: string; zone: ArkZone; at: number; threat: string | null};
export type ArkSeenNow = {acts: ArkSeenAct[]; alarms: ArkSeenAlarm[]};

const SEEN_RECIPES: Record<string, Exclude<ArkLiveSeenKind, "alarm">> = {
    court_display: "courting",
    court_dance: "courting",
    strut_display: "courting",
    antler_clash: "contest",
    horn_clash: "contest",
    jaw_spar: "contest",
    box_spar: "contest",
    lizard_contest: "contest",
    wrestle: "contest",
    perch_plunge: "fishing",
    air_plunge: "fishing",
    talon_grab: "fishing",
    wade_spear: "fishing",
    bill_sweep: "fishing",
    pouch_scoop: "fishing",
    surface_dive: "fishing",
    chase_fish: "fishing",
    river_fish: "fishing",
    nest_build: "nest",
    beach_nest: "nest"
};

/** The blocks that are the thing itself (not the walk to it): a display or a dance, a clash, carrying or placing material. */
const SEEN_BLOCKS: Record<Exclude<ArkLiveSeenKind, "alarm" | "fishing">, ReadonlySet<string>> = {
    courting: new Set(["display", "dance"]),
    contest: new Set(["fight", "clash", "box", "rear"]),
    nest: new Set(["pick_up", "place", "dig"])
};

/** The log's kind for a recipe, or null when it isn't one the log says (the scene asks this per visible actor). */
export function arkSeenKind(recipe: string): Exclude<ArkLiveSeenKind, "alarm"> | null {
    return SEEN_RECIPES[recipe] ?? null;
}

/** Seen episodes already said (bounded), so one courtship or one catch is one line however long it is in view. */
export class ArkSeenMemory {
    private readonly said = new Set<string>();
    constructor(private readonly max = 400) {}
    has(id: string): boolean {
        return this.said.has(id);
    }
    add(id: string) {
        this.said.add(id);
        if (this.said.size > this.max) this.said.delete(this.said.values().next().value as string);
    }
}

/**
 * New seen items from what the scene reports now: an episode is said once, when its characteristic part is in
 * view (a fishing episode only once it has its fish); an alarm call once. Pair episodes (two rivals, a courting
 * pair) share one episode, so they are one line.
 */
export function arkSeenItems(now: ArkSeenNow, memory: ArkSeenMemory): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const act of now.acts) {
        const kind = arkSeenKind(act.recipe);
        if (!kind) continue;
        const shown = kind === "fishing" ? act.fish : SEEN_BLOCKS[kind].has(act.block);
        const id = `seen:${act.episode}`;
        if (!shown || memory.has(id)) continue;
        memory.add(id);
        items.push({id, kind, source: "seen", key: `${kind}:${act.speciesId}`, animal: act.name, other: null, count: 1, eggs: null, focus: {animalId: act.id, speciesId: act.speciesId, zone: act.zone}});
    }
    // An alarm: once a minute at most for one caller and one threat (a herd keeps calling while the danger stays).
    for (const call of now.alarms) {
        const id = `seen:alarm:${call.id}:${call.threat ?? ""}:${Math.floor(call.at / 60)}`;
        if (memory.has(id)) continue;
        memory.add(id);
        items.push({id, kind: "alarm", source: "seen", key: `alarm:${call.speciesId}`, animal: call.name, other: null, count: 1, eggs: null, focus: {animalId: call.id, speciesId: call.speciesId, zone: call.zone}});
    }
    return items;
}

// MARK: Now (the schedule's moments)

/**
 * The schedule's moments as log items (`ArkSceneHandle.happening`): each said once. A group's size goes into its line
 * ("12 Plains Zebras are heading to water"); repeats of one kind and species fold as any other line.
 */
export function arkNowItems(moments: readonly ArkHappening[], memory: ArkSeenMemory): ArkLiveItem[] {
    const items: ArkLiveItem[] = [];
    for (const moment of moments) {
        if (memory.has(moment.id)) continue;
        memory.add(moment.id);
        const grouped = moment.kind === "toWater" || moment.kind === "home" || moment.kind === "flock" || moment.kind === "group";
        items.push({id: moment.id, kind: moment.kind, source: "now", key: `now:${moment.kind}:${moment.activity}:${moment.speciesId}`, animal: moment.name, other: null, count: 1, eggs: null, group: grouped ? moment.count : null, activity: moment.activity, focus: {animalId: moment.animalId, speciesId: moment.speciesId, zone: moment.zone}});
    }
    return items;
}

// MARK: The log

export type ArkLiveLogOptions = {
    /** Lines on screen at most. */
    maxLines: number;
    /** How long a line of the record stays (ms), a seen one, and one of the schedule's moments (its slot lasts 80 s). */
    serverLife: number;
    seenLife: number;
    nowLife: number;
    /** A repeat within this long of a line (ms) folds into it. */
    groupWindow: number;
    /** At least this long between two lines (ms), and between two seen lines. */
    gap: number;
    seenGap: number;
    /** A seen item still waiting after this long (ms) is dropped: it is no longer happening. */
    seenStale: number;
    /** At least this long between two alarm lines (ms): where many animals are, one alarm sets off the next. */
    alarmGap: number;
    /** Record items waiting at most; more fold into one "+N more" line. */
    maxQueue: number;
    /** Seen and now items waiting at most (a burst of the schedule's moments): the oldest are dropped, never piled up. */
    maxSoftQueue: number;
};

/**
 * (Owner 2026-11-20, decision 439: the log is a stack, newest at the foot, the older pushed up and fading, 3-4 at
 * once; each line goes on its own after about 8-12 s, and in a burst each stays readable at least 1.5 s before the
 * next one pushes it up: `gap`. The view's side is `src/ark-scene/live/log-view.ts` and `ark-live-stack.ts`.)
 */
export const ARK_LIVE_LOG_DEFAULTS: ArkLiveLogOptions = {maxLines: 4, serverLife: 12_000, seenLife: 9_000, nowLife: 10_000, groupWindow: 10_000, gap: 1_500, seenGap: 3_500, seenStale: 7_000, alarmGap: 20_000, maxQueue: 6, maxSoftQueue: 8};

/** The kinds the record keeps first when a burst is bigger than the log: the rare and the sad before the many. */
const PRIORITY: Record<ArkLiveKind, number> = {extinction: 0, wildGone: 1, meal: 1, crisis: 2, starved: 2, swatted: 2, death: 3, gone: 3, revived: 3, saved: 3, toCare: 4, mated: 4, birth: 4, hatched: 4, laid: 5, arrival: 6, courting: 7, contest: 7, bite: 7, fishing: 7, nest: 7, alarm: 7, overheard: 7, hunting: 7, eggs: 7, playing: 7, toWater: 7, home: 7, flock: 7, group: 7, doing: 7, breathing: 7, calling: 7, bathing: 7, feeding: 7, leapt: 7, glided: 7, sailing: 7, more: 8};

/**
 * The log's state: the lines on screen and the items waiting. `push` takes new items, `step` lets the next one
 * through when its turn has come and drops lines whose time is up; both return whether anything changed.
 */
export class ArkLiveLog {
    lines: ArkLiveLine[] = [];
    private queue: Array<ArkLiveItem & {queuedAt: number}> = [];
    private lastShown = -Infinity;
    private lastSeen = -Infinity;
    private lastAlarm = -Infinity;
    private readonly options: ArkLiveLogOptions;

    constructor(options: Partial<ArkLiveLogOptions> = {}) {
        this.options = {...ARK_LIVE_LOG_DEFAULTS, ...options};
    }

    get waiting(): number {
        return this.queue.length;
    }

    push(items: readonly ArkLiveItem[], now: number): boolean {
        let changed = false;
        for (const item of items) {
            // Folded into a line still on screen.
            const line = this.lines.find((l) => l.key === item.key && l.kind !== "more" && now - l.updatedAt < this.options.groupWindow);
            if (line) {
                line.count += item.count;
                line.updatedAt = now;
                if (item.focus.animalId && item.source === "server" && item.kind !== "death" && item.kind !== "starved" && item.kind !== "swatted") line.focus = item.focus;
                changed = true;
                continue;
            }
            // Or into one waiting.
            const waiting = this.queue.find((q) => q.key === item.key);
            if (waiting) {
                waiting.count += item.count;
                continue;
            }
            this.queue.push({...item, queuedAt: now});
        }
        // A burst bigger than the log: the rarest kinds stay, the rest become "+N more".
        const record = this.queue.filter((q) => q.source === "server" && q.kind !== "more");
        if (record.length > this.options.maxQueue) {
            const keep = new Set([...record].sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]).slice(0, this.options.maxQueue - 1));
            let folded = 0;
            this.queue = this.queue.filter((q) => {
                if (q.source !== "server" || q.kind === "more" || keep.has(q)) return true;
                folded += q.count;
                return false;
            });
            const more = this.queue.find((q) => q.kind === "more");
            if (more) more.count += folded;
            else this.queue.push({id: `more:${now}`, kind: "more", source: "server", key: `more:${now}`, animal: "", other: null, count: folded, eggs: null, focus: {animalId: null, speciesId: null, zone: null}, queuedAt: now});
        }
        // A burst of seen or now items: the newest wait, the oldest go (they are no longer happening by their turn).
        let soft = this.queue.reduce((n, q) => n + (q.source === "server" ? 0 : 1), 0);
        if (soft > this.options.maxSoftQueue) this.queue = this.queue.filter((q) => q.source === "server" || soft-- <= this.options.maxSoftQueue);
        return changed;
    }

    step(now: number): boolean {
        let changed = false;
        const before = this.lines.length;
        this.lines = this.lines.filter((line) => now - line.updatedAt < Math.max(line.source === "server" ? this.options.serverLife : line.source === "now" ? this.options.nowLife : this.options.seenLife, line.stay ?? 0));
        if (this.lines.length !== before) changed = true;
        // Seen items that waited too long are no longer happening.
        const queued = this.queue.length;
        this.queue = this.queue.filter((q) => q.source === "server" || now - q.queuedAt < this.options.seenStale);
        if (this.queue.length !== queued) changed = true;
        if (now - this.lastShown < this.options.gap) return changed;
        // The record first, oldest first; a seen or now item only when none of the record waits and their gap has passed
        // (seen near the camera before the schedule's moments elsewhere).
        let at = this.queue.findIndex((q) => q.source === "server" && q.kind !== "more");
        if (at < 0) at = this.queue.findIndex((q) => q.kind === "more");
        const alarmOk = now - this.lastAlarm >= this.options.alarmGap;
        if (at < 0 && now - this.lastSeen >= this.options.seenGap) at = this.queue.findIndex((q) => q.source === "seen" && (alarmOk || q.kind !== "alarm"));
        if (at < 0 && now - this.lastSeen >= this.options.seenGap) at = this.queue.findIndex((q) => q.source === "now");
        if (at < 0) return changed;
        const [item] = this.queue.splice(at, 1);
        const {queuedAt: _queuedAt, ...line} = item;
        this.lines.push({...line, shownAt: now, updatedAt: now});
        if (this.lines.length > this.options.maxLines) this.lines.splice(0, this.lines.length - this.options.maxLines);
        this.lastShown = now;
        if (item.source !== "server") this.lastSeen = now;
        if (item.kind === "alarm") this.lastAlarm = now;
        return true;
    }

    clear() {
        this.lines = [];
        this.queue = [];
    }
}

// MARK: Words

/** The words a line needs: the Ark's live words, the replay's (articles, the meal, a death), and the schedule's moments'. */
export type ArkLiveText = Pick<ArkWords, "live" | "replay"> & {activity?: ArkActivityWords | null};

function capitalised(text: string): string {
    return text ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}

/** "a Plains Zebra", "an Arctic Fox" in English; the language's own form elsewhere (`replay.a` / `replay.an`). */
export function arkWithArticle(name: string, words: ArkLiveText): string {
    const an = /^[aeiou]/i.test(name) && !/^(uni|eu|one|use|usu|ura)/i.test(name);
    return fillArkWords(an ? words.replay.an : words.replay.a, {animal: name});
}

function isEnglish(locale: string): boolean {
    return /^en(\b|[-_])/i.test(locale) || locale.toLowerCase() === "en";
}

/** A line as the reader reads it. `locale`: the words' language (English names take their plural). */
export function arkLiveLineText(line: Pick<ArkLiveItem, "kind" | "animal" | "other" | "count" | "eggs"> & Partial<Pick<ArkLiveItem, "source" | "group" | "activity" | "hearts" | "young" | "peaceful" | "way" | "unknown" | "wounds" | "loneLife">>, words: ArkLiveText, locale: string): string {
    const text = arkLiveLineBase(line, words, locale);
    const hearts = line.hearts;
    if (typeof hearts !== "number" || line.kind === "revived" || (line.kind !== "meal" && line.kind !== "death" && line.kind !== "starved" && line.kind !== "swatted")) return text;
    return fillArkWords(words.live.withHearts ?? ARK_LIVE_HEARTS_ENGLISH.withHearts, {line: text, hearts: arkHeartsLeftText(hearts, words, locale)});
}

/** REAL-REPRODUCTION (decision 440): the ways a breeding is said. */
export type ArkLiveWay = "spawnNight" | "spawnPair" | "amplexus" | "pouchFry" | "split";

/** A `mated` row's way (`payload.way`) as its line: null for a pair's mating (said as before). */
export function arkLiveWayOf(way: string | undefined): ArkLiveWay | null {
    return way === "broadcast" || way === "brooding" ? "spawnNight" : way === "spawn_pair" ? "spawnPair" : way === "amplexus" ? "amplexus" : null;
}

/** (Their English is `ARK_LIVE_ENGLISH`'s, as en.json has it.) */
export const ARK_LIVE_WAY_ENGLISH = ARK_LIVE_ENGLISH as Required<Pick<typeof ARK_LIVE_ENGLISH, ArkLiveWay>>;

/** AGE-RISK: a single death whose cause is not known (`ark.replay.deathUnknown`), the fallback under a language without it. */
const ARK_REPLAY_UNKNOWN_ENGLISH = "The {animal} died. The cause is not known";
const ARK_REPLAY_WOUNDS_ENGLISH = "The {animal} died of its wounds";

const ARK_LIVE_HEARTS_ENGLISH = {
    heartsLeftOne: "1 ♥ left",
    heartsLeftOther: "{n} ♥ left",
    heartsLeftNone: "no ♥ left",
    withHearts: "{line} · {hearts}",
    eatenBy: "{animal} was eaten by {aPredator}",
    revived: "{animal} is back",
    revivedYoung: "{animal} is back, a young adult again",
    gone: "{animal} is gone from the Ark"
} as const;

/** "2 ♥ left", "1 ♥ left", "no ♥ left". */
export function arkHeartsLeftText(hearts: number, words: ArkLiveText, locale: string): string {
    const live = {...ARK_LIVE_HEARTS_ENGLISH, ...words.live};
    const n = Math.min(Math.max(Math.round(hearts), 0), 3);
    return n === 0 ? live.heartsLeftNone : n === 1 ? live.heartsLeftOne : fillArkWords(live.heartsLeftOther, {n: n.toLocaleString(locale)});
}

function arkLiveLineBase(line: Pick<ArkLiveItem, "kind" | "animal" | "other" | "count" | "eggs"> & Partial<Pick<ArkLiveItem, "source" | "group" | "activity" | "hearts" | "young" | "peaceful" | "way" | "unknown" | "wounds" | "loneLife">>, words: ArkLiveText, locale: string): string {
    const live = words.live;
    // REAL-REPRODUCTION (decision 440): its kind's own way, in its own words (no verb that agrees with a number).
    if (line.way && (line.kind === "mated" || line.kind === "birth" || line.kind === "hatched")) {
        const said = words.live[line.way] ?? ARK_LIVE_WAY_ENGLISH[line.way];
        const many = line.count > 1;
        return fillArkWords(said, {animal: line.animal, count: line.count.toLocaleString(locale)}) + (many && line.kind === "mated" ? ` ×${line.count.toLocaleString(locale)}` : "");
    }
    const replay = words.replay;
    const many = line.count > 1;
    const count = line.count.toLocaleString(locale);
    const aAnimal = capitalised(arkWithArticle(line.animal, words));
    const animals = isEnglish(locale) ? pluralAnimalName(line.animal) : line.animal;
    const times = (text: string) => (many ? `${text} ×${count}` : text);
    // The schedule's moments (decision 240): their own words, or the seen lines' where they say the same.
    if (line.source === "now") {
        const now = {...ARK_ACTIVITY_ENGLISH.log, ...(words.activity?.log ?? {})};
        const group = (line.group ?? 0).toLocaleString(locale);
        switch (line.kind) {
            case "courting":
                return times(fillArkWords(live.courting, {aAnimal}));
            case "contest":
                return times(fillArkWords(live.contest, {animal: line.animal}));
            case "nest":
                return times(fillArkWords(live.nest, {aAnimal}));
            case "hunting":
            case "fishing":
            case "eggs":
            case "breathing":
            case "calling":
            case "bathing":
            case "feeding":
            case "leapt":
            case "glided":
            case "sailing":
                return times(fillArkWords(now[line.kind], {aAnimal}));
            case "playing":
                return times(fillArkWords(now.playing, {animal: line.animal}));
            case "toWater":
            case "home":
            case "flock":
                return fillArkWords(now[line.kind], {count: group, animals});
            case "doing":
            case "group": {
                const activity = line.activity ? words.activity?.[line.activity] ?? ARK_ACTIVITY_ENGLISH[line.activity] : "";
                return line.kind === "group" ? fillArkWords(now.group, {count: group, animals, activity}) : times(fillArkWords(now.doing, {aAnimal, activity}));
            }
            default:
                break;
        }
    }
    switch (line.kind) {
        case "arrival":
            return many ? fillArkWords(live.arrivalOther, {count, animals}) : fillArkWords(live.arrivalOne, {aAnimal});
        case "mated":
            return many ? fillArkWords(live.matedOther, {count, animals}) : fillArkWords(live.matedOne, {animals});
        case "birth":
            return many ? fillArkWords(live.birthOther, {count, animal: line.animal}) : fillArkWords(live.birthOne, {aAnimal});
        case "hatched":
            return many ? fillArkWords(live.hatchedOther, {count, animal: line.animal}) : fillArkWords(live.hatchedOne, {aAnimal});
        case "laid": {
            const eggs = line.eggs;
            const one = eggs === 1 ? fillArkWords(replay.laidOne, {aAnimal}) : eggs ? fillArkWords(replay.laidOther, {aAnimal, count: eggs.toLocaleString(locale)}) : fillArkWords(replay.laidSome, {aAnimal});
            return times(one);
        }
        case "meal":
            // One it recovers from (hearts on): said from its side, so its hearts left read as its own.
            if (typeof line.hearts === "number" && line.other) return fillArkWords(live.eatenBy ?? ARK_LIVE_HEARTS_ENGLISH.eatenBy, {animal: line.other, aPredator: arkWithArticle(line.animal, words)});
            return times(fillArkWords(replay.meal, {predator: line.animal, aPrey: arkWithArticle(line.other ?? "", words)}));
        case "death":
            // Half hearts: its wounds.
            if (line.wounds) return many ? fillArkWords(live.deathWoundsOther ?? ARK_LIVE_ENGLISH.deathWoundsOther!, {count, animals}) : fillArkWords(replay.deathWounds ?? ARK_REPLAY_WOUNDS_ENGLISH, {animal: line.animal});
            // AGE-RISK: the Ark does not know what ended it: never "of old age".
            if (line.unknown) return many ? fillArkWords(live.deathUnknownOther ?? ARK_LIVE_ENGLISH.deathUnknownOther!, {count, animals}) : fillArkWords(replay.deathUnknown ?? ARK_REPLAY_UNKNOWN_ENGLISH, {animal: line.animal});
            if (line.peaceful) return many ? fillArkWords(live.deathPeacefulOther ?? "{count} {animals} died peacefully of old age", {count, animals}) : fillArkWords(replay.deathPeaceful ?? "The {animal} died peacefully of old age", {animal: line.animal});
            return many ? fillArkWords(live.deathOther, {count, animals}) : fillArkWords(replay.death, {animal: line.animal});
        case "starved":
            return times(fillArkWords(replay.starved, {animal: line.animal}));
        case "swatted":
            // "A Human swatted a Yellow Fever Mosquito" (the host is `other`); "A Yellow Fever Mosquito was swatted" when the read names none.
            return times(capitalised(line.other
                ? fillArkWords(live.swatted ?? ARK_LIVE_ENGLISH.swatted!, {aHost: arkWithArticle(line.other, words), aAnimal: arkWithArticle(line.animal, words)})
                : fillArkWords(live.swattedAlone ?? ARK_LIVE_ENGLISH.swattedAlone!, {aAnimal: arkWithArticle(line.animal, words)})));
        case "extinction":
            return fillArkWords(line.loneLife ? replay.extinctionLone ?? ARK_REPLAY_LONE_ENGLISH.extinctionLone : replay.extinction, {animal: line.animal});
        case "revived": {
            const hearts = {...ARK_LIVE_HEARTS_ENGLISH, ...live};
            // The contract (HEARTS-LIVES-DESIGN section 6): "Komodo dragon is back", no hearts count on a return.
            return fillArkWords(line.young ? hearts.revivedYoung : hearts.revived, {animal: line.animal});
        }
        case "gone":
            return fillArkWords(live.gone ?? ARK_LIVE_HEARTS_ENGLISH.gone, {animal: line.animal});
        case "courting":
            return times(fillArkWords(live.courting, {aAnimal}));
        case "contest":
            return times(fillArkWords(live.contest, {animal: line.animal}));
        case "fishing":
            return times(fillArkWords(live.fishing, {aAnimal}));
        case "nest":
            return times(fillArkWords(live.nest, {aAnimal}));
        case "alarm":
            return times(fillArkWords(live.alarm, {aAnimal}));
        case "more":
            return fillArkWords(live.more, {count});
        default:
            return line.animal;
    }
}
