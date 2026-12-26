/**
 * What a card's level gives (lane LEVEL-PERKS, owner 2026-12-19: "real perks, like better success in the Ark, longer order range
 * and extra clips"; web twin of AnimalDex `CardLevelPerksViews.swift`). The level sheet's "What each level gives": the five perks
 * with this card's real numbers now and at their next step (the server's `card_level_perks_v1`), the card frames it has and the
 * next one, and the level-up moment when the level rises.
 *
 * The table mirrors the server's (supabase `_shared/ark-ecology/level-perks.ts` and `card_level_perks_for`): the sheet shows the
 * server's numbers when it has them, the table only before they arrive and for someone else's card. Pure.
 */

import {MAX_ANIMAL_LEVEL} from "@/lib/animal-level";

export type CardLevelPerkValues = {
    /** How many of its dangers it handles alone, %, by its level alone (its lessons come on top). Always the table's: the server does not send it. */
    alonePct: number;
    /** Trials of practice it counts as in the Ark (whole Trials; one per 10 levels, counted continuously by the engine: LEVEL-PERKS-V2). */
    practiceTrials: number;
    /** Its order range, % farther (5 per 10 levels). */
    reachPct: number;
    filmsPerDay: number;
    photosPerDay: number;
};

export const CARD_LEVEL_PERKS = ["alone_pct", "practice_trials", "reach_pct", "films_per_day", "photos_per_day"] as const;
export type CardLevelPerk = (typeof CARD_LEVEL_PERKS)[number];

const clampLevel = (level: number) => Math.min(MAX_ANIMAL_LEVEL, Math.max(1, Math.floor(Number.isFinite(level) ? level : 1)));

/** From this level it reports danger only when it is asked (the server's `quiet_from_level`). */
export const QUIET_FROM_LEVEL = 50;

/** The engine's self-reliance (peril.ts `selfReliance`) of its level's practice, from level 2. */
const alonePct = (level: number) => (level < 2 ? 0 : Math.round(100 * (1 - Math.exp(-level / 60))));

/** A level's perks. Same numbers as the server's level-perks.ts and the apps' table. */
export function cardLevelPerkValues(level: number): CardLevelPerkValues {
    const l = clampLevel(level);
    return {alonePct: alonePct(l), practiceTrials: Math.floor(l / 10), reachPct: 5 * Math.floor(l / 10), filmsPerDay: 3 + Math.floor(l / 20), photosPerDay: 10 + 2 * Math.floor(l / 10)};
}

export function perkValue(perk: CardLevelPerk, values: CardLevelPerkValues): number {
    switch (perk) {
        case "alone_pct": return values.alonePct;
        case "practice_trials": return values.practiceTrials;
        case "reach_pct": return values.reachPct;
        case "films_per_day": return values.filmsPerDay;
        case "photos_per_day": return values.photosPerDay;
    }
}

/** "39%", "+2", "+15%", "4". */
export function perkText(perk: CardLevelPerk, value: number): string {
    switch (perk) {
        case "alone_pct": return `${value}%`;
        case "practice_trials": return `+${value}`;
        case "reach_pct": return `+${value}%`;
        default: return `${value}`;
    }
}

/** The Ark perks need the engine's `level_perks`; the media ones the app flag `level_perks_media`. */
export const perkIsArk = (perk: CardLevelPerk) => perk === "alone_pct" || perk === "practice_trials" || perk === "reach_pct";

/** The first level above `level` where `perk` grows, and its value there; null at the top. */
export function nextPerkStep(perk: CardLevelPerk, level: number): {level: number; value: number} | null {
    const from = clampLevel(level);
    if (from >= MAX_ANIMAL_LEVEL) return null;
    // It grows a little with every level: the next full ten says more.
    if (perk === "alone_pct") {
        const l = Math.min(MAX_ANIMAL_LEVEL, (Math.floor(from / 10) + 1) * 10);
        return {level: l, value: alonePct(l)};
    }
    const now = perkValue(perk, cardLevelPerkValues(from));
    for (let l = from + 1; l <= MAX_ANIMAL_LEVEL; l += 1) {
        const value = perkValue(perk, cardLevelPerkValues(l));
        if (value > now) return {level: l, value};
    }
    return null;
}

// MARK: The server's read

export type CardLevelPerksState = {
    own: boolean;
    level: number;
    perks: CardLevelPerkValues;
    next: Partial<Record<CardLevelPerk, {level: number; value: number}>>;
    arkOn: boolean;
    mediaOn: boolean;
    filmsLeft: number | null;
    photosLeft: number | null;
    aboard: boolean;
};

const whole = (value: unknown): number | null => {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) ? Math.trunc(n) : null;
};
const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null);

