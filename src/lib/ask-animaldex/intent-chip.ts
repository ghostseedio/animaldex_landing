/**
 * Animal Bond: the one thing the animal asks its human to let it try today, the
 * pure half (the apps' AnimalChatIntent.swift). `done.intent_chip {capture_id,
 * intent, label, request_id}` shows the label under the reply; a tap posts to
 * `/api/ark/intent`, which calls `voyage_chat_intent_put_v1` as the reader; the
 * Ark decides what happens, and `voyage_chat_intents_for_v1` says how it went
 * on the next open. Nothing shows unless `bond_chat_intents` is on.
 */

/** The contract's intents, and the two autopilot ones. An unknown one is no chip. */
export const ASK_INTENTS = [
    "rest", "hide", "flee", "hunt", "seek_mate", "join_group",
    "not_now_mate", "stay_apart", "welcome", "build_nest", "go_to_water"
] as const;
export type AskIntentName = typeof ASK_INTENTS[number];

/** Why the Ark would not take a tap; `offline` is a call that never arrived. */
export type AskIntentRefusal =
    | "steered" | "dead" | "huntersAbsent" | "notNow" | "planned" | "tooQuick"
    | "dayCap" | "notYours" | "kind" | "age" | "busy" | "offline";

export type AskIntentStatus =
    | "offered" | "sending" | "pending" | "refused" | "followed" | "declined"
    /** Could not happen (`blocked_by_other` or `void`). */
    | "missed"
    /** The Ark no longer lists it: nothing to show. */
    | "expired";

