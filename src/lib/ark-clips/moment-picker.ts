import {planArkBoutReplay, planArkEventReplay, type ArkBout, type ArkEventReplay} from "@/ark-scene/replay/event-replay";
import {displayLength} from "@/ark-scene/sizes";
import type {ArkSnapshot} from "@/ark-scene/types";
import {arkEventRows} from "@/lib/ark-life";
import {arkRowPower} from "@/ark-scene/live/power-moments";

/**
 * Ark moments (GROWTH lane, item 1): the day's best moments of the live Ark's record, ranked for short videos. Pure.
 *
 * A moment is one row of the public event log (`/api/ark/events`) that the recorder can film at its own time
 * (`ark-scene/replay`: the record decides, nothing ahead of now). This file only ranks: what a person scrolling past
 * would stop for. v2 (coordinator 70's review of the first six: specks, night, low charisma, generic words):
 * - ACTION: a hunt with a chase (the strike) above an escape above a courtship above a birth with its parents;
 * - CHARISMA weighs heavily: big cats, wolves, bears, elephants, apes, otters, dolphins, eagles, crocodiles, foxes,
 *   raptors first; insects, spiders and anything under ~20 cm are dropped (`small`) unless it is the last of its kind;
 * - LIGHT: golden hour first, then day; dusk loses, night all but drops (`night -40`);
 * - and what the record says about them (`arkMomentFacts`: hungry for how long, the how-manieth try, the litter, the
 *   generation born aboard) for a hook of their own, never a generic one (`moment-copy.ts`).
 * v4: the wild pairs' play bouts and contests as the scene's schedule draws them (`scoreArkBouts`), above all else.
 * Then a mix: no species twice, at most two of a type.
 *
 * Words on screen and in captions name species only (`replay/README.md` rule 4): nothing here reads `bringers`.
 */

/** The moment types the hook lab learns between (`experiment.moment`). */
/** (POWERS IN THE ARK, 12-05: `power`, a hunt, escape, courtship or contest that shows its kind's Power: `power-moments.ts`.) */
export const ARK_MOMENT_TYPES = ["hunt", "escape", "birth", "hatch", "courtship", "extinction", "forage", "death", "contest", "display", "play", "power"] as const;
export type ArkMomentType = (typeof ARK_MOMENT_TYPES)[number];

export function isArkMomentType(value: unknown): value is ArkMomentType {
    return typeof value === "string" && (ARK_MOMENT_TYPES as readonly string[]).includes(value);
}

/** What each type is worth before the animals and the light. */
// (GROWTH v3: a contest's clash next to a chase; a courtship's display, the pair together, above a mating's meeting.)
// (GROWTH v4, coordinator 70: play bouts and contests "are the most shareable, so prefer them heavily": above every hunt.)
const BASE: Record<ArkMomentType, number> = {play: 70, contest: 66, power: 60, hunt: 48, escape: 42, display: 34, extinction: 26, birth: 26, hatch: 16, courtship: 30, forage: 6, death: -10};

/** The light of the island's hour (UTC: `ark-scene/index.ts` ISLAND_OFFSET_HOURS = 0): sunrise 6:00, sunset 18:00. */
export type ArkMomentLight = "golden" | "day" | "dusk" | "night";

export function arkMomentLight(ms: number): ArkMomentLight {
    const hour = (((ms / 3_600_000) % 24) + 24) % 24;
    // Golden hour: the sun low but up (under ~15°). v2 (the otters at 18:01 were dark): it ends about 6 minutes before
    // sunset and starts about 6 after sunrise; the last minutes round the horizon are dusk.
    if ((hour >= 6.1 && hour < 7.25) || (hour >= 16.75 && hour < 17.9)) return "golden";
    if (hour >= 7.25 && hour < 16.75) return "day";
    if ((hour >= 5.25 && hour < 6.1) || (hour >= 17.9 && hour < 18.9)) return "dusk";
    return "night";
}

const LIGHT_POINTS: Record<ArkMomentLight, number> = {golden: 20, day: 8, dusk: -12, night: -40};

