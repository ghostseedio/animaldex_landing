/**
 * Reads the server's `ark_card` payloads (CONTRACT-CARDS.md v1: `done.cards[]`, the card RPCs' `cards[]` / `card`) into
 * `types.ts`, leniently: a field that is missing or the wrong type is a default, never a crash; a variant or an action
 * type this build does not know is dropped, never drawn as raw JSON; a picture or link that is not an http(s) or
 * same-site address is dropped (nothing from a payload is ever run or put in a `javascript:` link). The server words
 * every string in the reader's language, so nothing here translates.
 */

import {decodeArkSnap} from "@/lib/ark-snap";
import type {
    ArkBeat,
    ArkCard,
    ArkCardAction,
    ArkCardAnimal,
    ArkCircleBand,
    ArkCircleBandKey,
    ArkCircleEntry,
    ArkCircleOther,
    ArkMarker,
    ArkNeedItem,
    ArkNeedKey,
    ArkOrderCard,
    ArkOrderDeal,
    ArkOrderEta,
    ArkOrderLive,
    ArkOrderMoment,
    ArkOrderNotify,
    ArkOrderPhoto,
    ArkOrderResult,
    ArkPeril,
    ArkReplay,
    ArkStackItem,
    ArkStoryCard,
    ArkStoryChips,
    ArkStoryItem,
    ArkStrength,
    ArkTrackStep
} from "@/lib/ark-cards/types";

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function str(value: unknown, max = 600): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.replace(/\s+/g, " ").trim();
    if (!trimmed) return null;
    return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

