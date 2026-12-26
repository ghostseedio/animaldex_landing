/**
 * Ark Lite's ripple (lane C34-ARKLITE, owner 12-11: Ark Lite is "a simulation for showing how an animal's lesson
 * influences the ecosystem"). Pure: the server's answer (`/api/ark/ripple`, `voyage_ripple_v1`, AnimalDex migration
 * 20270127140000) decoded, its links for the little web, and what changed said in plain words.
 *
 * Real data only (owner rules ark-real-data-only, ark-engine-decides-scene-narrates):
 * - every link is a count of the record's own rows over the window (meals, escapes), or the snapshot's own animals
 *   (who shares its home); nothing is drawn from a diet table alone;
 * - every number in a sentence is one of those counts, or a count then and now from the population rows;
 * - a sentence says what happened, never why: "It caught 6 of the 7 Siamese Fighting Fish that hunters took. Up from 15
 *   to 20." No claim is made where the answer has no row for it;
 * - "Your practice helped it here" only from the engine's stepHelped marks on the reader's own animals (C34-THANKS),
 *   counted by the server for the signed-in caller; never inferred from a step.
 *
 * Loaded with Ark Lite's ripple only (`ark-scene/lite/ripple-view.ts`), never with /ark's first JavaScript.
 */

import type {ArkSnapshot} from "@/ark-scene/types";
import {arkPopulation} from "@/lib/ark-population";

/** One kind's meals of another: kills of an animal aboard, young taken from a brood, eggs, carrion. */
export type ArkRippleMeals = {kind: string; kills: number; young: number; eggs: number; carrion: number};
export type ArkRipplePop = {was: number; now: number; born: number; died: number; eaten: number; arrived: number};
export type ArkRippleName = {name: string; slug: string | null};

export type ArkRipple = {
    kind: string;
    days: number;
    ate: ArkRippleMeals[];
    hunted: ArkRippleMeals[];
    escaped: Array<{kind: string; n: number}>;
    missed: Array<{kind: string; n: number}>;
    rivals: Array<{kind: string; n: number; shared: number}>;
    /** Its place among the kinds by kills, how many kinds made a kill, and its own kills (all prey). */
    rank: {rank: number; of: number; kills: number} | null;
    pop: Record<string, ArkRipplePop>;
    helped: number;
    /** The signed-in reader's own marks; null signed out (the page then says nothing about "you"). */
    mine: number | null;
    names: Record<string, ArkRippleName>;
};

export type ArkRippleNotable = {kind: string; n: number; name: string; slug: string | null};

const isObj = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const int = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
const id = (value: unknown) => (typeof value === "string" && value.length > 0 && value.length <= 64 ? value : null);
const rows = (value: unknown) => (Array.isArray(value) ? value.filter(Array.isArray) as unknown[][] : []);

function meals(value: unknown): ArkRippleMeals[] {
    return rows(value).flatMap((row) => {
        const kind = id(row[0]);
        const out = {kind: kind ?? "", kills: int(row[1]), young: int(row[2]), eggs: int(row[3]), carrion: int(row[4])};
        return kind && out.kills + out.young + out.eggs + out.carrion > 0 ? [out] : [];
    });
}

function pairs(value: unknown): Array<{kind: string; n: number}> {
    return rows(value).flatMap((row) => {
        const kind = id(row[0]);
        return kind && int(row[1]) > 0 ? [{kind, n: int(row[1])}] : [];
    });
}