/** Who people stop for: the head noun of the name (its last word) as the Ark has it. */
const CHARISMA_TOP = /^(lions?|tigers?|leopards?|jaguars?|cheetahs?|cougars?|pumas?|lynx|bobcats?|caracals?|servals?|ocelots?|wolf|wolves|dingo|coyotes?|jackals?|dholes?|hyenas?|fox|foxes|bears?|pandas?|elephants?|gorillas?|chimpanzees?|bonobos?|orangutans?|dolphins?|orcas?|whales?|porpoises?|sharks?|crocodiles?|alligators?|caimans?|gharials?|eagles?|otters?|hippopotamus|hippos?|rhinoceros|rhinos?|giraffes?|komodo)$/i;
const CHARISMA_HIGH = /^(hawks?|falcons?|kestrels?|owls?|osprey|kites?|buzzards?|harriers?|vultures?|condors?|deer|stags?|elk|moose|reindeer|caribou|bison|buffalo|zebras?|horses?|wildebeest|antelopes?|gazelles?|monkeys?|baboons?|macaques?|lemurs?|gibbons?|seals?|walrus|penguins?|herons?|storks?|cranes?|flamingos?|pelicans?|swans?|pythons?|anacondas?|boas?|cobras?|mambas?|vipers?|rattlesnakes?|monitors?|iguanas?|kangaroos?|wallabies|wallaby|badgers?|wolverines?|beavers?|raccoons?|boars?|warthogs?|camels?|llamas?|ostrich|emus?|cassowary|peafowl|peacocks?|octopus|manta|tapirs?|sloths?|anteaters?|armadillos?|meerkats?|mongooses?|capybaras?)$/i;
/** Insects, spiders and their kind: dropped unless the last of its kind (a speck on a phone however it is filmed). */
const CREEPY_SMALL = /^(beetles?|fly|flies|ants?|bees?|wasps?|hornets?|moths?|butterfly|butterflies|crickets?|bush-crickets?|grasshoppers?|locusts?|aphids?|bugs?|mantis|insects?|caterpillars?|larvae?|spiders?|scorpions?|ticks?|mites?|worms?|snails?|slugs?|lice|louse|fleas?|cockroach(es)?|termites?|dragonfly|dragonflies|damselfly|cicadas?|centipedes?|millipedes?|woodlice|woodlouse|shrimps?|krill|isopods?|weevils?|earwigs?|silverfish|midges?|gnats?|mosquito(es)?)$/i;
/** Smaller than this (m) is too small for a short, whatever it is (a small bird, a mouse). */
const SMALLEST = 0.2;

export type ArkMomentCharisma = "top" | "high" | "plain" | "small";

/** How much a species draws a viewer: by its name (whole words) and its true size. */
export function arkMomentCharisma(name: string, lengthM: number): ArkMomentCharisma {
    // By the name's head noun, its last word ("Fox Squirrel" is a squirrel, "Leopard Slug" a slug, "Sun Bear" a bear,
    // "Smooth-coated Otter" an otter).
    const head = (name.trim().split(/[\s-]+/).pop() ?? "").replace(/[^a-z]/gi, "");
    if (CREEPY_SMALL.test(head) && lengthM < 0.3) return "small";
    if (lengthM < SMALLEST) return "small";
    if (CHARISMA_TOP.test(head)) return "top";
    if (CHARISMA_HIGH.test(head)) return "high";
    return "plain";
}

const CHARISMA_POINTS: Record<ArkMomentCharisma, number> = {top: 30, high: 16, plain: 0, small: -60};

/**
 * What the record says about the moment's animals, for the hook (only what the log shows; absent when it does not):
 * - `hungryHours`: the hunter hungry this long before its meal (its first "hungry" row since it last ate);
 * - `sinceMealHours`: since the hunter last ate, when the log reaches back to it;
 * - `preyDays`: the prey's age in days, when it was born on the Ark within the month;
 * - `generation`: the subject's generation born aboard (1: its parents came aboard);
 * - `litter`: a birth's young;
 * - `attempts`: a pair's courtship tries before this one mated (the "courting" rows of the two);
 * - `rebond`: the two had been a pair before;
 * - `daysAboard`: the subject's days on the Ark.
 */
export type ArkMomentFacts = {
    hungryHours?: number;
    sinceMealHours?: number;
    preyDays?: number;
    generation?: number;
    litter?: number;
    attempts?: number;
    rebond?: boolean;
    daysAboard?: number;
    /** POWERS IN THE ARK: the kind's Power this moment shows, how it shows (English), and what the moment is (a hunt...). */
    power?: {name: string; how: string | null; shows: ArkMomentType};
    /**
     * BATCH 2's cut (coordinator 70, 12-06): open on the payoff (a 2 s cold open of the act's best-seen moment, always),
     * a hook of at most five words (`moment-copy.ts` arkPunchHook), the slow lead-in cut. Set by `ark-moments.mts --payoff`.
     */
    payoff?: boolean;
};