function int(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuid(value: unknown): string | null {
    return typeof value === "string" && UUID.test(value.trim()) ? value.trim().toLowerCase() : null;
}

/** An address a card may show or open: http(s), or a path on this site (never protocol-relative, never `javascript:`). */
export function safeUrl(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const url = value.trim();
    if (!url || url.length > 2000) return null;
    if (url.startsWith("/") && !url.startsWith("//")) return url;
    return /^https?:\/\//i.test(url) ? url : null;
}

function list(value: unknown, max: number): unknown[] {
    return Array.isArray(value) ? value.slice(0, max) : [];
}

const ACTION_TYPES = new Set(["open_ark", "play_replay", "share_replay", "send_message", "let_decide", "open_circle", "open_animal", "talk", "open_url", "support"]);

export function decodeAction(raw: unknown): ArkCardAction | null {
    if (!isRecord(raw)) return null;
    const type = typeof raw.type === "string" ? raw.type.trim() : "";
    if (!ACTION_TYPES.has(type)) return null;
    const label = str(raw.label, 120);
    if (!label) return null;
    const action: ArkCardAction = {
        type: type as ArkCardAction["type"],
        label,
        captureId: uuid(raw.capture_id),
        orderId: str(raw.order_id, 64),
        token: uuid(raw.token) ?? str(raw.token, 64),
        text: str(raw.text, 240),
        animalId: uuid(raw.animal_id) ?? str(raw.animal_id, 64),
        url: safeUrl(raw.url)
    };
    if (action.type === "support") action.perilK = int(raw.peril_k);
    if (action.type === "open_ark" && raw.guide === true) action.guide = true;
    // A send with nothing to send, a link with no address, a "You've got this" for no peril: no button.
    if (action.type === "send_message" && !action.text) return null;
    if (action.type === "support" && (action.perilK === null || action.perilK === undefined)) return null;
    if (action.type === "open_url" && !action.url) return null;
    return action;
}

export function decodeActions(raw: unknown, max = 4): ArkCardAction[] {
    return list(raw, max).map(decodeAction).filter((action): action is ArkCardAction => action !== null);
}

export function decodeAnimal(raw: unknown): ArkCardAnimal | null {
    if (!isRecord(raw)) return null;
    const name = str(raw.name, 80);
    if (!name) return null;
    const icon = isRecord(raw.icon) ? raw.icon : null;
    return {
        captureId: uuid(raw.capture_id),
        name,
        kind: str(raw.kind, 80),
        iconUrl: safeUrl(icon?.url)
    };
}

function decodeOther(raw: unknown): ArkCircleOther | null {
    if (!isRecord(raw)) return null;
    const name = str(raw.name, 80);
    if (!name) return null;
    const icon = isRecord(raw.icon) ? raw.icon : null;
    return {
        animalId: uuid(raw.animal_id) ?? str(raw.animal_id, 64),
        name,
        kind: str(raw.kind, 80),
        iconUrl: safeUrl(icon?.url),
        ownerLabel: str(raw.owner_label, 60)
    };
}

function decodeStrength(raw: unknown): ArkStrength | null {
    if (!isRecord(raw)) return null;
    const label = str(raw.label, 60);
    const key = str(raw.key, 40);
    if (!label || !key) return null;
    const glyph = raw.glyph === "heart" || raw.glyph === "diamond" || raw.glyph === "claw" ? raw.glyph : null;
    const pips = int(raw.pips);
    const of = int(raw.of);
    return {key, label, pips: pips === null ? null : Math.max(0, Math.min(8, pips)), of: of === null ? null : Math.max(1, Math.min(8, of)), glyph};
}

const MARKER_KINDS = new Set(["warning", "escape", "catch", "arrived", "hunter_left", "friend"]);

function decodeMarker(raw: unknown): ArkMarker | null {
    if (!isRecord(raw)) return null;
    const tMs = int(raw.t_ms);
    const label = str(raw.label, 60);
    if (tMs === null || tMs < 0 || !label) return null;
    const kind = typeof raw.kind === "string" && MARKER_KINDS.has(raw.kind) ? raw.kind as ArkMarker["kind"] : "other";
    return {tMs, kind, label};
}

function decodeBeat(raw: unknown): ArkBeat | null {
    if (!isRecord(raw)) return null;
    const tMs = int(raw.t_ms);
    const text = str(raw.text, 120);
    if (tMs === null || tMs < 0 || !text) return null;
    return {tMs, kind: str(raw.kind, 40) ?? "beat", text};
}

const REPLAY_STATES = new Set(["pending", "ready", "none", "expired"]);

export function decodeReplay(raw: unknown): ArkReplay | null {
    if (!isRecord(raw)) return null;
    const state = typeof raw.state === "string" && REPLAY_STATES.has(raw.state) ? raw.state as ArkReplay["state"] : null;
    if (!state) return null;
    const duration = int(raw.duration_ms);
    return {
        state,
        orderId: str(raw.order_id, 64),
        token: uuid(raw.token) ?? str(raw.token, 64),
        durationMs: duration !== null && duration > 0 ? duration : null,
        posterUrl: safeUrl(raw.poster_url),
        mp4Url: safeUrl(raw.mp4_url),
        viewerUrl: safeUrl(raw.viewer_url),
        markers: list(raw.markers, 12).map(decodeMarker).filter((marker): marker is ArkMarker => marker !== null),
        label: str(raw.label, 120)
    };
}

/** A titled row of at most three chips ("Right now", "What changed"); null when it has no title or no readable chip. */
export function decodeStoryChips(raw: unknown): ArkStoryChips | null {
    if (!isRecord(raw)) return null;
    const title = str(raw.title, 60);
    if (!title) return null;
    const items = list(raw.items, 3).flatMap((item): ArkStoryItem[] => {
        if (!isRecord(item)) return [];
        const text = str(item.text, 120);
        return text ? [{key: str(item.key, 40) ?? "", icon: str(item.icon, 20) ?? "", text}] : [];
    });
    return items.length ? {title, items} : null;
}

/** An ISO time as epoch ms, or null. */
function timeMs(value: unknown): number | null {
    const text = str(value, 40);
    if (!text) return null;
    const at = Date.parse(text);
    return Number.isFinite(at) ? at : null;
}

export function decodeOrderLive(raw: unknown): ArkOrderLive | null {
    if (!isRecord(raw)) return null;
    const text = str(raw.text, 200);
    if (!text) return null;
    return {kind: str(raw.kind, 40) ?? "", text, atMs: timeMs(raw.at), count: Math.max(0, int(raw.n) ?? 0)};
}

/** `{at, in, due}`; the template must hold its `{1}` slot (the client's own minutes go there) and both words must be there. */
export function decodeOrderEta(raw: unknown): ArkOrderEta | null {
    if (!isRecord(raw)) return null;
    const atMs = timeMs(raw.at);
    const inTemplate = str(raw.in, 120);
    const due = str(raw.due, 120);
    if (atMs === null || !inTemplate || !inTemplate.includes("{1}") || !due) return null;
    return {atMs, inTemplate, due};
}

/** `{on, set, label, hint}`: only with the bell's label (its name for a screen reader). */
export function decodeOrderNotify(raw: unknown): ArkOrderNotify | null {
    if (!isRecord(raw)) return null;
    const label = str(raw.label, 80);
    if (!label) return null;
    return {on: raw.on === true, chosen: raw.set === true, label, hint: str(raw.hint, 200)};
}

/** A positive whole number of metres under a million, or null. */
export function decodeMetres(raw: unknown): number | null {
    return typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw < 1_000_000 ? Math.round(raw) : null;
}

function decodeMoment(raw: unknown): ArkOrderMoment | null {
    if (!isRecord(raw)) return null;
    const tMs = int(raw.t_ms);
    const text = str(raw.text, 200);
    if (tMs === null || !text) return null;
    return {tMs: Math.max(0, tMs), kind: str(raw.kind, 40) ?? "", text, title: str(raw.title, 60) ?? text};
}

function decodeDeal(raw: unknown): ArkOrderDeal | null {
    if (!isRecord(raw)) return null;
    const text = str(raw.text, 300);
    const label = str(raw.label, 80);
    const first = str(raw.first, 240);
    const then = str(raw.then, 240);
    if (!text || !label || !first || !then) return null;
    return {text, label, first, then, thenLabel: str(raw.then_label, 120) ?? then};
}

/** `{state, snap}`; a "ready" with no usable still reads as none (never an empty frame). */
export function decodeOrderPhoto(raw: unknown): ArkOrderPhoto | null {
    if (!isRecord(raw)) return null;
    if (raw.state === "pending") return {state: "pending", snap: null};
    if (raw.state === "ready") {
        const snap = decodeArkSnap(raw.snap);
        return snap ? {state: "ready", snap} : {state: "none", snap: null};
    }
    return {state: "none", snap: null};
}

const OUTCOMES = new Set(["done", "partly", "own_way", "interrupted", "refused", "cannot"]);

function decodeResult(raw: unknown): ArkOrderResult | null {
    if (!isRecord(raw)) return null;
    const outcome = typeof raw.outcome === "string" && OUTCOMES.has(raw.outcome) ? raw.outcome as ArkOrderResult["outcome"] : null;
    const outcomeLabel = str(raw.outcome_label, 80);
    if (!outcome || !outcomeLabel) return null;
    const reason = isRecord(raw.reason) && str(raw.reason.label, 120) ? {code: str(raw.reason.code, 40) ?? "other", label: str(raw.reason.label, 120)!} : null;
    const hintText = isRecord(raw.hint) ? str(raw.hint.text, 300) : null;
    const hint = hintText ? {text: hintText, action: decodeAction((raw.hint as Json).action)} : null;
    const still = isRecord(raw.still) ? safeUrl(raw.still.url) : null;
    const count = (value: unknown) => {
        const n = int(value);
        return n !== null && n >= 0 && n <= 10_000 ? n : null;
    };
    return {
        outcome,
        outcomeLabel,
        refusalKind: raw.refusal_kind === "cannot" ? "cannot" : raw.refusal_kind === "refuse" ? "refuse" : null,
        reason,
        hint,
        account: str(raw.account, 400),
        did: count(raw.did),
        planned: count(raw.planned),
        settledAt: str(raw.settled_at, 40),
        beats: list(raw.beats, 12).map(decodeBeat).filter((beat): beat is ArkBeat => beat !== null),
        stillUrl: still,
        replay: decodeReplay(raw.replay),
        next: str(raw.next, 80),
        actions: decodeActions(raw.actions),
        changed: decodeStoryChips(raw.changed),
        moment: decodeMoment(raw.moment),
        deal: decodeDeal(raw.deal),
        photo: decodeOrderPhoto(raw.photo)
    };
}

const STEP_KEYS = new Set(["sent", "on_it", "done"]);
const STEP_STATES = new Set(["done", "current", "todo"]);

function decodeTrack(raw: unknown): ArkTrackStep[] {
    return list(raw, 3).flatMap((step): ArkTrackStep[] => {
        if (!isRecord(step)) return [];
        const key = typeof step.key === "string" && STEP_KEYS.has(step.key) ? step.key as ArkTrackStep["key"] : null;
        const state = typeof step.state === "string" && STEP_STATES.has(step.state) ? step.state as ArkTrackStep["state"] : null;
        const label = str(step.label, 40);
        return key && state && label ? [{key, label, state}] : [];
    });
}

const ORDER_STATES = new Set(["sent", "on_it", "waiting", "result"]);

function head(raw: Json): {id: string; seq: number} | null {
    const id = str(raw.id, 120);
    if (!id) return null;
    return {id, seq: Math.max(0, int(raw.seq) ?? 0)};
}

function decodeOrder(raw: Json): ArkOrderCard | null {
    const meta = head(raw);
    const animal = decodeAnimal(raw.animal);
    const order = isRecord(raw.order) ? raw.order : null;
    const orderId = str(order?.order_id, 64);
    const title = str(raw.title, 160);
    const state = typeof raw.state === "string" && ORDER_STATES.has(raw.state) ? raw.state as ArkOrderCard["state"] : null;
    if (!meta || !animal || !order || !orderId || !title || !state) return null;
    const result = decodeResult(raw.result);
    // A "result" card with no readable result is no card (it would say nothing), never a half-drawn one.
    if (state === "result" && !result) return null;
    return {
        variant: "order",
        ...meta,
        updatedAt: str(raw.updated_at, 40),
        a11y: str(raw.a11y, 600) ?? title,
        animal,
        order: {
            orderId,
            turnRequestId: str(order.turn_request_id, 64),
            createdAt: str(order.created_at, 40),
            startedAt: str(order.started_at, 40),
            layer: order.layer === "engine" ? "engine" : order.layer === "scene" ? "scene" : null,
            theirWords: str(order.their_words, 240),
            act: str(order.act, 40),
            // What only an open card has (a settled one says it in its result), as iOS reads it.
            stakes: state === "result" ? null : decodeStoryChips(order.stakes),
            live: state === "on_it" ? decodeOrderLive(order.live) : null,
            eta: state === "result" ? null : decodeOrderEta(order.eta),
            notify: state === "result" ? null : decodeOrderNotify(order.notify),
            awayM: state === "result" ? null : decodeMetres(order.away_m)
        },
        state,
        title,
        statusLine: str(raw.status_line, 160),
        track: raw.track === null || raw.track === undefined ? null : decodeTrack(raw.track),
        trackA11y: str(raw.track_a11y, 300),
        actions: decodeActions(raw.actions),
        result
    };
}

const BAND_KEYS = new Set(["friends", "rivals", "feared", "owes", "missed"]);

function decodeEntry(raw: unknown): ArkCircleEntry | null {
    if (!isRecord(raw)) return null;
    const other = decodeOther(raw.other);
    if (!other) return null;
    return {
        other,
        strength: decodeStrength(raw.strength),
        lines: list(raw.lines, 4).map((line) => str(line, 200)).filter((line): line is string => line !== null),
        since: str(raw.since, 40),
        a11y: str(raw.a11y, 500) ?? other.name,
        actions: decodeActions(raw.actions, 2)
    };
}

function decodeBand(raw: unknown): ArkCircleBand | null {
    if (!isRecord(raw)) return null;
    const key = typeof raw.key === "string" && BAND_KEYS.has(raw.key) ? raw.key as ArkCircleBandKey : null;
    const label = str(raw.label, 80);
    if (!key || !label) return null;
    const entries = list(raw.entries, 40).map(decodeEntry).filter((entry): entry is ArkCircleEntry => entry !== null);
    // A band with nobody in it is not drawn (the count is the entries it really has).
    return entries.length ? {key, label, count: entries.length, entries} : null;
}

const NEED_KEYS = new Set(["hunger", "fear", "energy", "trust"]);

function decodeNeed(raw: unknown): ArkNeedItem | null {
    if (!isRecord(raw)) return null;
    const key = typeof raw.key === "string" && NEED_KEYS.has(raw.key) ? raw.key as ArkNeedKey : null;
    const label = str(raw.label, 60);
    const word = str(raw.word, 80);
    if (!key || !label || !word) return null;
    const detailText = isRecord(raw.detail) ? str(raw.detail.text, 160) : null;
    const pips = int(raw.pips);
    const of = int(raw.of);
    return {
        key,
        label,
        word,
        // Trust is words only (U3): it never carries pips, whatever the payload says.
        pips: key === "trust" || pips === null ? null : Math.max(0, Math.min(8, pips)),
        of: key === "trust" || of === null ? null : Math.max(1, Math.min(8, of)),
        tone: raw.tone === "good" || raw.tone === "ok" || raw.tone === "bad" ? raw.tone : null,
        detail: detailText ? {text: detailText, at: str((raw.detail as Json).at, 40)} : null,
        a11y: str(raw.a11y, 300) ?? `${label}: ${word}`
    };
}

function decodeStackItem(raw: unknown): ArkStackItem | null {
    if (!isRecord(raw)) return null;
    const id = str(raw.id, 120);
    const text = str(raw.text, 400);
    if (!id || !text) return null;
    const media = isRecord(raw.media) ? raw.media : null;
    const replay = decodeReplay(media?.replay);
    return {
        id,
        kind: str(raw.kind, 40) ?? "story",
        kindLabel: str(raw.kind_label, 60) ?? "",
        text,
        at: str(raw.at, 40),
        animal: decodeAnimal(raw.animal),
        posterUrl: safeUrl(media?.poster_url) ?? replay?.posterUrl ?? null,
        replay,
        actions: decodeActions(raw.actions, 2),
        a11y: str(raw.a11y, 500) ?? text
    };
}

const STORY_VARIANTS = new Set(["friend", "legend", "recap", "warning", "replay"]);
const PERIL_TYPES = new Set(["predator", "flood", "food", "drought", "fire"]);

/** ARK-PERIL: a warning's `peril` block (CONTRACT-PERIL.md 10.1); null when there is none. An unknown danger type reads as "other". */
export function decodePeril(raw: unknown): ArkPeril | null {
    if (!isRecord(raw)) return null;
    const type = typeof raw.type === "string" && PERIL_TYPES.has(raw.type) ? raw.type as ArkPeril["type"] : "other";
    const decideBy = typeof raw.decide_by === "string" ? Date.parse(raw.decide_by) : NaN;
    return {
        type,
        k: int(raw.k),
        decideBy: Number.isFinite(decideBy) ? decideBy : null,
        supported: raw.supported === true,
        outcome: str(raw.outcome, 24),
        startedAt: isoMs(raw.started_at),
        untilAt: isoMs(raw.until_at),
        endedAt: isoMs(raw.ended_at),
        // PREDATOR-LIVE: only the word "quiet" makes it quiet; absent or anything else is urgent (as before the server sent it).
        urgency: raw.urgency === "quiet" ? "quiet" : "urgent",
        attempt: percent(raw.attempt)
    };
}

/** PREDATOR-LIVE: a whole percent 0-100 (the server's `attempt`); null when absent, not a number or out of range. */
function percent(value: unknown): number | null {
    const n = int(value);
    return n !== null && n >= 0 && n <= 100 ? n : null;
}

/** PERIL-CARD-LIVE: an ISO time the server wrote ("2026-12-21T10:30:19Z") as ms since epoch; null when absent or not a time. */
function isoMs(value: unknown): number | null {
    if (typeof value !== "string" || value.length > 40) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
}

function decodeStory(raw: Json, variant: ArkStoryCard["variant"]): ArkStoryCard | null {
    const meta = head(raw);
    if (!meta) return null;
    const media = isRecord(raw.media) ? raw.media : null;
    // A standalone replay carries its replay at the top, the others inside `media`.
    const replay = decodeReplay(variant === "replay" ? raw.replay : media?.replay);
    const lines = list(raw.lines, 4).map((line) => str(line, 300)).filter((line): line is string => line !== null);
    const title = str(raw.title, 160);
    const card: ArkStoryCard = {
        variant,
        ...meta,
        a11y: str(raw.a11y, 600) ?? [title, ...lines].filter(Boolean).join(". "),
        animal: decodeAnimal(raw.animal),
        label: str(raw.label, 60),
        title,
        lines,
        tone: raw.tone === "good" || raw.tone === "alert" || raw.tone === "neutral" ? raw.tone : null,
        state: raw.state === "live" || raw.state === "passed" ? raw.state : null,
        posterUrl: safeUrl(media?.poster_url) ?? replay?.posterUrl ?? null,
        mp4Url: safeUrl(media?.mp4_url) ?? replay?.mp4Url ?? null,
        replay,
        // (A peril's warning carries up to 3 species acts, "You've got this", "Guide it live" and "Let it decide".)
        actions: decodeActions(raw.actions, variant === "warning" && isRecord(raw.peril) ? 6 : 3)
    };
    if (variant === "warning" && isRecord(raw.peril)) {
        card.peril = decodePeril(raw.peril);
        card.messageId = uuid(raw.message_id);
    }
    // Nothing to say or show: no card.
    if (!card.title && card.lines.length === 0 && !card.replay) return null;
    return card;
}

/** One card, or null for a variant this build does not know, or a payload too broken to say anything. */
export function decodeArkCard(raw: unknown): ArkCard | null {
    // Whatever arrives, a card that cannot be read is no card: this runs while the chat draws, and a throw there takes the page down.
    try {
        return decodeArkCardUnsafe(raw);
    } catch {
        return null;
    }
}

function decodeArkCardUnsafe(raw: unknown): ArkCard | null {
    if (!isRecord(raw)) return null;
    const variant = typeof raw.variant === "string" ? raw.variant : "";
    switch (variant) {
        case "order":
            return decodeOrder(raw);
        case "circle": {
            const meta = head(raw);
            const animal = decodeAnimal(raw.animal);
            const title = str(raw.title, 120);
            if (!meta || !animal || !title) return null;
            const bands = list(raw.bands, 5).map(decodeBand).filter((band): band is ArkCircleBand => band !== null);
            return {
                variant: "circle",
                ...meta,
                a11y: str(raw.a11y, 400) ?? title,
                animal,
                title,
                empty: bands.length === 0,
                emptyText: str(raw.empty_text, 200),
                bands,
                actions: decodeActions(raw.actions, 2)
            };
        }
        case "circle_link": {
            const meta = head(raw);
            const animal = decodeAnimal(raw.animal);
            const title = str(raw.title, 160);
            if (!meta || !animal || !title) return null;
            const faces = list(raw.faces, 3).flatMap((face) => {
                const other = decodeOther(face);
                return other ? [{...other, strength: decodeStrength((face as Json).strength)}] : [];
            });
            return {variant: "circle_link", ...meta, a11y: str(raw.a11y, 400) ?? title, animal, title, faces, actions: decodeActions(raw.actions, 2)};
        }
        case "needs": {
            const meta = head(raw);
            const animal = decodeAnimal(raw.animal);
            const items = list(raw.items, 4).map(decodeNeed).filter((item): item is ArkNeedItem => item !== null);
            // Hunger, fear and energy are the strip; a payload without any of them is no strip.
            if (!meta || !animal || !items.some((item) => item.key !== "trust")) return null;
            return {
                variant: "needs",
                ...meta,
                updatedAt: str(raw.updated_at, 40),
                a11y: str(raw.a11y, 500) ?? "",
                animal,
                title: str(raw.title, 120) ?? animal.name,
                items,
                actions: decodeActions(raw.actions, 2)
            };
        }
        case "return_stack": {
            const meta = head(raw);
            const items = list(raw.items, 5).map(decodeStackItem).filter((item): item is ArkStackItem => item !== null);
            if (!meta || items.length === 0) return null;
            const last = isRecord(raw.last) ? raw.last : null;
            return {
                variant: "return_stack",
                ...meta,
                a11y: str(raw.a11y, 300) ?? "",
                items,
                last: {text: str(last?.text, 120) ?? "", actions: decodeActions(last?.actions, 2)},
                skipLabel: str(raw.skip_label, 40) ?? ""
            };
        }
        default:
            return STORY_VARIANTS.has(variant) ? decodeStory(raw, variant as ArkStoryCard["variant"]) : null;
    }
}

/** `done.cards` or an RPC's `cards`: the cards this build can draw, in order, at most 4. */
export function decodeArkCards(raw: unknown): ArkCard[] {
    return list(raw, 4).map(decodeArkCard).filter((card): card is ArkCard => card !== null);
}

export type ArkCardsResponse = {
    ok: boolean;
    /** `off`, `not_aboard`, `not_yours`, …: why there is nothing. */
    code: string | null;
    cards: ArkCard[];
    /** The server's wait before the next read: a number of ms, null for "no more reads", undefined when it did not say. */
    nextMs: number | null | undefined;
};

/** An RPC's answer: `{ok, cards[]}`, or `{ok, card}` for the return stack, or `{ok:false, code}`. */
export function decodeArkCardsResponse(raw: unknown): ArkCardsResponse {
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!isRecord(row)) return {ok: false, code: null, cards: [], nextMs: undefined};
    if (row.ok !== true) return {ok: false, code: str(row.code, 40), cards: [], nextMs: undefined};
    const single = row.card !== undefined && row.card !== null ? decodeArkCard(row.card) : null;
    const cards = single ? [single] : decodeArkCards(row.cards);
    const poll = isRecord(row.poll) ? row.poll : null;
    const nextMs = poll && "next_ms" in poll ? (typeof poll.next_ms === "number" && Number.isFinite(poll.next_ms) ? Math.max(1_000, Math.min(120_000, Math.round(poll.next_ms))) : null) : undefined;
    return {ok: true, code: null, cards, nextMs};
}