/** The server's answer for one kind, or null (missing, unavailable, or not this kind's). */
export function decodeArkRipple(raw: unknown, kind?: string | null): ArkRipple | null {
    if (!isObj(raw) || raw.available === false) return null;
    const own = id(raw.kind);
    if (!own || (kind && own !== kind)) return null;
    const pop: Record<string, ArkRipplePop> = {};
    for (const row of rows(raw.pop)) {
        const k = id(row[0]);
        if (!k) continue;
        // (Counts then and now are running sums: never below 0, even where a row is missing.)
        pop[k] = {was: int(row[1]), now: int(row[2]), born: int(row[3]), died: int(row[4]), eaten: int(row[5]), arrived: int(row[6])};
    }
    const names: Record<string, ArkRippleName> = {};
    if (isObj(raw.names)) for (const [k, value] of Object.entries(raw.names)) {
        if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim()) names[k] = {name: value[0].trim(), slug: typeof value[1] === "string" && value[1] ? value[1] : null};
    }
    const rank = Array.isArray(raw.rank) && int(raw.rank[0]) >= 1 && int(raw.rank[1]) >= int(raw.rank[0]) ? {rank: int(raw.rank[0]), of: int(raw.rank[1]), kills: int(raw.rank[2])} : null;
    return {
        kind: own,
        days: int(raw.days) || 7,
        ate: meals(raw.ate),
        hunted: meals(raw.hunted),
        escaped: pairs(raw.escaped),
        missed: pairs(raw.missed),
        rivals: rows(raw.rivals).flatMap((row) => {
            const k = id(row[0]);
            return k && int(row[1]) > 0 ? [{kind: k, n: int(row[1]), shared: int(row[2])}] : [];
        }),
        rank,
        pop,
        helped: int(raw.helped),
        mine: typeof raw.mine === "number" ? int(raw.mine) : null,
        names
    };
}

/** The busiest kinds of the window (the chooser's "Busy this week"), or null when the read is not there. */
export function decodeArkRippleNotable(raw: unknown): ArkRippleNotable[] | null {
    if (!isObj(raw) || raw.available === false || !Array.isArray(raw.notable)) return null;
    return rows(raw.notable).flatMap((row) => {
        const kind = id(row[0]);
        const name = typeof row[2] === "string" ? row[2].trim() : "";
        return kind && name ? [{kind, n: int(row[1]), name, slug: typeof row[3] === "string" && row[3] ? row[3] : null}] : [];
    });
}

// MARK: Who to show

/** `asked`: somebody else's that the app opened the Ark on, and not one of the week's busiest either: it stands first, under no heading. */
export type ArkRippleChoice = {kind: string; name: string; slug: string | null; mine: boolean; asked?: true};

/** Kinds offered at most. */
export const ARK_RIPPLE_CHOICES = 14;

/**
 * The chooser: the reader's own kinds first (newest first), then the week's busiest, each kind once. `asked`: the kind of the animal
 * the app opened the Ark on, never cut off, also when it is somebody else's ("See it in the Ark" under "Endangered now").
 */
export function arkRippleChoices(snapshot: ArkSnapshot | null, notable: ArkRippleNotable[] | null, asked: string | null = null): ArkRippleChoice[] {
    const out: ArkRippleChoice[] = [];
    const seen = new Set<string>();
    let theirs: ArkRippleChoice | null = null;
    if (snapshot) {
        const population = arkPopulation(snapshot);
        const mine: Array<{at: string; choice: ArkRippleChoice}> = [];
        for (const group of population.regions) for (const row of group.species) {
            if (row.key === asked) theirs ??= {kind: row.key, name: row.name, slug: row.slug || null, mine: false, asked: true};
            if (row.mine <= 0 || seen.has(row.key)) continue;
            seen.add(row.key);
            const newest = row.animals.filter((animal) => animal.mine).map((animal) => animal.arrived_at).sort().pop() ?? "";
            mine.push({at: newest, choice: {kind: row.key, name: row.name, slug: row.slug || null, mine: true}});
        }
        mine.sort((a, b) => b.at.localeCompare(a.at) || a.choice.name.localeCompare(b.choice.name));
        out.push(...mine.map((entry) => entry.choice));
    }
    for (const row of notable ?? []) {
        if (seen.has(row.kind)) continue;
        seen.add(row.kind);
        out.push({kind: row.kind, name: row.name, slug: row.slug, mine: false});
    }
    if (theirs && !seen.has(theirs.kind)) return [theirs, ...out.slice(0, ARK_RIPPLE_CHOICES - 1)];
    const cut = out.slice(ARK_RIPPLE_CHOICES).find((choice) => choice.kind === asked);
    return cut ? [...out.slice(0, ARK_RIPPLE_CHOICES - 1), cut] : out.slice(0, ARK_RIPPLE_CHOICES);
}