export type ArkMomentCandidate = {
    eventId: string;
    type: ArkMomentType;
    at: string;
    /** The species the moment is about (the hunter, the mother, the pair). */
    species: string;
    /** A hunt or an escape: the other species. */
    other: string | null;
    /** The biggest of the cast, metres (true scale, `ark-scene/sizes.ts`). */
    lengthM: number;
    light: ArkMomentLight;
    /** Of the subject's species, how many live aboard now. */
    aboard: number;
    /** A recorded chase (the server's encounter step). */
    chase: boolean;
    charisma: ArkMomentCharisma;
    /** What the record says (`ArkMomentFacts`), for the hook. */
    facts: ArkMomentFacts;
    score: number;
    /** The score, line by line: why this one. */
    why: string[];
    /** GROWTH v4: a wild pair's bout (the scene's schedule's, no row of the log): filmed by `planArkBoutShot`. */
    bout?: ArkBout;
};

type Row = Record<string, unknown>;
const rowOf = (value: unknown): Row | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Row : null);

function typeOf(replay: ArkEventReplay, row: Row): ArkMomentType | null {
    switch (replay.kind) {
        case "meal": return "hunt";
        case "escaped": return "escape";
        case "mated": return "courtship";
        case "extinct": return "extinction";
        case "death": return "death";
        case "birth": return row.from_egg === true ? "hatch" : "birth";
        case "contest": return "contest";
        case "courting": return "display";
        default: return null;
    }
}

function lengthOf(modelSlug: string): number {
    try {
        const length = displayLength(modelSlug);
        return Number.isFinite(length) && length > 0 ? length : 0.1;
    } catch {
        return 0.1;
    }
}

/** Points for size: 5 cm nothing, 50 cm +12, 5 m +24; a speck under 3 cm loses (it reads as nothing on a phone). */
function sizePoints(length: number): number {
    if (length < 0.03) return -22;
    return Math.max(0, Math.min(26, 12 * Math.log10(length / 0.05)));
}

function rarityPoints(aboard: number): number {
    if (aboard <= 2) return 10;
    if (aboard <= 5) return 5;
    return 0;
}

type Indexed = {byAnimal: Map<string, Row[]>};
const animalIdOf = (row: Row): string => String(rowOf(row.animal)?.id ?? "");
const msOf = (row: Row): number => (typeof row.at === "string" ? Date.parse(row.at) : NaN);
const HOUR = 3_600_000;

function indexRows(rows: readonly Row[]): Indexed {
    const byAnimal = new Map<string, Row[]>();
    for (const row of rows) {
        const id = animalIdOf(row);
        if (!id) continue;
        const list = byAnimal.get(id) ?? [];
        list.push(row);
        byAnimal.set(id, list);
    }
    byAnimal.forEach((list) => list.sort((a, b) => msOf(a) - msOf(b)));
    return {byAnimal};
}

const ATE = new Set(["fed", "meal", "ate_dung"]);

/** The record's facts about a moment (`ArkMomentFacts`): from the log's own rows before it, nothing guessed. */
export function arkMomentFacts(type: ArkMomentType, row: Row, replay: ArkEventReplay, index: Indexed, atMs: number): ArkMomentFacts {
    const facts: ArkMomentFacts = {};
    const subject = rowOf(row.animal);
    const arrived = typeof subject?.arrived_at === "string" ? Date.parse(subject.arrived_at) : NaN;
    if (Number.isFinite(arrived) && atMs > arrived) facts.daysAboard = Math.floor((atMs - arrived) / (24 * HOUR));
    const generation = Number(subject?.generation);
    if (subject?.origin === "born" && Number.isFinite(generation) && generation >= 1) facts.generation = generation;
    const before = (id: string) => (index.byAnimal.get(id) ?? []).filter((other) => msOf(other) < atMs - 1000);
    if (type === "hunt" || type === "escape") {
        const hunterId = String(replay.cast.find((member) => member.role === "predator")?.record.id ?? "");
        const rows = hunterId ? before(hunterId) : [];
        const lastAte = [...rows].reverse().find((other) => ATE.has(String(other.kind)));
        const lastAteMs = lastAte ? msOf(lastAte) : NaN;
        if (Number.isFinite(lastAteMs)) facts.sinceMealHours = Math.floor((atMs - lastAteMs) / HOUR);
        const hungry = rows.find((other) => other.kind === "hungry" && (!Number.isFinite(lastAteMs) || msOf(other) > lastAteMs));
        if (hungry) facts.hungryHours = Math.floor((atMs - msOf(hungry)) / HOUR);
        const prey = rowOf(row.other);
        const preyArrived = typeof prey?.arrived_at === "string" ? Date.parse(prey.arrived_at) : NaN;
        if (type === "hunt" && prey?.origin === "born" && Number.isFinite(preyArrived) && atMs - preyArrived < 30 * 24 * HOUR) facts.preyDays = Math.max(Math.floor((atMs - preyArrived) / (24 * HOUR)), 0);
    }
    if (type === "birth" || type === "hatch") {
        const young = replay.cast.filter((member) => member.role === "young").length;
        if (young) facts.litter = young;
    }
    if (type === "courtship" || type === "display") {
        const a = animalIdOf(row);
        const b = String(rowOf(row.other)?.id ?? "");
        const tries = a ? before(a).filter((other) => other.kind === "courting" && String(rowOf(other.other)?.id ?? "") === b) : [];
        if (tries.length) facts.attempts = tries.length + 1;
        if (tries.some((other) => rowOf(other.court)?.rebond === true) || (type === "display" && rowOf(row.court)?.rebond === true)) facts.rebond = true;
        // (A display's own row says which try it is.)
        const attempt = Number(rowOf(row.court)?.attempt);
        if (type === "display" && Number.isFinite(attempt) && attempt >= 2) facts.attempts = Math.max(facts.attempts ?? 0, Math.floor(attempt));
    }
    return facts;
}

