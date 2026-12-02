/**
 * Ark upkeep (owner, 2026-11-30): kept animals (pets and people at home, farm and zoo animals) stay on the shared Ark
 * free for their first week aboard; after that a non-Pro owner keeps each one on for Credits a month (8, renewing by
 * itself, stoppable), or it is exported from the Ark. The card always stays in their collection: only the animal leaves.
 * Pro owners' animals stay free. The web's side. Pure.
 *
 * The price, the period, Pro and every spend are the server's (`ark_upkeep_status_v1`, `ark_upkeep_restore_v1`,
 * `ark_upkeep_renew_v1`): this page never sends a price, only the animal and a key that makes a retry safe. While the
 * server's `upkeep` switch is off the status says `on: false` and nothing here shows.
 */

import {fillArkWords} from "@/lib/ark-words";

export type ArkUpkeepArea = "house" | "farm" | "zoo";
export type ArkUpkeepState = "free" | "kept" | "exported";

export type ArkUpkeepAnimal = {
    animalId: string;
    area: ArkUpkeepArea;
    speciesProfileId: string | null;
    kindSpeciesProfileId: string | null;
    /** The capture that brought it aboard (its card), when the server knows it. */
    captureId: string | null;
    /** Its name ("Golden Retriever"), from the server (20270111100000); null from an older server. */
    species: string | null;
    state: ArkUpkeepState;
    /** ISO: the end of its free week. */
    freeUntil: string | null;
    /** ISO: the end of the month paid. */
    paidUntil: string | null;
    renew: boolean;
    exportedAt: string | null;
};

export type ArkUpkeepStatus = {
    on: boolean;
    credits: number;
    periodDays: number;
    freeDays: number;
    pro: boolean;
    balance: number;
    animals: ArkUpkeepAnimal[];
};

export type ArkUpkeepRestoreResult = {restored: boolean; replay: boolean; creditsSpent: number; paidUntil: string | null; balance: number};

