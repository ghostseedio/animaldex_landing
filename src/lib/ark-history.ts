/**
 * The Ark's history (lane LORE-HISTORY, contract CONTRACT-HISTORY.md): the shapes `voyage_history_v1` and
 * `voyage_animal_tree_v1` answer in, read defensively, the page's wording (from its own messages, never a model), the
 * family tree's layout and its list view for screen readers. No server imports: the page, the API routes and the
 * client components share it, and nothing here is reached from /ark (its static bundle has no room).
 *
 * Defensive reading: an entry with an unknown type or a field the wording needs and cannot use is dropped (the page
 * shows the record it can word, never a half-line); an optional field that is bad is simply left out.
 */

export const ARK_HISTORY_PATH = "/ark/history";
export const ARK_HISTORY_FLAG = "ark_history";
/** Entries per page: the page's first read and every "Load more". */
export const ARK_HISTORY_PAGE = 20;
export const ARK_HISTORY_MAX = 60;

export const ARK_HISTORY_TYPES = [
    "oldest_survivor", "unbeaten_hunter", "got_away", "fire_survivors", "long_line",
    "first_of_kind", "new_generation", "extinct", "wildfire", "drought"
] as const;
export type ArkHistoryType = (typeof ARK_HISTORY_TYPES)[number];

export const ARK_HISTORY_ZONES = [
    "coral_reef", "open_ocean", "seashore", "river_lake", "wetland", "rainforest",
    "woodland", "grassland", "desert", "mountains", "polar", "farm_garden"
] as const;
export type ArkHistoryZone = (typeof ARK_HISTORY_ZONES)[number];

export type ArkHistoryReplay =
    | {kind: "clip"; snapId: string; videoUrl: string; posterUrl: string | null}
    | {kind: "order"; token: string};

export type ArkHistoryEntry = {
    id: number;
    type: ArkHistoryType;
    legend: boolean;
    arkDay: number;
    at: string | null;
    species: string | null;
    otherSpecies: string | null;
    zone: ArkHistoryZone | null;
    n: number | null;
    days: number | null;
    animalId: string | null;
    /** "@handle", "Voyager 4" or "Former voyager": already decided by the server's founder-name rule. */
    broughtBy: string | null;
    replay: ArkHistoryReplay | null;
};

export type ArkHistoryPage = {entries: ArkHistoryEntry[]; nextBefore: number | null; arkDayNow: number | null};
export type ArkHistoryRead = {status: "ok"; page: ArkHistoryPage} | {status: "off"} | {status: "error"};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function arkHistoryUuid(raw: unknown): string | null {
    return typeof raw === "string" && UUID.test(raw.trim()) ? raw.trim().toLowerCase() : null;
}