/**
 * Every filmable moment of the log in `[since, now]`, scored, best first. `raw`: the event log as the server answers
 * it (it must reach back past `since` for a hunt's or a birth's own records); `snapshot`: the Ark's read now.
 */
export function scoreArkMoments(raw: unknown, snapshot: ArkSnapshot | null, options: {sinceMs: number; now: number; /** Only these event ids (a re-render: the rest of the log is not planned). */ only?: ReadonlySet<string> | null}): ArkMomentCandidate[] {
    const bySpecies = new Map<string, number>();
    for (const animal of snapshot?.animals ?? []) bySpecies.set(animal.species_profile_id, (bySpecies.get(animal.species_profile_id) ?? 0) + 1);
    const out: ArkMomentCandidate[] = [];
    const seenLitters = new Set<string>();
    const rows = arkEventRows(raw).map(rowOf).filter((row): row is Row => Boolean(row));
    const index = indexRows(rows);
    for (const item of rows) {
        const row = rowOf(item);
        if (!row) continue;
        const atMs = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        if (!Number.isFinite(atMs) || atMs < options.sinceMs || atMs > options.now) continue;
        if (options.only && !options.only.has(String(row.id))) continue;
        // A litter is one act: its first row only.
        if (row.kind === "birth") {
            const litter = `${row.at}|${String(row.species_profile_id ?? "")}`;
            if (seenLitters.has(litter)) continue;
            seenLitters.add(litter);
        }
        let replay: ArkEventReplay;
        try {
            replay = planArkEventReplay(String(row.id), raw, snapshot, {now: options.now});
        } catch {
            continue;
        }
        if (replay.provisional) continue;
        const type = typeOf(replay, row);
        if (!type) continue;
        // A meal of something that is not an animal aboard (eggs, a brood, carrion) is foraging, not a hunt.
        const finalType: ArkMomentType = type === "hunt" && !rowOf(row.other) ? "forage" : type;
        const lengthM = Math.max(...replay.cast.map((member) => lengthOf(member.record.model_slug)), 0.01);
        const light = arkMomentLight(replay.t0 * 1000);
        const subject = replay.cast[0]?.record ?? null;
        const aboard = subject ? bySpecies.get(subject.species_profile_id) ?? 0 : 0;
        const chase = Boolean(rowOf(row.encounter) ?? rowOf(rowOf(row.payload)?.encounter));
        const other = replay.cast.find((member) => member.record.species_profile_id !== subject?.species_profile_id)?.record.name ?? null;
        // (POWERS IN THE ARK: a moment that shows its kind's Power is a `power` moment, scored as one; the rest of the
        // reading is the moment's own: its chase, its facts.)
        const shows = finalType === "forage" ? null : arkRowPower(row as Parameters<typeof arkRowPower>[0]);
        // (Honest lines, coordinator 70 12-05: a `power` moment only where the act the scene plays IS the matched one; a
        // hunt whose kind's own act is not yet played on the page stays a hunt, its tease the plain "Its lesson: X".)
        const momentType: ArkMomentType = shows?.played ? "power" : finalType;
        const why: string[] = [`${momentType}${shows ? ` (${finalType}: ${shows.power.name}${shows.played ? "" : ", its act not played: plain"})` : ""} ${BASE[momentType]}`];
        let score = BASE[momentType];
        const size = sizePoints(lengthM);
        score += size;
        why.push(`size ${lengthM.toFixed(2)} m ${size >= 0 ? "+" : ""}${size.toFixed(1)}`);
        score += LIGHT_POINTS[light];
        why.push(`${light} ${LIGHT_POINTS[light] >= 0 ? "+" : ""}${LIGHT_POINTS[light]}`);
        const name = replay.species.name || subject?.name || "";
        const charisma = arkMomentCharisma(name, lengthM);
        // (The last of a kind stays in however small: that is the story.)
        const charismaPoints = charisma === "small" && finalType === "extinction" ? 0 : CHARISMA_POINTS[charisma];
        if (charismaPoints) {
            score += charismaPoints;
            why.push(`${charisma} ${charismaPoints >= 0 ? "+" : ""}${charismaPoints}`);
        }
        // (A birth with its parents there to be seen: the mother in the picture.)
        if ((finalType === "birth" || finalType === "hatch") && replay.cast.some((member) => member.role === "parent")) {
            score += 4;
            why.push("parent seen +4");
        }
        const rare = rarityPoints(aboard);
        if (rare) {
            score += rare;
            why.push(`${aboard} aboard +${rare}`);
        }
        if (chase && (finalType === "hunt" || finalType === "escape")) {
            const points = finalType === "hunt" ? 14 : 8;
            score += points;
            why.push(`chase +${points}`);
        }
        const facts = arkMomentFacts(finalType, row, replay, index, atMs);
        if (shows) facts.power = {name: shows.power.name, how: shows.played ? shows.power.how : null, shows: finalType};
        // A stand-in (an animal gone since) is drawn from its record: fine, but a live one is likelier to act cleanly.
        if (replay.cast.some((member) => !member.aboard) && finalType !== "hunt" && finalType !== "extinction") {
            score -= 4;
            why.push("stand-in -4");
        }
        out.push({eventId: replay.eventId, type: momentType, at: replay.at, species: replay.species.name || subject?.name || "", other: finalType === "hunt" || finalType === "escape" ? other : null, lengthM, light, aboard, chase, charisma, facts, score: Math.round(score * 10) / 10, why});
    }
    return out.sort((a, b) => b.score - a.score || Date.parse(b.at) - Date.parse(a.at));
}