/** The kind of an animal aboard (by its id), or null while it is not in the snapshot. */
export function arkRippleKindOf(snapshot: ArkSnapshot | null, animalId: string | null): string | null {
    const animal = animalId ? snapshot?.animals.find((one) => one.id === animalId) : null;
    if (!animal) return null;
    for (const group of arkPopulation(snapshot).regions) for (const row of group.species) if (row.animals.includes(animal)) return row.key;
    return null;
}

/**
 * Which one is shown: what the reader tapped, else the one the app opened the Ark on, else the first (their own newest, or the
 * week's busiest). The last is only ever a stand-in: worked out again each time, so their own take its place as they come in.
 */
export function arkRipplePick(choices: readonly ArkRippleChoice[], tapped: string | null, asked: string | null): string | null {
    const there = (kind: string | null) => (kind && choices.some((choice) => choice.kind === kind) ? kind : null);
    return there(tapped) ?? there(asked) ?? choices[0]?.kind ?? null;
}

// MARK: The web

export type ArkRippleRel = "eats" | "huntedBy" | "rival" | "home";
export type ArkRippleDetail = {key: "caught" | "young" | "eggs" | "carrion" | "escaped" | "missed" | "rivalMeals" | "homeCount"; count: number};
export type ArkRippleLink = {kind: string; name: string; slug: string | null; rel: ArkRippleRel; weight: number; details: ArkRippleDetail[]};

/** Links in the web at most, and at most this many of one relation (hunters above, prey below: 4; the sides: 3). */
export const ARK_RIPPLE_LINKS = 14;
export const ARK_RIPPLE_PER_REL: Record<ArkRippleRel, number> = {eats: 4, huntedBy: 4, rival: 3, home: 3};