export type AskIntentChip = {
    captureId: string;
    intent: AskIntentName;
    label: string;
    requestId: string;
    status: AskIntentStatus;
    refusal?: AskIntentRefusal;
    /** The row the Ark made (`id` from the put). */
    putId?: string;
    arkDay?: number;
    tappedAt?: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LABEL_MAX = 80;
const STATUSES: readonly AskIntentStatus[] = ["offered", "sending", "pending", "refused", "followed", "declined", "missed", "expired"];
const REFUSALS: readonly AskIntentRefusal[] = [
    "steered", "dead", "huntersAbsent", "notNow", "planned", "tooQuick", "dayCap", "notYours", "kind", "age", "busy", "offline"
];

function record(raw: unknown): Record<string, unknown> | null {
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

export function isAskIntentName(value: unknown): value is AskIntentName {
    return typeof value === "string" && (ASK_INTENTS as readonly string[]).includes(value);
}

function labelOf(value: unknown): string {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, LABEL_MAX) : "";
}

/** `done.intent_chip` from the server: a known intent, a label and both ids, or nothing. */
export function decodeAskIntentChip(raw: unknown): AskIntentChip | null {
    const row = record(raw);
    if (!row) return null;
    const captureId = typeof row.capture_id === "string" && UUID.test(row.capture_id) ? row.capture_id.toLowerCase() : null;
    const requestId = typeof row.request_id === "string" && UUID.test(row.request_id) ? row.request_id.toLowerCase() : null;
    const label = labelOf(row.label);
    if (!captureId || !requestId || !label || !isAskIntentName(row.intent)) return null;
    return {captureId, intent: row.intent, label, requestId, status: "offered"};
}

/** A chip kept with its message (the thread's stored form). A tap that never came back is offered again. */
export function storedAskIntentChip(raw: unknown): AskIntentChip | null {
    const row = record(raw);
    if (!row) return null;
    const base = decodeAskIntentChip({capture_id: row.captureId, request_id: row.requestId, label: row.label, intent: row.intent});
    if (!base) return null;
    const saved = STATUSES.includes(row.status as AskIntentStatus) ? row.status as AskIntentStatus : "offered";
    return {
        ...base,
        status: saved === "sending" ? "offered" : saved,
        ...(REFUSALS.includes(row.refusal as AskIntentRefusal) ? {refusal: row.refusal as AskIntentRefusal} : {}),
        ...(typeof row.putId === "string" ? {putId: row.putId} : {}),
        ...(typeof row.arkDay === "number" && Number.isInteger(row.arkDay) ? {arkDay: row.arkDay} : {}),
        ...(typeof row.tappedAt === "number" && Number.isFinite(row.tappedAt) ? {tappedAt: row.tappedAt} : {})
    };
}

/** `{code, reason}` from the RPC (or the route) as one of ours; an unknown code reads as "not now". */
export function askIntentRefusal(code: unknown, reason: unknown): AskIntentRefusal {
    if (reason === "age") return "age";
    if (reason === "steered") return "steered";
    if (reason === "dead") return "dead";
    if (reason === "hunters_absent") return "huntersAbsent";
    if (code === "cooling_down") {
        if (reason === "user_minute") return "tooQuick";
        if (reason === "animal_day_cap" || reason === "user_day_cap") return "dayCap";
        return "planned";
    }
    if (reason === "kind") return "kind";
    if (code === "not_here") return "notYours";
    if (code === "retry") return "busy";
    return "notNow";
}

export function askIntentRetryable(refusal: AskIntentRefusal | undefined): boolean {
    return refusal === "tooQuick" || refusal === "busy" || refusal === "offline";
}

export function askIntentCanTap(chip: AskIntentChip): boolean {
    return chip.status === "offered" || (chip.status === "refused" && askIntentRetryable(chip.refusal));
}

/** The chip after the route's answer to a tap (`body` null: the call never arrived). */
export function askIntentAfterPut(chip: AskIntentChip, body: unknown, now: number): AskIntentChip {
    const row = record(body);
    const {refusal: _previous, ...base} = chip;
    if (row?.ok === true) {
        const id = typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : null;
        const day = typeof row.effective_ark_day === "number" ? row.effective_ark_day : null;
        return {...base, status: "pending", ...(id ? {putId: id} : {}), ...(day !== null ? {arkDay: day} : {}), tappedAt: now};
    }
    return {...base, status: "refused", refusal: row?.ok === false ? askIntentRefusal(row.code, row.reason) : "offline"};
}

export type AskIntentRow = {id: string | null; requestId: string | null; intent: string; arkDay: number | null; status: string | null; outcome: string | null};

/** `voyage_chat_intents_for_v1`: a bare array, or `{ok, intents: […]}`. Null for anything else. */
export function decodeAskIntentRows(raw: unknown): AskIntentRow[] | null {
    const list = Array.isArray(raw) ? raw : record(raw)?.intents;
    if (!Array.isArray(list)) return null;
    return list.flatMap((entry) => {
        const row = record(entry);
        if (!row || typeof row.intent !== "string") return [];
        return [{
            id: typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : null,
            requestId: typeof row.request_id === "string" ? row.request_id.toLowerCase() : null,
            intent: row.intent,
            arkDay: typeof row.effective_ark_day === "number" ? row.effective_ark_day : null,
            status: typeof row.status === "string" ? row.status : null,
            outcome: typeof row.outcome === "string" ? row.outcome : null
        }];
    });
}

/** An Ark day is under an hour and the read lists today's and yesterday's: a pending chip it no longer lists is put away. */
export const ASK_INTENT_EXPIRY_MS = 2 * 60 * 60 * 1000;

/** A pending chip against what the Ark lists now. */
export function resolveAskIntent(chip: AskIntentChip, rows: readonly AskIntentRow[], now: number): AskIntentChip {
    if (chip.status !== "pending") return chip;
    const row = rows.find((entry) => entry.requestId === chip.requestId)
        ?? rows.find((entry) => chip.putId !== undefined && entry.id === chip.putId)
        ?? rows.find((entry) => entry.requestId === null && entry.intent === chip.intent && chip.arkDay !== undefined && entry.arkDay === chip.arkDay);
    if (!row) {
        return chip.tappedAt !== undefined && now - chip.tappedAt > ASK_INTENT_EXPIRY_MS ? {...chip, status: "expired"} : chip;
    }
    const outcome = row.outcome ?? row.status;
    if (outcome === "followed" || outcome === "declined") return {...chip, status: outcome};
    if (outcome === "blocked_by_other" || outcome === "void") return {...chip, status: "missed"};
    return chip;
}

/**
 * Whether a reply draws its chip. `captureId` is null unless the switch is on
 * and this is the reader's own animal's chat, so off draws nothing at all. An
 * untapped offer only shows under the newest reply.
 */
export function askIntentShown(
    chip: AskIntentChip | null | undefined,
    state: {captureId: string | null; isNewestReply: boolean}
): boolean {
    if (!chip || !state.captureId || state.captureId.toLowerCase() !== chip.captureId || chip.status === "expired") return false;
    return chip.status !== "offered" || state.isNewestReply;
}

type AskIntentWords = {
    pending: string;
    followed: string;
    declined: string;
    missed: string;
    refused: Record<AskIntentRefusal, string>;
};

function words(line: {
    pending: string; followed: string; declined: string; missed: string; planned: string; again: string;
    dayCap: string; notNow: string; steered: string; noHunters: string; kind: string; notHere: string;
}): AskIntentWords {
    return {
        pending: line.pending,
        followed: line.followed,
        declined: line.declined,
        missed: line.missed,
        refused: {
            steered: line.steered,
            dead: line.notNow,
            huntersAbsent: line.noHunters,
            notNow: line.notNow,
            planned: line.planned,
            tooQuick: line.again,
            dayCap: line.dayCap,
            notYours: line.notHere,
            kind: line.kind,
            age: line.notHere,
            busy: line.again,
            offline: line.again
        }
    };
}

/** The lines under the chip, in the site's two languages (the chip's own words are the server's). */
const WORDS: Record<"en" | "id", AskIntentWords> = {
    en: words({
        pending: "It'll try today",
        followed: "They did it.",
        declined: "They chose not to today.",
        missed: "It didn't work out this time.",
        planned: "Already planned for today",
        again: "Give it a moment, then tap again.",
        dayCap: "That's enough plans for today.",
        notNow: "Not possible right now.",
        steered: "Someone is steering them right now.",
        noHunters: "No hunters nearby right now.",
        kind: "Their kind doesn't do that.",
        notHere: "That isn't available here."
    }),
    id: words({
        pending: "Akan dicoba hari ini",
        followed: "Sudah dilakukan.",
        declined: "Hari ini memilih tidak.",
        missed: "Kali ini belum berhasil.",
        planned: "Sudah direncanakan untuk hari ini",
        again: "Tunggu sebentar, lalu ketuk lagi.",
        dayCap: "Rencana hari ini sudah cukup.",
        notNow: "Belum bisa sekarang.",
        steered: "Ada yang sedang mengarahkannya.",
        noHunters: "Tidak ada pemburu di dekat sini sekarang.",
        kind: "Jenisnya tidak melakukan itu.",
        notHere: "Itu tidak tersedia di sini."
    })
};

/** The line under the chip once it is more than an offer. */
export function askIntentLine(chip: AskIntentChip, locale: string): string | null {
    const set = WORDS[locale === "id" ? "id" : "en"];
    switch (chip.status) {
        case "pending": return set.pending;
        case "followed": return set.followed;
        case "declined": return set.declined;
        case "missed": return set.missed;
        case "refused": return set.refused[chip.refusal ?? "notNow"];
        default: return null;
    }
}