/** The day's picks: best first, no species twice, at most `perType` of a type (default 2). */
export function pickArkMoments(candidates: readonly ArkMomentCandidate[], count: number, options: {perType?: number; minScore?: number} = {}): ArkMomentCandidate[] {
    const perType = options.perType ?? 2;
    const minScore = options.minScore ?? 30;
    const picked: ArkMomentCandidate[] = [];
    const species = new Set<string>();
    const types = new Map<ArkMomentType, number>();
    for (const candidate of candidates) {
        if (picked.length >= count) break;
        if (candidate.score < minScore) break;
        const key = candidate.species.toLowerCase();
        if (species.has(key) || (candidate.other && species.has(candidate.other.toLowerCase()))) continue;
        if ((types.get(candidate.type) ?? 0) >= perType) continue;
        picked.push(candidate);
        species.add(key);
        if (candidate.other) species.add(candidate.other.toLowerCase());
        types.set(candidate.type, (types.get(candidate.type) ?? 0) + 1);
    }
    return picked;
}

/**
 * GROWTH v4: the wild pairs' play bouts and contests in `[since, now]` (`ArkSceneHandle.pairBouts`, read off the live
 * page), scored as the log's moments are (size, light, charisma, rarity) from a base above every hunt. Each pair once
 * (its first bout in the window that has the better light); best first.
 */