/** `card_level_perks_v1(capture)`: this card's perks now and next, the switches, today's films and photos. Null: not what it should be. */
export function decodeCardLevelPerks(raw: unknown): CardLevelPerksState | null {
    const row = record(raw);
    if (!row) return null;
    const level = whole(row.level);
    const perksRow = record(row.perks);
    if (level === null || !perksRow) return null;
    const trials = whole(perksRow.practice_trials), reach = whole(perksRow.reach_pct), films = whole(perksRow.films_per_day), photos = whole(perksRow.photos_per_day);
    if (trials === null || reach === null || films === null || photos === null) return null;
    const next: CardLevelPerksState["next"] = {};
    for (const [key, value] of Object.entries(record(row.next) ?? {})) {
        const step = record(value);
        const at = whole(step?.level), v = whole(step?.value);
        if (at !== null && v !== null && (CARD_LEVEL_PERKS as readonly string[]).includes(key)) next[key as CardLevelPerk] = {level: at, value: v};
    }
    const switches = record(row.switches) ?? {};
    const media = record(row.media_today);
    return {
        own: row.own === true,
        level,
        perks: {alonePct: alonePct(clampLevel(level)), practiceTrials: trials, reachPct: reach, filmsPerDay: films, photosPerDay: photos},
        next,
        arkOn: switches.ark === true,
        mediaOn: switches.media === true,
        filmsLeft: media ? whole(media.films_left) : null,
        photosLeft: media ? whole(media.photos_left) : null,
        aboard: row.aboard === true
    };
}

// MARK: The card frames

export type CardFrameId = "wildClassic" | "bronze" | "silver" | "gold" | "forestHolo" | "royalPurple" | "mythicHolo" | "ancientRelic" | "legendaryAura" | "apexMax";

export type CardFrame = {id: CardFrameId; unlockLevel: number; background: [string, string]; accent: string};

/** The ten frames, in unlock order (iOS `CaptureCardStyle`, with the swatch colours of `CaptureCardStyleTheme`). */
export const CARD_FRAMES: readonly CardFrame[] = [
    {id: "wildClassic", unlockLevel: 1, background: ["#0f241a", "#0f241a"], accent: "#A7F432"},
    {id: "bronze", unlockLevel: 5, background: ["#2e1a0f", "#1a0f0a"], accent: "#f2ad4c"},
    {id: "silver", unlockLevel: 10, background: ["#1a1f29", "#0f141f"], accent: "#d1e0f5"},
    {id: "gold", unlockLevel: 20, background: ["#291a05", "#140d03"], accent: "#ffd657"},
    {id: "forestHolo", unlockLevel: 30, background: ["#0a2414", "#05140d"], accent: "#57e07a"},
    {id: "royalPurple", unlockLevel: 40, background: ["#1f0a33", "#0f051f"], accent: "#c785ff"},
    {id: "mythicHolo", unlockLevel: 50, background: ["#140f29", "#0a081a"], accent: "#c7a8ff"},
    {id: "ancientRelic", unlockLevel: 65, background: ["#291a0d", "#1a0f08"], accent: "#d19e61"},
    {id: "legendaryAura", unlockLevel: 80, background: ["#240a1f", "#140514"], accent: "#ffc747"},
    {id: "apexMax", unlockLevel: 100, background: ["#0f1a14", "#050a0f"], accent: "#A7F432"}
];

export const frameUnlocked = (frame: CardFrame, level: number) => level >= frame.unlockLevel;

/** The nearest frame not yet unlocked; null when all are. */
export function nextCardFrame(level: number): CardFrame | null {
    return CARD_FRAMES.filter((frame) => !frameUnlocked(frame, level)).sort((a, b) => a.unlockLevel - b.unlockLevel)[0] ?? null;
}

// MARK: The level-up moment

export type CardLevelUp = {
    captureId: string;
    from: number;
    to: number;
    /** The frames this rise unlocked. */
    newFrames: CardFrame[];
    /** The perks whose number grew, with the new value. */
    grown: Array<{perk: CardLevelPerk; value: number}>;
};

export function cardLevelUp(captureId: string, from: number, to: number): CardLevelUp {
    const a = cardLevelPerkValues(from), b = cardLevelPerkValues(to);
    return {
        captureId,
        from,
        to,
        newFrames: CARD_FRAMES.filter((frame) => frame.unlockLevel > from && frame.unlockLevel <= to),
        // (What grows with every level is said once every ten, with the others.)
        grown: CARD_LEVEL_PERKS.filter((perk) => perkValue(perk, b) > perkValue(perk, a) && (perk !== "alone_pct" || Math.floor(from / 10) !== Math.floor(to / 10))).map((perk) => ({perk, value: perkValue(perk, b)}))
    };
}

/**
 * The last level this device saw for a card, kept so a level earned while away shows once the next time the card is seen. The first
 * sight only remembers. Returns the level-up to show, or null.
 */
export function noteSeenLevel(storage: Pick<Storage, "getItem" | "setItem">, captureId: string, level: number): CardLevelUp | null {
    const key = `cardLevelSeen.${captureId.toLowerCase()}`;
    let seen = 0;
    try {
        seen = Number(storage.getItem(key)) || 0;
    } catch {
        return null;
    }
    if (seen === level) return null;
    try {
        storage.setItem(key, String(Math.max(seen, level)));
    } catch {
        // Private window: nothing is remembered; the moment may show again once, never more.
    }
    return seen > 0 && level > seen ? cardLevelUp(captureId.toLowerCase(), seen, level) : null;
}
