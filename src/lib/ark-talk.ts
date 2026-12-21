/**
 * Talking to another person's animal on the Ark (ark-talk-others DESIGN §4.8,
 * §7): the shapes the database answers in, the calm card for an animal that
 * is not talking, and the words both are shown in. No server imports: the
 * routes, the dock, the sheet and the tests share it.
 */

export const ARK_TALK_FLAG = "ark_talk_others";
export const ARK_TALK_VOICES_FLAG = "ark_talk_voices";
export const ARK_DIALOGUES_FLAG = "ark_animal_dialogues";
export const ARK_DIALOGUE_VOICES_FLAG = "ark_dialogue_voices";
export const ARK_TALK_DIGEST_FLAG = "ark_talk_digest";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function arkTalkId(raw: unknown): string | null {
    return typeof raw === "string" && UUID_PATTERN.test(raw.trim()) ? raw.trim().toLowerCase() : null;
}

/** Why the animal is not talking, as `ark_talk_open_v1` and the chat function name it. */
export type ArkTalkReason =
    | "off" | "owner_off" | "blocked" | "restricted" | "resting" | "not_alive" | "not_found"
    | "budget" | "mine" | "sign_in_required" | "age_restricted"
    | "not_here" | "not_now" | "cooling_down" | "retry"
    // WEB-ARK-VOICE (owner 2026-12-21, "if animals are sleeping, they shouldn't allow talking"): the chat function's `animal_asleep` (asleep, dormant, lying up).
    | "asleep";

const REASONS: readonly string[] = [
    "off", "owner_off", "blocked", "restricted", "resting", "not_alive", "not_found",
    "budget", "mine", "sign_in_required", "age_restricted", "not_here", "not_now", "cooling_down", "retry", "asleep"
];

/** A reason this build knows; one it does not know reads as "not talking". */
export function arkTalkReason(raw: unknown): ArkTalkReason {
    // (The chat function says why a sleeper cannot be talked to: asleep, dormant, resting: all of them "asleep" here.)
    if (raw === "dormant") return "asleep";
    return typeof raw === "string" && REASONS.includes(raw) ? raw as ArkTalkReason : "off";
}

/** The chat function's `{error: "animal_asleep", wakes_in_minutes}` as the hours a card says ("wakes in about 3 hours"); null when not said. */
export function arkAsleepHours(minutes: unknown): number | null {
    return typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0 ? Math.max(1, Math.ceil(minutes / 60)) : null;
}

export type ArkTalkOpen = {
    canTalk: boolean;
    reason: ArkTalkReason | null;
    animalId: string;
    speciesProfileId: string | null;
    /** The name it goes by in the chat: its breed where it has one, else its species. Never a nickname. */
    name: string;
    modelSlug: string | null;
    zoneLabel: string | null;
    lifeStage: string | null;
    arkDays: number | null;
    openerKeys: string[];
    openers: string[];
    backInHours: number | null;
    canHear: boolean;
};