function record(raw: unknown): Record<string, unknown> | null {
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

function text(raw: unknown, max = 120): string | null {
    return typeof raw === "string" && raw.trim() ? raw.trim().slice(0, max) : null;
}

function whole(raw: unknown): number | null {
    return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : null;
}

function secureUrl(raw: unknown): string | null {
    const url = text(raw, 600);
    return url && (url.startsWith("https://") || url.startsWith("/")) && !url.startsWith("//") ? url : null;
}

/** The species name of `{id, name}` (the id is not needed to word the entry). */
function speciesName(raw: unknown): string | null {
    return text(record(raw)?.name, 80);
}

function decodeReplay(raw: unknown): ArkHistoryReplay | null {
    const row = record(raw);
    if (!row) return null;
    if (row.kind === "order") {
        const token = arkHistoryUuid(row.token);
        return token ? {kind: "order", token} : null;
    }
    if (row.kind === "clip") {
        const videoUrl = secureUrl(row.video_url);
        const snapId = text(row.snap_id, 60);
        return videoUrl && snapId ? {kind: "clip", snapId, videoUrl, posterUrl: secureUrl(row.poster_url)} : null;
    }
    return null;
}

/** Which fields each type's wording cannot do without. */
const NEEDS: Record<ArkHistoryType, {species: boolean; other: boolean; n: boolean}> = {
    oldest_survivor: {species: true, other: false, n: true},
    unbeaten_hunter: {species: true, other: false, n: true},
    got_away: {species: true, other: true, n: true},
    fire_survivors: {species: true, other: false, n: true},
    long_line: {species: true, other: false, n: true},
    first_of_kind: {species: true, other: false, n: false},
    new_generation: {species: true, other: false, n: true},
    extinct: {species: true, other: false, n: false},
    wildfire: {species: false, other: false, n: false},
    drought: {species: false, other: false, n: false}
};

function isType(raw: unknown): raw is ArkHistoryType {
    return typeof raw === "string" && (ARK_HISTORY_TYPES as readonly string[]).includes(raw);
}

/** One entry, or null when it cannot be worded (unknown type, no id or day, a missing field its line needs). */
export function decodeArkHistoryEntry(raw: unknown): ArkHistoryEntry | null {
    const row = record(raw);
    if (!row || !isType(row.type)) return null;
    const type = row.type;
    const id = typeof row.id === "number" && Number.isSafeInteger(row.id) && row.id > 0 ? row.id : null;
    const arkDay = typeof row.ark_day === "number" && Number.isFinite(row.ark_day) && row.ark_day >= 0 ? row.ark_day : null;
    if (id === null || arkDay === null) return null;
    const species = speciesName(row.species);
    const otherSpecies = speciesName(row.other_species);
    const n = whole(row.n);
    const needs = NEEDS[type];
    if ((needs.species && !species) || (needs.other && !otherSpecies) || (needs.n && (n === null || n < 1))) return null;
    const zone = typeof row.zone === "string" && (ARK_HISTORY_ZONES as readonly string[]).includes(row.zone) ? row.zone as ArkHistoryZone : null;
    return {
        id,
        type,
        legend: row.legend === true,
        arkDay,
        at: text(row.at, 40),
        species,
        otherSpecies,
        zone,
        n,
        days: whole(row.days),
        animalId: arkHistoryUuid(row.animal_id),
        broughtBy: text(row.brought_by, 40),
        replay: decodeReplay(row.replay)
    };
}

/** `voyage_history_v1`. `off` while the switch is off (or the function is not there yet). */
export function decodeArkHistory(raw: unknown): ArkHistoryRead {
    const row = record(raw);
    if (!row) return {status: "error"};
    if (row.ok === false) return row.code === "off" ? {status: "off"} : {status: "error"};
    if (row.ok !== true || !Array.isArray(row.entries)) return {status: "error"};
    const seen = new Set<number>();
    const entries = row.entries.flatMap((one) => {
        const entry = decodeArkHistoryEntry(one);
        if (!entry || seen.has(entry.id)) return [];
        seen.add(entry.id);
        return [entry];
    });
    const next = typeof row.next_before === "number" && Number.isSafeInteger(row.next_before) && row.next_before > 0 ? row.next_before : null;
    const now = typeof row.ark_day_now === "number" && Number.isFinite(row.ark_day_now) && row.ark_day_now >= 0 ? row.ark_day_now : null;
    return {status: "ok", page: {entries, nextBefore: next, arkDayNow: now}};
}

/* ------------------------------------------------------------------------------------------------------------ */
/* Words                                                                                                        */
/* ------------------------------------------------------------------------------------------------------------ */

const WORD_STATIC_KEYS = [
    "title", "intro", "metaTitle", "metaDescription", "now",
    "tabsLabel", "tabTimeline", "tabLegends", "tabFamily",
    "day", "replay", "replayLabel", "replayVideo", "replayClose", "familyTree", "familyTreeLabel", "broughtBy",
    "loadMore", "loadingMore", "moreError", "loading", "empty", "emptyLegends", "error", "offline", "tryAgain", "saved",
    "glyphLegend", "glyphEnvironment", "glyphLine", "glyphArrival", "glyphGone",
    "daysOne", "daysOther", "gotAwayOne", "gotAwayOther", "articleA", "articleAn",
    "familyTitle", "familyIntro", "familyPick", "familyPickEmpty", "familyPickLoading", "familyLoading", "familyError",
    "familyNotFound", "familyCapped", "familyAnother", "treeRegion", "treeHint", "zoomIn", "zoomOut", "zoomReset",
    "viewLabel", "viewTree", "viewList", "listLabel", "listGeneration", "listCentre", "listShow",
    "sexFemale", "sexMale", "sexUnknown", "nodeGen", "genLong", "alive", "gone", "born", "arrived", "legend", "centre",
    "motherOf", "fatherOf", "parentOf", "youngOne", "youngOther", "noYoung"
] as const;

export type ArkHistoryWordKey =
    | (typeof WORD_STATIC_KEYS)[number]
    | `zone.${ArkHistoryZone}`
    | `entry.${ArkHistoryType}.${"title" | "line" | "titleNoZone" | "lineNoZone"}`;

export const ARK_HISTORY_WORD_KEYS: readonly ArkHistoryWordKey[] = [
    ...WORD_STATIC_KEYS,
    ...ARK_HISTORY_ZONES.map((zone): ArkHistoryWordKey => `zone.${zone}`),
    ...ARK_HISTORY_TYPES.flatMap((type): ArkHistoryWordKey[] => [`entry.${type}.title`, `entry.${type}.line`, `entry.${type}.titleNoZone`, `entry.${type}.lineNoZone`])
];
export type ArkHistoryWords = Record<ArkHistoryWordKey, string>;

/** Keys only some types have a variant for (a type with no zone has no "NoZone" words): empty is fine for them. */
const OPTIONAL_WORD = /\.(titleNoZone|lineNoZone)$/;

function flatten(raw: unknown, prefix = "", into: Record<string, string> = {}): Record<string, string> {
    const row = record(raw);
    if (!row) return into;
    for (const [key, value] of Object.entries(row)) {
        const name = prefix ? `${prefix}.${key}` : key;
        if (typeof value === "string") into[name] = value;
        else flatten(value, name, into);
    }
    return into;
}

/** A locale file's `arkHistory`, English key by key where it lacks one. */
export function arkHistoryWords(own: unknown, english: unknown): ArkHistoryWords {
    const mine = flatten(own);
    const fallback = flatten(english);
    return Object.fromEntries(ARK_HISTORY_WORD_KEYS.map((key) => [key, text(mine[key], 400) ?? text(fallback[key], 400) ?? ""])) as ArkHistoryWords;
}

export function arkHistoryFill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key) => (values[key] === undefined ? match : String(values[key])));
}

