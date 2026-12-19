/**
 * ANIMAL-POST on the web (owner idea 2026-12-19; contract `animal-post/CONTRACT.md`, server LIVE): friends on the Ark carry short notes
 * between their people, an AI in the middle. The receiver gets an `animal_messages` row (kind `ark_post`) in their own animal's chat; they
 * can answer through their animal, or "Reply yourself" in Direct messages when both people allowed it. Pure: the decoders for the
 * server's answers (`ark_animal_post_settings_v1`, `_friends_v1`, `_meta_v1`, `_direct_v1`, the edge function `ark-animal-post`) and the
 * words each outcome gets. Anything the server answers `{ok: false, code: "off"}` draws nothing of the feature.
 */

import {fillWords} from "@/lib/companion-bond";
import type {ArkPostWords} from "@/lib/ark-animal-post-words";

/** The edge function's note limit (characters). */
export const ANIMAL_POST_NOTE_MAX = 280;
/** The server takes at most this many message ids per `ark_animal_post_meta_v1` call (the route's own cap). */
export const ANIMAL_POST_META_MAX = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAnimalPostId(value: unknown): value is string {
    return typeof value === "string" && UUID.test(value.trim());
}

function text(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

function whole(value: unknown): number {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

// MARK: Settings

/** The person's three switches and the day's count. `available` false (or `off`): the feature is not theirs, draw nothing. */
export type AnimalPostSettings = {
    available: boolean;
    enabled: boolean;
    directOk: boolean;
    directAsked: boolean;
    interests: boolean;
    sentToday: number;
    dailyLimit: number;
};

/** The settings shape (`ark_animal_post_settings_v1`, also the front of the friends read); null: off, signed out, or unreadable. */
export function decodeAnimalPostSettings(raw: unknown): AnimalPostSettings | null {
    const row = record(raw);
    if (!row || row.ok === false) return null;
    if (row.available !== true) return null;
    return {
        available: true,
        enabled: row.enabled === true,
        directOk: row.direct_ok === true,
        directAsked: row.direct_asked === true,
        interests: row.interests === true,
        sentToday: whole(row.sent_today),
        dailyLimit: whole(row.daily_limit) || 5
    };
}

/** How many notes can still go today (never below zero). */
export function animalPostLeftToday(settings: Pick<AnimalPostSettings, "sentToday" | "dailyLimit">): number {
    return Math.max(0, settings.dailyLimit - settings.sentToday);
}

// MARK: Friends (who a note can go to)

export type AnimalPostFriend = {
    animalId: string;
    kind: string;
    speciesProfileId: string | null;
    iconUrl: string | null;
    nickname: string | null;
    ownerName: string | null;
};

function decodeFriend(raw: unknown): AnimalPostFriend | null {
    const row = record(raw);
    const animalId = text(row?.animal_id)?.toLowerCase() ?? null;
    const kind = text(row?.kind);
    if (!row || !animalId || !UUID.test(animalId) || !kind) return null;
    const species = text(row.species_profile_id)?.toLowerCase() ?? null;
    const icon = text(row.icon_url);
    return {
        animalId,
        kind,
        speciesProfileId: species && UUID.test(species) ? species : null,
        iconUrl: icon && /^https?:\/\//i.test(icon) ? icon : null,
        nickname: text(row.nickname),
        ownerName: text(row.owner_name)
    };
}

export type AnimalPostFriendRow = AnimalPostFriend & {waiting: boolean};

export type AnimalPostFriends = {
    settings: AnimalPostSettings;
    /** The person's own animal (the card's) that would carry the note. */
    animalId: string | null;
    friends: AnimalPostFriendRow[];
};

/**
 * `ark_animal_post_friends_v1(capture)`: the settings and the friends a note could go to now, best friends first (at most 12).
 * Null unless `{ok: true}` (off, not aboard, signed out, unreadable): no entry is drawn then.
 */
export function decodeAnimalPostFriends(raw: unknown): AnimalPostFriends | null {
    const row = record(raw);
    if (!row || row.ok !== true) return null;
    const settings = decodeAnimalPostSettings(row);
    if (!settings) return null;
    const list = Array.isArray(row.friends) ? row.friends : [];
    const friends = list.flatMap((item): AnimalPostFriendRow[] => {
        const friend = decodeFriend(item);
        return friend ? [{...friend, waiting: record(item)?.waiting === true}] : [];
    }).slice(0, 12);
    const animalId = text(row.animal_id)?.toLowerCase() ?? null;
    return {settings, animalId: animalId && UUID.test(animalId) ? animalId : null, friends};
}

/** "Lenny's Great Egret" when its person shares a name, else "a Great Egret friend". */
export function animalPostFriendLabel(friend: Pick<AnimalPostFriend, "kind" | "ownerName">, words: Pick<ArkPostWords, "friendOf" | "friendKind">): string {
    return friend.ownerName
        ? fillWords(words.friendOf, {owner: friend.ownerName, kind: friend.kind})
        : fillWords(words.friendKind, {kind: friend.kind});
}

// MARK: A carried message (what it is, what can be done under it)

/** `open`: Reply yourself works; `ask`: the first-time prompt is unanswered; `mine_off`: I said no; `theirs_off`: their person has not allowed it; `off`: hide. */
export type AnimalPostDirect = "open" | "ask" | "mine_off" | "theirs_off" | "off";

export type AnimalPostMeta = {
    messageId: string;
    postId: string;
    friend: AnimalPostFriend;
    isReply: boolean;
    reported: boolean;
    canReply: boolean;
    direct: AnimalPostDirect;
};

function directOf(value: unknown): AnimalPostDirect {
    return value === "open" || value === "ask" || value === "mine_off" || value === "theirs_off" ? value : "off";
}

/** `ark_animal_post_meta_v1` rows (or the web route's `{meta: [...]}`), by message id. A row that is not whole is left out. */
export function decodeAnimalPostMeta(raw: unknown): Record<string, AnimalPostMeta> {
    const wrapped = record(raw);
    const rows = Array.isArray(raw) ? raw : wrapped && Array.isArray(wrapped.meta) ? wrapped.meta : [];
    const out: Record<string, AnimalPostMeta> = {};
    for (const item of rows) {
        const row = record(item);
        const messageId = text(row?.message_id)?.toLowerCase() ?? null;
        const postId = text(row?.post_id)?.toLowerCase() ?? null;
        const friend = decodeFriend(row?.friend);
        if (!row || !messageId || !postId || !UUID.test(messageId) || !UUID.test(postId) || !friend) continue;
        out[messageId] = {
            messageId,
            postId,
            friend,
            isReply: row.is_reply === true,
            reported: row.reported === true,
            canReply: row.can_reply === true,
            direct: directOf(row.direct)
        };
    }
    return out;
}

/** What is offered under a carried message. */
export type AnimalPostActions = {
    /** "Reply through <my animal>". */
    reply: boolean;
    /** "Reply yourself": `go` opens the thread, `consent` asks the first-time question (also after "no"), `explain` says their person has not allowed it. Null: hidden. */
    direct: "go" | "consent" | "explain" | null;
    /** "Report". */
    report: boolean;
};

export function animalPostActions(meta: Pick<AnimalPostMeta, "canReply" | "direct" | "reported">): AnimalPostActions {
    if (meta.reported) return {reply: false, direct: null, report: false};
    const direct = meta.direct === "open" ? "go" : meta.direct === "ask" || meta.direct === "mine_off" ? "consent" : meta.direct === "theirs_off" ? "explain" : null;
    return {reply: meta.canReply, direct, report: true};
}

/** What `ark_animal_post_direct_v1` said. */
export type AnimalPostDirectOutcome =
    | {kind: "open"; userId: string; displayName: string | null}
    | {kind: "consent"}
    | {kind: "theirs_off"}
    | {kind: "gone"};

export function decodeAnimalPostDirect(raw: unknown): AnimalPostDirectOutcome {
    const row = record(raw);
    if (!row) return {kind: "gone"};
    if (row.ok === true) {
        const userId = text(row.user_id)?.toLowerCase() ?? null;
        return userId && UUID.test(userId) ? {kind: "open", userId, displayName: text(row.display_name)} : {kind: "gone"};
    }
    if (row.code === "ask" || row.code === "mine_off") return {kind: "consent"};
    if (row.code === "theirs_off") return {kind: "theirs_off"};
    return {kind: "gone"};
}

// MARK: Sending (the edge function's answer, in words)

/** What the edge function `ark-animal-post` answered, or what the web route made of a failure. */
export type AnimalPostSendResult =
    | {ok: true; postId: string | null}
    | {ok: false; code: string; refusal: string | null};

export function decodeAnimalPostSend(raw: unknown): AnimalPostSendResult {
    const row = record(raw);
    if (row?.ok === true && row.delivered !== false) return {ok: true, postId: text(row.post_id)?.toLowerCase() ?? null};
    const code = text(row?.code) ?? "failed";
    return {ok: false, code, refusal: text(row?.refusal)};
}

/** The codes whose own sentence (from the sender's animal, in their language) is shown when the server sends one. */
const REFUSED_BY_SAFETY = new Set(["unsafe", "personal", "spam", "care"]);

export type AnimalPostProblem =
    /** `off`: the feature is not theirs; draw nothing (the sheet closes). */
    | {kind: "off"}
    /** `not_enabled`: offer the switch. */
    | {kind: "enable"; text: string}
    | {kind: "text"; text: string};

/** The words for a send that did not go. The server's own `refusal` wins for the safety codes. */
export function animalPostSendProblem(result: {code: string; refusal?: string | null}, words: ArkPostWords, name: string): AnimalPostProblem {
    const code = result.code;
    if (code === "off") return {kind: "off"};
    if (REFUSED_BY_SAFETY.has(code) && result.refusal?.trim()) return {kind: "text", text: result.refusal.trim()};
    switch (code) {
        case "not_enabled":
            return {kind: "enable", text: fillWords(words.notEnabled, {setting: words.enableTitle})};
        case "not_aboard":
            return {kind: "text", text: fillWords(words.notAboard, {name})};
        case "not_friends":
        case "friend_unavailable":
        case "own_animal":
        case "not_found":
            return {kind: "text", text: words.friendUnavailable};
        case "empty":
            return {kind: "text", text: words.empty};
        case "too_long":
            return {kind: "text", text: words.tooLong};
        case "daily_limit":
            return {kind: "text", text: words.dailyLimit};
        case "waiting":
            return {kind: "text", text: words.waitingNote};
        case "friend_busy":
        case "busy":
            return {kind: "text", text: words.busy};
        case "unsafe":
        case "spam":
            return {kind: "text", text: fillWords(words.refused, {name})};
        case "personal":
            return {kind: "text", text: words.personal};
        case "care":
            return {kind: "text", text: words.care};
        default:
            return {kind: "text", text: words.failed};
    }
}

/** A note as typed: trimmed, and whether it can be sent (something in it, within the limit). */
export function animalPostNoteState(note: string): {text: string; length: number; canSend: boolean; over: boolean} {
    const trimmed = note.trim();
    return {text: trimmed, length: trimmed.length, canSend: trimmed.length > 0 && trimmed.length <= ANIMAL_POST_NOTE_MAX, over: trimmed.length > ANIMAL_POST_NOTE_MAX};
}

/** The Direct messages thread with this person (the web's own page). */
export function animalPostDirectHref(userId: string, localePath: (path: string) => string): string {
    return localePath(`/app/messages/${encodeURIComponent(userId)}`);
}