/** What a restore or a renewal can come back with when it did not go through. */
export const ARK_UPKEEP_PROBLEMS = ["insufficient_credits", "upkeep_not_exported", "upkeep_not_owner", "upkeep_unavailable", "upkeep_key_invalid", "not_authenticated", "failed"] as const;
export type ArkUpkeepProblem = (typeof ARK_UPKEEP_PROBLEMS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The server's own shape for the retry key (`ark_upkeep_restore_v1`). */
export const ARK_UPKEEP_KEY = /^[A-Za-z0-9_-]{8,64}$/;

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const id = (value: unknown): string | null => (typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null);
const when = (value: unknown): string | null => (typeof value === "string" && value.length <= 48 && !Number.isNaN(Date.parse(value)) ? value : null);

/** `ark_upkeep_status_v1`'s answer (or the route's copy of it), checked; null when it is not one. */
export function decodeArkUpkeepStatus(raw: unknown): ArkUpkeepStatus | null {
    const row = record(raw);
    if (!row || typeof row.on !== "boolean") return null;
    const credits = num(row.credits);
    const animals: ArkUpkeepAnimal[] = [];
    for (const item of Array.isArray(row.animals) ? row.animals : []) {
        const a = record(item);
        const animalId = id(a?.animal_id ?? a?.animalId);
        const area = a?.area;
        const state = a?.state;
        if (!a || !animalId || (area !== "house" && area !== "farm" && area !== "zoo") || (state !== "free" && state !== "kept" && state !== "exported")) continue;
        animals.push({
            animalId,
            area,
            speciesProfileId: id(a.species_profile_id ?? a.speciesProfileId),
            kindSpeciesProfileId: id(a.kind_species_profile_id ?? a.kindSpeciesProfileId),
            captureId: id(a.capture_id ?? a.captureId),
            species: typeof a.species === "string" && a.species.trim() ? a.species.trim().slice(0, 80) : null,
            state,
            freeUntil: when(a.free_until ?? a.freeUntil),
            paidUntil: when(a.paid_until ?? a.paidUntil),
            renew: a.renew === true,
            exportedAt: when(a.exported_at ?? a.exportedAt)
        });
    }
    return {
        on: row.on,
        // Nothing is ever offered without a price from the server.
        credits: credits !== null && credits > 0 ? Math.round(credits) : 0,
        periodDays: Math.max(Math.round(num(row.period_days ?? row.periodDays) ?? 30), 1),
        freeDays: Math.max(Math.round(num(row.free_days ?? row.freeDays) ?? 7), 0),
        pro: row.pro === true,
        balance: Math.max(Math.round(num(row.balance) ?? 0), 0),
        animals
    };
}

/** `ark_upkeep_restore_v1`'s answer (or the route's copy of it), checked. */
export function decodeArkUpkeepRestore(raw: unknown): ArkUpkeepRestoreResult | null {
    const row = record(raw);
    if (!row || row.restored !== true) return null;
    const balance = num(row.balance);
    return {
        restored: true,
        replay: row.replay === true,
        creditsSpent: Math.max(Math.round(num(row.credits_spent ?? row.creditsSpent) ?? 0), 0),
        paidUntil: when(row.paid_until ?? row.paidUntil),
        balance: balance !== null ? Math.max(Math.round(balance), 0) : 0
    };
}

/** The server's error message as a code the page has words for. */
export function arkUpkeepProblem(message: string | null | undefined): ArkUpkeepProblem {
    const m = (message ?? "").toLowerCase();
    for (const code of ARK_UPKEEP_PROBLEMS) if (code !== "failed" && m.includes(code)) return code;
    return "failed";
}

/** A key for one restore attempt (kept for its retries): 22 characters of the server's alphabet. */
export function arkUpkeepKey(random: (bytes: Uint8Array) => Uint8Array = (bytes) => globalThis.crypto.getRandomValues(bytes)): string {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
    return Array.from(random(new Uint8Array(22)), (byte) => alphabet[byte % 64]).join("");
}

/** One of the reader's animals by its Ark id, or by the capture that brought it. */
export function arkUpkeepEntry(status: ArkUpkeepStatus | null | undefined, find: {animalId?: string | null; captureId?: string | null}): ArkUpkeepAnimal | null {
    if (!status?.on) return null;
    const animal = find.animalId?.toLowerCase() ?? null;
    const capture = find.captureId?.toLowerCase() ?? null;
    return status.animals.find((a) => (animal && a.animalId === animal) || (capture && a.captureId === capture)) ?? null;
}

/** What the card says of a kept animal aboard. */
export type ArkUpkeepLine =
    | {kind: "pro"}
    | {kind: "free"; until: string | null}
    | {kind: "kept"; until: string | null; renew: boolean};

export function arkUpkeepLine(entry: ArkUpkeepAnimal, status: ArkUpkeepStatus): ArkUpkeepLine | null {
    if (entry.state === "exported") return null;
    // Pro: free, whatever the dates say (a month paid before Pro runs on, and nothing more is charged).
    if (status.pro) return {kind: "pro"};
    if (entry.state === "kept") return {kind: "kept", until: entry.paidUntil, renew: entry.renew};
    return {kind: "free", until: entry.freeUntil};
}

export function arkUpkeepDate(iso: string | null, locale: string): string {
    if (!iso) return "";
    try {
        return new Intl.DateTimeFormat(locale, {day: "numeric", month: "short"}).format(new Date(iso));
    } catch {
        return iso.slice(0, 10);
    }
}

// MARK: Notices (20270111100000)

/**
 * The upkeep notices in a person's notifications (user_notifications system rows, written by the server's
 * `ark_upkeep_notices_run_v1`, pushed through the Ark's push policy):
 * - `ark-upkeep-warn:<day>`: a free week (or a month that will not renew) ends in 2 days: Keep it / Let it go;
 * - `ark-upkeep-left:<day>`: kept animals left the Ark that day: Restore;
 * - `ark-upkeep-catchup:1`: once, the animals that left before there were notices: Restore (never pushed).
 * The words of the row are the server's; the actions are the page's.
 */
export type ArkUpkeepNoticeKind = "warn" | "left";

export function arkUpkeepNoticeKind(sourceKey: string | null | undefined): ArkUpkeepNoticeKind | null {
    const key = sourceKey?.trim() ?? "";
    if (key.startsWith("ark-upkeep-warn:")) return "warn";
    if (key.startsWith("ark-upkeep-left:") || key.startsWith("ark-upkeep-catchup:")) return "left";
    return null;
}

/** `ark_upkeep_notices_v1`'s answer: each notice's animals, by the notification's id. */
export function decodeArkUpkeepNotices(raw: unknown): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const item of Array.isArray(raw) ? raw : []) {
        const row = record(item);
        const notice = id(row?.notification_id ?? row?.notificationId);
        if (!row || !notice) continue;
        out[notice] = (Array.isArray(row.animal_ids ?? row.animalIds) ? (row.animal_ids ?? row.animalIds) as unknown[] : [])
            .map(id).filter((value): value is string => Boolean(value));
    }
    return out;
}

/**
 * The animals a notice is about, as they stand now. The notice's own list when the server has it; otherwise (an older
 * server) a warning's animals still aboard whose time ends within 3 days of it, or the animals off the Ark.
 */
export function arkUpkeepNoticeAnimals(status: ArkUpkeepStatus, kind: ArkUpkeepNoticeKind, ids: string[] | null | undefined, createdAt: string): ArkUpkeepAnimal[] {
    if (ids?.length) {
        return ids.map((animalId) => status.animals.find((a) => a.animalId === animalId)).filter((a): a is ArkUpkeepAnimal => Boolean(a));
    }
    if (kind === "left") return status.animals.filter((a) => a.state === "exported");
    const from = Date.parse(createdAt);
    return status.animals.filter((a) => {
        if (a.state === "exported") return false;
        const end = Date.parse((a.state === "kept" ? a.paidUntil : a.freeUntil) ?? "");
        return Number.isFinite(end) && Number.isFinite(from) && end > from && end <= from + 3 * 24 * 3600 * 1000;
    });
}