/* ------------------------------------------------------------------------------------------------------------ */
/* Wording an entry                                                                                             */
/* ------------------------------------------------------------------------------------------------------------ */

/** A name's lead words that are common words in a sentence ("plains zebra"), not proper nouns ("African lion"). */
const COMMON_LEAD = new Set([
    "plains", "grey", "gray", "red", "white", "black", "brown", "green", "blue", "yellow", "golden", "common", "giant",
    "little", "great", "greater", "lesser", "northern", "southern", "eastern", "western", "mountain", "hill", "house", "wild",
    "sea", "river", "snow", "polar", "spotted", "striped", "short", "long", "king", "emperor", "forest", "desert", "water",
    "wood", "field", "tree", "ground", "marsh", "cape", "pygmy", "dwarf", "slender", "lowland", "highland", "sand", "rock",
    "bush", "barn", "tawny", "snowy", "hooded", "crested", "ring", "ringed", "bat", "brown-throated", "two-toed", "three-toed"
]);
/** Proper words that stay capitalised inside a Title Case name ("African Lion" → "African lion"). */
const PROPER_WORD = /^(?:african|asian|european|american|indian|arctic|antarctic|siberian|bengal|komodo|aldabra|galapagos|galápagos|madagascar|nile|amur|bornean|sumatran|iberian|eurasian|australian|tasmanian|himalayan|mediterranean|atlantic|pacific|chinese|japanese|malayan|javan|przewalski's|grévy's|grevy's|burchell's|thomson's|darwin's)$/i;
const PROPER_SUFFIX = /(?:ican|ean|ese)$/i;