/** Who shares its home: the other kinds in the region where most of its animals live (the snapshot's own animals). */
export function arkRippleHome(snapshot: ArkSnapshot | null, kind: string): Array<{kind: string; name: string; slug: string | null; count: number}> {
    if (!snapshot) return [];
    const population = arkPopulation(snapshot);
    let best: (typeof population.regions)[number] | null = null;
    let bestCount = 0;
    for (const group of population.regions) {
        const count = group.species.filter((row) => row.key === kind).reduce((sum, row) => sum + row.count, 0);
        if (count > bestCount) {
            best = group;
            bestCount = count;
        }
    }
    if (!best) return [];
    const merged = new Map<string, {kind: string; name: string; slug: string | null; count: number}>();
    for (const row of best.species) {
        if (row.key === kind) continue;
        const was = merged.get(row.key);
        if (was) was.count += row.count;
        else merged.set(row.key, {kind: row.key, name: row.name, slug: row.slug || null, count: row.count});
    }
    return Array.from(merged.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function nameOf(ripple: ArkRipple, kind: string, fallback?: {name: string; slug: string | null} | null): ArkRippleName {
    return ripple.names[kind] ?? fallback ?? {name: kind, slug: null};
}

/**
 * The web's links: what it ate, what hunted it, what it competes with (rivals for the same prey), and who shares its
 * home, strongest first in each, each with the counts behind it. A kind already linked by the record is not repeated as
 * a neighbour. Kinds with no name in the answer are left out (never an id on screen).
 */
export function arkRippleLinks(ripple: ArkRipple, home: ReturnType<typeof arkRippleHome>): ArkRippleLink[] {
    const links: ArkRippleLink[] = [];
    const used = new Set<string>([ripple.kind]);
    const add = (link: ArkRippleLink) => {
        if (used.has(link.kind) || !ripple.names[link.kind] && link.rel !== "home") return;
        used.add(link.kind);
        links.push(link);
    };
    const mealDetails = (row: ArkRippleMeals): ArkRippleDetail[] => [
        {key: "caught" as const, count: row.kills},
        {key: "young" as const, count: row.young},
        {key: "eggs" as const, count: row.eggs},
        {key: "carrion" as const, count: row.carrion}
    ].filter((detail) => detail.count > 0);
    const total = (row: ArkRippleMeals) => row.kills + row.young + row.eggs + row.carrion;
    // Hunters: meals of it, and escapes from them (a hunt that failed is still a hunt).
    const hunters = new Map<string, ArkRippleLink>();
    for (const row of ripple.hunted) {
        const named = nameOf(ripple, row.kind);
        hunters.set(row.kind, {kind: row.kind, name: named.name, slug: named.slug, rel: "huntedBy", weight: total(row), details: mealDetails(row)});
    }
    for (const {kind, n} of ripple.escaped) {
        const named = nameOf(ripple, kind);
        const link: ArkRippleLink = hunters.get(kind) ?? {kind, name: named.name, slug: named.slug, rel: "huntedBy", weight: 0, details: []};
        link.weight += n;
        link.details.push({key: "escaped", count: n});
        hunters.set(kind, link);
    }
    const prey = new Map<string, ArkRippleLink>();
    for (const row of ripple.ate) {
        const named = nameOf(ripple, row.kind);
        prey.set(row.kind, {kind: row.kind, name: named.name, slug: named.slug, rel: "eats", weight: total(row), details: mealDetails(row)});
    }
    for (const {kind, n} of ripple.missed) {
        const named = nameOf(ripple, kind);
        const link: ArkRippleLink = prey.get(kind) ?? {kind, name: named.name, slug: named.slug, rel: "eats", weight: 0, details: []};
        link.weight += n;
        link.details.push({key: "missed", count: n});
        prey.set(kind, link);
    }
    const strongest = (map: Map<string, ArkRippleLink>) => Array.from(map.values()).sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name)).slice(0, ARK_RIPPLE_PER_REL[map === prey ? "eats" : "huntedBy"]);
    for (const link of strongest(prey)) add(link);
    for (const link of strongest(hunters)) add(link);
    for (const row of ripple.rivals.slice(0, ARK_RIPPLE_PER_REL.rival)) {
        const named = nameOf(ripple, row.kind);
        add({kind: row.kind, name: named.name, slug: named.slug, rel: "rival", weight: row.n, details: [{key: "rivalMeals", count: row.n}]});
    }
    let homes = 0;
    for (const row of home) {
        if (links.length >= ARK_RIPPLE_LINKS || homes >= ARK_RIPPLE_PER_REL.home) break;
        if (used.has(row.kind)) continue;
        add({kind: row.kind, name: row.name, slug: row.slug, rel: "home", weight: row.count, details: [{key: "homeCount", count: row.count}]});
        homes += 1;
    }
    return links.slice(0, ARK_RIPPLE_LINKS);
}

// MARK: What changed

export type ArkRippleFact = {key: keyof ArkRippleWords; vars: Record<string, string | number>};

/** Sentences at most under "What changed". */
export const ARK_RIPPLE_FACTS = 5;
/** A ranking is said only from this many catches (one lucky catch is not a "top hunter"). */
export const ARK_RIPPLE_RANK_MIN = 3;
/** A ranking is said only within this place. */
export const ARK_RIPPLE_RANK_TOP = 3;
/** A sentence with a count is said only from 2 ("1 times" and one-off events are left to the web's own rows). */
export const ARK_RIPPLE_FACT_MIN = 2;

/**
 * What changed, from the answer's counts only, biggest first: its catches and its place among the hunters, what that
 * was of its main prey's losses and where that prey's count went, nests it raided, what hunted it and what it got away
 * from, a rival for the same prey, and its own count. Each sentence is a key and its numbers (words fill it).
 */