/**
 * The cards as stored with a message in the thread: the raw payloads that decode, kept as plain objects (so a later build
 * that knows more variants can draw an older thread's cards). At most 4, each under 16 KB.
 */
export function storedArkCards(raw: unknown): unknown[] {
    return list(raw, 4).filter((card) => {
        if (!isRecord(card) || decodeArkCard(card) === null) return false;
        try {
            return JSON.stringify(card).length <= 16_000;
        } catch {
            return false;
        }
    });
}

/** The cards that draw in the thread under a reply (not the strip, the Circle screen or the stack: those have their own hosts). */
export function threadArkCards(raw: unknown): ArkCard[] {
    try {
        return decodeArkCards(raw).filter((card) => card.variant !== "needs" && card.variant !== "circle" && card.variant !== "return_stack");
    } catch {
        return [];
    }
}

/** The newest card of a variant among stored cards (a reply's `arkCards`), newest message last: the strip a turn brought. */
export function newestStoredCard<V extends ArkCard["variant"]>(messages: ReadonlyArray<{arkCards?: unknown[]}>, variant: V): Extract<ArkCard, {variant: V}> | null {
    let best: Extract<ArkCard, {variant: V}> | null = null;
    try {
        for (const message of messages) {
            for (const card of decodeArkCards(message?.arkCards ?? [])) {
                if (card.variant === variant && (!best || card.seq >= best.seq)) best = card as Extract<ArkCard, {variant: V}>;
            }
        }
    } catch {
        // A thread that cannot be read for a strip has no strip.
    }
    return best;
}