/** A kind's name inside a sentence: "Plains zebra" → "plains zebra", "African lion" stays. Unknown lead words are left as given. */
export function arkHistoryKindInline(name: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return "";
    const titleCase = words.length > 1 && words.slice(1).every((word) => /^\p{Lu}/u.test(word));
    const proper = (word: string) => PROPER_WORD.test(word) || (PROPER_SUFFIX.test(word) && word.length > 5);
    const lowered = words.map((word, at) => {
        if (titleCase) return proper(word) ? word : word.toLowerCase();
        if (at === 0) return !proper(word) && COMMON_LEAD.has(word.toLowerCase()) ? word.toLowerCase() : word;
        return word;
    });
    return lowered.join(" ");
}

function upperFirst(line: string): string {
    return line ? line.charAt(0).toLocaleUpperCase() + line.slice(1) : line;
}

/** "a plains zebra", "an Aldabra tortoise", "a European otter". In a language with no article both words are the same. */
export function arkHistoryWithArticle(name: string, words: Pick<ArkHistoryWords, "articleA" | "articleAn">): string {
    const inline = arkHistoryKindInline(name);
    const vowel = /^[aeiou]/i.test(inline) && !/^(eu|uni|use|one|ur[aeiou])/i.test(inline) || /^(hour|honest|heir)/i.test(inline);
    return `${vowel ? words.articleAn : words.articleA} ${inline}`.trim();
}

export type ArkHistoryGlyph = "legend" | "environment" | "line" | "arrival" | "gone";

const GLYPHS: Record<ArkHistoryGlyph, string> = {legend: "★", environment: "▲", line: "✿", arrival: "✦", gone: "○"};

export function arkHistoryGlyphMark(glyph: ArkHistoryGlyph): string {
    return GLYPHS[glyph];
}

/** Which mark an entry carries: a shape, never a colour alone. */
export function arkHistoryGlyph(entry: Pick<ArkHistoryEntry, "type" | "legend">): ArkHistoryGlyph {
    switch (entry.type) {
        case "wildfire":
        case "drought":
            return "environment";
        case "long_line":
        case "new_generation":
            return "line";
        case "first_of_kind":
            return "arrival";
        case "extinct":
            return "gone";
        default:
            return entry.legend ? "legend" : "line";
    }
}

/** "Day 322" (the Ark's first day is day 1). */
export function arkHistoryDayLabel(arkDay: number, words: Pick<ArkHistoryWords, "day">): string {
    return arkHistoryFill(words.day, {day: Math.max(1, Math.floor(arkDay))});
}

/** "1 Ark day" / "18 Ark days". */
export function arkHistoryDays(count: number, words: Pick<ArkHistoryWords, "daysOne" | "daysOther">): string {
    return arkHistoryFill(count === 1 ? words.daysOne : words.daysOther, {n: count});
}

export type ArkHistoryLine = {glyph: ArkHistoryGlyph; glyphLabel: string; title: string; line: string};

const GLYPH_WORD: Record<ArkHistoryGlyph, ArkHistoryWordKey> = {
    legend: "glyphLegend", environment: "glyphEnvironment", line: "glyphLine", arrival: "glyphArrival", gone: "glyphGone"
};

/**
 * The entry as the page words it: title and one line, from the page's own messages. A zone the page has no word for
 * (or none sent) uses the type's "no zone" wording, never an empty slot.
 */