export function arkRippleFacts(ripple: ArkRipple): ArkRippleFact[] {
    const facts: ArkRippleFact[] = [];
    const name = (kind: string) => ripple.names[kind]?.name ?? null;
    const kills = ripple.rank?.kills ?? 0;
    if (ripple.rank && kills >= ARK_RIPPLE_RANK_MIN) {
        if (ripple.rank.rank === 1) facts.push({key: "topHunter", vars: {count: kills}});
        else if (ripple.rank.rank <= ARK_RIPPLE_RANK_TOP) facts.push({key: "rankHunter", vars: {count: kills, rank: ripple.rank.rank, total: ripple.rank.of}});
    }
    // Its main kill: its share of what hunters took of that kind, and where that kind's count went.
    const mainKill = [...ripple.ate].filter((row) => row.kills >= ARK_RIPPLE_FACT_MIN && name(row.kind)).sort((a, b) => b.kills - a.kills)[0];
    if (mainKill) {
        const prey = name(mainKill.kind)!;
        const pop = ripple.pop[mainKill.kind];
        const total = pop ? Math.max(pop.eaten, mainKill.kills) : mainKill.kills;
        facts.push(total > mainKill.kills
            ? {key: "caughtShare", vars: {prey, count: mainKill.kills, total}}
            : {key: "caughtAll", vars: {prey, count: mainKill.kills}});
        if (pop) facts.push(popFact(pop));
    }
    const nest = [...ripple.ate].filter((row) => Math.max(row.young, row.eggs) >= ARK_RIPPLE_FACT_MIN && name(row.kind)).sort((a, b) => b.young + b.eggs - (a.young + a.eggs))[0];
    if (nest) facts.push(nest.young >= nest.eggs
        ? {key: "tookYoung", vars: {prey: name(nest.kind)!, count: nest.young}}
        : {key: "tookEggs", vars: {prey: name(nest.kind)!, count: nest.eggs}});
    const hunter = [...ripple.hunted].filter((row) => Math.max(row.kills, row.young, row.eggs) >= ARK_RIPPLE_FACT_MIN && name(row.kind)).sort((a, b) => b.kills + b.young + b.eggs - (a.kills + a.young + a.eggs))[0];
    if (hunter) {
        if (hunter.kills >= ARK_RIPPLE_FACT_MIN) facts.push({key: "huntedLine", vars: {hunter: name(hunter.kind)!, count: hunter.kills}});
        else if (hunter.young >= hunter.eggs) facts.push({key: "huntedYoung", vars: {hunter: name(hunter.kind)!, count: hunter.young}});
        else facts.push({key: "huntedEggs", vars: {hunter: name(hunter.kind)!, count: hunter.eggs}});
    }
    const escape = ripple.escaped.find((row) => row.n >= ARK_RIPPLE_FACT_MIN && name(row.kind));
    if (escape) facts.push({key: "escapedLine", vars: {hunter: name(escape.kind)!, count: escape.n}});
    const miss = ripple.missed.find((row) => row.n >= ARK_RIPPLE_FACT_MIN && name(row.kind));
    if (miss && !mainKill) facts.push({key: "missedLine", vars: {prey: name(miss.kind)!, count: miss.n}});
    const rival = ripple.rivals.find((row) => row.n >= ARK_RIPPLE_FACT_MIN && name(row.kind));
    if (rival) facts.push({key: "rivalLine", vars: {rival: name(rival.kind)!, count: rival.n}});
    if (!facts.length) facts.push({key: "quiet", vars: {}});
    const own = ripple.pop[ripple.kind];
    const out = facts.slice(0, ARK_RIPPLE_FACTS);
    if (own) {
        out.push(own.now === own.was ? {key: "aboardSame", vars: {now: own.now}} : {key: "aboard", vars: {now: own.now, was: own.was}});
        if (own.born > 0) out.push({key: "born", vars: {count: own.born}});
    }
    return out;
}

function popFact(pop: ArkRipplePop): ArkRippleFact {
    if (pop.now < pop.was) return {key: "down", vars: {was: pop.was, now: pop.now}};
    if (pop.now > pop.was) return {key: "up", vars: {was: pop.was, now: pop.now}};
    return {key: "same", vars: {now: pop.now}};
}

/** "Your part": the reader's own marks, else everyone's (anonymous), else nothing. */
export function arkRippleYourPart(ripple: ArkRipple): ArkRippleFact | null {
    if (ripple.mine !== null && ripple.mine > 0) return ripple.mine === 1 ? {key: "youHelpedOne", vars: {}} : {key: "youHelped", vars: {count: ripple.mine}};
    if (ripple.helped > 0) return {key: "peopleHelped", vars: {count: ripple.helped}};
    return null;
}

// MARK: Words