function text(raw: unknown): string | null {
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function record(raw: unknown): Record<string, unknown> | null {
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

function count(raw: unknown): number | null {
    return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : null;
}

function strings(raw: unknown): string[] {
    return Array.isArray(raw) ? raw.map(text).filter((value): value is string => value !== null) : [];
}

/** `ark_talk_open_v1`, read tolerantly: a field this build does not know is left out, never an error. */
export function decodeArkTalkOpen(raw: unknown, now: number = Date.now()): ArkTalkOpen | null {
    const row = record(raw);
    if (!row) return null;
    const animalId = arkTalkId(row.animal_id);
    if (!animalId) return null;
    const canTalk = row.can_talk === true;
    const backAt = typeof row.back_at === "string" ? Date.parse(row.back_at) : NaN;
    return {
        canTalk,
        reason: canTalk ? null : arkTalkReason(row.reason),
        animalId,
        speciesProfileId: arkTalkId(row.species_profile_id),
        name: text(row.kind_name) ?? text(row.species_name) ?? text(row.name) ?? "",
        modelSlug: text(row.model_slug),
        zoneLabel: text(row.zone_label) ?? text(row.zone),
        lifeStage: text(row.life_stage),
        arkDays: count(row.ark_days) ?? count(row.days_aboard),
        openerKeys: strings(row.opener_keys),
        openers: strings(row.openers),
        backInHours: count(row.back_in_hours) ?? (Number.isFinite(backAt) && backAt > now ? Math.ceil((backAt - now) / 3_600_000) : null),
        canHear: row.can_hear === true
    };
}

/** The rows of `ark_talk_thread_v1`: a list, or `{messages}`. */
export function arkTalkThreadRows(raw: unknown): unknown[] {
    if (Array.isArray(raw)) return raw;
    const messages = record(raw)?.messages;
    return Array.isArray(messages) ? messages : [];
}

export type ArkTalkSettings = {enabled: boolean; digestEnabled: boolean; closedCaptureIds: string[]};

export function decodeArkTalkSettings(raw: unknown): ArkTalkSettings | null {
    const row = record(raw);
    if (!row || typeof row.enabled !== "boolean") return null;
    return {
        enabled: row.enabled,
        digestEnabled: row.digest_enabled !== false,
        closedCaptureIds: Array.isArray(row.closed_capture_ids)
            ? row.closed_capture_ids.map(arkTalkId).filter((id): id is string => id !== null)
            : []
    };
}

/** Everything the visitor chat says beyond the chat's own words (`askAnimalDex.arkTalk`). */
export type ArkTalkWords = {
    talkTo: string;
    back: string;
    close: string;
    loading: string;
    loadFailed: string;
    tryAgain: string;
    voiceLabel: string;
    days: string;
    oneDay: string;
    stages: Record<string, string>;
    openers: Record<string, string>;
    unavailable: string;
    speciesInstead: string;
    resting: string;
    restingSoon: string;
    /** WEB-ARK-VOICE: a sleeping animal takes no chat or call ("Asleep, wakes in about {hours} hours."). */
    asleep: string;
    asleepSoon: string;
    gone: string;
    budget: string;
    signIn: string;
    signInAction: string;
    age: string;
    notNow: string;
    coolingDown: string;
    retry: string;
    /** The owner's controls in settings. */
    settingsTitle: string;
    settingsAllow: string;
    settingsAllowNote: string;
    settingsDigest: string;
    settingsDigestNote: string;
    settingsChoose: string;
    settingsNone: string;
    settingsFailed: string;
};

const WORD_KEYS = [
    "talkTo", "back", "close", "loading", "loadFailed", "tryAgain", "voiceLabel", "days", "oneDay",
    "unavailable", "speciesInstead", "resting", "restingSoon", "asleep", "asleepSoon", "gone", "budget", "signIn", "signInAction", "age", "notNow",
    "coolingDown", "retry", "settingsTitle", "settingsAllow", "settingsAllowNote", "settingsDigest", "settingsDigestNote",
    "settingsChoose", "settingsNone", "settingsFailed"
] as const;

/** The words from a locale file's `askAnimalDex.arkTalk`, with English filling any that are missing. */
export function arkTalkWords(own: unknown, english: unknown): ArkTalkWords {
    const mine = record(own) ?? {};
    const fallback = record(english) ?? {};
    const out: Record<string, unknown> = {};
    for (const key of WORD_KEYS) out[key] = text(mine[key]) ?? text(fallback[key]) ?? "";
    for (const group of ["stages", "openers"] as const) {
        out[group] = {...(record(fallback[group]) ?? {}), ...(record(mine[group]) ?? {})};
    }
    return out as ArkTalkWords;
}

export function arkTalkName(template: string, name: string): string {
    return template.replace("{name}", name);
}

/** "The woodland · adult · 41 Ark days aboard", from what is known of it. */
export function arkTalkHeaderLine(open: ArkTalkOpen, words: ArkTalkWords): string {
    const stage = open.lifeStage ? words.stages[open.lifeStage] ?? null : null;
    const days = open.arkDays === null ? null
        : open.arkDays === 1 ? words.oneDay : words.days.replace("{days}", String(open.arkDays));
    return [open.zoneLabel, stage, days].filter(Boolean).join(" · ");
}

/** The first questions offered to tap: the server's own, else its keys in the reader's words. */
export function arkTalkOpeners(open: ArkTalkOpen, words: ArkTalkWords): string[] {
    const fromKeys = open.openerKeys.map((key) => words.openers[key]).filter(Boolean);
    const list = open.openers.length ? open.openers : fromKeys.length ? fromKeys : Object.values(words.openers);
    return list.slice(0, 4);
}

export type ArkTalkCard = {
    text: string;
    /** "species": talk to the species instead. "signin": sign in. */
    action: {kind: "species" | "signin"; label: string} | null;
};

/**
 * The calm card for an animal that is not talking (DESIGN §3.3). Null for your
 * own animal, whose own chat opens instead.
 */
export function arkTalkCard(
    reason: ArkTalkReason,
    words: ArkTalkWords,
    animal: {name: string; hasSpeciesChat: boolean; backInHours?: number | null}
): ArkTalkCard | null {
    const species = animal.hasSpeciesChat && animal.name
        ? {kind: "species" as const, label: arkTalkName(words.speciesInstead, animal.name)}
        : null;
    switch (reason) {
        case "mine":
            return null;
        case "resting":
            return {
                text: animal.backInHours ? words.resting.replace("{hours}", String(animal.backInHours)) : words.restingSoon,
                action: species
            };
        case "asleep":
            // (Words the site has in its two languages; the Ark's own 45 say it on the Ark's page, `ark-asleep.ts`.)
            return {
                text: animal.backInHours ? words.asleep.replace("{hours}", String(animal.backInHours)) : words.asleepSoon,
                action: species
            };
        case "not_alive":
        case "not_found":
            return {text: words.gone, action: species};
        case "budget":
            return {text: words.budget, action: null};
        case "sign_in_required":
            return {text: arkTalkName(words.signIn, animal.name), action: {kind: "signin", label: words.signInAction}};
        case "age_restricted":
            return {text: words.age, action: null};
        case "not_here":
        case "not_now":
            return {text: words.notNow, action: species};
        case "cooling_down":
            return {text: words.coolingDown, action: null};
        case "retry":
            return {text: words.retry, action: null};
        default:
            return {text: words.unavailable, action: species};
    }
}

/** Reasons that pass: the chat stays up and says so, rather than giving way to a card. */
export function arkTalkPassing(reason: ArkTalkReason): boolean {
    return reason === "cooling_down" || reason === "retry";
}