export function arkHistoryDescribe(entry: ArkHistoryEntry, words: ArkHistoryWords): ArkHistoryLine {
    const glyph = arkHistoryGlyph(entry);
    const zone = entry.zone && words[`zone.${entry.zone}`] ? words[`zone.${entry.zone}`] : null;
    const pick = (base: "title" | "line"): string => {
        const own = words[`entry.${entry.type}.${base}`];
        const bare = words[`entry.${entry.type}.${base}NoZone` as ArkHistoryWordKey];
        return zone ? own : bare || own;
    };
    const kind = entry.species ? arkHistoryKindInline(entry.species) : "";
    const values: Record<string, string | number> = {
        kind: entry.species ?? "",
        kindInline: kind,
        aKind: entry.species ? arkHistoryWithArticle(entry.species, words) : "",
        hunter: entry.otherSpecies ? arkHistoryKindInline(entry.otherSpecies) : "",
        n: entry.n ?? 0,
        zone: zone ?? "",
        days: entry.type === "oldest_survivor" ? arkHistoryDays(entry.n ?? 0, words) : entry.days !== null ? arkHistoryDays(Math.max(1, entry.days), words) : ""
    };
    let line: string;
    if (entry.type === "wildfire" || entry.type === "drought") {
        // The pieces a fire or a drought has: how long it lasted and how many animals got away.
        const pieces = [
            entry.days !== null ? arkHistoryDays(Math.max(1, entry.days), words) : "",
            entry.type === "wildfire" && entry.n !== null ? arkHistoryFill(entry.n === 1 ? words.gotAwayOne : words.gotAwayOther, {n: entry.n}) : ""
        ].filter(Boolean);
        line = pieces.join(" · ");
    } else {
        line = arkHistoryFill(pick("line"), values);
    }
    return {
        glyph,
        glyphLabel: words[GLYPH_WORD[glyph]],
        title: arkHistoryFill(pick("title"), values),
        line: upperFirst(line)
    };
}

/** The Family tree link's own address (a deep link into the Family tab). */
export function arkHistoryFamilyHref(basePath: string, animalId: string): string {
    return `${basePath}?tab=family&animal=${animalId}`;
}

export type ArkHistoryTab = "timeline" | "legends" | "family";

export type ArkHistoryView = {tab: ArkHistoryTab; animal: string | null};

/** `?tab=legends`, `?tab=family&animal=<uuid>`: anything else is the Timeline. */
export function arkHistoryViewFromQuery(search: string): ArkHistoryView {
    const query = new URLSearchParams(search);
    const tab = query.get("tab");
    if (tab === "legends") return {tab, animal: null};
    if (tab === "family") return {tab, animal: arkHistoryUuid(query.get("animal"))};
    return {tab: "timeline", animal: null};
}

export function arkHistoryQueryOf(view: ArkHistoryView): string {
    if (view.tab === "timeline") return "";
    return view.tab === "family" && view.animal ? `?tab=family&animal=${view.animal}` : `?tab=${view.tab}`;
}

/* ------------------------------------------------------------------------------------------------------------ */
/* The family tree                                                                                              */
/* ------------------------------------------------------------------------------------------------------------ */

export type ArkTreeSex = "f" | "m" | "u";

export type ArkTreeNode = {
    id: string;
    species: string;
    sex: ArkTreeSex;
    alive: boolean;
    generation: number;
    origin: "born" | "arrived";
    bornArkDay: number | null;
    /** Only parents that are in the tree. */
    parents: string[];
    broughtBy: string | null;
    legend: ArkHistoryType | null;
};

export type ArkTree = {root: string; nodes: ArkTreeNode[]; capped: boolean};
export type ArkTreeRead = {status: "ok"; tree: ArkTree} | {status: "off"} | {status: "not_found"} | {status: "error"};