export type ArkRippleWords = {
    tagline: string;
    pick: string;
    yours: string;
    busy: string;
    lesson: string;
    wild: string;
    web: string;
    webHint: string;
    eats: string;
    huntedBy: string;
    rivals: string;
    home: string;
    caught: string;
    young: string;
    eggs: string;
    carrion: string;
    escaped: string;
    missed: string;
    rivalMeals: string;
    homeCount: string;
    changed: string;
    aboard: string;
    aboardSame: string;
    born: string;
    topHunter: string;
    rankHunter: string;
    caughtAll: string;
    caughtShare: string;
    down: string;
    up: string;
    same: string;
    tookYoung: string;
    tookEggs: string;
    huntedLine: string;
    huntedYoung: string;
    huntedEggs: string;
    escapedLine: string;
    missedLine: string;
    rivalLine: string;
    quiet: string;
    yourPart: string;
    youHelpedOne: string;
    youHelped: string;
    peopleHelped: string;
    loading: string;
    unavailable: string;
};

/** English, key by key under any language's missing words (the same as en.json's `ark.ripple`, a test says). */
export const ARK_RIPPLE_ENGLISH: ArkRippleWords = {
    tagline: "See how each animal's lesson ripples through the Ark",
    pick: "Pick an animal",
    yours: "Yours",
    busy: "Busy this week",
    lesson: "Its lesson",
    wild: "In the wild",
    web: "Its ripple this week",
    webHint: "Every link is something that really happened on the Ark in the last 7 days.",
    eats: "It eats",
    huntedBy: "Hunts it",
    rivals: "Competes with it",
    home: "Shares its home",
    caught: "caught {count}",
    young: "took young {count}×",
    eggs: "took eggs {count}×",
    carrion: "scavenged {count}×",
    escaped: "it got away {count}×",
    missed: "got away from it {count}×",
    rivalMeals: "{count} meals of the same prey",
    homeCount: "{count} here",
    changed: "What changed",
    aboard: "Aboard now: {now}, from {was} a week ago.",
    aboardSame: "Aboard now: {now}, the same as a week ago.",
    born: "{count} born this week.",
    topHunter: "It made more catches than any other kind on the Ark this week: {count}.",
    rankHunter: "It made {count} catches this week: number {rank} of {total} hunting kinds.",
    caughtAll: "{prey}: it caught all {count} that hunters took this week.",
    caughtShare: "{prey}: it caught {count} of the {total} that hunters took this week.",
    down: "Down from {was} to {now}.",
    up: "Up from {was} to {now}.",
    same: "Holding at {now}.",
    tookYoung: "{prey}: it took their young {count} times.",
    tookEggs: "{prey}: it took their eggs {count} times.",
    huntedLine: "{hunter} caught {count} of them this week.",
    huntedYoung: "{hunter} took their young {count} times.",
    huntedEggs: "{hunter} took their eggs {count} times.",
    escapedLine: "It got away from {hunter} {count} times.",
    missedLine: "{prey}: {count} got away from it.",
    rivalLine: "{rival} hunts the same prey: {count} meals of it this week.",
    quiet: "A quiet week: no meals, hunts or escapes for it on the record.",
    yourPart: "Your part",
    youHelpedOne: "Your practice helped it here this week.",
    youHelped: "Your practice helped it here {count} times this week.",
    peopleHelped: "Real-life practice by its people helped it {count} times this week.",
    loading: "Reading the Ark…",
    unavailable: "Its ripple can't be read right now."
};

export function arkRippleWords(raw: unknown): ArkRippleWords {
    const out = {...ARK_RIPPLE_ENGLISH};
    if (isObj(raw)) for (const key of Object.keys(out) as Array<keyof ArkRippleWords>) {
        const value = raw[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

/** A fact in words: its template with its numbers in the reader's own digits. */
export function arkRippleFactText(fact: ArkRippleFact, words: ArkRippleWords, locale: string): string {
    return words[fact.key].replace(/\{(\w+)\}/g, (match, name: string) => {
        const value = fact.vars[name];
        if (value === undefined) return match;
        return typeof value === "number" ? value.toLocaleString(locale) : value;
    });
}