/** When an aboard animal's free week (or month paid) ends. */
export function arkUpkeepEnd(entry: ArkUpkeepAnimal): string | null {
    return entry.state === "kept" ? entry.paidUntil : entry.freeUntil;
}

// MARK: Words

/** The card's, the capture page's and the sheet's words (`ark.upkeep` in a locale bundle, once there; English fills any key a bundle lacks). */
export type ArkUpkeepWords = {
    restore: string;
    restorePro: string;
    goneTitle: string;
    goneBody: string;
    zooRelease: string;
    sheetTitle: string;
    sheetBody: string;
    sheetBodyPro: string;
    price: string;
    pricePro: string;
    balance: string;
    confirm: string;
    confirmPro: string;
    confirming: string;
    cancel: string;
    noCredits: string;
    getCredits: string;
    failed: string;
    notExported: string;
    unavailable: string;
    done: string;
    doneBody: string;
    see: string;
    close: string;
    freeUntil: string;
    keptRenews: string;
    keptUntil: string;
    pro: string;
    keepAfter: string;
    renewLabel: string;
    renewShort: string;
    renewFailed: string;
    keepIt: string;
    letGo: string;
    kept: string;
    letGone: string;
    showAll: string;
};

/**
 * English, the fallback under any language's own words. Not yet in the locale files: the Ark's locale tests require
 * every `ark` key in all 45 languages, so `ark.upkeep` goes into en.json together with its 44 translations; until then
 * every language reads these lines.
 */
export const ARK_UPKEEP_ENGLISH: ArkUpkeepWords = {
    restore: "Restore to the Ark · {credits} Credits/month",
    restorePro: "Restore to the Ark · free with Pro",
    goneTitle: "{animal} is off the Ark",
    goneBody: "Kept animals stay on the shared Ark free for their first week; after that they need {credits} Credits a month so the Ark stays lively and not overcrowded. Your card is still in your collection.",
    zooRelease: "Back aboard, a zoo animal can also be released to the wild from its card on the Ark.",
    sheetTitle: "Restore {animal} to the Ark?",
    sheetBody: "It goes back aboard today for {days} days, then renews by itself for {credits} Credits a month. You can turn renewal off on its card on the Ark.",
    sheetBodyPro: "It goes back aboard today, free while you have Pro.",
    price: "{credits} Credits a month",
    pricePro: "Free with Pro",
    balance: "You have {credits}",
    confirm: "Restore · {credits} Credits",
    confirmPro: "Restore",
    confirming: "Restoring…",
    cancel: "Not now",
    noCredits: "You need {credits} Credits to restore it.",
    getCredits: "Get Credits",
    failed: "We couldn't confirm it. Try again: the same restore is never charged twice.",
    notExported: "It is already on the Ark.",
    unavailable: "Restoring is not open right now.",
    done: "{animal} is back on the Ark.",
    doneBody: "Kept on the Ark until {date}, then it renews for {credits} Credits a month.",
    see: "See it in the Ark",
    close: "Close",
    freeUntil: "Free on the Ark until {date}",
    keptRenews: "Kept on the Ark · renews {date} · {credits} Credits",
    keptUntil: "Kept on the Ark until {date}",
    pro: "Free on the Ark with Pro",
    keepAfter: "Keep it on after its free week · {credits} Credits a month",
    renewLabel: "Renew every month · {credits} Credits",
    renewShort: "You have {credits} Credits. Without enough at renewal it leaves the Ark; its card stays yours.",
    renewFailed: "We couldn't change that. Try again.",
    keepIt: "Keep it · {credits} Credits a month",
    letGo: "Let it go",
    kept: "Staying aboard: {credits} Credits a month from {date}.",
    letGone: "It leaves the Ark on {date}. Its card stays in your collection.",
    showAll: "Show all {count}"
};

/** The reader's `ark.upkeep` over English, key by key. */
export function arkUpkeepWords(raw: unknown): ArkUpkeepWords {
    const own = record(raw) ?? {};
    const out: ArkUpkeepWords = {...ARK_UPKEEP_ENGLISH};
    for (const key of Object.keys(ARK_UPKEEP_ENGLISH) as Array<keyof ArkUpkeepWords>) {
        const value = own[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

/** The problem in the reader's words. */
export function arkUpkeepProblemText(problem: ArkUpkeepProblem, words: ArkUpkeepWords, credits: number): string {
    if (problem === "insufficient_credits") return fillArkWords(words.noCredits, {credits});
    if (problem === "upkeep_not_exported") return words.notExported;
    if (problem === "upkeep_unavailable" || problem === "upkeep_not_owner") return words.unavailable;
    return words.failed;
}