/** `voyage_animal_tree_v1`. A node without a kind or an id is dropped; the tree must still hold its root. */
export function decodeArkTree(raw: unknown): ArkTreeRead {
    const row = record(raw);
    if (!row) return {status: "error"};
    if (row.ok === false) return row.code === "off" ? {status: "off"} : row.code === "not_found" ? {status: "not_found"} : {status: "error"};
    const root = arkHistoryUuid(row.root);
    if (row.ok !== true || !root || !Array.isArray(row.nodes)) return {status: "error"};
    const byId = new Map<string, ArkTreeNode>();
    for (const one of row.nodes) {
        const node = record(one);
        const id = node ? arkHistoryUuid(node.id) : null;
        const species = node ? speciesName(node.species) : null;
        if (!node || !id || !species || byId.has(id)) continue;
        const generation = whole(node.generation);
        byId.set(id, {
            id,
            species,
            sex: node.sex === "f" ? "f" : node.sex === "m" ? "m" : "u",
            alive: node.alive === true,
            generation: generation ?? 1,
            origin: node.origin === "arrived" ? "arrived" : "born",
            bornArkDay: typeof node.born_ark_day === "number" && Number.isFinite(node.born_ark_day) ? node.born_ark_day : null,
            parents: Array.isArray(node.parents) ? node.parents.map(arkHistoryUuid).filter((parent): parent is string => parent !== null && parent !== id) : [],
            broughtBy: text(node.brought_by, 40),
            legend: isType(node.legend) ? node.legend : null
        });
    }
    if (!byId.has(root)) return {status: "not_found"};
    const nodes = Array.from(byId.values()).map((node) => ({...node, parents: Array.from(new Set(node.parents.filter((parent) => byId.has(parent)))).slice(0, 2)}));
    return {status: "ok", tree: {root, nodes, capped: row.descendants_capped === true}};
}

/* Layout: rows by generation depth, order by the parents' places, then spaced out. Units are rem. */

export const TREE_NODE_W = 9.75;
export const TREE_NODE_H = 6.25;
export const TREE_GAP_X = 1.25;
export const TREE_GAP_Y = 3.25;
export const TREE_PAD = 1.5;

export type ArkTreeBox = {id: string; x: number; y: number; level: number; node: ArkTreeNode};
export type ArkTreeEdge = {from: string; to: string; path: string};
export type ArkTreeLayout = {boxes: ArkTreeBox[]; edges: ArkTreeEdge[]; width: number; height: number; root: ArkTreeBox | null};

function levelsOf(nodes: ArkTreeNode[]): Map<string, number> {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const level = new Map<string, number>();
    const visiting = new Set<string>();
    const of = (id: string): number => {
        const known = level.get(id);
        if (known !== undefined) return known;
        if (visiting.has(id)) return 0; // a loop in the data: cut it here
        visiting.add(id);
        const parents = (byId.get(id)?.parents ?? []).filter((parent) => byId.has(parent));
        const value = parents.length ? 1 + Math.max(...parents.map(of)) : 0;
        visiting.delete(id);
        level.set(id, value);
        return value;
    };
    for (const node of nodes) of(node.id);
    // An ancestor with no parents of its own sits just above its first child, not at the very top.
    const children = new Map<string, string[]>();
    for (const node of nodes) for (const parent of node.parents) children.set(parent, [...(children.get(parent) ?? []), node.id]);
    for (const node of nodes) {
        const kids = children.get(node.id);
        if (!node.parents.length && kids?.length) level.set(node.id, Math.max(0, Math.min(...kids.map((kid) => level.get(kid) ?? 0)) - 1));
    }
    return level;
}