export function scoreArkBouts(bouts: readonly ArkBout[], snapshot: ArkSnapshot | null, options: {sinceMs: number; now: number}): ArkMomentCandidate[] {
    const bySpecies = new Map<string, number>();
    for (const animal of snapshot?.animals ?? []) bySpecies.set(animal.species_profile_id, (bySpecies.get(animal.species_profile_id) ?? 0) + 1);
    const best = new Map<string, ArkMomentCandidate>();
    for (const bout of bouts) {
        if (bout.t0 * 1000 < options.sinceMs || bout.t0 * 1000 > options.now) continue;
        let replay: ArkEventReplay;
        try {
            replay = planArkBoutReplay(bout, snapshot, {now: options.now});
        } catch {
            continue;
        }
        const type: ArkMomentType = bout.activity === "sparring" ? "contest" : "play";
        const lengthM = Math.max(...replay.cast.map((member) => lengthOf(member.record.model_slug)), 0.01);
        const light = arkMomentLight(bout.t0 * 1000);
        const name = replay.species.name;
        const charisma = arkMomentCharisma(name, lengthM);
        const aboard = bySpecies.get(replay.species.id) ?? 0;
        const why: string[] = [`${type} (wild bout) ${BASE[type]}`];
        let score = BASE[type];
        const size = sizePoints(lengthM);
        score += size;
        why.push(`size ${lengthM.toFixed(2)} m +${size.toFixed(1)}`);
        score += LIGHT_POINTS[light];
        why.push(`${light} ${LIGHT_POINTS[light] >= 0 ? "+" : ""}${LIGHT_POINTS[light]}`);
        if (CHARISMA_POINTS[charisma]) {
            score += CHARISMA_POINTS[charisma];
            why.push(`${charisma} ${CHARISMA_POINTS[charisma] >= 0 ? "+" : ""}${CHARISMA_POINTS[charisma]}`);
        }
        const rare = rarityPoints(aboard);
        if (rare) {
            score += rare;
            why.push(`${aboard} aboard +${rare}`);
        }
        // (A bout the schedule gives a minute or more: the act long enough to see.)
        if (bout.t1 - bout.t0 < 20) {
            score -= 10;
            why.push("short -10");
        }
        const candidate: ArkMomentCandidate = {eventId: replay.eventId, type, at: replay.at, species: name, other: null, lengthM, light, aboard, chase: false, charisma, facts: {}, score: Math.round(score * 10) / 10, why, bout};
        const pair = [bout.id, bout.other].sort().join("|");
        const had = best.get(pair);
        if (!had || candidate.score > had.score) best.set(pair, candidate);
    }
    return Array.from(best.values()).sort((a, b) => b.score - a.score || Date.parse(b.at) - Date.parse(a.at));
}

/**
 * C34-MINISTORY's picker (shared by Discover and social; it replaces C34R3-CLIPS' "newest first", which filmed tiny still
 * insects): a moment is a mini story only when its kind is a real action (a hunt or meal, a courtship or display, play,
 * a birth or hatching, an escape, a contest; a Power moment by what it shows), its animal is big enough to see (a small
 * mammal or bird and up: `ARK_STORY_MIN_LENGTH`), it is day (never night or dusk), and it is not an insect, worm or slug
 * (unless the last of its kind). After filming, the recorder's gate wants the star on screen ≥ 70% of the clip
 * (`arkStoryOnScreen`) and the scene's own act played (`replay.acted`). Returns why not, or null. Pure.
 */
export const ARK_STORY_TYPES: readonly ArkMomentType[] = ["hunt", "power", "display", "courtship", "play", "birth", "hatch", "escape", "contest", "extinction"];
export const ARK_STORY_MIN_LENGTH = 0.25;
export const ARK_STORY_MIN_ON_SCREEN = 0.7;

export function arkStoryRefusal(candidate: Pick<ArkMomentCandidate, "type" | "light" | "lengthM" | "charisma" | "species">): string | null {
    if (!ARK_STORY_TYPES.includes(candidate.type)) return `${candidate.type}: not an action story`;
    if (candidate.light === "night" || candidate.light === "dusk") return `${candidate.light}: too dark`;
    const head = (candidate.species.trim().split(/[\s-]+/).pop() ?? "").replace(/[^a-z]/gi, "");
    if (CREEPY_SMALL.test(head) && candidate.type !== "extinction") return `${candidate.species}: an insect, worm or slug`;
    if (candidate.lengthM < ARK_STORY_MIN_LENGTH && candidate.type !== "extinction") return `${candidate.lengthM.toFixed(2)} m: too small to see`;
    if (candidate.charisma === "small" && candidate.type !== "extinction") return "too small to see";
    if (candidate.type === "extinction" && candidate.charisma === "small") return "the last of a kind too small to see";
    return null;
}

/** The story picks: the ranked moments the gate lets through, best first, no species twice, at most `perType` a type. */
export function pickArkStories(candidates: readonly ArkMomentCandidate[], count: number, options: {perType?: number; minScore?: number} = {}): ArkMomentCandidate[] {
    return pickArkMoments(candidates.filter((candidate) => arkStoryRefusal(candidate) === null), count, options);
}