/** Where every node of a tree is drawn (rem), and the lines between a young and its parents. */
export function layoutArkTree(tree: ArkTree): ArkTreeLayout {
    const nodes = tree.nodes;
    if (!nodes.length) return {boxes: [], edges: [], width: 0, height: 0, root: null};
    const slot = TREE_NODE_W + TREE_GAP_X;
    const levels = levelsOf(nodes);
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const kids = new Map<string, string[]>();
    for (const node of nodes) for (const parent of node.parents) kids.set(parent, [...(kids.get(parent) ?? []), node.id]);

    // 1. A first order: depth-first through each node's first parent, so a family stays together.
    const first = new Map<string, string[]>();
    const tops: string[] = [];
    for (const node of nodes) {
        const parent = node.parents[0];
        if (parent && byId.has(parent)) first.set(parent, [...(first.get(parent) ?? []), node.id]);
        else tops.push(node.id);
    }
    const x = new Map<string, number>();
    let next = 0;
    const seen = new Set<string>();
    const place = (id: string): number => {
        seen.add(id);
        const own = (first.get(id) ?? []).filter((kid) => !seen.has(kid));
        if (!own.length) {
            x.set(id, next++);
            return x.get(id)!;
        }
        const at = own.map(place);
        x.set(id, (Math.min(...at) + Math.max(...at)) / 2);
        return x.get(id)!;
    };
    for (const id of tops) if (!seen.has(id)) place(id);
    for (const node of nodes) if (!seen.has(node.id)) place(node.id); // a loop's leftovers

    // 2. Rows, then a few sweeps: each node toward the middle of its parents (down) and of its young (up).
    const rows = new Map<number, string[]>();
    for (const node of nodes) rows.set(levels.get(node.id) ?? 0, [...(rows.get(levels.get(node.id) ?? 0) ?? []), node.id]);
    const order = Array.from(rows.keys()).sort((a, b) => a - b);
    const pack = (ids: string[]) => {
        ids.sort((a, b) => (x.get(a)! - x.get(b)!) || (a < b ? -1 : 1));
        for (let at = 1; at < ids.length; at++) x.set(ids[at], Math.max(x.get(ids[at])!, x.get(ids[at - 1])! + 1));
    };
    for (const lv of order) pack(rows.get(lv)!);
    const mean = (ids: string[]) => ids.reduce((sum, id) => sum + x.get(id)!, 0) / ids.length;
    for (let sweep = 0; sweep < 6; sweep++) {
        const down = sweep % 2 === 0;
        for (const lv of down ? order : [...order].reverse()) {
            const ids = rows.get(lv)!;
            for (const id of ids) {
                const aim = down ? byId.get(id)!.parents : kids.get(id) ?? [];
                if (aim.length) x.set(id, mean(aim));
            }
            pack(ids);
            // Pack pushes right only: re-centre what it moved on the middle of what the row wanted.
            const wanted = ids.map((id) => {
                const aim = down ? byId.get(id)!.parents : kids.get(id) ?? [];
                return aim.length ? mean(aim) : x.get(id)!;
            });
            const want = wanted.reduce((sum, value) => sum + value, 0) / wanted.length;
            const have = mean(ids);
            for (const id of ids) x.set(id, x.get(id)! + (want - have));
        }
    }
    // Final spacing, left to right, then everything starts at the padding.
    for (const lv of order) pack(rows.get(lv)!);
    let minX = Infinity;
    for (const id of x.keys()) minX = Math.min(minX, x.get(id)!);
    const boxes: ArkTreeBox[] = nodes.map((node) => {
        const lv = levels.get(node.id) ?? 0;
        return {id: node.id, level: lv, node, x: TREE_PAD + (x.get(node.id)! - minX) * slot, y: TREE_PAD + (lv - order[0]) * (TREE_NODE_H + TREE_GAP_Y)};
    });
    const box = new Map(boxes.map((one) => [one.id, one]));
    const edges: ArkTreeEdge[] = [];
    for (const node of nodes) {
        const to = box.get(node.id)!;
        for (const parent of node.parents) {
            const from = box.get(parent);
            if (!from) continue;
            const x1 = from.x + TREE_NODE_W / 2;
            const y1 = from.y + TREE_NODE_H;
            const x2 = to.x + TREE_NODE_W / 2;
            const y2 = to.y;
            const mid = y2 - TREE_GAP_Y / 2;
            edges.push({from: parent, to: node.id, path: `M${r(x1)} ${r(y1)}V${r(Math.max(y1, mid))}H${r(x2)}V${r(y2)}`});
        }
    }
    const width = Math.max(...boxes.map((one) => one.x)) + TREE_NODE_W + TREE_PAD;
    const height = Math.max(...boxes.map((one) => one.y)) + TREE_NODE_H + TREE_PAD;
    return {boxes, edges, width, height, root: box.get(tree.root) ?? null};
}

function r(value: number): number {
    return Math.round(value * 100) / 100;
}

/* The list view: the same tree as sentences, for a screen reader and for anyone who prefers it. */

export type ArkTreeListItem = {id: string; generation: number; text: string; isRoot: boolean};

function sexWord(sex: ArkTreeSex, words: ArkHistoryWords): string {
    return sex === "f" ? words.sexFemale : sex === "m" ? words.sexMale : words.sexUnknown;
}

/** "Plains zebra, female, generation 4, alive: mother (generation 3), father (generation 3), 4 young." */
export function arkTreeListItems(tree: ArkTree, words: ArkHistoryWords): ArkTreeListItem[] {
    const layout = layoutArkTree(tree);
    const byId = new Map(tree.nodes.map((node) => [node.id, node]));
    const young = new Map<string, number>();
    for (const node of tree.nodes) for (const parent of node.parents) young.set(parent, (young.get(parent) ?? 0) + 1);
    const ordered = [...layout.boxes].sort((a, b) => (a.level - b.level) || (a.x - b.x));
    return ordered.map(({node}) => {
        const head = [
            node.species,
            sexWord(node.sex, words),
            arkHistoryFill(words.genLong, {n: node.generation}),
            node.alive ? words.alive : words.gone,
            node.origin === "arrived" ? words.arrived : words.born
        ];
        if (node.legend) head.push(words.legend);
        const kin = node.parents.flatMap((parent) => {
            const one = byId.get(parent);
            if (!one) return [];
            const template = one.sex === "f" ? words.motherOf : one.sex === "m" ? words.fatherOf : words.parentOf;
            return [arkHistoryFill(template, {n: one.generation})];
        });
        const count = young.get(node.id) ?? 0;
        kin.push(count === 0 ? words.noYoung : arkHistoryFill(count === 1 ? words.youngOne : words.youngOther, {n: count}));
        return {id: node.id, generation: node.generation, isRoot: node.id === tree.root, text: `${head.join(", ")}: ${kin.join(", ")}.`};
    });
}

export function arkTreeSexMark(sex: ArkTreeSex): string {
    return sex === "f" ? "♀" : sex === "m" ? "♂" : "◇";
}

export function arkTreeSexLabel(sex: ArkTreeSex, words: ArkHistoryWords): string {
    return sexWord(sex, words);
}

/** A kind to offer as a family to open: the entries of a feed that name an animal, once each, legends first. */
export function arkHistoryPicks(feeds: ArkHistoryEntry[][], limit = 12): ArkHistoryEntry[] {
    const seen = new Set<string>();
    const picks: ArkHistoryEntry[] = [];
    for (const entry of feeds.flat().sort((a, b) => Number(b.legend) - Number(a.legend))) {
        if (!entry.animalId || seen.has(entry.animalId)) continue;
        seen.add(entry.animalId);
        picks.push(entry);
        if (picks.length >= limit) break;
    }
    return picks;
}

/** The English wording is the default when a word is missing; a word with no value is never shown as a key. */
export function arkHistoryMissingWords(words: ArkHistoryWords): ArkHistoryWordKey[] {
    return ARK_HISTORY_WORD_KEYS.filter((key) => !words[key] && !OPTIONAL_WORD.test(key));
}
